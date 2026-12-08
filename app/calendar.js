// 12-07 홈 「캘린더」 + 비서 넛지 화면(A안 — 사용자 결정).
//   사이드바 「캘린더」 → 홈 가운데(#hero)를 월 달력 + 오른쪽 「다가오는 일정」으로 바꿔 보인다.
//   앱을 열면 홈 오른쪽 아래에 비서 캐릭터가 나와 가까운 일정을 먼저 말한다(넛지).
//   일정 계산은 core/schedule.js. 저장은 앱 로컬(사용자 결정) — localStorage 한 키.
//   캠페인 기록(IndexedDB)은 읽기만 한다 — 공고에서 읽은 접수 기간이 저절로 일정이 되고, 캘린더에서 바꾼 값은 overrides 에만 남는다.
import { toggleDatePick, closeDatePick, toggleTimePick, timeText } from './datepick.js';
import { mountRecent } from './recent.js';
import { mergeEvents, nudges, monthGrid, eventsOn, makeEvent, normStore, emptyStore, iso, md, dday, daysBetween, addDays, KIND_LABEL, KINDS, campaignName, weekLanes, timeLabel, periodFromText } from '../core/schedule.js';

const KEY = 'mbm-schedule-v1';
// 12-07 사용자 「ai 비서 캐릭터랑 타이틀 빼고. 그냥 쟤가 대화 전달하는 느낌으로만」 — 캐릭터·이름 없이 말 카드만

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => iso(new Date());

function loadStore() {
  try { return normStore(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return emptyStore(); }
}
function saveStore(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); return true; } catch (e) { console.warn('일정 저장 실패', e); return false; }
}

