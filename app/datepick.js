// 12-07 사용자 「드롭되는 피커도 디자인 넣어줘」 — 브라우저 기본 date 달력 대신 앱 톤의 작은 달력
//   openDatePick(anchor, { value, range:{start,end}, host, onPick }) — host 는 붙일 곳(모달 dialog 안이면 그 dialog, 아니면 body)
//   키보드: ←→↑↓ 날짜 이동 · PageUp/Down 달 이동 · Enter 고르기 · Esc 닫기(바깥 팝오버·대화상자는 그대로 둔다)
import { monthGrid, iso } from '../core/schedule.js';

const WD = ['일', '월', '화', '수', '목', '금', '토'];
const CHEV = { prev: '<path d="M14.5 6l-6 6 6 6"/>', next: '<path d="M9.5 6l6 6-6 6"/>' };
let cur = null;   // 열린 피커 { el, close }

export function closeDatePick() { cur?.close(); }

export function openDatePick(anchor, { value, range = null, host = document.body, onPick }) {
  closeDatePick();
  const today = iso(new Date());
  let focus = value || today;
  let y = +focus.slice(0, 4), m = +focus.slice(5, 7) - 1;
  const el = document.createElement('div');
  el.id = 'calPick'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '날짜 고르기');
  host.appendChild(el);

  const shift = (d, n) => { const t = new Date(d + 'T12:00'); t.setDate(t.getDate() + n); return iso(t); };
  function draw() {
    const cells = monthGrid(y, m).map(c => {
      const d = c.date, cls = ['pkDay'];
      if (!c.inMonth) cls.push('out');
      if (d === today) cls.push('today');
      if (d === value) cls.push('on');
      if (range && range.start !== range.end && d >= range.start && d <= range.end) cls.push('in', d === range.start ? 'rs' : '', d === range.end ? 're' : '');
      return `<button type="button" class="${cls.join(' ').trim()}" data-d="${d}" tabindex="${d === focus ? 0 : -1}" aria-label="${+d.slice(5, 7)}월 ${+d.slice(8)}일"${d === value ? ' aria-pressed="true"' : ''}>${+d.slice(8)}</button>`;
    }).join('');
    el.innerHTML = `<div class="pkHead"><b>${y}년 ${m + 1}월</b><span>
      <button type="button" class="calIco" data-nav="-1" aria-label="이전 달"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${CHEV.prev}</svg></button><button type="button" class="calIco" data-nav="1" aria-label="다음 달"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${CHEV.next}</svg></button></span></div>
      <div class="pkGrid">${WD.map(w => `<i>${w}</i>`).join('')}${cells}</div>
      <div class="pkFoot"><button type="button" class="calText" data-today>오늘</button></div>`;
  }
  function place() {
    const r = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, M = 12;
    let x = Math.min(Math.max(M, r.left), innerWidth - w - M);
    let yy = r.bottom + 4; if (yy + h > innerHeight - M) yy = Math.max(M, r.top - h - 4);
    el.style.left = `${x}px`; el.style.top = `${yy}px`;
  }
  const go = d => { focus = d; const ny = +d.slice(0, 4), nm = +d.slice(5, 7) - 1; if (ny !== y || nm !== m) { y = ny; m = nm; } draw(); el.querySelector(`[data-d="${d}"]`)?.focus(); };
  const pick = d => { onPick?.(d); close(); anchor.focus?.(); };

  el.onclick = e => {
    const n = e.target.closest('[data-nav]');
    if (n) { m += +n.dataset.nav; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } draw(); return; }
    if (e.target.closest('[data-today]')) return pick(today);
    const b = e.target.closest('[data-d]'); if (b) pick(b.dataset.d);
  };
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); anchor.focus?.(); return; }
    if (!el.contains(document.activeElement)) return;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (step) { e.preventDefault(); go(shift(focus, step)); }
    else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); const t = new Date(focus + 'T12:00'); t.setMonth(t.getMonth() + (e.key === 'PageUp' ? -1 : 1)); go(iso(t)); }
  };
  const onDown = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) close(); };
  addEventListener('keydown', onKey, true);
  addEventListener('pointerdown', onDown, true);
  function close() {
    removeEventListener('keydown', onKey, true); removeEventListener('pointerdown', onDown, true);
    el.remove(); anchor.setAttribute('aria-expanded', 'false'); if (cur?.el === el) cur = null;
  }
  draw(); place();
  anchor.setAttribute('aria-expanded', 'true');
  cur = { el, close };
  return cur;
}

