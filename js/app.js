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
    personGroup: '',
    personQuery: '',
    courseCat: '',
    courseQuery: '',
    pendingCourseCat: null
  };

  /* ── 라우팅 ─────────────────────────────────────────────────────────── */
  const NAV_IDS = ['home', 'about', 'education', 'people', 'join', 'faq', 'office', 'member', 'account', 'admin'];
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
  $('#modalClose')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', e => { if (e.target === modal) closeModal(); });

  /* ── 데이터 ─────────────────────────────────────────────────────────── */
  const loadJSON = async url => {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(url + ' ' + res.status);
    return res.json();
  };

  const groupOrder = ['경영', '교육', 'PMU', '속눈썹', '피부', '네일', '기타 기술', '지부·지회'];

  const profileSrc = p => p.photo ? `profiles/${encodeURIComponent(p.photo)}` : '';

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
      return `<button class="person" data-person="${esc(p.name)}" aria-label="${esc(p.name)} ${esc(p.role)} 상세 보기">
        <span class="person__ph">${inner}<span class="person__plus">+</span>
          <span class="person__meta"><span class="person__role">${esc(p.role)}</span><span class="person__name">${esc(p.name)}</span></span>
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

  function docCard(d) {
    return `<article class="asset">
      <a class="asset__thumb" href="${esc(d.file)}" target="_blank" rel="noopener"
         data-preview-doc="${esc(d.id)}" aria-label="${esc(d.title)} 미리보기">
        <img src="${esc(d.thumb)}" alt="${esc(d.title)} 미리보기" loading="lazy">
        <span class="asset__ext">${esc(d.ext)}</span>
      </a>
      <div class="asset__body">
        <h3>${esc(d.title)}</h3>
        <p>${esc(d.note)}</p>
        <div class="asset__foot">
          <span class="asset__meta">${esc(d.ext)} · ${esc(d.sizeText)}</span>
          <a class="btn btn--ink btn--sm" href="${esc(d.file)}" download>다운로드 <span class="arw">↓</span></a>
        </div>
      </div>
    </article>`;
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
      const d = state.assets.memberDocs.concat(state.assets.officerDocs).find(x => x.id === el.dataset.previewDoc);
      if (d) openDoc(d);
    }));
    $$('[data-preview-logo]', root).forEach(el => el.addEventListener('click', () => {
      const l = state.assets.logos.find(x => x.id === el.dataset.previewLogo);
      if (l) openLogo(l);
    }));
  }

  function openDoc(d) {
    openModal(`<div class="asset-view">
      <div class="asset-view__stage light"><img src="${esc(d.thumb)}" alt="${esc(d.title)} 첫 페이지"></div>
      <p class="sec-label" style="font-size:10.5px;letter-spacing:.2em;color:var(--muted);text-transform:uppercase">${esc(d.ext)} document</p>
      <h3>${esc(d.title)}</h3>
      <p class="meta">${esc(d.note)} · ${esc(d.ext)} · ${esc(d.sizeText)}</p>
      <div class="actions">
        <a class="btn" href="${esc(d.file)}" download>다운로드 <span class="arw">↓</span></a>
        ${d.ext === 'PDF' ? `<a class="btn btn--line" href="${esc(d.file)}" target="_blank" rel="noopener">원본 PDF 열기</a>` : ''}
      </div>
      <p class="file-path">${esc(d.file)}</p>
    </div>`, true);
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

  function renderAssets() {
    if (!state.assets) return;
    $$('[data-doc-grid]').forEach(grid => {
      const kind = grid.dataset.docGrid;
      const rows = kind === 'officer' ? state.assets.officerDocs : state.assets.memberDocs;
      grid.innerHTML = rows.map(docCard).join('');
      bindPreview(grid);
    });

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

  /* ── 부트스트랩 ─────────────────────────────────────────────────────── */
  (async () => {
    try {
      const [people, courses, assets] = await Promise.all([
        loadJSON('data/people.json'),
        loadJSON('data/courses.json'),
        loadJSON('data/assets.json').catch(() => null)
      ]);
      state.people = people;
      state.courses = courses;
      state.assets = assets;
      renderAssets();
      if ($('#peopleGrid')) { renderPersonChips(); renderPeople(); }
      if ($('#courseGrid')) { renderCourseChips(); renderCourses(); }
      renderHomeFields();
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
