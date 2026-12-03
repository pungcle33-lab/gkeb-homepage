/* ==========================================================================
   GKEB 홈페이지 — 공통 UI (라우팅 · 운영진 · 교육과정 · FAQ)
   ========================================================================== */
(() => {
  'use strict';
  const $  = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cfg = window.GKEB_CONFIG || {};

  const state = {
    assets: null,
    people: [],
    courses: [],
    events: [],
    personGroup: '',
    personQuery: '',
    courseCat: '',
    courseQuery: '',
    pendingCourseCat: null,
    eventTab: 'upcoming',
    eventCat: '',
    eventMonth: ''
  };

  /* ── 라우팅 ─────────────────────────────────────────────────────────── */
  const NAV_IDS = ['home', 'about', 'education', 'people', 'schedule', 'join', 'faq', 'office', 'member', 'account', 'admin'];
  const ALIAS = { resources: 'office', library: 'member' };

  function currentRoute() {
    const raw = (location.hash || '#home').slice(1);
    const id = ALIAS[raw] || raw;
    return NAV_IDS.includes(id) ? id : 'home';
  }

  function setHeader() {
    const hdr = $('#hdr');
    const route = currentRoute();
    const overHero = route === 'home' && window.scrollY < ($('.hero')?.offsetHeight || 0) - 90;
    hdr.classList.toggle('is-solid', !overHero);
    $$('.hdr__nav a').forEach(a => a.classList.toggle('active', a.dataset.nav === route));
    $$('.tabbar a').forEach(a => a.classList.toggle('current', a.dataset.nav === route));
    const label = $('#loginLabel');
    if (label) label.textContent = window.GKEB_AUTH?.currentUser() ? '내 정보' : '로그인';
  }

  function route() {
    const id = currentRoute();
    $$('.page').forEach(p => p.classList.toggle('active', p.id === id));
    closeMenu();
    setHeader();
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    if (id === 'account') window.GKEB_AUTH?.render();
    if (id === 'admin') window.GKEB_AUTH?.renderAdmin?.();
    if (id === 'schedule') renderSchedule();
    if (state.pendingCourseCat !== null && id === 'education') {
      state.courseCat = state.pendingCourseCat;
      state.pendingCourseCat = null;
      renderCourses();
      renderCourseChips();
    }
  }

  window.addEventListener('hashchange', route);
  window.addEventListener('scroll', setHeader, { passive: true });
  window.addEventListener('resize', setHeader);
  /* 로그인·로그아웃·승인 권한 변경 시 자료실 접근 권한을 다시 그린다 */
  window.addEventListener('gkeb:authchange', () => { renderDocGrids(); renderVideos(true); });
  window.addEventListener('gkeb:data', () => renderDocGrids());

  /* ── 모바일 메뉴 ────────────────────────────────────────────────────── */
  const mnav = $('#mnav'), burger = $('#burger');
  function openMenu() {
    mnav.classList.add('open');
    mnav.setAttribute('aria-hidden', 'false');
    burger.setAttribute('aria-expanded', 'true');
    document.body.classList.add('no-scroll','menu-open');
  }
  function closeMenu() {
    if (!mnav?.classList.contains('open')) return;
    mnav.classList.remove('open');
    mnav.setAttribute('aria-hidden', 'true');
    burger.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('no-scroll','menu-open');
  }
  burger?.addEventListener('click', () => mnav.classList.contains('open') ? closeMenu() : openMenu());
  $$('#mnav a').forEach(a => a.addEventListener('click', closeMenu));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });

  /* ── 모달 ───────────────────────────────────────────────────────────── */
  const modal = $('#modal');
  function openModal(html, wide = false) {
    modal.classList.toggle('modal--asset', wide);
    $('#modalBody').innerHTML = html;
    if (typeof modal.showModal === 'function') modal.showModal(); else modal.setAttribute('open', '');
    modal.querySelector('.modal__box').scrollTop = 0;
  }
  function closeModal() {
    if (typeof modal.close === 'function') modal.close(); else modal.removeAttribute('open');
  }
  /* 닫힌 모달에 남은 삽입 영상(iframe)은 소리를 계속 내므로 비운다 */
  modal?.addEventListener('close', () => {
    const body = $('#modalBody');
    if (body && body.querySelector('iframe')) body.innerHTML = '';
  });
  $('#modalClose')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', e => { if (e.target === modal) closeModal(); });

  /* ── 일정 포스터 라이트박스 ─────────────────────────────────────────── */
  let lb = null;
  let lbItems = [];
  let lbIndex = 0;

  function eventImageList(e) {
    let raw = e?.images;
    if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = null; } }
    const list = Array.isArray(raw) ? raw : [];
    const items = list
      .map((it, i) => {
        if (!it) return null;
        if (typeof it === 'string') return { src: it, thumb: it, alt: '' };
        const src = it.src || it.url || '';
        if (!src) return null;
        return { src, thumb: it.thumb || src, alt: it.alt || it.caption || '' };
      })
      .filter(Boolean);
    if (!items.length && e?.image_url) items.push({ src: e.image_url, thumb: e.image_url, alt: e.title || '' });
    return items;
  }

  function lbRender() {
    if (!lb || !lbItems.length) return;
    const it = lbItems[lbIndex];
    lb.querySelector('.evlight__img').src = it.src;
    lb.querySelector('.evlight__img').alt = it.alt || '';
    lb.querySelector('.evlight__count').textContent = `${lbIndex + 1} / ${lbItems.length}`;
    lb.querySelector('.evlight__cap').textContent = it.alt || '';
    lb.querySelector('.evlight__cap').hidden = !it.alt;
    lb.querySelectorAll('.evlight__nav').forEach(b => { b.disabled = lbItems.length < 2; });
    lb.querySelectorAll('.evlight__thumb').forEach((b, i) => b.classList.toggle('is-on', i === lbIndex));
  }

  function lbGo(step) {
    if (lbItems.length < 2) return;
    lbIndex = (lbIndex + step + lbItems.length) % lbItems.length;
    lbRender();
  }

  function lbClose() {
    if (!lb) return;
    lb.hidden = true;
    document.body.classList.remove('no-scroll');
  }

  function openEventGallery(e, index = 0) {
    lbItems = eventImageList(e);
    if (!lbItems.length) return;
    if (!lb) {
      lb = document.createElement('div');
      lb.className = 'evlight';
      lb.hidden = true;
      lb.setAttribute('role', 'dialog');
      lb.setAttribute('aria-modal', 'true');
      lb.setAttribute('aria-label', '일정 포스터 크게 보기');
      lb.innerHTML = `
        <button type="button" class="evlight__x" aria-label="닫기">✕</button>
        <div class="evlight__stage"><img class="evlight__img" alt=""></div>
        <div class="evlight__bar">
          <button type="button" class="evlight__nav evlight__nav--prev" aria-label="이전 포스터">‹</button>
          <span class="evlight__count"></span>
          <button type="button" class="evlight__nav evlight__nav--next" aria-label="다음 포스터">›</button>
        </div>
        <p class="evlight__cap"></p>
        <div class="evlight__thumbs"></div>`;
      document.body.appendChild(lb);
      lb.querySelector('.evlight__x').addEventListener('click', lbClose);
      lb.querySelector('.evlight__stage').addEventListener('click', ev => { if (ev.target === lb.querySelector('.evlight__stage')) lbClose(); });
      lb.querySelector('.evlight__nav--prev').addEventListener('click', () => lbGo(-1));
      lb.querySelector('.evlight__nav--next').addEventListener('click', () => lbGo(1));
      document.addEventListener('keydown', ev => {
        if (!lb || lb.hidden) return;
        if (ev.key === 'Escape') lbClose();
        else if (ev.key === 'ArrowLeft') lbGo(-1);
        else if (ev.key === 'ArrowRight') lbGo(1);
      });
    }
    lb.querySelector('.evlight__thumbs').innerHTML = lbItems.map((it, i) =>
      `<button type="button" class="evlight__thumb" data-lb-i="${i}" aria-label="${esc(it.alt || (i + 1) + '번째 포스터')}"><img src="${esc(it.thumb)}" alt="" loading="lazy"></button>`).join('');
    lb.querySelectorAll('.evlight__thumb').forEach(b => b.addEventListener('click', () => {
      lbIndex = Number(b.dataset.lbI) || 0;
      lbRender();
    }));
    lbIndex = Math.max(0, Math.min(index, lbItems.length - 1));
    lb.hidden = false;
    document.body.classList.add('no-scroll');
    lbRender();
  }
  window.GKEB_EVENT_GALLERY = openEventGallery;

  /* ── 데이터 ─────────────────────────────────────────────────────────── */
  const loadJSON = async url => {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(url + ' ' + res.status);
    return res.json();
  };

  const groupOrder = ['경영', '교육', 'PMU', '속눈썹', '피부', '네일', '기타 기술', '지부·지회'];

  const profileSrc = p => p.photo ? `profiles/${encodeURIComponent(p.photo)}?v=20261202q` : '';

  /* 인스타그램 아이디: 문자열("@a, @b")·배열·프로필 URL 어느 쪽이 와도 아이디만 뽑아 쓴다. */
  function igHandles(p) {
    const raw = p.instagram;
    const parts = Array.isArray(raw) ? raw : (raw ? String(raw).split(/[\s,;]+/) : []);
    const out = [];
    parts.forEach(part => {
      let s = String(part).trim();
      if (!s) return;
      const m = s.match(/instagram\.com\/([^\/\s?#]+)/i);
      if (m) s = m[1];
      s = s.replace(/^@+/, '').replace(/\/+$/, '').trim();
      if (/^[A-Za-z0-9._]{1,30}$/.test(s) && !out.includes(s)) out.push(s);
    });
    return out;
  }
  const igUrl = h => `https://www.instagram.com/${encodeURIComponent(h)}/`;

  function peopleChipsHTML() {
    const groups = groupOrder.filter(g => state.people.some(p => p.group === g));
    const chip = (label, value, n) =>
      `<button class="chip ${state.personGroup === value ? 'is-on' : ''}" data-group="${esc(value)}">${esc(label)}<span class="n">${n}</span></button>`;
    return chip('전체', '', state.people.length)
      + groups.map(g => chip(g, g, state.people.filter(p => p.group === g).length)).join('');
  }

  function renderPersonChips() {
    const box = $('#personChips');
    if (!box) return;
    box.innerHTML = peopleChipsHTML();
    $$('.chip', box).forEach(b => b.addEventListener('click', () => {
      state.personGroup = b.dataset.group;
      renderPersonChips();
      renderPeople();
    }));
  }

  function renderPeople() {
    const grid = $('#peopleGrid');
    if (!grid) return;
    const q = state.personQuery.trim();
    const rows = state.people.filter(p =>
      (!state.personGroup || p.group === state.personGroup) &&
      (!q || (p.name + ' ' + p.role + ' ' + p.group).includes(q)));

    grid.innerHTML = rows.map(p => {
      const src = profileSrc(p);
      const inner = src
        ? `<img src="${esc(src)}" alt="${esc(p.name)} 프로필" loading="lazy">`
        : `<span class="person__noimg"><span class="person__initials">${esc(p.name[0])}</span></span>`;
      const igs = igHandles(p);
      const igLine = igs.length
        ? `<span class="person__ig">@${esc(igs[0])}${igs.length > 1 ? ` +${igs.length - 1}` : ''}</span>`
        : '';
      return `<button class="person" data-person="${esc(p.name)}" aria-label="${esc(p.name)} ${esc(p.role)} 상세 보기">
        <span class="person__ph">${inner}<span class="person__plus">+</span>
          <span class="person__meta"><span class="person__role">${esc(p.role)}</span><span class="person__name">${esc(p.name)}</span>${igLine}</span>
        </span>
      </button>`;
    }).join('');

    $('#peopleEmpty').hidden = rows.length > 0;
    $('#personCount').textContent = rows.length;
    $('#personFilterLabel').textContent = state.personGroup ? `· ${state.personGroup}` : '';

    $$('[data-person]', grid).forEach(b => b.addEventListener('click', () => openPerson(b.dataset.person)));
  }

  function openPerson(name) {
    const p = state.people.find(x => x.name === name);
    if (!p) return;
    const src = profileSrc(p);
    const igs = igHandles(p);
    const igBlock = igs.length
      ? `<p class="sec-label">Instagram</p>
         <p class="ig-links">${igs.map(h => `<a class="ig-link" href="${esc(igUrl(h))}" target="_blank" rel="noopener">@${esc(h)} ↗</a>`).join('')}</p>`
      : '';
    const courses = state.courses.filter(c => c.instructor?.startsWith(name));
    const list = courses.length
      ? `<ul class="courses">${courses.slice(0, 8).map(c => `<li>${esc(c.title)}</li>`).join('')}</ul>
         ${courses.length > 8 ? `<p class="sec-label" style="margin-top:-10px">외 ${courses.length - 8}개 과정</p>` : ''}`
      : `<p style="font-size:13px;color:var(--muted);margin-bottom:20px">연결된 교육 자료를 준비 중입니다.</p>`;

    openModal(`<div class="modal-person">
      ${src ? `<img src="${esc(src)}" alt="${esc(p.name)} 프로필">` : `<div class="noimg">${esc(p.name[0])}</div>`}
      <div>
        <p class="role">${esc(p.role)}</p>
        <h3>${esc(p.name)}</h3>
        <div class="tags"><span>${esc(p.group)}</span><span>GKEB 운영진</span></div>
        ${igBlock}
        <p class="sec-label">담당 교육 ${courses.length ? `· ${courses.length}개` : ''}</p>
        ${list}
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <a class="btn btn--ink btn--sm" href="mailto:${esc(cfg.contact?.email || '')}?subject=${encodeURIComponent('[GKEB] ' + p.name + ' ' + p.role + ' 문의')}">메일 문의 <span class="arw">→</span></a>
          <a class="btn btn--line btn--sm" href="#education" data-close-modal>교육과정 보기</a>
        </div>
      </div>
    </div>`);
    document.querySelectorAll('[data-close-modal]').forEach(a => a.addEventListener('click', closeModal));
  }

  /* ── 교육과정 ───────────────────────────────────────────────────────── */
  const cats = () => [...new Set(state.courses.map(c => c.category))];

  function renderCourseChips() {
    const box = $('#courseChips');
    if (!box) return;
    const chip = (label, value, n) =>
      `<button class="chip ${state.courseCat === value ? 'is-on' : ''}" data-cat="${esc(value)}">${esc(label)}<span class="n">${n}</span></button>`;
    box.innerHTML = chip('전체', '', state.courses.length)
      + cats().map(c => chip(c, c, state.courses.filter(x => x.category === c).length)).join('');
    $$('.chip', box).forEach(b => b.addEventListener('click', () => {
      state.courseCat = b.dataset.cat;
      renderCourseChips();
      renderCourses();
    }));
  }

  function renderCourses() {
    const grid = $('#courseGrid');
    if (!grid) return;
    const q = state.courseQuery.trim().toLowerCase();
    const rows = state.courses.filter(c =>
      (!state.courseCat || c.category === state.courseCat) &&
      (!q || c.title.toLowerCase().includes(q) || c.text.toLowerCase().includes(q)));

    grid.innerHTML = rows.map((c, i) => {
      const idx = state.courses.indexOf(c);
      const line = (c.goal || '').replace(/\s+/g, ' ').trim();
      const goal = line.length > 62 ? line.slice(0, 62) + '…' : line;
      return `<button class="course" data-course="${idx}">
        <span class="course__thumb">${c.image ? `<img src="${esc(c.image)}" alt="${esc(c.title)} 교육 사진" loading="lazy">` : '<span class="course__thumb--empty">GKEB</span>'}</span>
        <span class="course__body">
          <span class="course__cat">${esc(c.category)}</span>
          <h3>${esc(c.title)}</h3>
          <span class="course__by">${esc(c.instructor || '')}</span>
          ${goal ? `<span class="course__goal">${esc(goal)}</span>` : ''}
          <span class="course__more">커리큘럼 보기 <span class="arw">↗</span></span>
        </span>
      </button>`;
    }).join('');

    $('#courseEmpty').hidden = rows.length > 0;
    $('#courseCount').textContent = rows.length;
    $('#courseFilterLabel').textContent = state.courseCat ? `· ${state.courseCat}` : '';

    $$('[data-course]', grid).forEach(b => b.addEventListener('click', () => openCourse(Number(b.dataset.course))));
    applyThumbBackdrop(grid);
  }

  /* 썸네일 블러 배경 — 같은 사진을 배경으로 깔아, 사진 비율이 카드와 달라도 잘리지 않고 전체가 보이게 한다.
     (이미지가 실제로 로드된 뒤에만 채우므로 추가 다운로드가 없고 지연 로딩도 유지된다) */
  function applyThumbBackdrop(scope) {
    $$('img', scope).forEach(img => {
      const box = img.closest('.course__thumb, .mc-media');
      if (!box) return;
      const set = () => box.style.setProperty('--thumb-bg', `url("${img.currentSrc || img.src}")`);
      if (img.complete && img.naturalWidth) set();
      else img.addEventListener('load', set, { once: true });
    });
  }

  function openCourse(index) {
    const c = state.courses[index];
    if (!c) return;
    const block = (label, value, pre) => value
      ? `<section class="mc-block"><h4>${label}</h4>${pre ? `<pre>${esc(value)}</pre>` : `<p>${esc(value)}</p>`}</section>`
      : '';
    openModal(`<div class="modal-course">
      ${c.image ? `<figure class="mc-media"><img src="${esc(c.image)}" alt="${esc(c.title)} 교육 사진"></figure>` : ''}
      <div class="mc-head">
        <p class="cat">${esc(c.category)}</p>
        <h3>${esc(c.title)}</h3>
        <p class="by">${esc(c.instructor || '')}</p>
      </div>
      <div class="mc-body">
        ${block('교육 목표', c.goal)}
        ${block('교육 대상', c.audience)}
        ${block('상세 커리큘럼', c.curriculum, true)}
        ${block('비고 · 준비사항', c.notes)}
        ${!c.goal && !c.curriculum ? `<pre class="mc-raw">${esc(c.text || '')}</pre>` : ''}
      </div>
      <div class="actions">
        <a class="btn" href="${esc(cfg.contact?.phoneHref || 'tel:01076826287')}">교육 문의 <span class="arw">↗</span></a>
        <a class="btn btn--line" href="mailto:${esc(cfg.contact?.email || '')}?subject=${encodeURIComponent('[GKEB] ' + c.title + ' 문의')}">이메일 문의</a>
      </div>
    </div>`);
    applyThumbBackdrop($('#modalBody') || document);
  }

  $('#courseSearch')?.addEventListener('input', e => { state.courseQuery = e.target.value; renderCourses(); });

  /* ── 홈 분야 목록 ───────────────────────────────────────────────────── */
  function renderHomeFields() {
    const box = $('#homeFields');
    if (!box) return;
    const counts = {};
    state.courses.forEach(c => { counts[c.category] = (counts[c.category] || 0) + 1; });
    const list = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    box.innerHTML = list.map(([name, n], i) => `
      <a class="field-row" href="#education" data-field="${esc(name)}">
        <span class="field-row__idx">${String(i + 1).padStart(2, '0')}</span>
        <span class="field-row__name">${esc(name)}</span>
        <span class="field-row__count">${n} courses</span>
        <span class="field-row__arw">↗</span>
      </a>`).join('');
    $$('[data-field]', box).forEach(a => a.addEventListener('click', () => {
      state.pendingCourseCat = a.dataset.field;
    }));
  }

  /* ── 자료실(로고·문서) ──────────────────────────────────────────────── */
  const assetExt = a => a.ext;

  /* 자료 열람 권한: public < member < officer < admin */
  const ROLE_RANK = { guest: 0, pending: 0, member: 1, officer: 2, admin: 3 };
  const currentRole = () => window.GKEB_AUTH?.currentUser?.()?.role || 'guest';
  const rank = role => ROLE_RANK[role] ?? 0;
  function canView(audience) {
    const need = audience || 'public';
    if (need === 'public') return true;
    return rank(currentRole()) >= (ROLE_RANK[need] ?? 99);
  }
  const allDocs = () => [
    ...(state.assets?.memberDocs || []),
    ...(state.assets?.officerDocs || [])
  ];
  const findDoc = id => allDocs().find(d => d.id === id);

  function lockPanel(kind) {
    const office = kind === 'officer';
    return `<div class="locked compact" style="grid-column:1/-1">
        <div class="locked__ico"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="10" width="16" height="10" rx="1.5"/><path d="M8 10V7a4 4 0 018 0v3"/></svg></div>
        <div>
          <h2>${office ? '운영진 승인 후 열람·다운로드할 수 있습니다' : '가입 승인 후 열람·다운로드할 수 있습니다'}</h2>
          <p>${office
            ? '로그인만으로는 열리지 않습니다. 관리자가 운영진 권한을 부여한 계정에서만 자료 목록과 다운로드가 제공됩니다.'
            : '승인된 회원 계정에서만 회원 전용 자료를 내려받을 수 있습니다.'}</p>
        </div>
        <a class="btn" href="#account">${office ? '로그인 · 승인 상태 확인' : '로그인 · 가입 신청'} <span class="arw">→</span></a>
      </div>`;
  }

  function docDownload(d, label = '다운로드') {
    if (d.storagePath) {
      return `<button type="button" class="btn btn--ink btn--sm" data-doc-download="${esc(d.id)}">${label} <span class="arw">↓</span></button>`;
    }
    return `<a class="btn btn--ink btn--sm" href="${esc(d.file)}" download>${label} <span class="arw">↓</span></a>`;
  }

  function docCard(d) {
    return `<article class="asset">
      <a class="asset__thumb" href="${d.storagePath ? '#' : esc(d.file)}" target="_blank" rel="noopener"
         data-preview-doc="${esc(d.id)}" aria-label="${esc(d.title)} 미리보기">
        <img src="${esc(d.thumb)}" alt="${esc(d.title)} 미리보기" loading="lazy">
        <span class="asset__ext">${esc(d.ext)}</span>
      </a>
      <div class="asset__body">
        <h3>${esc(d.title)}</h3>
        <p>${esc(d.note)}</p>
        <div class="asset__foot">
          <span class="asset__meta">${esc(d.ext)} · ${esc(d.sizeText)}</span>
          ${docDownload(d)}
        </div>
      </div>
    </article>`;
  }

  async function downloadDoc(d, btn, mode = 'download') {
    if (!d || !canView(d.audience || 'public')) return;
    if (!d.storagePath) { window.location.href = d.file; return; }
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '준비 중…';
    try {
      const url = await window.GKEB_AUTH?.docUrl(d, { download: mode === 'download' });
      if (!url) throw new Error('자료 주소를 확인하지 못했습니다.');
      if (mode === 'open') window.open(url, '_blank', 'noopener');
      else window.location.href = url;
    } catch (err) {
      alert(err?.message || '자료를 내려받지 못했습니다. 로그인과 권한을 확인해 주세요.');
    } finally {
      btn.disabled = false;
      btn.innerHTML = old;
    }
  }

  function logoCard(l) {
    const bg = l.bg === 'dark' ? 'bg-dark' : 'bg-light';
    return `<article class="logo-card" data-type="${esc(assetExt(l))}">
      <button class="logo-card__preview ${bg}" data-preview-logo="${esc(l.id)}" aria-label="${esc(l.title)} 크게 보기">
        <img src="${esc(l.thumb)}" alt="${esc(l.title)}" loading="lazy">
      </button>
      <div class="logo-card__meta">
        <b>${esc(l.title)}</b>
        <span>${esc(l.ext)} · ${esc(l.note)} · ${esc(l.sizeText)}</span>
      </div>
      <a class="logo-card__dl" href="${esc(l.file)}" download>다운로드 <span class="arw">↓</span></a>
    </article>`;
  }

  function bindPreview(root) {
    $$('[data-preview-doc]', root).forEach(el => el.addEventListener('click', e => {
      e.preventDefault();
      const d = findDoc(el.dataset.previewDoc);
      if (d) openDoc(d);
    }));
    $$('[data-doc-download]', root).forEach(el => el.addEventListener('click', e => {
      e.preventDefault();
      downloadDoc(findDoc(el.dataset.docDownload), el, 'download');
    }));
    $$('[data-doc-open]', root).forEach(el => el.addEventListener('click', e => {
      e.preventDefault();
      downloadDoc(findDoc(el.dataset.docOpen), el, 'open');
    }));
    $$('[data-preview-logo]', root).forEach(el => el.addEventListener('click', () => {
      const l = state.assets.logos.find(x => x.id === el.dataset.previewLogo);
      if (l) openLogo(l);
    }));
  }

  function openDoc(d) {
    if (!d || !canView(d.audience || 'public')) return;
    openModal(`<div class="asset-view">
      <div class="asset-view__stage light"><img src="${esc(d.thumb)}" alt="${esc(d.title)} 첫 페이지"></div>
      <p class="sec-label" style="font-size:10.5px;letter-spacing:.2em;color:var(--muted);text-transform:uppercase">${esc(d.ext)} document</p>
      <h3>${esc(d.title)}</h3>
      <p class="meta">${esc(d.note)} · ${esc(d.ext)} · ${esc(d.sizeText)}</p>
      <div class="actions">
        ${docDownload(d)}
        ${d.ext === 'PDF' ? `<button type="button" class="btn btn--line" data-doc-open="${esc(d.id)}">원본 PDF 열기</button>` : ''}
      </div>
    </div>`, true);
    bindPreview($('#modalBody'));
  }

  function openLogo(l) {
    const stage = l.bg === 'dark' ? 'dark' : 'light';
    openModal(`<div class="asset-view">
      <div class="asset-view__stage ${stage}"><img src="${esc(l.thumb)}" alt="${esc(l.title)} 미리보기"></div>
      <p class="sec-label" style="font-size:10.5px;letter-spacing:.2em;color:var(--muted);text-transform:uppercase">Logo file</p>
      <h3>${esc(l.title)}</h3>
      <p class="meta">${esc(l.ext)} · ${esc(l.note)} · ${esc(l.sizeText)}</p>
      ${l.ext === 'AI' ? '<p class="meta" style="margin-top:10px">AI 원본은 Illustrator에서 열립니다. 위 이미지는 같은 아트워크의 PDF 미리보기입니다.</p>' : ''}
      <div class="actions">
        <a class="btn" href="${esc(l.file)}" download>다운로드 <span class="arw">↓</span></a>
        ${l.ext === 'PDF' ? `<a class="btn btn--line" href="${esc(l.file)}" target="_blank" rel="noopener">원본 PDF 열기</a>` : ''}
        <a class="btn btn--line" href="${esc(state.assets.zip.file)}" download>전체 패키지(ZIP)</a>
      </div>
      <p class="file-path">${esc(l.file)}</p>
    </div>`, true);
  }

  function renderDocGrids() {
    if (!state.assets) return;
    $$('[data-doc-grid]').forEach(grid => {
      const kind = grid.dataset.docGrid;
      const office = kind === 'officer';
      const need = office ? 'officer' : 'member';
      let rows;
      if (office) rows = (state.assets.officerDocs || []);
      else rows = (state.assets.memberDocs || []).filter(d => (d.audience || 'member') === (kind === 'member-only' ? 'member' : 'public'));
      rows = rows.filter(d => canView(d.audience || need));

      if (rows.length) {
        grid.innerHTML = rows.map(docCard).join('');
      } else if (kind === 'member') {
        grid.innerHTML = '<p class="empty">등록된 공용 자료가 없습니다.</p>';
      } else if (!canView(need)) {
        grid.innerHTML = lockPanel(kind);
      } else {
        grid.innerHTML = `<p class="empty">${office ? '등록된 운영진 전용 자료가 없습니다.' : '승인된 회원에게 공개할 자료를 준비 중입니다.'}</p>`;
      }
      bindPreview(grid);
    });

    $$('[data-perm-badge]').forEach(el => {
      const need = el.dataset.permBadge;
      const ok = canView(need);
      el.textContent = ok ? (need === 'officer' ? '운영진 열람 가능' : '회원 열람 가능') : '승인 후 열람';
      el.classList.toggle('open', ok);
      el.classList.toggle('officer', need === 'officer' && ok);
      el.classList.toggle('member', need === 'member' && ok);
    });

    $$('[data-office-locked]').forEach(el => { el.hidden = canView('officer'); });
  }

  /* ── 운영진 전용 영상 ────────────────────────────────────────────────── */
  /* 영상 주소(유튜브 ID)는 저장소·정적 JSON 에 없다. Supabase office_videos 표의
     RLS 가 officer·admin 에게만 행을 내려주므로, 그 밖의 계정에서는 영상 주소가
     내려오지 않고 카드도 그리지 않는다. */
  const videoState = { rows: null, key: '' };

  const videoDur = t => {
    const m = String(t || '').match(/^(\d+):(\d{2})$/);
    return m ? `${Number(m[1])}분 ${Number(m[2])}초` : String(t || '');
  };
  const ytThumb = (v, big) => `https://i.ytimg.com/vi/${encodeURIComponent(v.video_id)}/${big ? 'maxresdefault' : 'hqdefault'}.jpg`;

  function videoCard(v) {
    const dur = videoDur(v.duration);
    return `<article class="video-card">
      <button type="button" class="video-card__thumb" data-video-play="${esc(v.id)}" aria-label="${esc(v.title)} 영상 재생">
        <img src="${esc(ytThumb(v, true))}" alt="" loading="lazy" data-thumb-fallback="${esc(ytThumb(v, false))}">
        <span class="video-card__play" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8.6 5v14L19 12z"/></svg></span>
        ${dur ? `<span class="video-card__dur">${esc(dur)}</span>` : ''}
      </button>
      <div class="video-card__body">
        <span class="video-card__kind">Officer guide · ${esc(String(v.provider || 'youtube').toUpperCase())}</span>
        <h3>${esc(v.title)}</h3>
        <p>${esc(v.description || '')}</p>
        <div class="video-card__foot">
          <span class="asset__meta">${dur ? esc(dur) : '영상'} · 운영진 전용</span>
          <button type="button" class="btn btn--ink btn--sm" data-video-play="${esc(v.id)}">영상 보기 <span class="arw">▶</span></button>
        </div>
      </div>
    </article>`;
  }

  function openVideo(v) {
    if (!v || !canView(v.audience || 'officer')) return;
    const youtube = String(v.provider || 'youtube') !== 'vimeo';
    const id = encodeURIComponent(v.video_id);
    const src = youtube
      ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`
      : `https://player.vimeo.com/video/${id}?autoplay=1`;
    const watch = youtube ? `https://youtu.be/${id}` : `https://vimeo.com/${id}`;
    const dur = videoDur(v.duration);
    openModal(`<div class="video-view">
      <div class="video-view__stage"><iframe src="${src}" title="${esc(v.title)}"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
      <p class="sec-label" style="font-size:10.5px;letter-spacing:.2em;color:var(--muted);text-transform:uppercase">Officer video</p>
      <h3>${esc(v.title)}</h3>
      <p class="meta">${esc(v.description || '')}${dur ? ` · ${esc(dur)}` : ''}</p>
      <div class="actions">
        <a class="btn btn--line" href="${watch}" target="_blank" rel="noopener">${youtube ? 'YouTube' : 'Vimeo'}에서 열기 <span class="arw">↗</span></a>
      </div>
      <p class="meta" style="margin-top:14px">운영진 전용 영상입니다. 링크를 회원이나 외부에 전달하지 마세요.</p>
    </div>`, true);
  }

  async function renderVideos(force = false) {
    const grid = $('[data-video-grid]');
    if (!grid) return;
    const user = window.GKEB_AUTH?.currentUser?.() || null;
    const key = user ? `${user.role}:${user.email || ''}` : 'guest';

    if (!canView('officer')) {
      videoState.rows = null; videoState.key = '';
      grid.innerHTML = lockPanel('officer');
      return;
    }
    if (force || videoState.rows === null || videoState.key !== key) {
      videoState.key = key;
      grid.innerHTML = '<p class="empty">영상을 불러오는 중입니다…</p>';
      let rows = [];
      try { rows = (await window.GKEB_AUTH?.officeVideos?.()) || []; } catch { rows = []; }
      if (!canView('officer') || videoState.key !== key) return;
      videoState.rows = Array.isArray(rows) ? rows : [];
    }

    const rows = (videoState.rows || []).filter(v => canView(v.audience || 'officer'));
    if (!rows.length) {
      grid.innerHTML = '<p class="empty">등록된 운영진 전용 영상이 없습니다.</p>';
      return;
    }
    grid.innerHTML = rows.map(videoCard).join('');
    $$('[data-video-play]', grid).forEach(el => el.addEventListener('click', e => {
      e.preventDefault();
      openVideo(rows.find(v => String(v.id) === el.dataset.videoPlay));
    }));
    $$('img[data-thumb-fallback]', grid).forEach(img => img.addEventListener('error', () => {
      if (img.dataset.fallbackDone) return;
      img.dataset.fallbackDone = '1';
      img.src = img.dataset.thumbFallback;
    }));
  }

  function renderAssets() {
    renderVideos();
    if (!state.assets) return;
    renderDocGrids();

    $$('[data-logo-grid]').forEach(grid => {
      const section = grid.closest('.lib-section');
      const filterBox = section?.querySelector('[data-logo-filter]');
      const files = state.assets.logos;
      const types = ['전체', 'AI', 'PDF', 'PNG', 'JPG'];
      let current = '전체';

      const paint = () => {
        grid.innerHTML = files
          .filter(l => current === '전체' || assetExt(l) === current)
          .map(logoCard).join('');
        bindPreview(grid);
      };

      if (filterBox) {
        const count = t => t === '전체' ? files.length : files.filter(l => assetExt(l) === t).length;
        filterBox.innerHTML = types
          .filter(t => t === '전체' || count(t) > 0)
          .map(t => `<button class="chip ${t === '전체' ? 'is-on' : ''}" data-logo-type="${t}">${t}<span class="n">${count(t)}</span></button>`)
          .join('');
        $$('.chip', filterBox).forEach(b => b.addEventListener('click', () => {
          current = b.dataset.logoType;
          $$('.chip', filterBox).forEach(x => x.classList.toggle('is-on', x === b));
          paint();
        }));
      }
      paint();
    });

    $$('[data-logo-count]').forEach(el => {
      el.textContent = `전체 공개 · ${state.assets.logos.length}개 파일`;
    });
    $$('[data-zip-link]').forEach(a => { a.href = state.assets.zip.file; });
    $$('[data-zip-note]').forEach(el => {
      el.textContent = `AI 원본 · PDF 벡터 · 투명 PNG · JPG ${state.assets.zip.count}개 파일을 한 번에 · ${state.assets.zip.sizeText}`;
    });
  }

  /* ── 협회 일정 ──────────────────────────────────────────────────────── */
  const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];
  const EVENT_CATS = ['세미나', '포럼', '박람회', '기타'];
  const todayKST = () => new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
  const ymd = v => String(v || '').slice(0, 10);
  const parseYMD = s => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  };
  const mdText = s => {
    const d = parseYMD(s);
    return d ? `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}` : '';
  };
  const wdText = s => { const d = parseYMD(s); return d ? WEEKDAY[d.getDay()] : ''; };
  const monthKey = e => ymd(e.event_date).slice(0, 7);
  const monthLabel = key => key ? `${key.slice(0, 4)}년 ${Number(key.slice(5, 7))}월` : '';
  const eventEnd = e => ymd(e.end_date) || ymd(e.event_date);
  const isPastEvent = e => eventEnd(e) < todayKST();

  function eventWhen(e) {
    if (e.date_label) return e.date_label;
    const start = parseYMD(e.event_date);
    if (!start) return '';
    const head = `${start.getFullYear()}.${mdText(e.event_date)} (${wdText(e.event_date)})`;
    if (e.end_date && ymd(e.end_date) !== ymd(e.event_date)) {
      const end = parseYMD(e.end_date);
      const tail = end.getFullYear() === start.getFullYear()
        ? mdText(e.end_date)
        : `${end.getFullYear()}.${mdText(e.end_date)}`;
      return `${head} – ${tail} (${wdText(e.end_date)})`;
    }
    return head;
  }

  function eventDateBlock(e) {
    if (e.date_label) {
      const d = parseYMD(e.event_date);
      return { big: d ? `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}` : '—', small: '예정' };
    }
    const big = mdText(e.event_date);
    if (!big) return { big: '—', small: '' };
    if (e.end_date && ymd(e.end_date) !== ymd(e.event_date)) {
      return { big, small: `${wdText(e.event_date)} – ${mdText(e.end_date)} ${wdText(e.end_date)}` };
    }
    return { big, small: `${wdText(e.event_date)}요일` };
  }

  const catClass = cat => ({ '세미나': 'is-seminar', '포럼': 'is-forum', '박람회': 'is-expo' }[cat] || 'is-etc');

  function renderSchedTabs() {
    const box = $('#schedTabs');
    if (!box) return;
    const upcoming = state.events.filter(e => !isPastEvent(e)).length;
    const past = state.events.filter(isPastEvent).length;
    box.innerHTML = `
      <button type="button" class="sched-tab ${state.eventTab === 'upcoming' ? 'is-on' : ''}" role="tab" aria-selected="${state.eventTab === 'upcoming'}" data-sched-tab="upcoming">다가오는 일정<span class="n">${upcoming}</span></button>
      <button type="button" class="sched-tab ${state.eventTab === 'past' ? 'is-on' : ''}" role="tab" aria-selected="${state.eventTab === 'past'}" data-sched-tab="past">지난 일정<span class="n">${past}</span></button>`;
    $$('[data-sched-tab]', box).forEach(b => b.addEventListener('click', () => {
      state.eventTab = b.dataset.schedTab;
      state.eventMonth = '';
      renderSchedule();
    }));
  }

  function renderSchedCats() {
    const box = $('#schedCats');
    if (!box) return;
    const scope = state.events.filter(e => state.eventTab === 'past' ? isPastEvent(e) : !isPastEvent(e));
    const chip = (label, value, n) =>
      `<button class="chip ${state.eventCat === value ? 'is-on' : ''}" data-sched-cat="${esc(value)}">${esc(label)}<span class="n">${n}</span></button>`;
    box.innerHTML = chip('전체', '', scope.length)
      + EVENT_CATS.filter(c => scope.some(e => e.category === c)).map(c => chip(c, c, scope.filter(e => e.category === c).length)).join('');
    $$('[data-sched-cat]', box).forEach(b => b.addEventListener('click', () => {
      state.eventCat = b.dataset.schedCat;
      state.eventMonth = '';
      renderSchedule();
    }));
  }

  function renderSchedMonths() {
    const box = $('#schedMonths');
    if (!box) return;
    const scope = state.events
      .filter(e => state.eventTab === 'past' ? isPastEvent(e) : !isPastEvent(e))
      .filter(e => !state.eventCat || e.category === state.eventCat);
    const keys = [...new Set(scope.map(monthKey))].filter(Boolean).sort();
    if (state.eventTab === 'past') keys.reverse();
    const chip = (label, value, n) =>
      `<button class="chip ${state.eventMonth === value ? 'is-on' : ''}" data-sched-month="${esc(value)}">${esc(label)}<span class="n">${n}</span></button>`;
    box.innerHTML = chip('전체 기간', '', scope.length)
      + keys.map(k => chip(monthLabel(k), k, scope.filter(e => monthKey(e) === k).length)).join('');
    $$('[data-sched-month]', box).forEach(b => b.addEventListener('click', () => {
      state.eventMonth = b.dataset.schedMonth;
      renderSchedule();
    }));
  }

  function schedGalleryHTML(e) {
    const imgs = eventImageList(e);
    if (!imgs.length) return '';
    const shots = imgs.map((it, i) => `
      <button type="button" class="sched-shot" data-ev-shot="${i}" data-event-id="${esc(e.id || '')}" aria-label="${esc(it.alt || `포스터 ${i + 1} 크게 보기`)}">
        <img src="${esc(it.thumb)}" alt="${esc(it.alt || '')}" loading="lazy">
      </button>`).join('');
    const mod = imgs.length === 1 ? ' sched-gallery--one' : (imgs.length === 2 ? ' sched-gallery--two' : '');
    return `<div class="sched-gallery${mod}">
      <div class="sched-gallery__grid">${shots}</div>
      <p class="sched-gallery__hint">포스터 ${imgs.length}장 · 이미지를 누르면 크게 볼 수 있습니다.</p>
    </div>`;
  }

  function schedItemHTML(e) {
    const blk = eventDateBlock(e);
    const past = isPastEvent(e);
    const time = (e.time_text || '').trim();
    const place = (e.location || '').trim();
    const desc = (e.description || '').trim();
    const link = (e.link_url || '').trim();
    return `<article class="sched-item${past ? ' is-past' : ''}" data-event-id="${esc(e.id || '')}">
      <div class="sched-item__date"><b>${esc(blk.big)}</b><span>${esc(blk.small)}</span></div>
      <div class="sched-item__body">
        <div class="sched-item__top">
          <span class="sched-cat ${catClass(e.category)}">${esc(e.category || '기타')}</span>
          ${time ? `<span class="sched-time">${esc(time)}</span>` : ''}
        </div>
        <h3>${esc(e.title || '')}</h3>
        ${desc ? `<p class="sched-desc">${esc(desc)}</p>` : ''}
        <div class="sched-meta">
          <span><i>일시</i>${esc(eventWhen(e))}${time && !e.date_label ? ` · ${esc(time)}` : ''}</span>
          ${place ? `<span><i>장소</i>${esc(place)}</span>` : ''}
        </div>
        ${schedGalleryHTML(e)}
        ${link ? `<a class="btn btn--sm sched-link" href="${esc(link)}" target="_blank" rel="noopener">신청 · 안내 링크 <span class="arw">↗</span></a>` : ''}
      </div>
    </article>`;
  }

  function renderSchedule() {
    const list = $('#schedList');
    if (!list) return;
    renderSchedTabs();
    renderSchedCats();
    renderSchedMonths();

    const past = state.eventTab === 'past';
    let rows = state.events.filter(e => past ? isPastEvent(e) : !isPastEvent(e));
    if (state.eventCat) rows = rows.filter(e => e.category === state.eventCat);
    if (state.eventMonth) rows = rows.filter(e => monthKey(e) === state.eventMonth);
    rows = rows.slice().sort((a, b) => {
      const cmp = ymd(a.event_date).localeCompare(ymd(b.event_date));
      return past ? -cmp : cmp;
    });

    const groups = [];
    rows.forEach(e => {
      const key = monthKey(e);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.items.push(e);
      else groups.push({ key, items: [e] });
    });

    list.innerHTML = groups.map(g => `
      <section class="sched-group">
        <div class="sched-group__head"><b>${esc(monthLabel(g.key))}</b><span>${g.items.length}개 일정</span></div>
        ${g.items.map(schedItemHTML).join('')}
      </section>`).join('');

    $$('[data-ev-shot]', list).forEach(b => b.addEventListener('click', () => {
      const ev = state.events.find(x => String(x.id || '') === b.dataset.eventId);
      if (!ev) return;
      openEventGallery(ev, Number(b.dataset.evShot) || 0);
    }));

    $('#schedCount').textContent = rows.length;
    const bits = [];
    if (state.eventCat) bits.push(state.eventCat);
    if (state.eventMonth) bits.push(monthLabel(state.eventMonth));
    $('#schedFilterLabel').textContent = bits.length ? `· ${bits.join(' · ')}` : '';
    const empty = $('#schedEmpty');
    if (empty) {
      empty.hidden = rows.length > 0;
      empty.textContent = past ? '아직 지난 일정이 없습니다.' : '예정된 일정이 없습니다. 새 일정이 등록되면 이곳에 표시됩니다.';
    }
  }

  function renderHomeEvents() {
    const box = $('#homeEvents');
    if (!box) return;
    const rows = state.events.filter(e => !isPastEvent(e))
      .sort((a, b) => ymd(a.event_date).localeCompare(ymd(b.event_date)))
      .slice(0, 3);
    const section = box.closest('.hschedule');
    if (!rows.length) { if (section) section.hidden = true; return; }
    if (section) section.hidden = false;
    box.innerHTML = rows.map(e => {
      const blk = eventDateBlock(e);
      const place = (e.location || '').trim();
      return `<a class="hschedule__card" href="#schedule">
        <span class="hschedule__date"><b>${esc(blk.big)}</b><i>${esc(blk.small)}</i></span>
        <span class="hschedule__cat ${catClass(e.category)}">${esc(e.category || '기타')}</span>
        <b class="hschedule__title">${esc(e.title || '')}</b>
        <span class="hschedule__when">${esc(eventWhen(e))}</span>
        ${place ? `<span class="hschedule__place">${esc(place)}</span>` : ''}
        <span class="hschedule__go">일정 보기 <i>→</i></span>
      </a>`;
    }).join('');
  }

  /* Supabase events → 실패하면 data/events.json.
     포스터는 저장소 정적 자산(assets/events)이라, DB 행에 이미지 정보가 없으면
     같은 날짜의 data/events.json 항목에서 images·image_url 만 채워 넣는다. */
  function withStaticImages(rows, staticRows) {
    if (!Array.isArray(staticRows) || !staticRows.length) return rows;
    const byDate = new Map();
    staticRows.forEach(s => {
      if (s && s.event_date && eventImageList(s).length) byDate.set(ymd(s.event_date), s);
    });
    return rows.map(e => {
      if (eventImageList(e).length) return e;
      const s = byDate.get(ymd(e.event_date));
      if (!s) return e;
      return { ...e, image_url: s.image_url || e.image_url || null, images: s.images || e.images || [] };
    });
  }

  async function loadEvents() {
    const sb = cfg.supabase || {};
    const staticRows = await loadJSON('data/events.json').catch(() => []);
    let rows = null;
    if (sb.url && sb.anonKey) {
      try {
        const res = await fetch(`${String(sb.url).replace(/\/+$/, '')}/rest/v1/events?select=*&order=event_date.asc`, {
          cache: 'no-store',
          headers: { apikey: sb.anonKey, Authorization: `Bearer ${sb.anonKey}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) rows = data;
        }
      } catch { /* 아래 정적 파일로 대체 */ }
    }
    if (!rows) rows = Array.isArray(staticRows) ? staticRows : [];
    return withStaticImages(rows, staticRows).filter(e => e.is_public !== false);
  }

  /* ── FAQ ────────────────────────────────────────────────────────────── */
  const faqState = { q: '', cat: '' };
  function renderFaqChips() {
    const box = $('#faqChips');
    if (!box) return;
    const items = $$('#faqList details');
    const catsList = ['비용·혜택', '입회·유형', '교육·활동', '자격·운영'];
    const chip = (label, value, n) =>
      `<button class="chip ${faqState.cat === value ? 'is-on' : ''}" data-faqcat="${esc(value)}">${esc(label)}${n != null ? `<span class="n">${n}</span>` : ''}</button>`;
    box.innerHTML = chip('전체', '', items.length)
      + catsList.map(c => chip(c, c, items.filter(it => it.dataset.cat === c).length)).join('');
    $$('.chip', box).forEach(b => b.addEventListener('click', () => {
      faqState.cat = b.dataset.faqcat;
      renderFaqChips();
      applyFaq();
    }));
  }
  function applyFaq() {
    const q = faqState.q.toLowerCase();
    let n = 0;
    $$('#faqList details').forEach(d => {
      const hit = (!faqState.cat || d.dataset.cat === faqState.cat) && (!q || d.textContent.toLowerCase().includes(q));
      d.hidden = !hit;
      if (hit) n++;
    });
    $('#faqCount').textContent = n;
    $('#faqEmpty').hidden = n > 0;
  }
  $('#faqSearch')?.addEventListener('input', e => { faqState.q = e.target.value; applyFaq(); });

  /* ── 사람 검색 ──────────────────────────────────────────────────────── */
  $('#personSearch')?.addEventListener('input', e => { state.personQuery = e.target.value; renderPeople(); });

  /* ── 대표 영상 (클릭하면 그 자리에서 유튜브 재생) ─────────────────────── */
  const filmFrame = $('#gkebFilmFrame');
  $('#gkebFilmPlay')?.addEventListener('click', e => {
    e.preventDefault();
    const id = filmFrame?.dataset.videoId;
    if (!filmFrame || !id) return;
    filmFrame.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&modestbranding=1&playsinline=1" title="GKEB 소개 영상 — 글로벌대한뷰티기술교육 협회 GKEB 세계로 나아가는 K뷰티" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
    filmFrame.classList.add('is-playing');
    filmFrame.closest('.film')?.classList.add('is-playing');
  });

  /* ── 부트스트랩 ─────────────────────────────────────────────────────── */
  (async () => {
    try {
      const [people, courses, assets, events] = await Promise.all([
        loadJSON('data/people.json'),
        loadJSON('data/courses.json'),
        loadJSON('data/assets.json').catch(() => null),
        loadEvents().catch(() => [])
      ]);
      state.people = people;
      state.courses = courses;
      state.assets = assets;
      state.events = events;
      renderAssets();
      if ($('#peopleGrid')) { renderPersonChips(); renderPeople(); }
      if ($('#courseGrid')) { renderCourseChips(); renderCourses(); }
      renderHomeFields();
      renderHomeEvents();
      renderSchedule();
      renderFaqChips();
      applyFaq();
      window.GKEB_DATA = state;
      window.dispatchEvent(new CustomEvent('gkeb:data'));
    } catch (err) {
      console.error(err);
      if ($('#courseGrid')) $('#courseGrid').innerHTML = '<p class="empty">교육 자료를 불러오지 못했습니다. 새로고침 후 다시 확인해 주세요.</p>';
      if ($('#peopleGrid')) $('#peopleGrid').innerHTML = '<p class="empty">운영진 정보를 불러오지 못했습니다. 새로고침 후 다시 확인해 주세요.</p>';
    }
    route();
  })();
})();
