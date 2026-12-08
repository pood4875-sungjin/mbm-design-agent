// 요소 AI 편집 팝오버(11-10 사용자 「영역 클릭하면 우측에 AI 아이콘 → 누르고 '더 강약을 줘' 하면 반영」 — 피그마 AI 처럼).
//   캔버스에서 요소를 고르면 선택 상자 오른쪽 위 바깥에 작은 AI 아이콘(app/elselect.js E.aiOpen). 누르면 그 자리 팝오버:
//   고른 요소 칩 · 입력창 · 추천 칩 → Enter 로 보냄 · Esc 닫기.
//   ① 규칙(core/elementai.js quickElementEdit)으로 되면 LLM 없이 바로 ② 아니면 로컬 서버 POST /api/element-edit(claude -p) — 대기 중 진행·취소.
//   결과는 바로 캔버스에 입히고(되돌리기 한 걸음) 「적용 / 되돌리기」. 공개 앱(서버 없음)은 ① 만 — ② 는 「로컬 앱에서만」 안내.
import { quickElementEdit, validateElementOps, suggestionsFor } from '../core/elementai.js';
import { elementName, parseElementId } from '../core/elementedit.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const AI_ICON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.5l1.5 4 4 1.5-4 1.5L8 12.5 6.5 8.5l-4-1.5 4-1.5z" fill="currentColor"/><path d="M13 10.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="currentColor"/></svg>';