/** 열고 닫기 토글 — 같은 칸을 다시 누르면 닫힌다 */
export function toggleDatePick(anchor, opts) {
  if (cur && anchor.getAttribute('aria-expanded') === 'true') { closeDatePick(); return; }
  openDatePick(anchor, opts);
}

// 12-07 사용자 「이거도 디자인 넣어줘」(브라우저 기본 시각 고르기 — 오전/오후 · 시 · 분 세 줄) — 30분 간격 한 줄 목록.
//   openTimePick(anchor, { value:'HH:MM', host, clearable, onPick(v) }) — clearable 이면 맨 위 「시간 없음」(v = '')
//   키보드: ↑↓ 이동 · Home/End · Enter 고르기 · Esc 닫기
export const timeText = t => { if (!/^\d{2}:\d{2}$/.test(t ?? '')) return ''; const [h, m] = t.split(':').map(Number); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(m).padStart(2, '0')}`; };
export function openTimePick(anchor, { value = '', host = document.body, clearable = false, onPick }) {
  closeDatePick();
  const slots = [];
  for (let h = 0; h < 24; h++) for (const m of [0, 30]) slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
  if (value && !slots.includes(value)) { slots.push(value); slots.sort(); }
  const opts = [...(clearable ? [''] : []), ...slots];
  const el = document.createElement('div');
  el.id = 'calPick'; el.className = 'tp'; el.setAttribute('role', 'listbox'); el.setAttribute('aria-label', '시각 고르기');
  el.innerHTML = opts.map(t => `<button type="button" role="option" class="tpOpt${t === value ? ' on' : ''}${t ? '' : ' none'}" data-t="${t}" aria-selected="${t === value}" tabindex="-1">${t ? timeText(t) : '시간 없음'}</button>`).join('');
  host.appendChild(el);
  const r = anchor.getBoundingClientRect(), M = 12;
  el.style.minWidth = `${Math.max(140, Math.round(r.width))}px`;
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.min(Math.max(M, r.left), innerWidth - w - M)}px`;
  let top = r.bottom + 4; if (top + h > innerHeight - M) top = Math.max(M, r.top - h - 4);
  el.style.top = `${top}px`;
  const btns = [...el.querySelectorAll('.tpOpt')];
  const start = btns.find(b => b.dataset.t === value) ?? btns.find(b => b.dataset.t === '10:00') ?? btns[0];
  el.scrollTop = start.offsetTop - el.clientHeight / 2 + start.offsetHeight / 2;
  start.focus({ preventScroll: true });
  const pick = t => { onPick?.(t); close(); anchor.focus?.(); };
  el.onclick = e => { const b = e.target.closest('[data-t]'); if (b) pick(b.dataset.t); };
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); anchor.focus?.(); return; }
    if (!el.contains(document.activeElement)) return;
    const i = btns.indexOf(document.activeElement);
    const j = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: btns.length - 1 }[e.key];
    if (j != null) { e.preventDefault(); btns[Math.min(Math.max(j, 0), btns.length - 1)].focus(); }
  };
  const onDown = e => { if (!el.contains(e.target) && !anchor.contains(e.target)) close(); };
  addEventListener('keydown', onKey, true);
  addEventListener('pointerdown', onDown, true);
  function close() {
    removeEventListener('keydown', onKey, true); removeEventListener('pointerdown', onDown, true);
    el.remove(); anchor.setAttribute('aria-expanded', 'false'); if (cur?.el === el) cur = null;
  }
  anchor.setAttribute('aria-expanded', 'true');
  cur = { el, close };
  return cur;
}
export function toggleTimePick(anchor, opts) {
  if (cur && anchor.getAttribute('aria-expanded') === 'true') { closeDatePick(); return; }
  openTimePick(anchor, opts);
}
