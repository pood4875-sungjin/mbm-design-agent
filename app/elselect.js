// 프레임 안 요소 고르기(11-02 사용자 「프레임 안에서 개별로 선택해서도 조정이 될 수 있도록」, hub/canvas.js 의 선택 상자·핸들을 앱으로).
//   프레임을 고른 뒤 글자(data-field)·로고(data-logo)·키비주얼(data-object)을 누르면 테두리와 네 모서리 핸들. 끌어 옮기기 · 모서리 크기 · 화살표 1px(Shift 10) · +/− 크기 · Esc 위로.
//   저장: 글자 → overrides.elements(core/elementedit.js) · 그림·로고 → overrides.layout(manualLayout, 틀 칸이라 안 들으면 overrides.elements).
//   경계는 직접 수정과 같은 계산(core/editlayout.js) — 안전영역 밖이면 빨간 테두리, 놓으면 안쪽으로.
//   끄는 동안은 campaign 을 안 고친다(E.live) — 놓을 때 E.commit 한 번이 되돌리기 한 걸음.

import { normLayout, invertBox, applyBox, anchorOf, outOfBounds, snapDelta, clampScale } from '../core/editlayout.js';
import { elementId, elementName, withElementEdit, lineId, partId } from '../core/elementedit.js';
import { CANON } from '../core/canon.js';

// 11-15 노션 [06]: 매체 가이드상 문구 위치가 고정된 규격 — 글자 요소는 끌기·화살표·X/Y 로 못 옮긴다(내용·서식은 그대로). 목록은 core/canon.js textPosLock 한 곳
export const POS_LOCK_NOTE = '매체 가이드에 따라 위치가 고정되어 있어요';
export function textPosLocked(spec) {
  if (!spec) return false;
  const id = String(spec.id ?? '');
  return (CANON.textPosLock ?? []).some(m => spec.medium === m || id === m || id.startsWith(m + '-'));
}

// 11-17 노션 재검수: 놓을 때 할 일 — 'commit'(옮김·크기 저장) · 'pick'(안 끌고 눌렀다 → 그 자리 요소로) · 'stay'(끌었지만 안 움직였다 = 위치 고정 글자 → 선택 그대로)
//   전에는 위치 고정 글자를 끌어 놓으면 「안 끈 클릭」으로 쳐서 놓은 자리의 다른 요소(상세 등)로 선택이 넘어갔다
export function releaseAction({ movedAny, dragged }) { return movedAny ? 'commit' : dragged ? 'stay' : 'pick'; }
// 11-17 노션 재검수 [겹침]: 글자 상자끼리 겹침 — 패널 「자유 위치 … 와 겹침」(11-10 오토레이아웃)과 캔버스 선택 상자가 같은 판정을 쓴다. 맞닿기만 한 것(1px 미만)은 안 센다
export function textOverlaps(items, id, box) {
  const ov = (p, q) => Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) >= 1 && Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) >= 1;
  const fam = x => String(x).split('~')[0];   // 줄과 그 줄이 든 요소는 서로 겹침이 아니다
  return (items ?? []).filter(o => o.kind === 'text' && o.id !== id && fam(o.id) !== fam(id) && ov(o.box, box));
}
export const overlapNote = (hits, nameOf = elementName) => hits.length ? `${hits.map(o => nameOf(o.id)).join('·')}와 겹침` : '';

const rel = (el, base) => { const r = el.getBoundingClientRect(); return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }; };
const union = rs => { const v = rs.filter(r => r && r.w > 0 && r.h > 0); if (!v.length) return null; const x0 = Math.min(...v.map(r => r.x)), y0 = Math.min(...v.map(r => r.y)), x1 = Math.max(...v.map(r => r.x + r.w)), y1 = Math.max(...v.map(r => r.y + r.h)); return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };

const LINE_ROLES = new Set(['detail']);
// 하나뿐인 감싸개는 내려가고, 맨 글자 없이 요소 자식이 2개 이상이면 그 자식들이 줄(br 제외)
function domLines(el) {
  let cur = el;
  for (let g = 0; g < 6; g++) {
    if ([...cur.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return [];
    const kids = [...cur.children].filter(k => k.tagName !== 'BR');
    if (kids.length >= 2) return kids;
    if (kids.length !== 1) return [];
    cur = kids[0];
  }
  return [];
}
// 렌더된 문서에서 고를 수 있는 요소 — 문서 순서. core/elementedit.js 의 id 와 같은 번호(역할 안 몇 번째)
export function listElements(doc) {
  const root = doc?.querySelector('[data-ad]'); if (!root) return [];
  const base = root.getBoundingClientRect(), out = [], seen = new Map();
  for (const el of root.querySelectorAll('[data-field]')) {
    const role = el.dataset.field, n = seen.get(role) ?? 0; seen.set(role, n + 1);
    const box = rel(el, base); if (box.w < 1 || box.h < 1) continue;
    const id = elementId(role, n);
    out.push({ id, kind: 'text', role, el, box });
    // 12-07 사용자 「(상세) 각각 한 줄 한 줄 해야 하지 않을까」 — 여러 줄 상세는 줄마다 고를 수 있게(id detail~0 …, core/elementedit.js lineTags 와 같은 규칙)
    if (LINE_ROLES.has(role)) domLines(el).forEach((ln, i) => { const b = rel(ln, base); if (b.w >= 1 && b.h >= 1) out.push({ id: lineId(id, i), kind: 'text', role, el: ln, box: b, line: i, parent: id }); });
    // 12-10 노션 「상세 라벨·내용 따로」: 렌더러가 단 조각(data-part=label|value, data-row) — 가장 작은 상자라 누르면 조각이 먼저 잡힌다(Esc = 상세 전체). 모양·옮기기만, 크기는 상세째로
    el.querySelectorAll('[data-part]').forEach(pe => { const b = rel(pe, base), row = +pe.dataset.row || 0; if (b.w >= 1 && b.h >= 1) out.push({ id: partId(id, pe.dataset.part, row), kind: 'text', role, el: pe, box: b, part: pe.dataset.part, row, parent: id }); });
  }
  const logoImg = root.querySelector('[data-logo]');
  if (logoImg) { const box = rel(logoImg, base); if (box.w >= 1) out.push({ id: 'logo', kind: 'logo', role: 'logo', el: logoImg, box }); }
  const objs = [...root.querySelectorAll('[data-object]')].filter(el => el.dataset.object !== 'logo' && !el.parentElement.closest('[data-object]'));
  const kvBox = union(objs.map(el => rel(el, base)));
  if (kvBox) out.push({ id: 'kv', kind: 'kv', role: 'kv', el: objs[0], box: kvBox });
  return out;
}

export function createElementSelect(E) {
  // E: { frames, keyOf, specOf, zoom(), partsOf(a), commit(a,{elements,layout},label,coalesce), live(a,{elements,layout,ov}), liveStop(), pick(a,id), up(a), locks(a,id) }
  let ovl = null;   // { a, id, el(레이어), box(버튼) }
  // 11-23 사용자 「Shift 눌러 객체 두 개 동시에 선택」: 같은 소재 안에서 처음 고른 요소(ovl.id) + Shift 로 더한 요소들 — 끌기·화살표가 함께 움직인다
  //   다른 소재의 요소도(피그마: 프레임이 달라도 Shift 로 함께) — extra = 'key\u0000id'
  const extra = new Set(), SEP = '\u0000';
  const xk = (a, id) => `${E.keyOf(a)}${SEP}${id}`;
  const extrasOf = a => [...extra].filter(s => s.startsWith(E.keyOf(a) + SEP)).map(s => s.slice(s.indexOf(SEP) + 1));
  const selOf = (pa, pid) => [{ a: pa, id: pid }, ...[...extra].map(s => { const k = s.slice(0, s.indexOf(SEP)), a = E.artOf?.(k); return a ? { a, id: s.slice(s.indexOf(SEP) + 1) } : null; }).filter(x => x && !(x.a === pa && x.id === pid))];
  const allSel = () => !ovl ? [] : selOf(ovl.a, ovl.id);
  let xLayers = [];   // 다른 소재 위 선택 상자 층
  const frameOf = a => E.frames.get(E.keyOf(a));
  const docOf = a => frameOf(a)?.iframe?.contentDocument ?? null;
  const dsOf = a => { const f = frameOf(a), b = f?.frame.querySelector('.fbody'), s = E.specOf(a); return b && s?.w ? b.clientWidth / s.w : 1; };
  const list = a => listElements(docOf(a));
  const find = (a, id) => list(a).find(x => x.id === id) ?? null;

  // 누른 자리의 요소 — 글자가 먼저(가장 작은 상자), 그다음 로고, 그다음 키비주얼
  function at(a, e) {
    const f = frameOf(a), ifr = f?.iframe, doc = ifr?.contentDocument; if (!doc) return null;
    const r = ifr.getBoundingClientRect(), k = r.width / (ifr.offsetWidth || r.width), x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k;
    const hits = list(a).filter(it => x >= it.box.x && x <= it.box.x + it.box.w && y >= it.box.y && y <= it.box.y + it.box.h);
    const by = kind => hits.filter(h => h.kind === kind).sort((p, q) => p.box.w * p.box.h - q.box.w * q.box.h)[0];
    return (by('text') ?? by('logo') ?? by('kv'))?.id ?? null;
  }

  // 지금 값 + 변형 전 상자 — 그림·로고는 직접 수정(몫 단위), 글자는 px
  function xform(a, it) {
    const spec = E.specOf(a), W = spec.w, H = spec.h, box = it.box;
    if (it.kind === 'text') { const e = a.overrides?.elements?.[it.id] ?? {}; const cur = { dx: e.dx ?? 0, dy: e.dy ?? 0 }; return { W, H, box, cur, mode: 'text', base: { ...box, x: box.x - cur.dx, y: box.y - cur.dy }, flow: flowOf(a, it) }; }   // 흐름 자리는 끌기 시작에 한 번(미리보기 뒤엔 이미 절대 위치)
    const P = E.partsOf(a); const mode = P?.[it.kind] ? 'layout' : 'patch';
    const cur = mode === 'layout' ? (normLayout(a.overrides?.layout)?.[it.kind] ?? null) : (a.overrides?.elements?.[it.kind] ?? null);
    const base = invertBox(box, cur, W, H);
    return { W, H, box, cur, mode, base, anchor: cur?.ox != null ? { ox: cur.ox, oy: cur.oy } : anchorOf(base, W, H) };
  }
  const withKind = (a, kind, p, mode) => mode === 'layout'
    ? { layout: normLayout({ ...(normLayout(a.overrides?.layout) ?? {}), [kind]: p }) }
    : { elements: withElementEdit(a.overrides?.elements, kind, p) };

  // 값 만들기: 이동량(캔버스 px)·새 상자 → 저장 값과 그때의 상자
  function moved(a, it, st, dxPx, dyPx) {
    if (st.mode === 'text') { const p = { dx: st.cur.dx + dxPx, dy: st.cur.dy + dyPx }; return { p, nb: { ...st.base, x: st.base.x + p.dx, y: st.base.y + p.dy } }; }
    const c0 = st.cur ?? { dx: 0, dy: 0, scale: 1 };
    const p = { dx: (c0.dx ?? 0) + dxPx / st.W, dy: (c0.dy ?? 0) + dyPx / st.H, scale: c0.scale ?? 1, ox: st.anchor.ox, oy: st.anchor.oy };
    return { p, nb: applyBox(st.base, p, st.W, st.H) };
  }
  // 모서리 끌기: 반대쪽 모서리를 붙박고 비율대로 — 그 상자가 되도록 이동량을 되짚는다(원점 ox·oy 와 무관)
  // 12-10 노션 「[추가희망] 이미지 중앙 기준 크기 조절」: Alt(⌥)를 누른 채 모서리를 끌면 가운데를 붙박고 양쪽이 대칭으로 커지고 줄어든다(피그마와 같다)
  function resized(a, it, st, corner, dX, dY, fromCenter = false) {
    const b = st.box, fx = corner[1] === 'r' ? b.x : b.x + b.w, fy = corner[0] === 'b' ? b.y : b.y + b.h;
    const px = (corner[1] === 'r' ? b.x + b.w : b.x) + dX, py = (corner[0] === 'b' ? b.y + b.h : b.y) + dY;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const k0 = fromCenter ? Math.max(Math.abs(px - cx) / Math.max(0.5, b.w / 2), Math.abs(py - cy) / Math.max(0.5, b.h / 2)) : Math.max(Math.abs(px - fx) / Math.max(1, b.w), Math.abs(py - fy) / Math.max(1, b.h));
    if (st.mode === 'text' && fromCenter && !st.posLock) {   // 글상자: 폭·높이가 양쪽으로 같은 만큼
      const L = corner[1] === 'l', T = corner[0] === 't';
      const w = Math.max(8, Math.round(b.w + 2 * (L ? -dX : dX))), h = Math.max(st.minH ?? 1, Math.round(b.h + 2 * (T ? -dY : dY)));
      const ddx = (b.w - w) / 2, ddy = (b.h - h) / 2;
      return { p: { dx: st.cur.dx + ddx, dy: st.cur.dy + ddy, bw: w, bh: h }, nb: { x: b.x + ddx, y: b.y + ddy, w, h } };
    }
    if (st.mode === 'text') {   // 12-07 사용자 「줄이고 늘리는 게 그 박스 영역을 조절하는 거여야 — 피그마랑 같게」: 글자 크기는 그대로, 글상자 폭·높이만(높이는 글이 넘치면 글 높이까지 hug)
      const L = corner[1] === 'l', T = corner[0] === 't', lock = st.posLock;
      const w = Math.max(8, Math.round(b.w + (L && !lock ? -dX : L ? 0 : dX))), h = Math.max(st.minH ?? 1, Math.round(b.h + (T && !lock ? -dY : T ? 0 : dY)));
      const ddx = L && !lock ? b.w - w : 0, ddy = T && !lock ? b.h - h : 0;
      return { p: { dx: st.cur.dx + ddx, dy: st.cur.dy + ddy, bw: w, bh: h }, nb: { x: b.x + ddx, y: b.y + ddy, w, h } };
    }
    const cs = st.cur?.scale ?? 1, s = clampScale(cs * Math.max(0.05, k0)), k = s / cs, w = b.w * k, h = b.h * k;
    const nb = fromCenter ? { x: cx - w / 2, y: cy - h / 2, w, h } : { x: corner[1] === 'r' ? fx : fx - w, y: corner[0] === 'b' ? fy : fy - h, w, h };
    const ox = st.anchor.ox, oy = st.anchor.oy, O = { x: ox * st.W, y: oy * st.H };
    return { p: { dx: (nb.x - O.x - (st.base.x - O.x) * s) / st.W, dy: (nb.y - O.y - (st.base.y - O.y) * s) / st.H, scale: s, ox, oy }, nb };
  }
  const checkBad = (it, st, nb, p) => outOfBounds(it.kind === 'text' ? 'text' : it.kind, nb, st.spec, p?.scale ?? 1, it.kind === 'kv' ? null : st.base);
  // 놓을 때 — 밖이면 안쪽으로 되돌려 저장
  function settle(a, it, st, q, label, coalesce) {
    const { p, nb } = q;
    if (checkBad(it, st, nb, p)) {
      const d = snapDelta(it.kind === 'text' ? 'text' : it.kind, nb, st.spec, it.kind === 'kv' ? null : st.base);
      if (st.mode === 'text') { p.dx += d.ddx; p.dy += d.ddy; } else { p.dx += d.ddx / st.W; p.dy += d.ddy / st.H; }
    }
    const patch = st.mode === 'text' ? textPatch(a, it, p, st) : withKind(a, it.kind, p, st.mode);
    E.commit(a, patch, label, coalesce);
  }
  // 오토레이아웃(11-09 2b): 옮기는 글자는 「자유 위치」 — 옮길 때의 스택 밀림(렌더러 data-stack-dy)을 같이 적어, 다른 글자 줄 수가 바뀌어도 그 자리에 남게(core/elementedit.js)
  const sdyOf = (a, it) => a.overrides?.elements?.[it.id]?.sdy ?? (parseFloat(it.el?.dataset?.stackDy ?? '0') || 0);
  // R3(11-09): 흐름 안 글자(자유 배치 flex 열·시안 틀 열)는 옮기기 전 자리(위치 기준 조상 안 offset·폭)를 적는다 → elementedit 가 절대 위치로 뺀다(틀 경로는 이미 절대 — sdy 로)
  const flowOf = (a, it) => {
    const e = a.overrides?.elements?.[it.id] ?? {};
    if (e.fx != null && e.fy != null) return { fx: e.fx, fy: e.fy, fw: e.fw ?? null, fh: e.fh ?? null };
    const el = it.el; if (!el?.ownerDocument?.defaultView) return {};
    const cs = el.ownerDocument.defaultView.getComputedStyle(el);
    if (cs.position === 'absolute' || cs.position === 'fixed') return {};
    const rx = cs.position === 'relative' ? (parseFloat(cs.left) || 0) : 0, ry = cs.position === 'relative' ? (parseFloat(cs.top) || 0) : 0;   // 옛 저장값(relative 로 민 것)은 그만큼 되짚는다
    return { fx: el.offsetLeft - rx, fy: el.offsetTop - ry, fw: el.offsetWidth, fh: el.offsetHeight };   // fh: 남길 빈칸 높이(11-10 밤)
  };
  const textPatch = (a, it, p, st) => ({ elements: withElementEdit(a.overrides?.elements, it.id, { dx: p.dx, dy: p.dy, sdy: sdyOf(a, it), ...(st?.flow ?? flowOf(a, it)), ...(p.bw ? { bw: p.bw, bh: p.bh } : {}) }) });
  // 글상자를 줄일 때의 바닥 — 지금 폭에서 글이 실제로 차지하는 높이(min-height 를 잠깐 풀고 잰다)
  const naturalH = el => { if (!el?.style) return null; const m = el.style.minHeight, h = el.style.height; el.style.minHeight = '0px'; el.style.height = 'auto'; const v = el.getBoundingClientRect().height; el.style.minHeight = m; el.style.height = h; return v > 0 ? Math.ceil(v) : null; };
  const previewOf = (a, it, st, q) => st.mode === 'text' ? textPatch(a, it, q.p, st) : withKind(a, it.kind, q.p, st.mode);

  // 여러 요소 값을 한 묶음으로(앞 요소가 바꾼 편집 묶음 위에 다음 요소를 얹는다) — 저장·미리보기 한 번
  function groupPatch(a, rows) {
    let elements = a.overrides?.elements, layout = a.overrides?.layout;
    for (const { it, st, q } of rows) {
      const a2 = { ...a, overrides: { ...(a.overrides ?? {}), elements, layout } };
      const pt = st.mode === 'text' ? textPatch(a2, it, q.p, st) : withKind(a2, it.kind, q.p, st.mode);
      if ('elements' in pt) elements = pt.elements; if ('layout' in pt) layout = pt.layout;
    }
    return { elements, layout };
  }
  // 함께 옮길 요소들 — 위치 고정 규격의 글자는 빠진다
  function groupRows(a, ids) {
    const spec = E.specOf(a);
    return ids.map(id => find(a, id)).filter(it => it && !(it.kind === 'text' && textPosLocked(spec))).map(it => ({ it, st: { ...xform(a, it), spec } }));
  }
  function snapQ(it, st, q) {
    const { p, nb } = q;
    if (checkBad(it, st, nb, p)) { const d = snapDelta(it.kind === 'text' ? 'text' : it.kind, nb, st.spec, it.kind === 'kv' ? null : st.base); if (st.mode === 'text') { p.dx += d.ddx; p.dy += d.ddy; } else { p.dx += d.ddx / st.W; p.dy += d.ddy / st.H; } }
    return q;
  }
  function moveGroup(a, ids, dx, dy, label, coalesce) {
    const by = byArt(), n = [...by.values()].reduce((m, v) => m + v.length, 0), list = [];
    for (const [a2, ids2] of by) { const rows = groupRows(a2, ids2).map(r => ({ ...r, q: snapQ(r.it, r.st, moved(a2, r.it, r.st, dx, dy)) })); if (rows.length) list.push({ a: a2, patch: groupPatch(a2, rows) }); }
    if (list.length > 1 && E.commitMany) E.commitMany(list, `${n}개 ${label}`); else if (list.length) E.commit(list[0].a, list[0].patch, `${n}개 ${label}`, coalesce);
  }
  // 고른 것 전부를 소재별로(주 선택 소재가 먼저)
  function byArt() { const m = new Map(); for (const { a, id } of allSel()) { if (!m.has(a)) m.set(a, []); m.get(a).push(id); } return m; }
  function hide() { ovl?.el?.remove(); ovl = null; meas = null; for (const l of xLayers) l.remove(); xLayers = []; }
  function place(btn, box, ds) { btn.style.left = `${box.x * ds}px`; btn.style.top = `${box.y * ds}px`; btn.style.width = `${Math.max(6, box.w * ds)}px`; btn.style.height = `${Math.max(6, box.h * ds)}px`; const sz = btn.querySelector?.('.esel-size'); if (sz) sz.textContent = `${Math.round(box.w)} × ${Math.round(box.h)}`; guides(btn, box, ds); }
  // 11-10 hub 이식 6단계: 프레임 가장자리 거리 태그(hub 점선 + 파랑 숫자 — 왼쪽·위). 상자의 자식이라 끄는 동안 같이 움직이고 길이·숫자만 고친다
  function guides(btn, box, ds) {
    for (const [cls, v] of [['l', box.x], ['t', box.y]]) {
      const g = btn.querySelector?.(`.egd-${cls}`); if (!g) continue;
      const n = Math.round(v); g.hidden = !(n >= 1);
      g.style[cls === 'l' ? 'width' : 'height'] = `${Math.max(0, v * ds)}px`; g.firstChild.textContent = String(n);
    }
  }   // 11-10 hub 이식: 크기 배지(hub 파랑 「572 × 496」) — 끄는 동안 같이

  // 11-17 노션 재검수: 옮긴 글자(자유 위치)가 다른 글자와 겹치면 선택 상자를 빨갛게 + 「날짜와 겹침」 — 패널 경고(11-10)와 같은 판정(textOverlaps)
  //   옮기지 않은 글자는 렌더러 배치라 디자인 검수(core/adcheck.js) 몫 — 여기선 사람이 옮긴(끄는 중 포함) 글자만 본다
  function markOverlap(a, id, btn, box, live = false) {
    const ed = a.overrides?.elements?.[id] ?? {};
    const hits = (live || ed.dx || ed.dy) ? textOverlaps(list(a), id, box) : [];
    const t = overlapNote(hits), tag = btn.querySelector?.('.esel-olap');
    btn.classList.toggle('olap', !!hits.length);
    if (tag) { tag.hidden = !hits.length; tag.textContent = t ? ` · ${t}` : ''; }
    const lab = btn.getAttribute?.('aria-label') ?? '', baseLab = lab.replace(/ · [^·]*와 겹침$/, '');
    btn.setAttribute?.('aria-label', hits.length ? `${baseLab} · ${t}` : baseLab);
    return hits;
  }
  function show(a, id) {
    const hadFocus = ovl?.box && document.activeElement === ovl.box;
    hide();
    if (!a || !id) return;
    const it = find(a, id), f = frameOf(a); if (!it || !f) return;
    const body = f.frame.querySelector('.fbody'), ds = dsOf(a), locks = E.locks(a, id), posLock = it.kind === 'text' && textPosLocked(E.specOf(a));
    const el = document.createElement('div'); el.className = 'eov'; el.style.cssText = `width:${body.clientWidth}px;height:${body.clientHeight}px`;
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = `esel esel-${it.kind}${posLock ? ' poslock' : ''}`; btn.dataset.el = id;
    if (posLock) btn.title = POS_LOCK_NOTE;
    btn.setAttribute('aria-label', `${elementName(id)} 선택됨 — ${[posLock ? POS_LOCK_NOTE : '화살표 1px 이동 · Shift+화살표 10px', locks.size ? '' : '+/− 크기', 'Esc 위로'].filter(Boolean).join(' · ')}`);   // 11-17: 위치 고정 + 크기 잠금이면 「·  ·」 빈 칸이 생기던 것
    btn.innerHTML = `<span class="esel-tag" aria-hidden="true">${elementName(id)}${posLock ? ' · 위치 고정' : ''}<span class="esel-olap" hidden></span></span><span class="esel-size" aria-hidden="true"></span><span class="egd egd-l" aria-hidden="true"><b></b></span><span class="egd egd-t" aria-hidden="true"><b></b></span>${locks.size && it.kind !== 'text' ? '' : ['tl', 'tr', 'bl', 'br'].map(c => `<span class="egrip egrip-${c}" data-c="${c}" aria-hidden="true"></span>`).join('')}`;
    el.appendChild(btn);
    const xbox = (a2, xid, layer, ds2) => { const xi = find(a2, xid); if (!xi) return;
      const xb = document.createElement('button'); xb.type = 'button'; xb.className = `esel esel-${xi.kind} esel-x`; xb.dataset.el = xid; xb.dataset.key = E.keyOf(a2); xb.tabIndex = -1;
      xb.setAttribute('aria-label', `${elementName(xid)} 함께 선택됨 — 끌면 같이 옮겨요 · Shift+클릭으로 빼기`);
      xb.innerHTML = `<span class="esel-tag" aria-hidden="true">${elementName(xid)}</span><span class="esel-size" aria-hidden="true"></span>`; place(xb, xi.box, ds2); layer.appendChild(xb);
      xb.addEventListener('click', ev => ev.stopPropagation());
      xb.addEventListener('pointerdown', ev => { ev.stopPropagation(); ev.preventDefault(); if (ev.button !== 0) return; if (ev.shiftKey) { toggleExtra(a2, xid); return; } groupDrag(a, id, ev, ds, xb); }); };
    for (const { a: a2, id: xid } of selOf(a, id)) {   // show() 처음의 hide() 가 ovl 을 비우므로 지금 고른 (a, id) 기준
      if (a2 === a && xid === id) continue;
      if (a2 === a) { xbox(a, xid, el, ds); continue; }
      const f2 = frameOf(a2); if (!f2) continue; const b2 = f2.frame.querySelector('.fbody');
      const lay = document.createElement('div'); lay.className = 'eov'; lay.style.cssText = `width:${b2.clientWidth}px;height:${b2.clientHeight}px`; f2.frame.appendChild(lay); xLayers.push(lay);
      xbox(a2, xid, lay, dsOf(a2));
    }
    // 11-10 AI 아이콘(피그마 AI 처럼) — 선택 상자 오른쪽 위 바깥. 누르면 E.aiOpen 팝오버(app/elai.js)
    if (E.aiOpen) {
      const ai = document.createElement('button'); ai.type = 'button'; ai.className = 'eai-btn'; ai.dataset.el = id;
      ai.setAttribute('aria-label', `${elementName(id)} AI로 고치기`); ai.title = 'AI로 고치기';
      ai.innerHTML = E.aiIcon ?? 'AI';
      ai.style.left = `${(it.box.x + it.box.w) * ds + 10}px`; ai.style.top = `${it.box.y * ds}px`;
      ai.addEventListener('pointerdown', e => e.stopPropagation());
      ai.addEventListener('click', e => { e.stopPropagation(); E.aiOpen(a, id, ai); });
      el.appendChild(ai);
    }
    f.frame.appendChild(el);
    place(btn, it.box, ds);   // 크기 배지까지(innerHTML 뒤)
    if (it.kind === 'text') markOverlap(a, id, btn, it.box);
    ovl = { a, id, el, box: btn };
    bind(a, id, btn, ds);
    if (hadFocus) btn.focus({ preventScroll: true });
  }
  function bind(a, id, btn, ds) {
    btn.addEventListener('click', e => e.stopPropagation());
    btn.addEventListener('pointerdown', e => {
      e.stopPropagation(); e.preventDefault();
      if (e.button !== 0) return;
      btn.focus({ preventScroll: true });
      const it = find(a, id); if (!it) return;
      if (!e.target.dataset?.c && extra.size) { groupDrag(a, id, e, ds, btn); return; }   // 11-23 여러 개 골랐으면 함께 옮긴다
      const st = { ...xform(a, it), spec: E.specOf(a) };
      const corner = e.target.dataset?.c ?? null, z = E.zoom() * ds, x0 = e.clientX, y0 = e.clientY;
      if (corner && st.mode === 'text') { st.posLock = textPosLocked(st.spec); st.minH = naturalH(it.el) ?? 1; }
      const isLine = it.line != null || (!!corner && it.part != null);   // 조각(라벨·내용)도 크기는 상세째로   // 12-07 줄(상세 한 줄)은 모양만 — 옮기기·크기는 그 줄이 든 요소째로
      const locked = isLine || (!corner && it.kind === 'text' && textPosLocked(E.specOf(a)));   // 위치 고정 규격 글자 — 끌어도 안 움직이고 안내만(모서리 = 크기는 크기 잠금이 따로)
      let last = null, movedAny = false, dragged = false, told = false;
      try { btn.setPointerCapture(e.pointerId); } catch {}
      const move = ev => {
        let dX = (ev.clientX - x0) / z, dY = (ev.clientY - y0) / z;
        if (!corner && ev.shiftKey) { if (Math.abs(dX) >= Math.abs(dY)) dY = 0; else dX = 0; }   // 11-25 노션 「Shift 로 일직선 이동」: 더 많이 움직인 축으로만 — 끄는 중 Shift 를 누르거나 떼면 바로
        if (!movedAny && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
        dragged = true;
        if (locked) { if (!told) { told = true; if (isLine) E.lineNote?.(); else E.posLockNote?.(); } return; }
        movedAny = true;
        if (corner) {
          const q = resized(a, it, st, corner, dX, dY, ev.altKey); last = q;
          if (st.mode === 'text') { place(btn, q.nb, ds); E.live(a, previewOf(a, it, st, q)); return; }
          place(btn, q.nb, ds); btn.classList.toggle('oob', !!checkBad(it, st, q.nb, q.p)); E.live(a, previewOf(a, it, st, q));
        } else {
          const q = moved(a, it, st, dX, dY); last = q;
          place(btn, q.nb, ds); btn.classList.toggle('oob', !!checkBad(it, st, q.nb, q.p)); E.live(a, previewOf(a, it, st, q));
          if (it.kind === 'text') markOverlap(a, id, btn, q.nb, true);
        }
      };
      const up = ev => {
        btn.removeEventListener('pointermove', move); btn.removeEventListener('pointerup', up); btn.removeEventListener('pointercancel', up);
        const act = releaseAction({ movedAny, dragged });
        if (act === 'stay') return;   // 위치 고정 글자를 끌었다 놓음 — 선택은 처음 잡은 요소에 남는다(11-17 노션 재검수)
        if (act === 'pick') { const next = at(a, ev); if (next && next !== id) E.pick(a, next); return; }   // 끌지 않고 눌렀으면 그 자리의 요소로(큰 그림 위 글자)
        if (corner && st.mode === 'text') { E.commit(a, textPatch(a, it, last.p, st), `${elementName(id)} 글상자 크기`, false); return; }
        settle(a, it, st, last, `${elementName(id)} ${corner ? '크기' : '옮김'}`, false);
      };
      btn.addEventListener('pointermove', move); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up);
    });
    btn.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); const ln = find(a, id); if (ln?.parent) { E.pick(a, ln.parent); return; } E.up(a); return; }   // 12-07 줄 → Esc → 그 줄이 든 상세 전체 → Esc → 소재
      const step = e.shiftKey ? 10 : 1;
      const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      const sc = { '+': 1.02, '=': 1.02, '-': 1 / 1.02, _: 1 / 1.02 }[e.key] ?? null;
      if (!mv && !sc) return;
      e.preventDefault(); e.stopPropagation();
      const it = find(a, id); if (!it) return;
      const st = { ...xform(a, it), spec: E.specOf(a) };
      if (mv && extra.size) { moveGroup(a, null, mv[0], mv[1], '미세 이동', true); return; }
      if (mv) { if (it.line != null) { if (!e.repeat) E.lineNote?.(); return; } if (it.kind === 'text' && textPosLocked(E.specOf(a))) { if (!e.repeat) E.posLockNote?.(); return; } settle(a, it, st, moved(a, it, st, mv[0], mv[1]), `${elementName(id)} 미세 이동`, true); return; }
      if (E.locks(a, id).size) return;
      if (st.mode === 'text') { E.commitTextScale?.(a, id, sc); return; }
      const c0 = st.cur?.scale ?? 1, s = clampScale(c0 * sc), p = { dx: st.cur?.dx ?? 0, dy: st.cur?.dy ?? 0, scale: s, ox: st.anchor.ox, oy: st.anchor.oy };
      settle(a, it, st, { p, nb: applyBox(st.base, p, st.W, st.H) }, `${elementName(id)} 크기`, true);
    });
  }

  // 여러 개 끌기 — 누른 상자에 포인터를 붙잡고, 모든 상자를 같은 만큼 옮겨 보이다가 놓을 때 한 번 저장(되돌리기 한 걸음)
  function groupDrag(a, id, e, ds, holder) {
    const sets = [...byArt()].map(([a2, ids2]) => ({ a: a2, rows: groupRows(a2, ids2), ds: dsOf(a2) })).filter(g => g.rows.length);
    if (!sets.length) { E.posLockNote?.(); return; }
    const zoom = E.zoom(), x0 = e.clientX, y0 = e.clientY, n = sets.reduce((m, g) => m + g.rows.length, 0);
    const boxes = new Map(); for (const b of document.querySelectorAll('.eov .esel')) boxes.set(`${b.dataset.key ?? E.keyOf(a)}${SEP}${b.dataset.el}`, b);
    let moved0 = false, last = null;
    try { holder.setPointerCapture(e.pointerId); } catch {}
    const move = ev => {
      if (!moved0 && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return; moved0 = true;
      const ax = ev.shiftKey ? (Math.abs(ev.clientX - x0) >= Math.abs(ev.clientY - y0) ? 'x' : 'y') : null;   // 11-25 Shift = 한 축
      last = sets.map(g => { const z = zoom * g.ds, dX = ax === 'y' ? 0 : (ev.clientX - x0) / z, dY = ax === 'x' ? 0 : (ev.clientY - y0) / z; return { ...g, rows: g.rows.map(r => ({ ...r, q: moved(g.a, r.it, r.st, dX, dY) })) }; });
      for (const g of last) for (const r of g.rows) { const b = boxes.get(`${E.keyOf(g.a)}${SEP}${r.it.id}`); if (b) place(b, r.q.nb, g.ds); }
      const g0 = last.find(g => g.a === a) ?? last[0]; E.live(g0.a, groupPatch(g0.a, g0.rows));   // 미리보기는 주 선택 소재 — 나머지는 상자만 따라오고 놓을 때 그린다
    };
    const up = () => {
      holder.removeEventListener('pointermove', move); holder.removeEventListener('pointerup', up); holder.removeEventListener('pointercancel', up);
      if (!moved0 || !last) return;
      const list = last.map(g => ({ a: g.a, patch: groupPatch(g.a, g.rows.map(r => ({ ...r, q: snapQ(r.it, r.st, r.q) }))) }));
      if (list.length > 1 && E.commitMany) E.commitMany(list, `${n}개 옮김`); else E.commit(list[0].a, list[0].patch, `${n}개 옮김`, false);   // 되돌리기 한 걸음
    };
    holder.addEventListener('pointermove', move); holder.addEventListener('pointerup', up); holder.addEventListener('pointercancel', up);
  }
  // Shift+클릭: 처음 고른 요소는 그대로 두고 더하기·빼기
  function toggleExtra(a, id) {
    if (!ovl || (ovl.a === a && id === ovl.id)) return;
    const k = xk(a, id); if (extra.has(k)) extra.delete(k); else extra.add(k);
    show(ovl.a, ovl.id); focus(); E.multi?.(ovl.a, allSel());
  }
  function clearExtra() { extra.clear(); }
  // 선택 상자로 여러 소재에 걸쳐 한꺼번에 — 주 선택(ovl)은 이미 show 된 것, 나머지 [{a,id}]
  function setExtrasAll(items) { extra.clear(); for (const { a, id } of items) if (!(ovl?.a === a && ovl?.id === id)) extra.add(xk(a, id)); if (ovl) { show(ovl.a, ovl.id); E.multi?.(ovl.a, allSel()); } }
  // 선택 상자로 한꺼번에(11-23 커서 도구 끌기): 처음 것 = 주 선택(이미 show 된 것), 나머지 = 함께
  function setExtras(a, ids) { extra.clear(); for (const x of ids) if (!(ovl?.a === a && x === ovl?.id)) extra.add(xk(a, x)); if (ovl) show(ovl.a, ovl.id); E.multi?.(a, allSel()); }
  // 화면 좌표 사각형 → 그 소재 안 요소 중 걸친 것(문서 순서)
  function inRect(a, r0) {
    const f = frameOf(a), ifr = f?.iframe; if (!ifr) return [];
    const r = ifr.getBoundingClientRect(), k = r.width / (ifr.offsetWidth || r.width);
    const x = (r0.x - r.left) / k, y = (r0.y - r.top) / k, w = r0.w / k, h = r0.h / k;
    return list(a).filter(it => it.box.x < x + w && it.box.x + it.box.w > x && it.box.y < y + h && it.box.y + it.box.h > y).map(it => it.id);
  }
  function focus() { ovl?.box?.focus({ preventScroll: true }); }

  // 올려 둔 자리 표시 — 프레임을 고른 동안 어디를 누를 수 있는지
  let hov = null, meas = null;
  // 11-10 hub 이식 6단계: ⌥ 간격 재기(hub 빨간 선) — 요소를 고른 채 ⌥ 누르고 다른 요소(없으면 프레임 가장자리)에 올리면 사이 거리
  function measure(a, e) {
    meas?.remove(); meas = null;
    if (!e?.altKey || !ovl || ovl.a !== a) return false;
    const cur = find(a, ovl.id); if (!cur) return false;
    const S = E.specOf(a), B = cur.box, id = at(a, e), T = id && id !== ovl.id ? find(a, id)?.box : null, ds = dsOf(a);
    const segs = [];   // [x1, y1, x2, y2, 값]
    const cy = B.y + B.h / 2, cx = B.x + B.w / 2;
    if (!T) { segs.push([0, cy, B.x, cy, B.x], [B.x + B.w, cy, S.w, cy, S.w - B.x - B.w], [cx, 0, cx, B.y, B.y], [cx, B.y + B.h, cx, S.h, S.h - B.y - B.h]); }
    else {
      const my = (Math.max(B.y, T.y) + Math.min(B.y + B.h, T.y + T.h)) / 2, mx = (Math.max(B.x, T.x) + Math.min(B.x + B.w, T.x + T.w)) / 2;
      const yy = Math.max(B.y, T.y) < Math.min(B.y + B.h, T.y + T.h) ? my : cy, xx = Math.max(B.x, T.x) < Math.min(B.x + B.w, T.x + T.w) ? mx : cx;
      if (T.x >= B.x + B.w) segs.push([B.x + B.w, yy, T.x, yy, T.x - B.x - B.w]); else if (T.x + T.w <= B.x) segs.push([T.x + T.w, yy, B.x, yy, B.x - T.x - T.w]);
      if (T.y >= B.y + B.h) segs.push([xx, B.y + B.h, xx, T.y, T.y - B.y - B.h]); else if (T.y + T.h <= B.y) segs.push([xx, T.y + T.h, xx, B.y, B.y - T.y - T.h]);
    }
    meas = document.createElement('div'); meas.className = 'emeas';
    meas.innerHTML = (T ? `<i class="emeas-box" style="left:${T.x * ds}px;top:${T.y * ds}px;width:${T.w * ds}px;height:${T.h * ds}px"></i>` : '')
      + segs.filter(q => q[4] >= 0.5).map(([x1, y1, x2, y2, v]) => `<i class="emeas-l ${y1 === y2 ? 'h' : 'v'}" style="left:${Math.min(x1, x2) * ds}px;top:${Math.min(y1, y2) * ds}px;${y1 === y2 ? `width:${Math.abs(x2 - x1) * ds}px` : `height:${Math.abs(y2 - y1) * ds}px`}"><b>${Math.round(v)}</b></i>`).join('');
    ovl.el.appendChild(meas);
    return true;
  }
  function hover(a, e) {
    if (measure(a, e)) { if (hov) { hov.parentElement?.remove(); hov = null; } return; }
    const id = e ? at(a, e) : null;
    if (hov && (!id || hov.dataset.el !== id || hov.parentElement?.dataset.key !== E.keyOf(a))) { hov.parentElement?.remove(); hov = null; }
    if (!id || hov || ovl?.id === id) return;
    const it = find(a, id), f = frameOf(a); if (!it || !f) return;
    const body = f.frame.querySelector('.fbody'), lay = document.createElement('div');
    lay.className = 'eov'; lay.dataset.key = E.keyOf(a); lay.style.cssText = `width:${body.clientWidth}px;height:${body.clientHeight}px`;
    hov = document.createElement('div'); hov.className = 'ehov'; hov.dataset.el = id; place(hov, it.box, dsOf(a));
    lay.appendChild(hov); f.frame.appendChild(lay);
  }

  // 패널 숫자 칸 — 위치 X·Y(캔버스 px), W·H(그림·로고)
  function setXY(a, id, x, y) {
    const it = find(a, id); if (!it) return;
    if (it.kind === 'text' && textPosLocked(E.specOf(a))) { E.posLockNote?.(); return; }
    const st = { ...xform(a, it), spec: E.specOf(a) };
    const dx = (x ?? it.box.x) - it.box.x, dy = (y ?? it.box.y) - it.box.y; if (!dx && !dy) return;
    settle(a, it, st, moved(a, it, st, dx, dy), `${elementName(id)} 위치`, false);
  }
  function setSize(a, id, w, h) {
    const it = find(a, id); if (!it || it.kind === 'text') return;
    const st = { ...xform(a, it), spec: E.specOf(a) }, k = w != null ? w / it.box.w : h / it.box.h; if (!(k > 0) || Math.abs(k - 1) < 1e-3) return;
    const s = clampScale((st.cur?.scale ?? 1) * k), kk = s / (st.cur?.scale ?? 1), nb = { x: it.box.x, y: it.box.y, w: it.box.w * kk, h: it.box.h * kk };
    const O = { x: st.anchor.ox * st.W, y: st.anchor.oy * st.H }, p = { dx: (nb.x - O.x - (st.base.x - O.x) * s) / st.W, dy: (nb.y - O.y - (st.base.y - O.y) * s) / st.H, scale: s, ox: st.anchor.ox, oy: st.anchor.oy };
    settle(a, it, st, { p, nb }, `${elementName(id)} 크기`, false);
  }

  return { list, find, at, show, hide, hover, setXY, setSize, toggleExtra, clearExtra, setExtras, setExtrasAll, inRect, extrasOf, allSel, moveGroup, get current() { return ovl ? { key: E.keyOf(ovl.a), id: ovl.id } : null; }, focus };
}