// deps: { ctxOf(a,id) → 요청 재료, apply(a,id,ops,label) → 커밋(되돌리기 한 걸음), undo(), health() → Promise<{ server, elementEdit, kvEdit }>, toast,
//         imageOf(a,id) → 지금 그 소재 그림 dataUrl(원본 우선), applyImage(a,id,dataUrl,label) → 이 소재만 새 그림 }
// 12-07 사용자 「영역 선택해서 AI 돌리는 것도 잘 제공해 줘. 지금 애매해」 · 「다른 거 눌러도 (그 영역에서) 돌아가는 모션」
//   ① 팝오버는 고른 요소 바로 아래(공간 없으면 위)에 붙는다 — 오른쪽 패널을 덮지 않게. 머리 = 무엇을 고치는지(요소 · 소재 · 이 소재만)
//   ② 입력은 에이전트 대화창과 같은 작성 상자(여러 줄 · 둥근 보내기, 일하는 동안은 ■ 멈춤)
//   ③ 일은 팝오버와 따로 돈다: 다른 곳을 눌러 팝오버가 닫혀도 계속 — 그동안 그 요소 자리에 「작업 중」 흐르는 테두리(deps.working)
//   ④ 끝나면 그 자리를 하이라이트 + 이름표 「되돌리기」(deps.highlight). 팝오버가 열려 있으면 결과 줄 · 되돌리기 · 완료
export function createElAi(deps) {
  let pop = null, cur = null;
  const jobs = new Map();   // `${key}|${id}` → { ac, started, instr, msg, tick }
  const keyOf = a => a.key ?? a.specId;
  const jk = (a, id) => `${keyOf(a)}|${id}`;
  const kindOf = id => (id === 'kv' ? 'kv' : id === 'logo' ? 'logo' : 'text');
  function el() {
    if (pop) return pop;
    pop = document.createElement('div'); pop.id = 'elAiPop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'AI로 고치기'); pop.hidden = true;
    document.body.appendChild(pop);
    pop.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
    pop.addEventListener('pointerdown', e => e.stopPropagation());
    document.addEventListener('pointerdown', e => { if (pop && !pop.hidden && !pop.contains(e.target) && !e.target.closest?.('.eai-btn')) close(); });
    return pop;
  }
  const secsOf = j => Math.round((Date.now() - j.started) / 1000);
  function paint(state = {}) {
    const { a, id } = cur, kind = kindOf(id), { role } = parseElementId(id);
    const job = jobs.get(jk(a, id)), busy = !!job;
    const sugs = suggestionsFor(kind, role);
    const p = el();
    const status = busy
      ? `<div class="eai-status busy" role="status"><i class="dots3" aria-hidden="true"></i><span>${esc((job.msg ?? 'AI가 고치는 중').replace(/…?\s*\d+s$/, ''))} · <b class="eai-sec">${secsOf(job)}초</b></span></div><div class="eai-hint">다른 곳을 눌러도 계속돼요 — 끝나면 그 자리에 표시해요</div>`
      : state.msg ? `<div class="eai-status ${state.done ? 'done' : ''}" role="status">${state.done ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>' : ''}<span>${esc(state.msg)}</span></div>` : '';
    p.innerHTML = `<div class="eai-head"><span class="eai-chip"><b aria-hidden="true">${kind === 'text' ? 'T' : kind === 'kv' ? '▣' : '◎'}</b>${esc(elementName(id))}</span><span class="eai-where">${esc(deps.label?.(a) ?? '')} · 이 소재만</span><button type="button" class="fib eai-x" aria-label="닫기 (Esc)" title="닫기 (Esc)"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg></button></div>
      <form class="eai-form"><textarea class="eai-in" rows="1" placeholder="${kind === 'text' ? '어떻게 고칠까요? 예: 더 강약을 줘' : '어떻게 고칠까요? 예: 배경 제거'}" aria-label="${esc(elementName(id))} 고칠 내용" ${busy ? 'disabled' : ''}></textarea>
        <button type="submit" class="eai-go${busy ? ' stop' : ''}" aria-label="${busy ? '멈추기' : '보내기 (Enter)'}" title="${busy ? '멈추기' : '보내기 (Enter)'}">${busy ? '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4.5" y="4.5" width="7" height="7" rx="1.5" fill="currentColor" stroke="none"/></svg>' : '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5"/></svg>'}</button></form>
      ${busy || state.done ? '' : `<div class="eai-sugs">${sugs.map(s => `<button type="button" class="eai-sug">${esc(s)}</button>`).join('')}</div>`}
      ${status}
      ${state.done && !busy ? '<div class="eai-acts"><button type="button" class="btn eai-undo">되돌리기</button><button type="button" class="btn pri eai-ok">완료</button></div>' : ''}`;
    const inp = p.querySelector('.eai-in');
    const fit = () => { inp.style.height = 'auto'; inp.style.height = `${Math.min(96, inp.scrollHeight)}px`; };
    inp.oninput = fit;
    inp.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); p.querySelector('.eai-form').requestSubmit(); } };
    p.querySelector('.eai-x').onclick = () => close();
    p.querySelector('.eai-form').onsubmit = e => { e.preventDefault(); if (jobs.get(jk(a, id))) { jobs.get(jk(a, id)).ac.abort(); return; } const t = inp.value.trim(); if (t) send(t); };
    p.querySelectorAll('.eai-sug').forEach(b => b.onclick = () => send(b.textContent));
    p.querySelector('.eai-ok')?.addEventListener('click', () => close());
    p.querySelector('.eai-undo')?.addEventListener('click', () => { const n = cur?.lastSteps ?? 1; for (let i = 0; i < n; i++) deps.undo(); deps.highlight?.([]); close(); deps.toast?.('되돌렸어요'); });
    if (state.instr && !busy) { inp.value = state.instr; fit(); }
    if (!busy) setTimeout(() => (state.done ? p.querySelector('.eai-ok') : inp)?.focus(), 0);
  }
  // 고른 요소 상자 아래 왼쪽에 맞춰 붙인다(피그마 AI 처럼). 아래 공간이 없으면 위, 그래도 없으면 화면 안으로
  function place(anchor) {
    const p = el();
    const box = anchor?.parentElement?.querySelector?.('.esel') ?? anchor;
    const r = box?.getBoundingClientRect?.() ?? { left: 200, top: 200, right: 200, bottom: 200 };
    p.hidden = false;
    const w = p.offsetWidth || 320, h = p.offsetHeight || 170;
    const cvs = document.getElementById('artboard')?.parentElement?.getBoundingClientRect?.() ?? { left: 8, right: innerWidth - 8, top: 8, bottom: innerHeight - 8 };
    let x = Math.min(Math.max(r.left, cvs.left + 8), cvs.right - w - 8);
    let y = r.bottom + 10;
    if (y + h > innerHeight - 8) y = r.top - h - 10;
    if (y < 8) y = Math.min(innerHeight - h - 8, Math.max(8, r.top + 10));
    p.style.left = `${Math.round(Math.max(8, x))}px`; p.style.top = `${Math.round(y)}px`;
  }
  function open(a, id, anchor) {
    cur = { a, id, anchor };
    paint(); place(anchor);
  }
  // 닫아도 일은 멈추지 않는다(멈추기는 ■ 버튼) — 그 자리의 「작업 중」 표시가 남는다
  function close() { if (pop) pop.hidden = true; const k = cur; cur = null; k?.anchor?.isConnected && k.anchor.focus?.({ preventScroll: true }); }
  const runner = createElementRunner(deps);
  async function send(instr) {
    if (!cur) return;
    const { a, id } = cur, key = jk(a, id);
    if (jobs.has(key)) return;
    const job = { ac: new AbortController(), started: Date.now(), instr, msg: '고치는 중' };
    jobs.set(key, job); deps.highlight?.([]); deps.working?.(a, id, true, instr);
    const mine = () => cur && jk(cur.a, cur.id) === key && pop && !pop.hidden;
    if (mine()) paint({ instr });
    job.tick = setInterval(() => { const s = mine() && pop.querySelector('.eai-sec'); if (s) s.textContent = `${secsOf(job)}초`; }, 1000);
    let r;
    try {
      r = await runner.run(a, id, instr, { signal: job.ac.signal, onBusy: msg => { job.msg = msg; if (mine()) paint({ instr }); } });
    } finally { clearInterval(job.tick); jobs.delete(key); deps.working?.(a, id, false); }
    if (r.status === 'done') {
      const steps = r.steps ?? 1;
      deps.highlight?.([{ key: keyOf(a), id }], { steps, label: elementName(id) });
      if (cur && jk(cur.a, cur.id) === key) cur.lastSteps = steps;
    }
    if (mine()) paint(r.status === 'done' ? { done: true, instr, msg: r.msg } : { msg: r.msg, instr });
    else if (r.status === 'done') deps.toast?.(`${elementName(id)} 고쳤어요 — 이름표 「되돌리기」로 되돌릴 수 있어요`);
    else if (r.status !== 'cancel') deps.toast?.(`${elementName(id)}: ${r.msg}`);
    if (cur && jk(cur.a, cur.id) === key) cur.last = r.last ?? null;
  }
  return { open, close, get on() { return !!cur; }, get last() { return cur?.last ?? null; }, busy: (a, id) => jobs.has(jk(a, id)) };
}

