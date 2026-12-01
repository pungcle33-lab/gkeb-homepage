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
    if (!res.ok) throw new Error(data?.msg || data?.error_description || data?.message || '요청을 처리하지 못했습니다.');
    return data;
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
    render();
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
    try {
      const rows = await api(`/rest/v1/profiles?id=eq.${session.user.id}&select=*`, { token: session.access_token });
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
      profile = { ...(profile || {}), ...data, status: 'pending', role: 'pending' };
    } else if (demo) {
      demo = { ...demo, ...data, status: 'pending', role: 'pending' };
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
            <select id="ap-type" name="type">${(cfg.auth?.memberTypes || ['정회원', '지부', '지회', '지사']).map(t => `<option ${profile?.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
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

  /* ── 공개 API ──────────────────────────────────────────────────────── */
  window.GKEB_AUTH = {
    render,
    currentUser,
    signOut,
    isConfigured: configured
  };

  async function boot() {
    if (configured) await applyRedirect();
    if (configured && session) await loadProfile();
    render();
  }

  document.addEventListener('DOMContentLoaded', boot);
  if (document.readyState !== 'loading') boot();
})();