export function mountCalendar({ campStore, openCampaign, toast = () => {} }) {
  let store = loadStore();
  const now = new Date();
  const view = { y: now.getFullYear(), m: now.getMonth(), pick: null };
  const camps = () => (campStore?.isReady?.() ? campStore.list() : []);
  const events = () => mergeEvents(camps(), store);
  const persist = () => { if (!saveStore(store)) toast('일정을 저장하지 못했어요 — 브라우저 저장소를 확인해 주세요'); };

  /* ── 사이드바 메뉴 · 화면 자리 ── */
  const nav = document.querySelector('#sidebar .sbNav');
  const hero = $('hero');
  if (!nav || !hero) return null;
  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'sbItem'; btn.id = 'sbCal';
  btn.innerHTML = '<svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>캘린더<span class="sbBadge" id="sbCalBadge" hidden></span>';
  // 12-07 사용자 「최근 > 캘린더 > 새 캠페인 순으로 메뉴」 — 「최근」 바로 다음에
  const rec = $('sbRecent'); rec && rec.parentElement === nav ? rec.after(btn) : nav.appendChild(btn);

  const sec = document.createElement('section');
  sec.id = 'calView'; sec.hidden = true; sec.setAttribute('aria-label', '캘린더');
  hero.after(sec);

  // 12-07 홈 화면 셋 — 최근(캠페인 카드 격자, app/recent.js) · 새 캠페인(#hero 입력) · 캘린더. 사이드바 세 줄이 고른다
  //   사용자 「최근 캠페인은 이런 식으로 최근 캠페인 리스트가 나와야 함」 → 앱을 열면 최근, 탭 「+」·사이드바 「새 캠페인」은 입력 화면
  const recent = mountRecent({ host: hero, campStore, openCampaign, onNew: () => { $('tabAdd') ? $('tabAdd').click() : setMode('new'); } });
  let mode = 'recent';
  const SB = { recent: 'sbRecent', new: 'sbNew', cal: 'sbCal' };
  function setMode(m) {
    mode = m;
    sec.hidden = m !== 'cal'; hero.hidden = m !== 'new'; recent.el.hidden = m !== 'recent';
    for (const [k, id] of Object.entries(SB)) { const b = $(id); if (!b) continue; const on = k === m; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); }
    if (m === 'cal') render();
    if (m === 'recent') recent.render();
    if (m === 'new') $('briefText')?.focus?.();
    refreshNudge();
  }
  const setCal = on => setMode(on ? 'cal' : 'recent');
  btn.addEventListener('click', () => setMode('cal'));
  $('sbRecent')?.addEventListener('click', () => setMode('recent'));
  $('sbNew')?.addEventListener('click', () => setMode('new'));
  $('tabAdd')?.addEventListener('click', () => setMode('new'));

  /* ── 달력 그리기 — 12-07 (2) 구글 캘린더식(사용자 캡처 3장 「컬러톤은 유지하지만 라운드값이나 기능적으로 참고」)
       주마다 한 줄: 뒤에 날짜 칸 7개, 위에 일정 막대 줄(lane). 여러 날 일정 = 이어진 막대(주를 넘으면 끝을 각지게),
       시각 있는 하루 일정 = 점 + 「오전 10시 제목」, 넘치면 「N개 더보기」. 빈 칸 누르기·끌기 = 빠른 만들기, 일정 누르기 = 일정 카드 */
  const MAXL = 4;                 // 한 주에 보이는 줄 수(마지막 줄은 넘치면 「더보기」 자리)
  const WD = ['일', '월', '화', '수', '목', '금', '토'];
  let draft = null;               // 빠른 만들기 중인 자리 { start, end }
  function render() {
    const ev = events(), t = today();
    const shownEv = draft ? [...ev, { id: '__draft', title: '(제목 없음)', start: draft.start, end: draft.end, kind: draft.kind ?? 'deliver', draft: true }] : ev;
    const grid = monthGrid(view.y, view.m);
    const weeks = [];
    for (let w = 0; w < 6; w++) weeks.push(grid.slice(w * 7, w * 7 + 7));
    const rows = weeks.map((wk, wi) => {
      const days = wk.map(d => d.date);
      const segs = weekLanes(shownEv, days);
      const count = days.map((_, i) => segs.filter(sg => sg.col <= i && sg.col + sg.span > i).length);
      const fits = sg => sg.lane < MAXL - 1 || (sg.lane === MAXL - 1 && [...Array(sg.span).keys()].every(i => count[sg.col + i] <= MAXL));
      const vis = segs.filter(fits);
      const hidden = days.map((_, i) => count[i] - vis.filter(sg => sg.col <= i && sg.col + sg.span > i).length);
      const cells = wk.map(({ date, inMonth }, i) => `<div class="calDay${inMonth ? '' : ' out'}${date === t ? ' today' : ''}" data-day="${date}">${wi === 0 ? `<span class="calWd">${WD[i]}</span>` : ''}<span class="calNum">${Number(date.slice(8)) === 1 ? `${Number(date.slice(5, 7))}월 1일` : Number(date.slice(8))}</span></div>`).join('');
      const bars = vis.map(sg => {
        const e = sg.ev, bar = sg.multi || !e.time;
        const cls = ['calEv', `k-${e.kind}`, bar ? 'bar' : 'dot', sg.cutL ? 'cutL' : '', sg.cutR ? 'cutR' : '', e.done ? 'done' : '', e.draft ? 'draft' : ''].join(' ');
        const label = `${!bar ? `<i></i>${timeLabel(e.time)} ` : ''}${esc(e.title)}`;
        return `<button type="button" class="${cls}" style="grid-column:${sg.col + 1} / span ${sg.span};grid-row:${sg.lane + 1}" data-ev="${esc(e.id)}">${label}</button>`;
      }).join('');
      const more = hidden.map((n, i) => n > 0 ? `<button type="button" class="calMore" style="grid-column:${i + 1};grid-row:${MAXL}" data-more="${days[i]}">${n}개 더보기</button>` : '').join('');
      return `<div class="calWkRow${wi === 0 ? ' first' : ''}"><div class="calCells">${cells}</div><div class="calLanes">${bars}${more}</div></div>`;
    }).join('');
    sec.innerHTML = `
      <div class="calMain">
        <div class="calBar">
          <button type="button" class="calPill" data-nav="0">오늘</button>
          <div class="calNav">
            <button type="button" class="calIco" data-nav="-1" aria-label="이전 달"><svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><path d="M14.5 6l-6 6 6 6"/></svg></button>
            <button type="button" class="calIco" data-nav="1" aria-label="다음 달"><svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><path d="M9.5 6l6 6-6 6"/></svg></button>
          </div>
          <h2>${view.y}년 ${view.m + 1}월</h2>
          <button type="button" class="calPill pri" id="calAdd"><svg class="ic" aria-hidden="true" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>일정</button>
        </div>
        <div class="calGrid" style="--maxl:${MAXL}">${rows}</div>
        <div class="calLegend">${KINDS.map(k => `<span class="k-${k}"><i></i>${KIND_LABEL[k]}</span>`).join('')}</div>
      </div>
      <aside class="calSide">${sideHtml(ev, t)}</aside>`;
    sec.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => {
      const d = Number(b.dataset.nav);
      if (!d) { const n = new Date(); view.y = n.getFullYear(); view.m = n.getMonth(); }
      else { const n = new Date(view.y, view.m + d, 1); view.y = n.getFullYear(); view.m = n.getMonth(); }
      closePop(); render();
    });
    $('calAdd').onclick = e => { const d = view.pick ?? today(); openQuick({ start: d, end: d }, e.currentTarget); };
    const g = sec.querySelector('.calGrid');
    g.onclick = e => {
      const evb = e.target.closest('[data-ev]');
      if (evb) { if (g.dataset.moved) { delete g.dataset.moved; return; } if (evb.dataset.ev !== '__draft') openDetail(evb.dataset.ev, evb); return; }
      const mb = e.target.closest('[data-more]');
      if (mb) openDay(mb.dataset.more, mb);
    };
    wireDrag(g);
    sec.querySelector('.calSide').onclick = sideClick;
    refreshBadge();
  }

  /* 빈 칸 누르기·끌기 → 그 기간으로 빠른 만들기(구글 캘린더처럼) */
  function wireDrag(g) {
    const dayAt = (x, y) => [...g.querySelectorAll('.calDay')].find(c => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right && y >= r.top && y < r.bottom; })?.dataset.day;
    g.onpointerdown = e => {
      if (e.button !== 0) return;
      // 12-07 「클릭해서 이동할 수 있게」 — 막대를 잡아 다른 날로 끌면 기간째 옮긴다(그냥 누르면 일정 카드)
      const bar = e.target.closest('[data-ev]');
      if (bar && bar.dataset.ev !== '__draft') return moveBar(e, bar);
      if (e.target.closest('[data-ev],[data-more]')) return;
      const a = dayAt(e.clientX, e.clientY); if (!a) return;
      e.preventDefault();
      let b = a;
      const paint = () => { const [s0, e0] = a <= b ? [a, b] : [b, a]; g.querySelectorAll('.calDay').forEach(c => c.classList.toggle('sel', c.dataset.day >= s0 && c.dataset.day <= e0)); };
      paint();
      const move = m => { const d = dayAt(m.clientX, m.clientY); if (d && d !== b) { b = d; paint(); } };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        const [s0, e0] = a <= b ? [a, b] : [b, a];
        const cell = g.querySelector(`.calDay[data-day="${s0}"]`);
        openQuick({ start: s0, end: e0 }, cell);
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    };
  }

  function moveBar(e, bar) {
    const g = bar.closest('.calGrid');
    const ev = events().find(x => x.id === bar.dataset.ev); if (!ev) return;
    const dayAt = (x, y) => [...g.querySelectorAll('.calDay')].find(c => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right && y >= r.top && y < r.bottom; })?.dataset.day;
    const grab = dayAt(e.clientX, e.clientY); if (!grab) return;
    const len = daysBetween(ev.start, ev.end ?? ev.start), x0 = e.clientX, y0 = e.clientY;
    let delta = 0, moving = false, ghost = null;
    // 12-07 「드래그할 때 떠 있고 클릭된 느낌으로」 — 잡은 막대 모양 그대로 띄워 손가락을 따라오게
    const br = bar.getBoundingClientRect(), ox = e.clientX - br.left, oy = e.clientY - br.top;
    bar.classList.add('press');
    const follow = m => { if (ghost) ghost.style.transform = `translate(${m.clientX - ox}px, ${m.clientY - oy}px) scale(1.03)`; };
    const paint = () => { const s0 = addDays(ev.start, delta), e0 = addDays(s0, len); g.querySelectorAll('.calDay').forEach(c => c.classList.toggle('sel', c.dataset.day >= s0 && c.dataset.day <= e0)); };
    const move = m => {
      if (!moving && Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return;
      if (!moving) {
        moving = true; closePop(); g.classList.add('moving'); g.querySelectorAll(`[data-ev="${CSS.escape(ev.id)}"]`).forEach(b => b.classList.add('lift'));
        ghost = bar.cloneNode(true); ghost.removeAttribute('data-ev'); ghost.removeAttribute('style'); ghost.classList.remove('press', 'lift', 'cutL', 'cutR'); ghost.classList.add('calGhost');
        Object.assign(ghost.style, { width: `${br.width}px`, height: `${br.height}px` }); ghost.setAttribute('aria-hidden', 'true');
        sec.appendChild(ghost);
      }
      follow(m);
      const d = dayAt(m.clientX, m.clientY); if (d) { delta = daysBetween(grab, d); paint(); }
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      bar.classList.remove('press'); ghost?.remove();
      if (!moving) return;
      g.dataset.moved = '1'; setTimeout(() => delete g.dataset.moved, 0);
      g.classList.remove('moving');
      if (!delta) { render(); return; }
      const start = addDays(ev.start, delta), end = addDays(start, len);
      if (ev.auto || String(ev.id).startsWith('auto:')) store.overrides[ev.id] = { ...(store.overrides[ev.id] ?? {}), start, end };
      // 끝도 늘 같이 옮긴다 — 예전엔 하루 일정의 끝(=옛 날짜)을 그대로 둬서 앞으로 옮기면 기간이 늘어났다(12-07 사용자 「이동하면 기간 길어지는 오류」)
      else store.events = store.events.map(x => x.id === ev.id ? { ...x, start, end } : x);
      persist(); render(); refreshNudge();
      toast(`「${ev.title}」 ${md(start)}${len ? ' ~ ' + md(end) : ''}로 옮겼어요`);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  }

  /* ── 떠 있는 카드(팝오버) 하나 — 일정 카드 · 빠른 만들기 · 하루 목록 ── */
  const pop = document.createElement('div');
  pop.id = 'calPop'; pop.hidden = true; pop.setAttribute('role', 'dialog');
  document.body.appendChild(pop);
  function place(anchor) {
    pop.hidden = false;
    const r = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight, M = 12;
    let x = r.right + 8; if (x + w > innerWidth - M) x = r.left - w - 8; if (x < M) x = Math.min(innerWidth - w - M, Math.max(M, r.left));
    let y = r.top; if (y + h > innerHeight - M) y = innerHeight - h - M; if (y < M) y = M;
    pop.style.left = `${x}px`; pop.style.top = `${y}px`;
  }
  function closePop() {
    if (pop.hidden) return;
    closeDatePick();
    pop.hidden = true; pop.innerHTML = ''; pop.className = '';
    if (draft) { draft = null; if (!sec.hidden) render(); }
    sec.querySelectorAll('.calDay.sel').forEach(c => c.classList.remove('sel'));
  }
  addEventListener('pointerdown', e => { if (!pop.hidden && !pop.contains(e.target) && !e.target.closest?.('#calView .calGrid, #calAdd, #calDlg, #calPick')) closePop(); }, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !pop.hidden) { closePop(); e.stopPropagation(); } });
  const ICON = {
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
    del: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
    open: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    hide: '<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4 9.5 6a12 12 0 0 1-2.6 3.4M6.5 7.6C4.6 8.9 3.2 10.7 2.5 12c1 2 4.5 6 9.5 6 1.6 0 3-.4 4.3-1"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    cal: '<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    note: '<path d="M5 7h14M5 12h14M5 17h9"/>',
    done: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  };
  const ico = (k, label, act, extra = '') => `<button type="button" class="calIco" data-p="${act}" aria-label="${label}" title="${label}"${extra}><svg class="ic" aria-hidden="true" viewBox="0 0 24 24">${ICON[k]}</svg></button>`;
  const longDay = d => { const t = new Date(d + 'T12:00'); return `${t.getFullYear() !== new Date().getFullYear() ? `${t.getFullYear()}년 ` : ''}${t.getMonth() + 1}월 ${t.getDate()}일 (${WD[t.getDay()]}요일)`; };   // 올해가 아니면 연도도

  function openDetail(id, anchor) {
    const e = events().find(x => x.id === id); if (!e) return;
    const c = e.campaignId ? camps().find(x => x.id === e.campaignId) : null;
    const end = e.end ?? e.start;
    pop.className = 'pDetail';
    pop.innerHTML = `
      <div class="pTools">
        ${e.auto ? '' : ico('edit', '일정 수정', 'edit')}
        ${e.auto ? ico('edit', '날짜·제목 바꾸기', 'edit') : ico('del', '일정 삭제', 'del')}
        ${e.auto ? ico('hide', '캘린더에서 숨기기', 'hide') : ''}
        ${e.campaignId ? ico('open', '캠페인 열기', 'open') : ''}
        ${ico('close', '닫기', 'close')}
      </div>
      <div class="pHead k-${e.kind}"><i></i><div><h3>${esc(e.title)}</h3><p>${longDay(e.start)}${end !== e.start ? ` – ${longDay(end)}` : ''}${e.time ? ` · ${timeLabel(e.time)}` : ''}</p></div></div>
      <div class="pLine"><svg class="ic" aria-hidden="true" viewBox="0 0 24 24">${ICON.cal}</svg><div>${KIND_LABEL[e.kind] ?? '기타'}${c ? `<small>${esc(campaignName(c))}</small>` : ''}${e.auto ? '<small>공고에서 읽은 접수 기간이에요. 바꾼 날짜는 캘린더에만 남아요.</small>' : ''}</div></div>
      ${e.memo ? `<div class="pLine"><svg class="ic" aria-hidden="true" viewBox="0 0 24 24">${ICON.note}</svg><div>${esc(e.memo)}</div></div>` : ''}
      ${e.auto ? (store.overrides[e.id] ? '<div class="pFoot"><button type="button" class="calPill" data-p="reset">공고 값으로</button></div>' : '') : `<div class="pFoot"><button type="button" class="calPill${e.done ? ' on' : ''}" data-p="done"><svg class="ic" aria-hidden="true" viewBox="0 0 24 24">${ICON.done}</svg>${e.done ? '끝낸 일정' : '끝냈어요'}</button></div>`}`;
    place(anchor);
    pop.onclick = ev => {
      const b = ev.target.closest('[data-p]'); if (!b) return;
      const a = b.dataset.p;
      if (a === 'close') return closePop();
      if (a === 'edit') { closePop(); return openDialog(e); }
      if (a === 'open') { closePop(); return openCampaign?.(e.campaignId); }
      if (a === 'del') store.events = store.events.filter(x => x.id !== e.id);
      if (a === 'hide') store.overrides[e.id] = { ...(store.overrides[e.id] ?? {}), hidden: true };
      if (a === 'reset') delete store.overrides[e.id];
      if (a === 'done') store.events = store.events.map(x => x.id === e.id ? { ...x, done: !x.done || undefined } : x);
      persist(); closePop(); toast({ del: '일정을 지웠어요', hide: '캘린더에서 숨겼어요', reset: '공고 값으로 되돌렸어요', done: e.done ? '다시 할 일로 돌렸어요' : '끝낸 일정으로 표시했어요' }[a]); render(); refreshNudge();
    };
  }

  // 12-07 사용자 「일정도 생성할 때 언제부터 언제까지 이거 바로 생성 가능하게」 — 날짜 글자를 누르면 그 자리에서 달력(네이티브 date) 이 열린다
  const shortDay = d => { const t = new Date(d + 'T12:00'); return `${t.getMonth() + 1}월 ${t.getDate()}일 (${WD[t.getDay()]})`; };
  //   12-07 「드롭되는 피커도 디자인 넣어줘」 → 기본 date 대신 app/datepick.js 달력. 값은 hidden input 에 둔다
  const dateChip = (name, val, label, cls = 'qDate') => `<button type="button" class="${cls}" data-pick="${name}" aria-label="${label}" aria-haspopup="dialog" aria-expanded="false"><span>${shortDay(val)}</span></button><input type="hidden" name="${name}" value="${val}">`;
  // 날짜 칸 누르면 달력 — 고르면 hidden 값을 바꾸고 form 에 change 를 흘린다(시작·끝 맞추기는 각 form 의 onchange)
  function wirePick(f, host) {
    f.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
      const inp = f.elements[b.dataset.pick];
      toggleDatePick(b, { value: inp.value, range: { start: f.start.value, end: f.end.value || f.start.value }, host, onPick: d => { inp.value = d; inp.dispatchEvent(new Event('change', { bubbles: true })); } });
    });
  }
  // 12-07 시각도 앱 톤 목록(datepick.js openTimePick) — 칸은 button[data-tpick] + hidden input[name=time]
  function wireTime(f, host, { clearable = false, onSet } = {}) {
    const b = f.querySelector('[data-tpick]'); if (!b) return;
    b.onclick = () => toggleTimePick(b, { value: f.time.value, host, clearable, onPick: t => { f.time.value = t; b.querySelector('span').textContent = t ? timeText(t) : '시간 없음'; onSet?.(t); } });
  }
  const syncChips = f => f.querySelectorAll('[data-pick]').forEach(b => { b.querySelector('span').textContent = shortDay(f.elements[b.dataset.pick].value); });
  function openQuick(range, anchor, preset = {}) {
    closePop();
    range = { ...range };
    let kind = KINDS.includes(preset.kind) ? preset.kind : 'deliver';
    draft = { ...range, kind };
    render();
    const cell = sec.querySelector(`.calDay[data-day="${range.start}"]`) ?? anchor;
    pop.className = 'pQuick';
    pop.innerHTML = `
      <form class="qForm" novalidate>
        <div class="qTop"><input name="title" class="qTitle" placeholder="제목을 입력해주세요" autocomplete="off" aria-label="제목" value="${esc(preset.title ?? '')}">${ico('close', '닫기', 'close')}</div>
        <div class="qKinds" role="radiogroup" aria-label="종류">${KINDS.map(k => `<button type="button" role="radio" class="qKind k-${k}${k === kind ? ' on' : ''}" aria-checked="${k === kind}" data-kind="${k}"><i aria-hidden="true"></i>${KIND_LABEL[k]}</button>`).join('')}</div>
        <div class="pLine"><svg class="ic" aria-hidden="true" viewBox="0 0 24 24">${ICON.clock}</svg><div class="qWhen"><span class="qRange">${dateChip('start', range.start, '시작 날짜')}<i>–</i>${dateChip('end', range.end, '끝 날짜')}</span><button type="button" class="qTime" data-tpick aria-label="시각" aria-haspopup="listbox" aria-expanded="false"${preset.time ? '' : ' hidden'}><span>${timeText(preset.time)}</span></button><input type="hidden" name="time" value="${esc(preset.time ?? '')}"><button type="button" class="calPill sm" data-p="time"${preset.time ? ' hidden' : ''}>시간 추가</button></div></div>
        <p class="qFound" hidden></p>
        <p class="calErr" role="alert"></p>
        <div class="pFoot"><button type="button" class="calText" data-p="more">옵션 더보기</button><button type="submit" class="calPill pri">저장</button></div>
      </form>`;
    place(cell);
    const f = pop.querySelector('form'), err = pop.querySelector('.calErr');
    f.title.focus();
    const setKind = k => { kind = k; draft.kind = k; pop.querySelectorAll('.qKind').forEach(b => { const on = b.dataset.kind === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); };
    // 12-07 「기간 파악해서 캘린더에 넣어주는 기능」 — 제목에 날짜·기간을 적으면(「소재 전달 12.18~12.22」「회의 12/15 2시」) 날짜·종류를 맞춘다.
    //   손으로 날짜·종류를 고른 뒤에는 건드리지 않는다. 날짜를 지우면 처음 날짜로 돌아간다
    const range0 = { ...range }, found = pop.querySelector('.qFound');
    let dateHand = false, kindHand = !!preset.kind, auto = false, tmr = 0;
    const readTitle = () => {
      if (dateHand) return;
      const p = periodFromText(f.title.value, today());
      const next = p ? { start: p.start, end: p.end } : auto ? range0 : null;
      if (!next) return;
      auto = !!p;
      range.start = next.start; range.end = next.end; f.start.value = range.start; f.end.value = range.end; syncChips(f);
      if (p?.kind && !kindHand) setKind(p.kind);
      if (p?.time && pop.querySelector('[data-tpick]').hidden) { const tb = pop.querySelector('[data-tpick]'); f.time.value = p.time; tb.querySelector('span').textContent = timeText(p.time); tb.hidden = false; pop.querySelector('[data-p=time]').hidden = true; }
      found.hidden = !p; found.textContent = p ? `제목에서 ${md(p.start)}${p.end !== p.start ? ` ~ ${md(p.end)}` : ''} 날짜를 읽었어요` : '';
      draft.start = range.start; draft.end = range.end; render();
    };
    f.oninput = ev => { err.textContent = ''; if (ev.target.name === 'title') { clearTimeout(tmr); tmr = setTimeout(readTitle, 250); } };
    // 날짜를 바꾸면 미리 보기 막대도 따라 — 끝이 시작보다 앞이면 끝을 시작으로(반대로 끝을 앞당기면 시작도)
    f.onchange = ev => {
      const n = ev.target.name; if (n !== 'start' && n !== 'end' || !ev.target.value) return;
      range[n] = ev.target.value; dateHand = true; found.hidden = true;
      if (range.end < range.start) { if (n === 'start') range.end = range.start; else range.start = range.end; }
      f.start.value = range.start; f.end.value = range.end;
      syncChips(f);
      draft.start = range.start; draft.end = range.end; render();
    };
    wirePick(f, document.body);
    const tBtn = pop.querySelector('[data-tpick]'), tAdd = pop.querySelector('[data-p=time]');
    const setTime = t => { f.time.value = t; tBtn.querySelector('span').textContent = timeText(t); tBtn.hidden = !t; tAdd.hidden = !!t; };
    wireTime(f, document.body, { clearable: true, onSet: t => { if (!t) { setTime(''); tAdd.focus(); } } });
    pop.onclick = ev => {
      const k = ev.target.closest('[data-kind]');
      if (k) { kindHand = true; setKind(k.dataset.kind); render(); return; }
      const b = ev.target.closest('[data-p]'); if (!b) return;
      if (b.dataset.p === 'close') closePop();
      else if (b.dataset.p === 'time') { setTime(f.time.value || '10:00'); tBtn.click(); }
      else if (b.dataset.p === 'more') { const v = { title: f.title.value, start: range.start, end: range.end, kind, time: tBtn.hidden ? '' : f.time.value }; closePop(); openDialog(null, range.start, v); }
    };
    f.onsubmit = ev => {
      ev.preventDefault();
      const r = makeEvent({ title: f.title.value, start: range.start, end: range.end, kind, time: tBtn.hidden ? '' : f.time.value }, `ev-${Date.now().toString(36)}`);
      if (r.error) { err.textContent = r.error; f.title.focus(); return; }
      store.events = [...store.events, r.event];
      persist(); draft = null; closePop(); toast('일정을 넣었어요'); render(); refreshNudge();
    };
  }

  function openDay(day, anchor) {
    const list = eventsOn(events(), day);
    const t = new Date(day + 'T12:00');
    pop.className = 'pDay';
    pop.innerHTML = `
      <div class="pTools">${ico('close', '닫기', 'close')}</div>
      <div class="dHead"><span>${WD[t.getDay()]}</span><b>${t.getDate()}</b></div>
      <div class="dList">${list.map(e => { const bar = (e.end ?? e.start) !== e.start || !e.time; return `<button type="button" class="calEv k-${e.kind} ${bar ? 'bar' : 'dot'}${e.done ? ' done' : ''}" data-ev="${esc(e.id)}">${bar ? '' : `<i></i>${timeLabel(e.time)} `}${esc(e.title)}</button>`; }).join('')}</div>`;
    place(anchor);
    pop.onclick = ev => {
      if (ev.target.closest('[data-p=close]')) return closePop();
      const b = ev.target.closest('[data-ev]'); if (b) openDetail(b.dataset.ev, anchor);
    };
  }

  /* AI 비서 피드 — ga 가운데 + 이름 알약, 아래로 말 카드(카드 사이에 날짜) */
  function feedHtml(ns, { max = 3 } = {}) {
    const t = today();
    const cards = ns.length
      ? ns.slice(0, max).map((n, i) => `<div class="gaTime">${md(n.date)} · ${n.date === t ? '오늘' : dday(daysBetween(t, n.date))}</div>
          <div class="gaCard"><p class="${n.urgent ? 'urgent' : ''}">${esc(n.text)}</p><div class="gaAct">
            ${n.campaignId ? `<button type="button" class="calPill sm" data-open="${esc(n.campaignId)}">캠페인 열기</button>` : ''}
            <button type="button" class="calPill sm" data-ack="${esc(n.key)}">확인했어요</button>
          </div></div>`).join('')
      : '<div class="gaCard calm"><p>가까운 일정은 다 챙기셨어요. 새 공고를 넣으면 접수 기간을 캘린더에 올려 둘게요.</p></div>';
    const rest = '';
    return `<div class="gaFeed">${cards.replace(/^\s*<div class="gaTime">([^<]*)<\/div>\s*<div class="gaCard">/, '<div class="gaCard"><div class="gaTime" style="margin:0 0 8px">$1</div>')}</div>${rest}`;
  }

  function sideHtml(ev, t) {
    const ns = nudges(ev, camps(), t, store.acks);
    const pickDay = view.pick;
    const list = pickDay
      ? eventsOn(ev, pickDay)
      : ev.filter(e => (e.end ?? e.start) >= t && daysBetween(t, e.start) <= 30);
    const rows = list.map(e => {
      const n = daysBetween(t, e.start), end = e.end ?? e.start;
      const badge = e.start <= t && end >= t ? (e.kind === 'apply' ? `마감 ${dday(daysBetween(t, end))}` : '진행 중') : n > 0 ? dday(n) : '지남';
      return `<button type="button" class="calRow k-${e.kind}${e.done ? ' done' : ''}" data-ev="${esc(e.id)}"><i></i><span class="t">${esc(e.title)}</span><span class="d">${md(e.start)}${end !== e.start ? ' ~ ' + md(end) : ''}${e.time ? ' ' + timeLabel(e.time) : ''}</span><span class="b">${badge}</span></button>`;
    }).join('') || `<p class="calEmpty">${pickDay ? '이 날은 일정이 없어요.' : '30일 안에 일정이 없어요.'}</p>`;
    return `${feedHtml(ns, { max: 3 })}
      <div class="calListHead"><b>${pickDay ? md(pickDay) : '다가오는 일정'}</b>${pickDay ? `<button type="button" class="calPill sm ghost" data-addday="${pickDay}">이 날 추가</button><button type="button" class="calPill sm ghost" data-unpick>전체</button>` : ''}</div>
      <div class="calList">${rows}</div>${pickDay ? '' : campHtml(ev, t)}`;
  }

  // 12-07 사용자 「프로젝트 생성된 건 자동으로 넣어주라고」 — 만든 캠페인은 접수 기간이 저절로 달력에 들어간다(공고 파서의 접수 시작·마감).
  //   지난 기간·먼 기간은 「다가오는 일정」에 안 보이므로 캠페인마다 한 줄로 모아 보인다. 누르면 그 달로 가서 일정 카드를 연다.
  //   날짜를 못 읽은 캠페인은 「기간 없음」 — 캠페인을 열어 접수 기간을 적으면 들어온다
  function campHtml(ev, t) {
    const cs = camps().filter(c => c?.context?.core);
    if (!cs.length) return '';
    const autoEv = new Map(ev.filter(e => e.auto).map(e => [e.campaignId, e]));
    const rows = cs.map(c => ({ c, e: autoEv.get(c.id) }))
      .sort((a, b) => (b.e?.start ?? '').localeCompare(a.e?.start ?? ''))
      .map(({ c, e }) => {
        if (!e) return `<button type="button" class="calRow k-apply none" data-open="${esc(c.id)}"><i></i><span class="t">${esc(campaignName(c))}</span><span class="d">기간 없음 — 열어서 접수 기간을 적으면 들어와요</span><span class="b">열기</span></button>`;
        const end = e.end ?? e.start;
        const badge = end < t ? '지남' : e.start <= t ? `마감 ${dday(daysBetween(t, end))}` : dday(daysBetween(t, e.start));
        // 12-07 사용자 「연도도 쓰긴 해야겠구나」 — 지난 해 공고가 섞이므로 연도를 붙인다(끝이 다른 해면 끝에도)
        const ys = e.start.slice(0, 4), ye = end.slice(0, 4);
        return `<button type="button" class="calRow k-apply${end < t ? ' past' : ''}" data-go="${esc(e.id)}"><i></i><span class="t">${esc(e.title)}</span><span class="d">${ys}.${md(e.start)}${end !== e.start ? ` ~ ${ye !== ys ? ye + '.' : ''}${md(end)}` : ''}</span><span class="b">${badge}</span></button>`;
      }).join('');
    return `<div class="calListHead"><b>캠페인 일정<span class="calCnt">${cs.length}</span></b></div><div class="calList">${rows}</div>`;
  }

  function sideClick(e) {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.open) openCampaign?.(b.dataset.open);
    else if (b.dataset.ack) { store.acks[b.dataset.ack] = Date.now(); persist(); render(); refreshNudge(); }
    else if (b.dataset.ev) openDetail(b.dataset.ev, b);
    else if (b.dataset.go) {   // 캠페인 일정 → 그 달로 가서 카드
      const e = events().find(x => x.id === b.dataset.go); if (!e) return;
      view.y = +e.start.slice(0, 4); view.m = +e.start.slice(5, 7) - 1; view.pick = null; render();
      const bar = sec.querySelector(`.calGrid [data-ev="${CSS.escape(e.id)}"]`);
      openDetail(e.id, bar ?? sec.querySelector(`[data-go="${CSS.escape(e.id)}"]`) ?? b);
    }
    else if (b.dataset.addday) openQuick({ start: b.dataset.addday, end: b.dataset.addday }, b);
    else if ('unpick' in b.dataset) { view.pick = null; render(); }
  }

  /* ── 일정 추가·수정 창 ── */
  const dlg = document.createElement('dialog');
  dlg.id = 'calDlg';
  document.body.appendChild(dlg);
  function openDialog(ev, day, preset = null) {
    const isNew = !ev, auto = !!ev?.auto;
    if (preset) ev = { ...preset, id: undefined };   // 빠른 만들기 「옵션 더보기」 — 적던 값을 이어받는다(새 일정)
    const cs = camps().filter(c => c?.context?.core);
    dlg.innerHTML = `
      <form method="dialog" class="calForm">
        <h3>${isNew && !preset ? '일정 추가' : isNew ? '일정 추가 — 옵션'  : auto ? '캠페인 일정' : '일정 수정'}</h3>
        ${auto ? '<p class="calNote">공고에서 읽은 접수 기간이에요. 여기서 바꾼 날짜는 캘린더에만 남고 캠페인 소재 문구는 그대로예요.</p>' : ''}
        <label>제목<input name="title" required value="${esc(ev?.title ?? '')}" placeholder="예: 블라인드 소재 전달"></label>
        <div class="calTwo"><div class="calFld"><span>시작</span>${dateChip('start', ev?.start ?? day ?? today(), '시작 날짜', 'dDate')}</div>
        <div class="calFld"><span>끝</span>${dateChip('end', ev?.end ?? ev?.start ?? day ?? today(), '끝 날짜', 'dDate')}</div></div>
        ${auto ? '' : `<div class="calFld"><span>시각(선택)</span><button type="button" class="dDate" data-tpick aria-label="시각" aria-haspopup="listbox" aria-expanded="false"><span>${ev?.time ? timeText(ev.time) : '시간 없음'}</span></button><input type="hidden" name="time" value="${esc(ev?.time ?? '')}"></div>`}
        ${auto ? '' : `<div class="calTwo"><label>종류<select name="kind">${KINDS.map(k => `<option value="${k}"${(ev?.kind ?? 'deliver') === k ? ' selected' : ''}>${KIND_LABEL[k]}</option>`).join('')}</select></label>
        <label>캠페인<select name="campaignId"><option value="">없음</option>${cs.map(c => `<option value="${esc(c.id)}"${ev?.campaignId === c.id ? ' selected' : ''}>${esc(campaignName(c))}</option>`).join('')}</select></label></div>`}
        <label>메모<textarea name="memo" rows="2" placeholder="선택">${esc(ev?.memo ?? '')}</textarea></label>
        ${auto ? '' : `<label class="calChk"><input type="checkbox" name="done"${ev?.done ? ' checked' : ''}> 끝낸 일정</label>`}
        <p class="calErr" role="alert"></p>
        <div class="calBtns">
          ${!isNew && !auto ? '<button type="button" class="calPill ghost danger" data-act="del">삭제</button>' : ''}
          ${auto && store.overrides[ev.id] ? '<button type="button" class="calPill ghost" data-act="reset">공고 값으로</button>' : ''}
          ${auto ? '<button type="button" class="calPill ghost" data-act="hide">캘린더에서 숨기기</button>' : ''}
          ${ev?.campaignId ? '<button type="button" class="calPill ghost" data-act="open">캠페인 열기</button>' : ''}
          <span class="sp"></span>
          <button type="button" class="calPill" data-act="cancel">취소</button>
          <button type="submit" class="calPill pri">저장</button>
        </div>
      </form>`;
    const f = dlg.querySelector('form');
    const err = dlg.querySelector('.calErr');
    f.oninput = () => { err.textContent = ''; };
    wirePick(f, dlg);
    wireTime(f, dlg, { clearable: true });
    f.onchange = e => {   // 끝이 시작보다 앞서지 않게
      const n = e.target.name; if (n !== 'start' && n !== 'end') return;
      if (f.end.value < f.start.value) { if (n === 'start') f.end.value = f.start.value; else f.start.value = f.end.value; }
      syncChips(f); err.textContent = '';
    };
    f.onsubmit = e => {
      e.preventDefault();
      const v = Object.fromEntries(new FormData(f));
      if (auto) {
        if (!String(v.title).trim()) { err.textContent = '제목을 적어 주세요'; return; }
        if (!v.start) { err.textContent = '시작 날짜를 골라 주세요'; return; }
        store.overrides[ev.id] = { title: String(v.title).trim(), start: v.start, end: v.end && v.end >= v.start ? v.end : v.start, memo: String(v.memo ?? '').trim() || undefined };
      } else {
        const r = makeEvent({ ...v, done: !!v.done }, (!isNew && ev?.id) || `ev-${Date.now().toString(36)}`);
        if (r.error) { err.textContent = r.error; return; }
        store.events = [...store.events.filter(x => x.id !== r.event.id), r.event];
      }
      persist(); dlg.close(); toast(isNew ? '일정을 넣었어요' : '일정을 고쳤어요'); render(); refreshNudge();
    };
    f.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
      const a = b.dataset.act;
      if (a === 'cancel') return dlg.close();
      if (a === 'open') { dlg.close(); return openCampaign?.(ev.campaignId); }
      if (a === 'del') store.events = store.events.filter(x => x.id !== ev.id);
      if (a === 'reset') delete store.overrides[ev.id];
      if (a === 'hide') store.overrides[ev.id] = { ...(store.overrides[ev.id] ?? {}), hidden: true };
      persist(); dlg.close(); toast(a === 'del' ? '일정을 지웠어요' : a === 'hide' ? '캘린더에서 숨겼어요' : '공고 값으로 되돌렸어요'); render(); refreshNudge();
    });
    dlg.showModal();
    f.querySelector('input[name=title]').focus();
  }

  // 12-07 사용자 「최근이나 새 캠페인에서 일정 노티 안 보이게」 — 홈 말 카드는 뺐다. 알림은 캘린더 안(오른쪽 말 카드)과 사이드바 「캘린더」 숫자로만.
  function refreshNudge() { refreshBadge(); }
  function refreshBadge(ns = nudges(events(), camps(), today(), store.acks)) {
    const b = $('sbCalBadge'); if (!b) return;
    b.hidden = !ns.length; b.textContent = ns.length;
  }

  // 홈으로 돌아올 때마다(캠페인을 만들거나 승인한 뒤) 다시 계산 — 다른 탭에서 바꾼 일정도 따라온다
  new MutationObserver(() => { if (document.body.getAttribute('data-view') === 'home') { refreshNudge(); if (!sec.hidden) render(); } })
    .observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  window.addEventListener('storage', e => { if (e.key === KEY) { store = loadStore(); refreshNudge(); if (!sec.hidden) render(); } });
  Promise.resolve(campStore?.ready).catch(() => {}).then(() => { refreshNudge(); if (!sec.hidden) render(); });

  // 홈으로 돌아오면 최근 목록도 새로(방금 고친 캠페인이 맨 앞) · 저장소가 늦게 준비돼도 한 번 그린다
  new MutationObserver(() => { if (document.body.getAttribute('data-view') === 'home' && mode === 'recent') recent.render(); })
    .observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  Promise.resolve(campStore?.ready).catch(() => {}).then(() => { if (mode === 'recent') recent.render(); });
  setMode('recent');

  return { open: () => setCal(true), refresh: () => { refreshNudge(); if (!sec.hidden) render(); if (mode === 'recent') recent.render(); } };
}