// 요소 하나를 말로 고치는 엔진(12-07 elai 팝오버에서 뺌) — ① 규칙(quickElementEdit) ② 글자: 로컬 서버 /api/element-edit ③ 그림·로고: /api/kv-edit
//   run(a, id, instr, { signal, onBusy(msg) }) → { status: 'done'|'none'|'fail'|'cancel', msg, path, last }
//   deps 는 createElAi 와 같다 — ctxOf · apply · health · imageOf · applyImage · applyRegion · applyLook
export function createElementRunner(deps) {
  const kindOf = id => (id === 'kv' ? 'kv' : id === 'logo' ? 'logo' : 'text');
  const secs = ms => (ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`);
  async function run(a, id, instr, { signal, onBusy } = {}) {
    const kind = kindOf(id);
    const ctx = deps.ctxOf(a, id); if (!ctx) return { status: 'fail', msg: '요소를 찾지 못했어요' };
    const t0 = performance.now();
    const q = quickElementEdit({ ...ctx, kind, instr });
    if (q.ok) {
      const v = validateElementOps(q.ops, { ...ctx, kind });
      if (!Object.keys(v.ops).length) return { status: 'none', msg: v.notes.join(' · ') || '바꿀 게 없어요' };
      deps.apply(a, id, v.ops, `AI 「${instr}」`);
      const ms = Math.round(performance.now() - t0);
      return { status: 'done', path: 'rule', msg: `규칙으로 바로 · ${secs(ms)} — ${q.applied.join(' · ')}${v.notes.length ? ` · ${v.notes.join(' · ')}` : ''}`, applied: q.applied, last: { path: 'rule', ms, applied: q.applied, notes: v.notes } };
    }
    if (kind !== 'text') return runImage(a, id, kind, instr, q.reason, { signal, onBusy });
    const h = await deps.health();
    if (!h?.server || !h?.elementEdit) return { status: 'fail', msg: `이 지시는 로컬 앱(AI 서버)에서만 돼요 — 여기서 바로 되는 것: 굵게·얇게·크게·작게·색·정렬·자간·강약·한 줄로·「낱말」만 ~ (${q.reason})` };
    const started = Date.now();
    onBusy?.('AI가 고치는 중… 0s');
    try {
      const r = await fetch('/api/element-edit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...ctx, kind, instr }), signal });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return { status: 'fail', msg: `AI 수정 실패: ${j.error ?? r.status}` };
      if (!Object.keys(j.ops ?? {}).length) return { status: 'none', msg: `바꿀 게 없어요${j.notes?.length ? ` — ${j.notes.join(' · ')}` : ''}` };
      deps.apply(a, id, j.ops, `AI 「${instr}」`);
      const ms = Date.now() - started;
      return { status: 'done', path: 'ai', msg: `AI · ${(ms / 1000).toFixed(1)}s${j.note ? ` — ${j.note}` : ''}${j.notes?.length ? ` · ${j.notes.join(' · ')}` : ''}`, last: { path: 'ai', ms, serverMs: j.ms, note: j.note, notes: j.notes, ops: j.ops } };
    } catch (e) {
      if (e?.name === 'AbortError') return { status: 'cancel', msg: '취소했어요' };
      return { status: 'fail', msg: `AI 서버에 닿지 못했어요: ${e.message}` };
    }
  }
  async function runImage(a, id, kind, instr, reason, { signal, onBusy } = {}) {
    const h = await deps.health();
    if (!h?.server || !h?.kvEdit || !deps.imageOf || !deps.applyImage) return { status: 'fail', msg: `여기서 바로 되는 것: 크게·작게·왼쪽/오른쪽/위/아래로. 배경 제거 같은 그림 편집은 로컬 앱(Claude 연결)에서 돼요 (${reason})` };
    const image = deps.imageOf(a, id); if (!image) return { status: 'fail', msg: '이 요소의 그림을 찾지 못했어요' };
    const started = Date.now();
    onBusy?.('Claude가 그림을 보고 고치는 중… 0s');
    try {
      const ctx = deps.ctxOf(a, id), c0 = ctx ? { W: ctx.W, H: ctx.H, box: ctx.box, others: ctx.others, safe: ctx.safe } : null;
      const r = await fetch('/api/kv-edit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ instr, kind, image, roleName: elementName(id), ctx: c0 }), signal });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return { status: 'fail', msg: `AI 수정 실패: ${j.error ?? r.status}` };
      const ms = Date.now() - started, n = j.tries?.length ?? 0;
      const label = `AI 「${instr}」`, did = [];
      if (j.image) { await deps.applyImage(a, id, j.image, label); did.push('그림'); }
      if (j.region && deps.applyRegion?.(a, id, j.region, label)) did.push('영역');
      let notes = [];
      if (j.ops?.box) { const v = validateElementOps({ box: j.ops.box }, { ...(deps.ctxOf(a, id) ?? {}), kind }); notes = v.notes; if (v.ops.box) { deps.apply(a, id, { box: v.ops.box }, label); did.push('자리·크기'); } }
      if (j.ops?.look && deps.applyLook?.(a, id, j.ops.look, label)) did.push('외관');
      if (!did.length) return { status: 'none', msg: `그대로 뒀어요 — ${j.note ?? '할 수 없는 지시예요'}${notes.length ? ` · ${notes.join(' · ')}` : ''}${n ? ` (${n}번 시도)` : ''}`, last: { path: 'kv', ms, ok: false, tries: j.tries, note: j.note } };
      return { status: 'done', path: 'kv', steps: did.length, msg: `Claude · ${(ms / 1000).toFixed(0)}s · ${did.join('·')}${j.score != null ? ` · 검수 ${j.score}/5` : ''}${n > 1 ? ` · ${n}번째 시도` : ''} — ${j.note ?? ''}${notes.length ? ` · ${notes.join(' · ')}` : ''}`, last: { path: 'kv', ms, ok: true, did, score: j.score, tries: j.tries, note: j.note } };
    } catch (e) {
      if (e?.name === 'AbortError') return { status: 'cancel', msg: '취소했어요' };
      return { status: 'fail', msg: `AI 서버에 닿지 못했어요: ${e.message}` };
    }
  }
  return { run, kindOf };
}
