/* ==========================================================================
   GKEB 홈페이지 — 인증 (이메일·비밀번호 / 카카오 / 구글)
   ──────────────────────────────────────────────────────────────────────────
   · config.js 에 Supabase URL·anonKey 가 있으면 실제 Supabase Auth 로 동작합니다.
   · 비어 있으면 '시안 미리보기 모드'로 화면 동작만 확인할 수 있습니다.
   ========================================================================== */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cfg = window.GKEB_CONFIG || {};
  const sb = cfg.supabase || {};
  const configured = Boolean(sb.url && sb.anonKey);
  const SESSION_KEY = 'gkeb.auth.session';
  const DEMO_KEY = 'gkeb.auth.demo';
  const ROLE_LABEL = { guest: '비회원', pending: '승인 대기', member: '회원', officer: '운영진', admin: '최고 관리자' };
  const MEMBER_TYPES = cfg.auth?.memberTypes || ['정회원', '지부', '지회', '지사', '이사', '총괄이사', '전무'];
  const OFFICER_TYPES = cfg.auth?.officerTypes || ['이사', '총괄이사', '전무'];
  const isOfficerType = t => OFFICER_TYPES.includes(String(t || ''));
  const STATUS_LABEL = { pending: '승인 대기', approved: '승인', suspended: '접근 중지', rejected: '가입 반려' };

  const store = {
    get(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } },
    set(key, v) { v ? localStorage.setItem(key, JSON.stringify(v)) : localStorage.removeItem(key); }
  };

  let session = store.get(SESSION_KEY);   // Supabase 세션
  let profile = null;                     // profiles 행
  let demo = store.get(DEMO_KEY);         // 데모 사용자
  let tab = 'login';
  let busy = false;

  /* ── Supabase REST ─────────────────────────────────────────────────── */
  const base = () => String(sb.url || '').replace(/\/+$/, '');

  async function api(path, { method = 'GET', body, token, prefer } = {}) {
    const res = await fetch(base() + path, {
      method,
      headers: {
        apikey: sb.anonKey,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(prefer ? { Prefer: prefer } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const err = new Error(data?.msg || data?.error_description || data?.message || '요청을 처리하지 못했습니다.');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  /** 만료된 액세스 토큰을 리프레시 토큰으로 갱신한다 (세션 유지) */
  async function refreshSession() {
    if (!configured || !session?.refresh_token) return false;
    try {
      const data = await api('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: { refresh_token: session.refresh_token }
      });
      if (!data?.access_token) return false;
      session = {
        access_token: data.access_token,
        refresh_token: data.refresh_token || session.refresh_token,
        expires_at: Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600),
        user: data.user || session.user
      };
      store.set(SESSION_KEY, session);
      return true;
    } catch { return false; }
  }

  function currentUser() {
    if (configured) return session ? { email: session.user?.email, role: profile?.role || 'pending', name: profile?.name || '' } : null;
    return demo ? { email: demo.email, role: demo.role || 'pending', name: demo.name || '' } : null;
  }

  /* ── 동작 ──────────────────────────────────────────────────────────── */
  async function signIn(email, password) {
    if (busy) return;
    busy = true;
    try {
      if (configured) {
        const data = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
        session = { access_token: data.access_token, refresh_token: data.refresh_token, user: data.user };
        store.set(SESSION_KEY, session);
        await loadProfile();
      } else {
        demo = { email, name: (email.split('@')[0] || '회원'), role: 'pending', joinedAt: new Date().toISOString() };
        store.set(DEMO_KEY, demo);
      }
      render();
    } finally { busy = false; }
  }

  async function signUp(email, password, name) {
    if (busy) return;
    busy = true;
    try {
      if (configured) {
        const data = await api('/auth/v1/signup', { method: 'POST', body: { email, password, data: { name } } });
        if (data?.access_token) {
          session = { access_token: data.access_token, refresh_token: data.refresh_token, user: data.user };
          store.set(SESSION_KEY, session);
          await api('/rest/v1/profiles', {
            method: 'POST', token: session.access_token, prefer: 'resolution=merge-duplicates',
            body: { id: data.user.id, name, email, role: cfg.auth?.defaultRole || 'pending' }
          });
          await loadProfile();
        } else {
          /* 이메일 확인이 켜져 있으면 세션이 바로 생기지 않는다 */
          message('가입 확인 메일을 보냈습니다. 메일 인증 후 로그인해 주세요.', true);
          tab = 'login';
          return render();
        }
      } else {
        demo = { email, name: name || email.split('@')[0], role: 'pending', joinedAt: new Date().toISOString() };
        store.set(DEMO_KEY, demo);
      }
      render();
    } finally { busy = false; }
  }

  function signOut() {
    session = null; profile = null; demo = null;
    store.set(SESSION_KEY, null); store.set(DEMO_KEY, null);
    adm.loaded = false; adm.apps = []; adm.profiles = []; adm.audit = []; adm.form = null; adm.confirm = null;
    adm.notice = ''; adm.error = ''; adm.events = []; adm.evDraft = {}; adm.evConfirm = null;
    render();
    paintAdmin();
    updateHeader();
  }

  function oauth(provider) {
    const label = provider === 'kakao' ? '카카오' : '구글';
    if (!configured || !cfg.auth?.[provider]?.enabled) {
      message(`${label} 로그인은 Supabase 연결 후 활성화됩니다.`, false, 'info');
      return;
    }
    const redirect = encodeURIComponent(location.origin + location.pathname + '#account');
    location.href = `${base()}/auth/v1/authorize?provider=${provider}&redirect_to=${redirect}`;
  }

  async function loadProfile() {
    if (!session) return;
    const read = async () => api(`/rest/v1/profiles?id=eq.${session.user.id}&select=*`, { token: session.access_token });
    try {
      let rows;
      try { rows = await read(); }
      catch (err) {
        /* 토큰이 만료됐으면(401) 한 번 갱신하고 다시 읽는다 */
        if (err?.status === 401 && await refreshSession()) rows = await read();
        else throw err;
      }
      profile = rows?.[0] || null;
    } catch { profile = null; }
  }

  /** 소셜 로그인 첫 진입 시 profiles 행이 없으면 만들어 둔다 */
  async function ensureProfile() {
    await loadProfile();
    if (!session || profile) return;
    const meta = session.user?.user_metadata || {};
    const name = meta.name || meta.nickname || meta.full_name || (session.user?.email || '').split('@')[0] || '회원';
    try {
      await api('/rest/v1/profiles', {
        method: 'POST', token: session.access_token, prefer: 'resolution=merge-duplicates',
        body: { id: session.user.id, name, email: session.user?.email || null, role: cfg.auth?.defaultRole || 'pending' }
      });
      await loadProfile();
    } catch { /* 트리거가 이미 만들었다면 무시 */ }
  }

  /* ── 소셜 로그인 리다이렉트 처리 ───────────────────────────────────── */
  /* Supabase는 redirect_to 뒤에 #access_token=… 을 붙여 돌려보낸다.
     (redirect_to 에 #account 가 있어 "#account&access_token=…" 형태가 될 수 있음) */
  function redirectParams() {
    const hash = String(location.hash || '');
    const query = String(location.search || '');
    const hasHashToken = hash.includes('access_token=');
    const hasError = /[#&?]error(_description)?=/.test(hash + query);
    if (!hasHashToken && !hasError) return null;
    const start = hash.indexOf('access_token=');
    const params = new URLSearchParams(start >= 0 ? hash.slice(start) : hash.replace(/^#/, ''));
    const q = new URLSearchParams(query);
    return {
      accessToken: params.get('access_token'),
      refreshToken: params.get('refresh_token'),
      expiresIn: Number(params.get('expires_in') || 3600),
      error: params.get('error') || q.get('error'),
      description: params.get('error_description') || q.get('error_description')
    };
  }

  async function applyRedirect() {
    const p = redirectParams();
    if (!p) return;
    const clean = location.pathname + location.search + '#account';
    if (p.error || !p.accessToken) {
      history.replaceState(null, '', clean);
      message(`카카오 로그인을 완료하지 못했습니다.${p.description ? ` (${p.description})` : ' 다시 시도해 주세요.'}`, false);
      render();
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      return;
    }
    const token = p.accessToken;
    try {
      const user = await api('/auth/v1/user', { token });
      session = {
        access_token: token,
        refresh_token: p.refreshToken,
        expires_at: Math.floor(Date.now() / 1000) + p.expiresIn,
        user
      };
      store.set(SESSION_KEY, session);
      await ensureProfile();
    } catch {
      session = null;
      message('로그인 정보를 확인하지 못했습니다. 다시 시도해 주세요.', false);
    }
    history.replaceState(null, '', clean);
    render();
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }

  async function submitApplication(data) {
    if (configured && session) {
      await api('/rest/v1/memberships', {
        method: 'POST', token: session.access_token, prefer: 'return=representation',
        body: {
          user_id: session.user.id, name: data.name, phone: data.phone, organization: data.organization,
          region: data.region, type: data.type, status: 'pending'
        }
      });
      /* 신청 정보만 반영한다. 계정 이름·권한은 profiles 값을 유지한다
         (관리자·운영진이 신청 폼을 제출해도 권한 화면이 잠기지 않도록) */
      profile = {
        ...(profile || {}),
        phone: data.phone, organization: data.organization, region: data.region, type: data.type,
        status: 'pending'
      };
    } else if (demo) {
      demo = { ...demo, phone: data.phone, organization: data.organization, region: data.region, type: data.type, status: 'pending', role: demo.role || 'pending' };
      store.set(DEMO_KEY, demo);
    }
    render();
  }

  /* ── 화면 ──────────────────────────────────────────────────────────── */
  let msg = { text: '', ok: false };
  function message(text, ok = false) { msg = { text, ok }; }

  function updateHeader() {
    const label = $('#loginLabel');
    const user = currentUser();
    if (label) label.textContent = user ? '내 정보' : '로그인';
  }

  function socialButtons() {
    const kakaoOn = cfg.auth?.kakao?.enabled, googleOn = cfg.auth?.google?.enabled;
    return `<div class="social">
      <button type="button" class="kakao" data-oauth="kakao" ${kakaoOn ? '' : 'aria-disabled="true"'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#191600" d="M12 3.6c-4.7 0-8.5 3-8.5 6.7 0 2.4 1.6 4.5 4 5.7l-.9 3.4c-.1.3.3.6.5.4l4-2.6c.3 0 .6.1.9.1 4.7 0 8.5-3 8.5-6.9S16.7 3.6 12 3.6z"/></svg>
        카카오로 시작하기
      </button>
      <button type="button" class="google" data-oauth="google" ${googleOn ? '' : 'aria-disabled="true"'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.5 12.2c0-.8-.1-1.4-.2-2H12v3.8h5.9c-.1 1-.8 2.5-2.3 3.5l-.1.1 3.4 2.6.2.1c2.1-2 3.4-4.9 3.4-8.1z"/><path fill="#34A853" d="M12 23c2.9 0 5.3-1 7.1-2.7l-3.4-2.6c-.9.6-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5l-.1.1-3.5 2.7-.1.1C3.9 20.5 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.8 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3V9.6L2.2 6.9l-.1.1C1.4 8.5 1 10.2 1 12s.4 3.5 1.1 4.9l3.7-2.6z"/><path fill="#EA4335" d="M12 5.2c2 0 3.4.9 4.2 1.6l3-2.9C17.3 2.2 14.9 1 12 1 7.7 1 3.9 3.5 2.1 7l3.7 2.6C6.7 7.1 9.1 5.2 12 5.2z"/></svg>
        구글로 시작하기
      </button>
    </div>`;
  }

  function authForm() {
    const isSignup = tab === 'signup';
    return `<div class="auth__tabs" role="tablist">
        <button class="auth__tab ${isSignup ? '' : 'is-on'}" data-tab="login" role="tab" aria-selected="${!isSignup}">로그인</button>
        <button class="auth__tab ${isSignup ? 'is-on' : ''}" data-tab="signup" role="tab" aria-selected="${isSignup}">회원가입</button>
      </div>
      <p class="auth__intro">${isSignup ? '이메일로 가입한 뒤 협회 승인을 신청할 수 있습니다.' : '협회 회원 계정으로 로그인합니다.'}</p>
      <form class="auth__form" id="authForm" novalidate>
        ${isSignup ? `<div class="field"><label for="au-name">이름</label><input id="au-name" name="name" autocomplete="name" required placeholder="홍길동"></div>` : ''}
        <div class="field"><label for="au-email">이메일</label><input id="au-email" name="email" type="email" autocomplete="email" required placeholder="name@example.com"></div>
        <div class="field"><label for="au-pw">비밀번호</label><input id="au-pw" name="password" type="password" autocomplete="${isSignup ? 'new-password' : 'current-password'}" minlength="6" required placeholder="6자 이상"></div>
        ${isSignup ? `<div class="field"><label for="au-pw2">비밀번호 확인</label><input id="au-pw2" name="password2" type="password" autocomplete="new-password" minlength="6" required></div>` : ''}
        ${isSignup
          ? `<label class="consent" style="margin-top:2px"><input type="checkbox" name="agree" required><span>이용약관과 개인정보 수집·이용(이메일, 이름)에 동의합니다.</span></label>`
          : `<div class="auth__row"><label><input type="checkbox" name="remember" checked>로그인 유지</label><a href="#account" data-reset>비밀번호 찾기</a></div>`}
        <p class="auth__msg ${msg.ok ? 'ok' : ''}" role="status">${esc(msg.text)}</p>
        <button class="btn auth__submit" type="submit">${isSignup ? '회원가입' : '로그인'} <span class="arw">→</span></button>
      </form>
      <div class="auth__divider">또는</div>
      ${socialButtons()}
      <p class="auth__note">
        ${configured
          ? '가입 후 협회 승인을 거치면 회원 자료실이 열립니다.<br>로그인만으로 협회 회원 권한이 부여되지는 않습니다.'
          : '디자인 시안 미리보기입니다 · Supabase를 연결하면 실제 로그인이 활성화됩니다.'}
      </p>`;
  }

  function dashboard(user) {
    const status = profile?.status || demo?.status || '';
    const role = user.role || 'pending';
    const pending = role === 'pending';
    return `<div class="account-grid">
      <div class="profile-card">
        <p class="eyebrow on-paper">My account</p>
        <p class="who" style="margin-top:12px">${esc(profile?.name || user.name || '회원')}</p>
        <p class="mail">${esc(user.email || '')}</p>
        <span class="badge ${pending ? 'pending' : ''}">${esc(ROLE_LABEL[role] || role)}</span>
        <dl class="kv">
          <div><dt>회원 유형</dt><dd>${esc(profile?.type || demo?.type || '미신청')}</dd></div>
          <div><dt>신청 상태</dt><dd>${esc(STATUS_LABEL[status] || '미신청')}</dd></div>
          <div><dt>유효기간</dt><dd>${esc(profile?.expires ? String(profile.expires).slice(0, 10) : '승인 시 지정')}</dd></div>
        </dl>
        <div style="display:flex;gap:8px;margin-top:24px;flex-wrap:wrap">
          <a class="btn btn--line btn--sm" href="#member">회원 자료실</a>
          ${role === 'admin' ? '<a class="btn btn--ink btn--sm" href="#admin">관리자 페이지</a>' : ''}
          <button class="btn btn--line btn--sm" data-signout>로그아웃</button>
        </div>
      </div>
      <form class="form-card" id="applyForm" novalidate>        <h3>협회 회원 등록 신청</h3>
        <p class="hint">기존 협회 회원도 신청해 주세요. 관리자가 실제 가입 여부를 확인한 뒤 승인합니다.</p>
        ${msg.text ? `<p class="auth__msg ${msg.ok ? 'ok' : ''}" role="status">${esc(msg.text)}</p>` : ''}
        <div class="form-grid">
          <div class="field"><label for="ap-name">이름</label><input id="ap-name" name="name" required value="${esc(profile?.name || demo?.name || '')}"></div>
          <div class="field"><label for="ap-phone">연락처</label><input id="ap-phone" name="phone" type="tel" required placeholder="010-0000-0000" value="${esc(profile?.phone || demo?.phone || '')}"></div>
          <div class="field"><label for="ap-org">소속 샵·기관</label><input id="ap-org" name="organization" required value="${esc(profile?.organization || demo?.organization || '')}"></div>
          <div class="field"><label for="ap-region">활동 지역</label><input id="ap-region" name="region" required placeholder="예: 대구 동구" value="${esc(profile?.region || demo?.region || '')}"></div>
          <div class="field full"><label for="ap-type">희망 회원 유형</label>
            <select id="ap-type" name="type">${MEMBER_TYPES.map(t => `<option ${profile?.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
            <p class="hint" style="margin:6px 0 0;font-size:12.5px">이사·총괄이사·전무는 임원 등급입니다. 신청 후 관리자 승인 시 운영진 권한이 부여됩니다.</p>
          </div>
          <details class="privacy"><summary>개인정보 수집·이용 안내</summary>
            <p style="margin-top:8px">수집 항목: 로그인 이메일, 이름, 연락처, 소속, 활동 지역, 희망 회원 유형.<br>이용 목적: 협회 회원 확인, 가입 승인, 회원 서비스 제공 및 연락.<br>보유 기간: 신청 검토 및 회원 자격 유지 기간. 반려·탈퇴 후에는 불필요한 정보를 삭제합니다.<br>문의: ${esc(cfg.contact?.email || '')}</p>
          </details>
          <label class="consent"><input type="checkbox" name="consent" required><span>개인정보 수집·이용에 동의합니다.</span></label>
          <p class="auth__msg full" role="status" style="grid-column:1/-1"></p>
          <button class="btn" type="submit" style="grid-column:1/-1">승인 신청 <span class="arw">→</span></button>
        </div>
      </form>
    </div>
    ${role === 'admin' ? `<a class="admin-callout" href="#admin">
      <span class="admin-callout__txt">
        <span class="admin-callout__eyebrow">Administration</span>
        <b>관리자 페이지</b>
        <span class="admin-callout__desc">가입 신청 승인·반려, 회원 권한 변경, 변경 기록 확인.</span>
      </span>
      <span class="admin-callout__go">바로가기 <span class="arw">→</span></span>
    </a>` : ''}
    <div class="acct-shortcuts">
      <a class="tile" href="#member">
        <span class="tile__num">Archive</span>
        <h3 style="font-size:17px">회원 자료실</h3>
        <p>공지·교육자료는 승인 후 열립니다.</p>
        <span class="tile__link">바로가기 <span class="arw">↗</span></span>
      </a>
      <a class="tile" href="#office">
        <span class="tile__num">Officer</span>
        <h3 style="font-size:17px">운영진 자료</h3>
        <p>운영 기준 문서와 회의 자료. 운영진 권한 전용.</p>
        <span class="tile__link">바로가기 <span class="arw">↗</span></span>
      </a>
      <a class="tile" href="#join">
        <span class="tile__num">Membership</span>
        <h3 style="font-size:17px">가입 유형 안내</h3>
        <p>정회원·지부·지회·지사 조건과 비용을 확인하세요.</p>
        <span class="tile__link">바로가기 <span class="arw">↗</span></span>
      </a>
    </div>`;
  }

  function render() {
    const card = $('#authCard');
    if (!card) return;
    const user = currentUser();
    const authBox = $('.auth');
    authBox?.classList.toggle('is-member', Boolean(user));
    card.classList.toggle('auth__card--wide', Boolean(user));
    card.innerHTML = user ? dashboard(user) : authForm();
    bind(card);
    updateHeader();
    window.dispatchEvent(new CustomEvent('gkeb:authchange', { detail: { role: user?.role || 'guest' } }));
  }

  function bind(root) {
    $$('[data-tab]', root).forEach(b => b.addEventListener('click', () => {
      tab = b.dataset.tab; msg = { text: '', ok: false }; render();
    }));
    $$('[data-oauth]', root).forEach(b => b.addEventListener('click', () => oauth(b.dataset.oauth)));
    $('[data-signout]', root)?.addEventListener('click', signOut);
    $('[data-reset]', root)?.addEventListener('click', e => {
      e.preventDefault();
      message(configured ? '비밀번호 재설정은 협회 사무국으로 문의해 주세요.' : 'Supabase 연결 후 사용할 수 있습니다.', true);
      render();
    });

    const form = $('#authForm', root);
    form?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(form);
      const email = String(f.get('email') || '').trim();
      const pw = String(f.get('password') || '');
      const name = String(f.get('name') || '').trim();
      msg = { text: '', ok: false };

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('이메일 주소를 확인해 주세요.');
      if (pw.length < 6) return fail('비밀번호는 6자 이상이어야 합니다.');
      if (tab === 'signup') {
        if (!name) return fail('이름을 입력해 주세요.');
        if (pw !== String(f.get('password2') || '')) return fail('비밀번호가 서로 다릅니다.');
        if (!f.get('agree')) return fail('이용약관과 개인정보 수집·이용에 동의해 주세요.');
      }
      const btn = $('button[type=submit]', form);
      btn.disabled = true;
      try {
        if (tab === 'signup') await signUp(email, pw, name);
        else await signIn(email, pw);
      } catch (err) {
        fail(err.message || '처리하지 못했습니다.');
      } finally { btn.disabled = false; }
    });

    const applyForm = $('#applyForm', root);
    applyForm?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(applyForm);
      const out = $('.auth__msg', applyForm);
      for (const key of ['name', 'phone', 'organization', 'region']) {
        if (!String(f.get(key) || '').trim()) { out.textContent = '모든 항목을 입력해 주세요.'; out.classList.remove('ok'); return; }
      }
      if (!f.get('consent')) { out.textContent = '개인정보 수집·이용에 동의해 주세요.'; out.classList.remove('ok'); return; }
      const btn = $('button[type=submit]', applyForm);
      btn.disabled = true;
      try {
        await submitApplication(Object.fromEntries(f));
        message('가입 신청이 접수되었습니다. 관리자 승인 후 회원 권한이 부여됩니다.', true);
        render();
      } catch (err) {
        out.textContent = err.message || '신청을 접수하지 못했습니다.';
        btn.disabled = false;
      }
    });
  }

  function fail(text) {
    msg = { text, ok: false };
    const box = $('.auth__msg');
    if (box) { box.textContent = text; box.classList.remove('ok'); }
  }

  /* ── 관리자 페이지 (#admin) ────────────────────────────────────────── */
  const ADM_STATUS = {
    pending:   { label: '승인 대기', tone: 'pending' },
    approved:  { label: '승인 완료', tone: 'ok' },
    rejected:  { label: '반려',      tone: 'off' },
    suspended: { label: '접근 중지', tone: 'hold' }
  };
  const ADM_TABS = [
    { id: 'pending',  label: '승인 대기' },
    { id: 'all',      label: '전체' },
    { id: 'approved', label: '승인 완료' },
    { id: 'closed',   label: '반려·정지' }
  ];
  const MEMBER_ROLES = [
    { id: 'member',  label: '정회원' },
    { id: 'officer', label: '운영진' }
  ];
  const ALL_ROLES = [
    { id: 'pending', label: '승인 대기' },
    { id: 'member',  label: '정회원' },
    { id: 'officer', label: '운영진' },
    { id: 'admin',   label: '최고 관리자' }
  ];
  const AUDIT_LABEL = {
    'membership.approve': '가입 승인',
    'membership.reject': '가입 반려',
    'profile.role': '권한 변경',
    'event.create': '일정 추가',
    'event.delete': '일정 삭제'
  };
  const EV_CATS = ['세미나', '포럼', '박람회', '기타'];

  const adm = {
    loaded: false, loading: false, busy: false,
    error: '', notice: '',
    tab: 'pending', q: '',
    apps: [], profiles: [], audit: [], events: [],
    form: null,      // { id, role, expires }
    confirm: null,   // { kind:'reject'|'role', id, value }
    evDraft: {},     // 새 일정 입력값
    evConfirm: null  // 삭제 확인 중인 일정 id
  };

  /* 날짜·시간은 한국 시간(Asia/Seoul)으로 표시한다. Supabase 는 UTC 로 저장한다. */
  const kstParts = (d, opts) => Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', hourCycle: 'h23', ...opts })
      .formatToParts(d).map(p => [p.type, p.value])
  );
  const d10 = v => {
    const s = String(v || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.replace(/-/g, '.');
    const d = new Date(s);
    if (!s || Number.isNaN(d.getTime())) return '';
    const p = kstParts(d, { year: 'numeric', month: '2-digit', day: '2-digit' });
    return `${p.year}.${p.month}.${p.day}`;
  };
  const dtime = v => {
    const d = new Date(String(v || ''));
    if (!v || Number.isNaN(d.getTime())) return '';
    const p = kstParts(d, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `${p.month}.${p.day} ${p.hour}:${p.minute}`;
  };
  const defaultExpires = () => `${new Date().getFullYear() + 1}-12-31`;
  const isAdminUser = () => Boolean(configured && session && profile?.role === 'admin');
  const profileMap = () => new Map(adm.profiles.map(p => [p.id, p]));

  async function loadAdmin() {
    if (!isAdminUser() || adm.loading) return;
    adm.loading = true; adm.error = '';
    paintAdmin();
    try {
      const token = session.access_token;
      const [apps, profiles, audit, events] = await Promise.all([
        api('/rest/v1/memberships?select=*&order=created_at.desc', { token }),
        api('/rest/v1/profiles?select=*&order=created_at.asc', { token }),
        api('/rest/v1/audit_log?select=*&order=created_at.desc&limit=12', { token }),
        api('/rest/v1/events?select=*&order=event_date.asc', { token }).catch(() => [])
      ]);
      adm.apps = Array.isArray(apps) ? apps : [];
      adm.profiles = Array.isArray(profiles) ? profiles : [];
      adm.audit = Array.isArray(audit) ? audit : [];
      adm.events = Array.isArray(events) ? events : [];
      adm.loaded = true;
    } catch (err) {
      adm.error = err.message || '관리자 데이터를 불러오지 못했습니다.';
    } finally {
      adm.loading = false;
      paintAdmin();
    }
  }

  function paintAdmin() {
    const root = $('#adminRoot');
    if (!root) return;
    const user = currentUser();
    const admin = isAdminUser();
    root.dataset.state = admin ? 'admin' : 'locked';
    root.innerHTML = admin ? admShell(user) : admLocked(user);
    bindAdmin(root);
  }

  function renderAdmin() {
    paintAdmin();
    if (isAdminUser() && !adm.loaded && !adm.loading) loadAdmin();
  }

  function admLocked(user) {
    const who = user
      ? `<br>현재 로그인: <b>${esc(user.name || user.email || '회원')}</b> (${esc(ROLE_LABEL[user.role] || user.role)} 권한)`
      : '';
    return `<div class="locked">
      <div class="locked__ico"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="8" r="3.2"/><path d="M5 20c0-3.6 3.1-5.6 7-5.6s7 2 7 5.6"/></svg></div>
      <h2>최고 관리자만 사용할 수 있습니다</h2>
      <p>회원 승인·직책 변경·자료 관리 기능은 관리자 권한이 있는 계정에서만 열립니다.${who}</p>
      <div class="locked__actions">
        <a class="btn" href="#account">${user ? '내 정보' : '로그인'} <span class="arw">→</span></a>
        <a class="btn btn--line" href="#account">${user ? '계정 확인' : '회원가입 · 가입 신청'}</a>
      </div>
    </div>`;
  }

  function admShell(user) {
    const apps = adm.apps;
    const pending = apps.filter(a => a.status === 'pending').length;
    const approved = apps.filter(a => a.status === 'approved').length;
    const members = adm.profiles.filter(p => ['member', 'officer', 'admin'].includes(p.role)).length;
    const staff = adm.profiles.filter(p => ['officer', 'admin'].includes(p.role)).length;
    return `<div class="adm">
      <div class="adm-bar">
        <span class="adm-id"><span class="adm-dot"></span>${esc(user?.name || user?.email || '관리자')} · 최고 관리자</span>
        <span class="adm-bar__actions">
          <button type="button" class="btn btn--line btn--sm" data-adm="refresh" ${adm.loading || adm.busy ? 'disabled' : ''}>${adm.loading ? '불러오는 중…' : '새로고침'}</button>
          <a class="btn btn--line btn--sm" href="#account">내 정보</a>
        </span>
      </div>
      ${adm.error ? `<p class="adm-alert" role="alert">${esc(adm.error)}</p>` : ''}
      ${adm.notice ? `<p class="adm-alert ok" role="status">${esc(adm.notice)}</p>` : ''}
      <div class="adm-stats">
        <div class="adm-stat is-hot"><b>${pending}</b><span>승인 대기</span></div>
        <div class="adm-stat"><b>${approved}</b><span>승인 완료</span></div>
        <div class="adm-stat"><b>${members}</b><span>전체 회원</span></div>
        <div class="adm-stat"><b>${staff}</b><span>운영진·관리자</span></div>
      </div>

      <section class="adm-sec">
        <div class="adm-sec__head">
          <div>
            <p class="eyebrow on-paper">Join requests</p>
            <h2>가입 신청 관리</h2>
            <p class="adm-sec__lead">신청 내용을 확인한 뒤 승인하면 해당 계정의 권한과 회원 유효기간이 함께 저장됩니다.</p>
          </div>
          <span class="perm">접수 ${apps.length}건</span>
        </div>
        <div class="adm-tabs" role="tablist" aria-label="가입 신청 상태">${admTabsHTML()}</div>
        <div id="admApps">${admAppsHTML()}</div>
      </section>

      <section class="adm-sec">
        <div class="adm-sec__head">
          <div>
            <p class="eyebrow on-paper">Members &amp; roles</p>
            <h2>전체 회원 · 권한 관리</h2>
            <p class="adm-sec__lead">권한을 바꾸면 다음 로그인부터 적용됩니다. 본인 계정은 잠겨 있습니다.</p>
          </div>
          <span class="perm">회원 ${adm.profiles.length}명</span>
        </div>
        <label class="adm-search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="11" cy="11" r="6.4"/><path d="M16 16l4.2 4.2"/></svg>
          <input type="search" data-adm-search placeholder="이름 또는 이메일로 검색" value="${esc(adm.q)}" aria-label="회원 이름 또는 이메일로 검색">
        </label>
        <div id="admMembers">${admMembersHTML()}</div>
      </section>

      <section class="adm-sec">
        <div class="adm-sec__head">
          <div>
            <p class="eyebrow on-paper">Association schedule</p>
            <h2>협회 일정 관리</h2>
            <p class="adm-sec__lead">협회 일정(#schedule)과 첫 화면의 다가오는 일정에 표시됩니다. 추가·삭제하면 홈페이지에 바로 반영됩니다.</p>
          </div>
          <span class="perm">일정 ${adm.events.length}건</span>
        </div>
        ${admEvFormHTML()}
        <div id="admEvents">${admEventsHTML()}</div>
      </section>

      <section class="adm-sec">
        <div class="adm-sec__head">
          <div>
            <p class="eyebrow on-paper">Audit log</p>
            <h2>최근 변경 기록</h2>
            <p class="adm-sec__lead">승인·반려·권한 변경은 audit_log 에 기록됩니다.</p>
          </div>
        </div>
        ${admAuditHTML()}
      </section>
    </div>`;
  }

  function admTabsHTML() {
    const count = t => t.id === 'all' ? adm.apps.length
      : t.id === 'closed' ? adm.apps.filter(a => ['rejected', 'suspended'].includes(a.status)).length
      : adm.apps.filter(a => a.status === t.id).length;
    return ADM_TABS.map(t => `<button type="button" class="adm-tab ${adm.tab === t.id ? 'is-on' : ''}" role="tab" aria-selected="${adm.tab === t.id}" data-adm="tab" data-tab="${t.id}">${t.label}<span class="n">${count(t)}</span></button>`).join('');
  }

  function admAppsHTML() {
    if (adm.loading) return '<p class="adm-empty">가입 신청을 불러오는 중입니다…</p>';
    if (adm.error) return `<p class="adm-empty">${esc(adm.error)}</p>`;
    const rows = adm.apps.filter(a => adm.tab === 'all' ? true
      : adm.tab === 'closed' ? ['rejected', 'suspended'].includes(a.status)
      : a.status === adm.tab);
    if (!rows.length) return `<p class="adm-empty">${adm.tab === 'pending' ? '새로 승인할 신청이 없습니다.' : '해당 상태의 신청이 없습니다.'}</p>`;
    const pm = profileMap();
    return `<div class="adm-tablewrap">
      <table class="adm-table">
        <caption class="visually-hidden">가입 신청 목록</caption>
        <thead><tr>
          <th scope="col">신청자</th><th scope="col">연락처</th><th scope="col">소속 샵·기관</th>
          <th scope="col">활동 지역</th><th scope="col">희망 유형</th><th scope="col">신청일</th>
          <th scope="col">상태</th><th scope="col">처리</th>
        </tr></thead>
        <tbody>${rows.map(a => admAppRow(a, pm)).join('')}</tbody>
      </table>
    </div>`;
  }

  function admAppRow(a, pm) {
    const st = ADM_STATUS[a.status] || { label: a.status || '—', tone: 'off' };
    const p = pm.get(a.user_id);
    const open = adm.form && adm.form.id === a.id;
    const sure = adm.confirm && adm.confirm.kind === 'reject' && adm.confirm.id === a.id;
    const tel = String(a.phone || '').replace(/[^0-9+]/g, '');
    return `<tr data-app-row="${esc(a.id)}">
      <td class="c-name" data-k="신청자"><b>${esc(a.name || '—')}</b>${p?.email ? `<span class="sub">${esc(p.email)}</span>` : ''}</td>
      <td data-k="연락처">${tel ? `<a class="tel" href="tel:${esc(tel)}">${esc(a.phone)}</a>` : '—'}</td>
      <td data-k="소속 샵·기관">${esc(a.organization || '—')}</td>
      <td data-k="활동 지역">${esc(a.region || '—')}</td>
      <td data-k="희망 유형">${esc(a.type || '—')}</td>
      <td data-k="신청일" class="mono">${esc(d10(a.created_at))}</td>
      <td data-k="상태"><span class="adm-badge is-${st.tone}">${esc(st.label)}</span>${a.expires ? `<span class="sub">~${esc(d10(a.expires))}</span>` : ''}</td>
      <td class="act" data-k="처리">
        ${a.status === 'approved' ? '<span class="adm-done">승인됨</span>' : `<button type="button" class="btn btn--ink btn--xs" data-adm="approve" data-id="${esc(a.id)}">${a.status === 'pending' ? '승인' : '재승인'}</button>`}
        ${a.status === 'rejected' ? '' : sure
          ? `<button type="button" class="btn btn--xs btn--danger" data-adm="confirm-reject" data-id="${esc(a.id)}">반려 확정</button><button type="button" class="btn btn--line btn--xs" data-adm="cancel">취소</button>`
          : `<button type="button" class="btn btn--line btn--xs" data-adm="reject" data-id="${esc(a.id)}">반려</button>`}
      </td>
    </tr>
    ${open ? `<tr class="adm-detail"><td colspan="8">${admApproveForm(a)}</td></tr>` : ''}`;
  }

  function admApproveForm(a) {
    const f = adm.form || {};
    const role = f.role || 'member';
    const expires = f.expires || (a.expires ? String(a.expires).slice(0, 10) : defaultExpires());
    return `<div class="adm-form">
      <div class="field">
        <label for="af-role">부여할 권한</label>
        <select id="af-role" data-f-role>${MEMBER_ROLES.map(r => `<option value="${r.id}" ${role === r.id ? 'selected' : ''}>${r.label}</option>`).join('')}</select>
      </div>
      <div class="field">
        <label for="af-exp">회원 유효기간</label>
        <input id="af-exp" data-f-expires type="date" value="${esc(expires)}">
      </div>
      <div class="adm-form__act">
        <button type="button" class="btn btn--sm" data-adm="confirm-approve" data-id="${esc(a.id)}" ${adm.busy ? 'disabled' : ''}>${adm.busy ? '처리 중…' : '승인 확정'}</button>
        <button type="button" class="btn btn--line btn--sm" data-adm="cancel">취소</button>
      </div>
      <p class="adm-form__note">승인하면 <b>${esc(a.name || '신청자')}</b> 계정의 권한이 선택한 값으로 바뀌고 유효기간이 저장됩니다.${isOfficerType(a.type) ? ` 희망 유형이 <b>${esc(a.type)}</b>이므로 운영진 권한을 기본으로 선택했습니다.` : ''}</p>
    </div>`;
  }
  function admMembersHTML() {
    if (adm.loading) return '<p class="adm-empty">회원 목록을 불러오는 중입니다…</p>';
    const q = adm.q.trim().toLowerCase();
    const rows = adm.profiles.filter(p => !q || `${p.name || ''} ${p.email || ''}`.toLowerCase().includes(q));
    if (!rows.length) return `<p class="adm-empty">${q ? '검색 결과가 없습니다.' : '아직 등록된 회원이 없습니다.'}</p>`;
    return `<div class="adm-tablewrap">
      <table class="adm-table adm-table--members">
        <caption class="visually-hidden">회원 권한 목록</caption>
        <thead><tr><th scope="col">회원</th><th scope="col">현재 권한</th><th scope="col">가입일</th><th scope="col">권한 변경</th></tr></thead>
        <tbody>${rows.map(admMemberRow).join('')}</tbody>
      </table>
    </div>`;
  }

  function admMemberRow(p) {
    const self = Boolean(session && p.id === session.user.id);
    const role = p.role || 'pending';
    const sure = adm.confirm && adm.confirm.kind === 'role' && adm.confirm.id === p.id;
    const value = sure ? adm.confirm.value : role;
    return `<tr data-member-row="${esc(p.id)}">
      <td class="c-name" data-k="회원"><b>${esc(p.name || '이름 없음')}${self ? '<span class="adm-self">본인</span>' : ''}</b><span class="sub">${esc(p.email || '—')}</span></td>
      <td data-k="현재 권한"><span class="adm-badge is-${esc(role)}">${esc(ROLE_LABEL[role] || role)}</span></td>
      <td data-k="가입일" class="mono">${esc(d10(p.created_at))}</td>
      <td class="act" data-k="권한 변경">
        <select class="adm-select" data-adm-role-for="${esc(p.id)}" aria-label="${esc(p.name || p.email || '회원')} 권한" ${self ? 'disabled' : ''}>
          ${ALL_ROLES.map(r => `<option value="${r.id}" ${value === r.id ? 'selected' : ''}>${r.label}</option>`).join('')}
        </select>
        ${self
          ? '<span class="adm-self-note">본인 계정은 변경할 수 없습니다</span>'
          : sure
            ? `<button type="button" class="btn btn--xs btn--danger" data-adm="confirm-role" data-id="${esc(p.id)}">${esc(ROLE_LABEL[adm.confirm.value] || '')}로 변경</button><button type="button" class="btn btn--line btn--xs" data-adm="cancel">취소</button>`
            : `<button type="button" class="btn btn--line btn--xs" data-adm="save-role" data-id="${esc(p.id)}">저장</button>`}
      </td>
    </tr>`;
  }

  /* ── 관리자: 협회 일정 ───────────────────────────────────────────── */
  const evDateText = e => {
    if (e.date_label) return e.date_label;
    const base = String(e.event_date || '').replace(/-/g, '.');
    const end = e.end_date ? String(e.end_date).replace(/-/g, '.') : '';
    return end && end !== base ? `${base} – ${end}` : base;
  };

  function admEvFormHTML() {
    const d = adm.evDraft || {};
    return `<form class="adm-evform" data-ev-form autocomplete="off">
      <div class="field is-wide">
        <label for="ev-title">제목 *</label>
        <input id="ev-title" name="title" value="${esc(d.title || '')}" placeholder="예: 2027 뷰티트렌드 세미나" required>
      </div>
      <div class="field">
        <label for="ev-start">시작일 *</label>
        <input id="ev-start" name="event_date" type="date" value="${esc(d.event_date || '')}" required>
      </div>
      <div class="field">
        <label for="ev-end">종료일</label>
        <input id="ev-end" name="end_date" type="date" value="${esc(d.end_date || '')}">
      </div>
      <div class="field">
        <label for="ev-label">표시 날짜 문구</label>
        <input id="ev-label" name="date_label" value="${esc(d.date_label || '')}" placeholder="예: 2027.01 예정">
      </div>
      <div class="field">
        <label for="ev-time">시간</label>
        <input id="ev-time" name="time_text" value="${esc(d.time_text || '')}" placeholder="예: 13:00">
      </div>
      <div class="field">
        <label for="ev-cat">분류</label>
        <select id="ev-cat" name="category">${EV_CATS.map(c => `<option value="${c}" ${(d.category || '세미나') === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
      </div>
      <div class="field is-wide">
        <label for="ev-place">장소</label>
        <input id="ev-place" name="location" value="${esc(d.location || '')}" placeholder="예: 광주 아이와즈 3층">
      </div>
      <div class="field is-wide">
        <label for="ev-link">신청 · 안내 링크</label>
        <input id="ev-link" name="link_url" type="url" value="${esc(d.link_url || '')}" placeholder="https://...">
      </div>
      <div class="field is-full">
        <label for="ev-desc">설명</label>
        <textarea id="ev-desc" name="description" placeholder="회원에게 보여 줄 한두 줄 안내">${esc(d.description || '')}</textarea>
      </div>
      <label class="adm-evform__check"><input type="checkbox" name="is_public" ${d.is_public === false ? '' : 'checked'}> 홈페이지에 공개 (해제하면 관리자만 볼 수 있습니다)</label>
      <div class="adm-evform__act">
        <button type="button" class="btn btn--sm" data-adm="event-save" ${adm.busy ? 'disabled' : ''}>${adm.busy ? '저장 중…' : '일정 추가'}</button>
      </div>
      <p class="adm-evform__note">저장하면 <b>#schedule</b> 과 첫 화면의 다가오는 일정에 바로 반영됩니다. 날짜 없이 ‘1월 예정’ 처럼 안내하려면 표시 날짜 문구를 채우세요.</p>
    </form>`;
  }

  function admEventsHTML() {
    if (adm.loading) return '<p class="adm-empty">일정을 불러오는 중입니다…</p>';
    if (!adm.events.length) return '<p class="adm-empty">등록된 일정이 없습니다. 위에서 첫 일정을 추가해 주세요.</p>';
    return `<div class="adm-tablewrap">
      <table class="adm-table">
        <caption class="visually-hidden">협회 일정 목록</caption>
        <thead><tr><th scope="col">일정</th><th scope="col">분류</th><th scope="col">시간·장소</th><th scope="col">공개</th><th scope="col">처리</th></tr></thead>
        <tbody>${adm.events.map(admEventRow).join('')}</tbody>
      </table>
    </div>`;
  }

  function admEventRow(e) {
    const sure = adm.evConfirm === e.id;
    const meta = [e.time_text, e.location].filter(Boolean).join(' · ');
    return `<tr data-ev-row="${esc(e.id)}">
      <td class="c-name" data-k="일정"><b>${esc(e.title || '—')}</b><span class="sub">${esc(evDateText(e))}</span></td>
      <td data-k="분류">${esc(e.category || '기타')}</td>
      <td data-k="시간·장소">${esc(meta || '—')}</td>
      <td data-k="공개"><span class="adm-badge is-${e.is_public ? 'ok' : 'off'}">${e.is_public ? '공개' : '비공개'}</span></td>
      <td class="act" data-k="처리">
        ${sure
          ? `<button type="button" class="btn btn--xs btn--danger" data-adm="event-del-confirm" data-id="${esc(e.id)}">삭제 확정</button><button type="button" class="btn btn--line btn--xs" data-adm="event-cancel">취소</button>`
          : `<button type="button" class="btn btn--line btn--xs" data-adm="event-del" data-id="${esc(e.id)}">삭제</button>`}
      </td>
    </tr>`;
  }

  async function saveEvent(btn) {
    const form = btn.closest('[data-ev-form]') || $('[data-ev-form]');
    if (!form) return;
    const f = new FormData(form);
    const val = k => String(f.get(k) || '').trim();
    const title = val('title');
    const eventDate = val('event_date');
    if (!title) return showAdminError('일정 제목을 입력해 주세요.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return showAdminError('시작일을 날짜로 입력해 주세요.');
    const endDate = val('end_date');
    if (endDate && endDate < eventDate) return showAdminError('종료일은 시작일 이후로 입력해 주세요.');
    const body = {
      title,
      event_date: eventDate,
      end_date: endDate || null,
      date_label: val('date_label') || null,
      time_text: val('time_text') || null,
      location: val('location') || null,
      category: val('category') || '기타',
      description: val('description') || null,
      link_url: val('link_url') || null,
      is_public: f.get('is_public') === 'on'
    };
    return runAdmin(async () => {
      await api('/rest/v1/events', {
        method: 'POST', token: session.access_token, prefer: 'return=minimal', body
      });
      await writeAudit('event.create', `${title} · ${eventDate}`);
      adm.evDraft = {};
      adm.evConfirm = null;
    }, `‘${title}’ 일정을 추가했습니다.`);
  }

  async function deleteEvent(id) {
    const ev = adm.events.find(e => e.id === id);
    if (!ev) return;
    await api(`/rest/v1/events?id=eq.${id}`, {
      method: 'DELETE', token: session.access_token, prefer: 'return=minimal'
    });
    await writeAudit('event.delete', `${ev.title || '일정'} · ${ev.event_date || ''}`.trim());
    adm.evConfirm = null;
  }

  function admAuditHTML() {
    if (adm.loading) return '<p class="adm-empty">기록을 불러오는 중입니다…</p>';
    if (!adm.audit.length) return '<p class="adm-empty">아직 변경 기록이 없습니다.</p>';
    const pm = profileMap();
    return `<ul class="adm-audit">${adm.audit.map(x => `<li>
      <span class="adm-audit__time mono">${esc(dtime(x.created_at))}</span>
      <span class="adm-audit__act">${esc(AUDIT_LABEL[x.action] || x.action || '변경')}</span>
      <span class="adm-audit__target">${esc(x.target || '')}</span>
      <span class="adm-audit__who">${esc(pm.get(x.actor)?.name || '관리자')}</span>
    </li>`).join('')}</ul>`;
  }

  /* 이벤트는 #adminRoot 에 한 번만 위임 등록한다 */
  function bindAdmin(root) {
    if (root.dataset.bound) return;
    root.dataset.bound = '1';
    root.addEventListener('click', admClick);
    root.addEventListener('submit', e => {
      if (e.target.matches('[data-ev-form]')) e.preventDefault();
    });
    root.addEventListener('input', e => {
      if (e.target.matches('[data-adm-search]')) {
        adm.q = e.target.value;
        const box = $('#admMembers');
        if (box) box.innerHTML = admMembersHTML();
      }
      if (e.target.closest('[data-ev-form]') && e.target.name) {
        adm.evDraft[e.target.name] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      }
    });
  }

  function refreshAdminParts() {
    const apps = $('#admApps');
    if (apps) apps.innerHTML = admAppsHTML();
    const members = $('#admMembers');
    if (members) members.innerHTML = admMembersHTML();
    const tabs = $('.adm-tabs');
    if (tabs) tabs.innerHTML = admTabsHTML();
    const events = $('#admEvents');
    if (events) events.innerHTML = admEventsHTML();
  }

  function admClick(e) {
    const btn = e.target.closest('[data-adm]');
    if (!btn || btn.disabled) return;
    const id = btn.dataset.id;
    const act = btn.dataset.adm;

    if (act === 'refresh') { adm.loaded = false; adm.notice = ''; return loadAdmin(); }
    if (act === 'tab') {
      adm.tab = btn.dataset.tab;
      adm.form = null; adm.confirm = null;
      return refreshAdminParts();
    }
    if (act === 'cancel') { adm.form = null; adm.confirm = null; return refreshAdminParts(); }
    if (act === 'approve') {
      const app = adm.apps.find(a => a.id === id);
      if (!app) return;
      adm.form = { id, role: isOfficerType(app.type) ? 'officer' : 'member', expires: app.expires ? String(app.expires).slice(0, 10) : defaultExpires() };
      adm.confirm = null;
      return refreshAdminParts();
    }
    if (act === 'confirm-approve') {
      const app = adm.apps.find(a => a.id === id);
      if (!app) return;
      const row = btn.closest('[data-app-row]');
      const role = row?.querySelector('[data-f-role]')?.value || 'member';
      const expires = row?.querySelector('[data-f-expires]')?.value || defaultExpires();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expires)) return showAdminError('유효기간을 날짜로 입력해 주세요.');
      return runAdmin(() => approveApp(app, role, expires), `${app.name || '신청자'} 님을 ${ROLE_LABEL[role] || role}(으)로 승인했습니다.`);
    }
    if (act === 'reject') {
      adm.confirm = { kind: 'reject', id };
      adm.form = null;
      return refreshAdminParts();
    }
    if (act === 'confirm-reject') {
      const app = adm.apps.find(a => a.id === id);
      if (!app) return;
      return runAdmin(() => rejectApp(app), `${app.name || '신청자'} 님의 신청을 반려했습니다.`);
    }
    if (act === 'save-role') {
      const target = adm.profiles.find(p => p.id === id);
      if (!target) return;
      const value = $(`[data-adm-role-for="${id}"]`)?.value;
      if (!value) return;
      if (value === target.role) { adm.notice = `${target.name || '회원'} 님의 권한은 이미 ${ROLE_LABEL[value] || value}입니다.`; adm.error = ''; return paintAdmin(); }
      if (target.id === session?.user.id) return showAdminError('본인 계정의 권한은 변경할 수 없습니다.');
      if (target.role === 'admin' && value !== 'admin' && adm.profiles.filter(p => p.role === 'admin').length <= 1) {
        return showAdminError('최고 관리자는 최소 한 명 이상 남아 있어야 합니다.');
      }
      if (target.role === 'admin' || value === 'admin') {
        adm.confirm = { kind: 'role', id, value };
        return refreshAdminParts();
      }
      return runAdmin(() => setRole(target, value), `${target.name || '회원'} 님의 권한을 ${ROLE_LABEL[value] || value}(으)로 변경했습니다.`);
    }
    if (act === 'confirm-role') {
      const target = adm.profiles.find(p => p.id === id);
      if (!target || !adm.confirm) return;
      const value = adm.confirm.value;
      return runAdmin(() => setRole(target, value), `${target.name || '회원'} 님의 권한을 ${ROLE_LABEL[value] || value}(으)로 변경했습니다.`);
    }
    if (act === 'event-save') return saveEvent(btn);
    if (act === 'event-del') {
      adm.evConfirm = id;
      return refreshAdminParts();
    }
    if (act === 'event-cancel') {
      adm.evConfirm = null;
      return refreshAdminParts();
    }
    if (act === 'event-del-confirm') {
      const ev = adm.events.find(e => e.id === id);
      if (!ev) return;
      return runAdmin(() => deleteEvent(id), `‘${ev.title || '일정'}’ 일정을 삭제했습니다.`);
    }
  }

  function showAdminError(text) {
    adm.error = text; adm.notice = '';
    paintAdmin();
  }

  async function runAdmin(work, okText) {
    if (adm.busy) return;
    adm.busy = true; adm.error = ''; adm.notice = '';
    paintAdmin();
    try {
      await work();
      adm.notice = okText;
      adm.form = null; adm.confirm = null;
      adm.loaded = false;
      adm.busy = false;
      adm.loading = false;
      await loadAdmin();
    } catch (err) {
      adm.error = err.message || '처리하지 못했습니다.';
    } finally {
      adm.busy = false;
      paintAdmin();
    }
  }

  async function writeAudit(action, target) {
    await api('/rest/v1/audit_log', {
      method: 'POST', token: session.access_token, prefer: 'return=minimal',
      body: { actor: session.user.id, action, target }
    });
  }

  async function approveApp(app, role, expires) {
    const token = session.access_token;
    await api(`/rest/v1/memberships?id=eq.${app.id}`, {
      method: 'PATCH', token, prefer: 'return=minimal',
      body: { status: 'approved', expires }
    });
    await api(`/rest/v1/profiles?id=eq.${app.user_id}`, {
      method: 'PATCH', token, prefer: 'return=minimal',
      body: { role }
    });
    await writeAudit('membership.approve', `${app.name || '신청'} · ${ROLE_LABEL[role] || role} · ${expires}`);
  }

  async function rejectApp(app) {
    const token = session.access_token;
    await api(`/rest/v1/memberships?id=eq.${app.id}`, {
      method: 'PATCH', token, prefer: 'return=minimal',
      body: { status: 'rejected' }
    });
    await writeAudit('membership.reject', `${app.name || '신청'} · ${app.organization || '소속 미기재'}`);
  }

  async function setRole(target, role) {
    const token = session.access_token;
    await api(`/rest/v1/profiles?id=eq.${target.id}`, {
      method: 'PATCH', token, prefer: 'return=minimal',
      body: { role }
    });
    await writeAudit('profile.role', `${target.name || target.email || '회원'} · ${ROLE_LABEL[target.role] || target.role} → ${ROLE_LABEL[role] || role}`);
  }

  /* ── 비공개 자료(운영진 문서) 내려받기 ─────────────────────────────── */
  /* 파일은 저장소에 두지 않고 Supabase Storage 비공개 버킷에 보관한다.
     운영진·관리자 권한(RLS)이 있는 계정만 서명 URL 을 발급받아 내려받는다. */
  async function docUrl(doc, opts = {}) {
    if (!doc) return null;
    if (!doc.storagePath) return doc.file || null;
    if (!configured) throw new Error('미리보기 모드에서는 내려받을 수 없습니다.');
    if (!session?.access_token) throw new Error('로그인이 필요합니다.');
    if (!['officer', 'admin'].includes(profile?.role) && String(doc.audience || '') === 'officer') {
      throw new Error('운영진 승인 후 내려받을 수 있습니다.');
    }
    const bucket = doc.storageBucket || 'gkeb-files';
    const objectPath = String(doc.storagePath).split('/').map(encodeURIComponent).join('/');
    const sign = async () => {
      const res = await fetch(`${base()}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${objectPath}`, {
        method: 'POST',
        headers: { apikey: sb.anonKey, Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresIn: 300 })
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      return { res, data };
    };
    let { res, data } = await sign();
    if (res.status === 401 && await refreshSession()) ({ res, data } = await sign());
    if (!res.ok || !data?.signedURL) {
      throw new Error(data?.message || data?.error || '자료 주소를 발급받지 못했습니다.');
    }
    const name = doc.downloadName || String(doc.storagePath).split('/').pop();
    const suffix = opts.download === false ? '' : `&download=${encodeURIComponent(name)}`;
    return `${base()}/storage/v1${data.signedURL}${suffix}`;
  }

  /* ── 운영진 전용 영상 자료 ───────────────────────────────────────────── */
  /* 영상 주소(유튜브 ID)는 저장소에 두지 않고 Supabase office_videos 표에만 있다.
     표의 RLS 가 officer·admin 에게만 행을 내려주므로, 권한이 없는 계정은
     영상 주소 자체를 받지 못한다. */
  async function officeVideos() {
    if (!configured || !session?.access_token) return [];
    if (!['officer', 'admin'].includes(profile?.role)) return [];
    const query = '/rest/v1/office_videos?select=id,title,description,provider,video_id,duration,sort&order=sort.asc';
    const read = async () => {
      const res = await fetch(base() + query, {
        cache: 'no-store',
        headers: { apikey: sb.anonKey, Authorization: `Bearer ${session.access_token}` }
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      return { res, data };
    };
    let { res, data } = await read();
    if (res.status === 401 && await refreshSession()) ({ res, data } = await read());
    if (!res.ok) return [];
    return Array.isArray(data) ? data : [];
  }

  /* ── 공개 API ──────────────────────────────────────────────────────── */
  window.GKEB_AUTH = {
    render,
    renderAdmin,
    currentUser,
    signOut,
    docUrl,
    officeVideos,
    isConfigured: configured
  };

  async function boot() {
    if (configured) await applyRedirect();
    if (configured && session) await loadProfile();
    render();
    if (String(location.hash || '').replace('#', '').startsWith('admin')) renderAdmin();
  }

  window.addEventListener('hashchange', () => {
    if (String(location.hash || '').replace('#', '').startsWith('admin')) renderAdmin();
  });

  document.addEventListener('DOMContentLoaded', boot);
  if (document.readyState !== 'loading') boot();
})();
