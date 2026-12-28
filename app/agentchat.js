// 에이전트 대화창(12-07 사용자 「피그마처럼 에이전트와 대화를 통해 수정」 → 「패널 우측으로 쓰는 게 낫겠다」).
//   오른쪽 패널의 「에이전트」 탭(디자인 옆). 아래 도구 막대의 에이전트 단추·⌘J 로도 그 탭을 연다.
//   오른쪽 패널은 고를 때마다 innerHTML 로 다시 그려지므로 대화창은 한 번 만든 노드를 그대로 다시 붙인다(mount) — 쓰던 글·대화가 유지된다.
//   말 한 줄 → core/agentchat.js readAgentInstr 로 대상(고른 소재·요소 / 「메인 문구」처럼 말한 요소 / 「모든 소재」)과 할 일을 읽고
//     · 모양 고치기 = 요소 AI 엔진(app/elai.js createElementRunner: 규칙 → 로컬 Claude) — 팝오버와 같은 길
//     · 「"…"로 바꿔」 = 글자 내용(캔버스 글자 고치기와 같은 길) · 「빼 줘」 = 요소 빼기
//   한 번 고칠 때마다 대화에 무엇을 했는지 한 줄 + 「되돌리기」(마지막 답에만). 대화는 캠페인마다 이 브라우저에 남는다(localStorage mbm-agent-chat:<캠페인 id>, 최근 60개).
//   API 키는 쓰지 않는다 — AI 단계는 로컬 서버의 Claude 계정(claude -p)만.
import { readAgentInstr, pickElement, agentSuggestions, josa, agentPlanBody, swapText } from '../core/agentchat.js';
import { elementName, parseElementId } from '../core/elementedit.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = id => `mbm-agent-chat:${id}`;
const MAX = 60;

// deps: { isOpen() → 에이전트 탭인가, campaign() → c, current() → { a, elId } | null, arts() → 대화로 고칠 수 있는 소재들, ids(a) → 요소 id 목록,
//         runner(createElementRunner), replaceText(a,id,text) → bool, omit(a,id) → bool, undo(), select(key, elId), label(a), keyOf(a) }
export function createAgentChat(deps) {
  const panel = document.createElement('aside');
  panel.id = 'agentPanel'; panel.setAttribute('aria-label', '에이전트');
  panel.innerHTML = `
    <div class="agLog" role="log" aria-live="polite"></div>
    <form class="agBox agForm"><textarea rows="2" placeholder="고칠 내용을 말해 주세요" aria-label="에이전트에게 말하기"></textarea>
      <div class="agBar"><div class="agTarget"></div><button type="submit" class="agSend" aria-label="보내기 (Enter)"></button></div>
    </form>`;
  const log = panel.querySelector('.agLog'), ta = panel.querySelector('textarea'), form = panel.querySelector('form'), sendBtn = panel.querySelector('.agSend'), tgt = panel.querySelector('.agTarget');
  let msgs = [], cid = null, busy = null;   // busy = { ac, started, tick }

  const load = id => { try { const a = JSON.parse(localStorage.getItem(KEY(id)) ?? '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
  const save = () => { if (!cid) return; try { localStorage.setItem(KEY(cid), JSON.stringify(msgs.slice(-MAX).map(m => ({ ...m, live: undefined })))); } catch {} };
  function syncCampaign() {
    const c = deps.campaign(); const id = c?.id ?? null;
    if (id === cid) return;
    cid = id; msgs = id ? load(id) : []; draw();
  }

  // ── 그리기 ── 12-07 사용자 「채팅 UI 도 참고」(피그마 Make 대화창): 내 말 = 오른쪽 작은 회색 말풍선, 에이전트 = 위에 「N초 동안 작업」 회색 한 줄 + 맨 글 + 한 일 한 줄(아이콘),
  //   작업 중엔 「작업 중 · N초」 + 지금 하는 일. 보내기 단추는 작업 중엔 멈추기(■). 대화는 위에서부터 쌓인다
  const ICO = {
    send: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3.5 7.5L8 3l4.5 4.5"/></svg>',
    stop: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="4.5" y="4.5" width="7" height="7" rx="1.5" fill="currentColor" stroke="none"/></svg>',
    step: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>',
    find: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4"/><path d="M10 10l3 3"/></svg>',
    undo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 10L3 7l3-3"/><path d="M3 7h6.5a3.5 3.5 0 010 7H8"/></svg>',
  };
  const took = ms => !(ms >= 0) ? '' : ms < 1000 ? '1초 안에 끝남' : `${Math.round(ms / 1000)}초 동안 작업`;
  function draw() {
    const lastUndo = [...msgs].reverse().find(m => m.who === 'agent' && m.steps > 0);
    const cur = deps.current(), role = cur?.elId ? parseElementId(cur.elId).role : null;
    log.innerHTML = msgs.length ? msgs.map(m => m.who === 'user'
      ? `<div class="agMsg user"><p>${esc(m.text)}</p></div>`
      : `<div class="agMsg agent${m.status ? ' ' + m.status : ''}">${m.ms != null ? `<span class="agTime">${took(m.ms)}</span>` : ''}<p>${esc(m.text)}</p>${m.meta ? `<div class="agStep">${ICO.step}<span>${esc(m.meta)}</span></div>` : ''}${m === lastUndo && m.live ? `<div class="agActs"><button type="button" class="agUndo" data-ag="undo">${ICO.undo}되돌리기</button></div>` : ''}</div>`).join('')
      : `<div class="agHello"><p>캔버스에서 소재나 글자를 고른 뒤 고칠 내용을 말해 주세요. 「메인 문구 더 굵게」처럼 요소 이름을 말해도 돼요.</p>
          <div class="agSugs">${agentSuggestions(role).map(s => `<button type="button" class="agSug" data-sug="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`;
    if (busy) log.insertAdjacentHTML('beforeend', `<div class="agMsg agent busy"><span class="agTime">작업 중 · <span class="agSec">${Math.round((Date.now() - busy.started) / 1000)}초</span></span><div class="agStep live">${ICO.find}<span class="agBusyTxt">${esc((busy.msg ?? '고치는 중…').replace(/\s*\d+s$/, ''))}</span></div></div>`);
    log.scrollTop = 1e9;
    drawTarget();
  }
  function drawTarget() {
    const cur = deps.current();
    tgt.innerHTML = (cur?.a
      ? `<span class="agChip" title="고칠 대상 — 캔버스에서 바꿀 수 있어요"><b>${esc(deps.label(cur.a))}</b>${cur.elId ? ` · ${esc(elementName(cur.elId))}` : ''}</span>`
      : `<span class="agChip none">캔버스에서 소재를 골라 주세요</span>`)
      + (msgs.length && !busy ? `<button type="button" class="agBtn" data-ag="clear" title="새 대화" aria-label="대화 지우고 새로 시작"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>` : '');
    sendBtn.innerHTML = busy ? ICO.stop : ICO.send;
    sendBtn.classList.toggle('stop', !!busy);
    sendBtn.setAttribute('aria-label', busy ? '멈추기 (Esc)' : '보내기 (Enter)');
  }
  const say = (who, text, extra = {}) => {
    const t = Date.now(), u = who === 'agent' ? [...msgs].reverse().find(m => m.who === 'user') : null;
    msgs.push({ who, text, t, ...(u ? { ms: t - u.t } : {}), ...extra }); save(); draw();
  };

  // ── 보내기 ── 말 → 계획(단계 목록) → 단계마다 실행.
  //   계획: 대상이 분명하면(고른 소재 + 요소, 또는 「모든 소재 메인 문구 …」) 규칙으로 한 단계.
  //         아니면(고른 것 없음 · 요소를 말하지 않음 · 막연한 말) 로컬 Claude 에게 계획을 받는다(/api/agent-plan).
  async function send(text) {
    text = String(text ?? '').trim(); if (!text || busy) return;
    syncCampaign();   // 대화는 캠페인마다 — 보내기 전에 지금 캠페인 기록을 불러 둔다
    const history = msgs.slice(-6);
    say('user', text);
    const c = deps.campaign(); if (!c) return say('agent', '열린 캠페인이 없어요.', { status: 'fail' });
    const r = readAgentInstr(text), cur = deps.current();
    const selRole = cur?.elId ? parseElementId(cur.elId).role : null, role = r.role ?? selRole;
    const ac = new AbortController(), started = Date.now();
    busy = { ac, started, msg: '고치는 중…' }; draw();
    deps.highlight?.([]); deps.busy?.(true);   // 12-07 지난 하이라이트는 지우고, 이 동안의 편집은 「다른 편집」으로 치지 않는다
    busy.tick = setInterval(() => { const el = log.querySelector('.agSec'); if (el) el.textContent = `${Math.round((Date.now() - started) / 1000)}초`; }, 1000);
    const setMsg = m => { if (busy) { busy.msg = m; draw(); } };
    const out = { done: 0, steps: 0, lines: [], metas: [], fails: [], touched: [] };
    let planSay = '', cancelled = false;
    try {
      let plan;
      const clear = !r.needPlan && role && (r.scope === 'all' || cur?.a);
      if (r.action === 'swap') plan = [{ targets: 'all', role: null, action: 'swap', from: r.from, text: r.text, instr: r.instr }];   // 12-28 문구 일부 바꾸기 = 그 글이 있는 모든 소재
      else if (clear) plan = [{ targets: r.scope === 'all' ? 'all' : [cur.a], role, action: r.action, instr: r.instr, text: r.text, elId: !r.role && cur?.elId ? cur.elId : null }];
      else {
        const h = await deps.health?.();
        if (!h?.server || !h?.agentPlan) { out.fails.push(role ? '먼저 캔버스에서 고칠 소재를 골라 주세요.' : '어느 요소를 고칠까요? 캔버스에서 글자나 그림을 고르거나 「메인 문구 …」처럼 말해 주세요. (Claude 가 연결된 로컬 앱이면 알아서 판단해요)'); plan = []; }
        else {
          setMsg('Claude 가 무엇을 고칠지 정하는 중…');
          const arts = deps.arts();
          const body = agentPlanBody({ text, history, selected: cur?.a ? { key: deps.keyOf(cur.a), elId: cur.elId } : null,
            arts: arts.map(a => ({ key: deps.keyOf(a), label: deps.label(a), W: deps.size(a).w, H: deps.size(a).h, elements: deps.elements(a) })) });
          const res = await fetch('/api/agent-plan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error ?? `계획 실패 (${res.status})`);
          planSay = j.say ?? '';
          const byKey = new Map(arts.map(a => [deps.keyOf(a), a]));
          plan = (j.steps ?? []).map(st => ({ ...st, targets: st.targets === 'all' ? 'all' : st.targets.map(k => byKey.get(k)).filter(Boolean) }));
          out.metas.push(`Claude 계획 · ${Math.round((j.ms ?? 0) / 100) / 10}초`);
        }
      }
      for (const st of plan) { const r1 = await runStep(st, { signal: ac.signal, setMsg }); merge(out, r1); if (r1.cancelled) { cancelled = true; break; } }
    } catch (e) {
      if (e?.name === 'AbortError') cancelled = true; else out.fails.push(`Claude 에 닿지 못했어요: ${e.message}`);
    } finally {
      clearInterval(busy?.tick); busy = null;
      deps.select(cur?.a ? deps.keyOf(cur.a) : null, cur?.elId ?? null);   // 여러 소재를 돈 뒤 처음 고른 것으로
      deps.busy?.(false);
    }
    // 12-07 사용자 「에이전트로 수정했으면 수정된 곳 하이라이팅하고 되돌리기도」 — 고친 요소를 캔버스에 표시 + 그 소재 이름표에 「되돌리기」
    if (out.done) deps.highlight?.(out.touched);
    if (cancelled) return say('agent', out.done ? `멈췄어요 — 그 전까지 ${out.lines.join(' ')}` : '멈췄어요.', { status: out.done ? 'done' : 'fail', steps: out.steps, live: !!out.done });
    if (!out.done) return say('agent', [planSay, out.fails[0] ?? '바꿀 게 없어요.'].filter(Boolean).join('\n'), { status: out.fails.length ? 'none' : 'none', meta: out.metas.join(' · ') });
    say('agent', [planSay, ...out.lines].filter(Boolean).join('\n'), { status: 'done', steps: out.steps, live: true, meta: [...out.metas, ...out.fails].filter(Boolean).join(' · ') });
  }
  function merge(o, r1) { if (r1.done) o.touched.push(...(r1.touched ?? [])); o.done += r1.done ? 1 : 0; o.steps += r1.steps ?? 0; if (r1.line) o.lines.push(r1.line); o.metas.push(...(r1.metas ?? [])); if (r1.fail) o.fails.push(r1.fail); }

  // 단계 하나 — { targets: 'all'|[소재], role, action, instr, text, elId? } → { done, steps, line, metas, fail, cancelled }
  async function runStep(st, { signal, setMsg }) {
    if (st.action === 'swap') return swapStep(st);
    const arts = st.targets === 'all' ? deps.arts().filter(a => pickElement(deps.ids(a), st.role)) : st.targets;
    const idOf = a => st.elId && deps.current()?.a === a ? st.elId : pickElement(deps.ids(a), st.role);
    const name = elementName(st.role);
    if (!arts.length) return { fail: `${josa(name, '이가')} 있는 소재를 찾지 못했어요` };
    const where = arts.length > 1 ? `소재 ${arts.length}개의` : `${deps.label(arts[0])}의`;
    if (st.action === 'replace') {
      // 12-28 노션 「에이전트 오류」(문구 수정이 소재 하나에만) — 대상 소재 모두에 같은 문구를 넣는다
      const ro = s => `「${s}」${/[가-힣]$/.test(s) ? josa(s, '으로로').slice(s.length) : '(으)로'}`;
      let n = 0, lastId = null; const touched = [];
      for (const a of arts) { const id = idOf(a); if (!id) continue; if (deps.replaceText(a, id, st.text)) { n++; lastId = id; touched.push({ key: deps.keyOf(a), id }); } }
      if (!n) { const id = idOf(arts[0]); return { fail: id ? `${josa(elementName(id), '은는')} 대화로 글자를 바꿀 수 없어요 — 왼쪽 매체 패널에서 고쳐 주세요` : `이 소재에는 ${josa(name, '이가')} 없어요` }; }
      return { done: true, steps: n, touched, line: `${n > 1 ? `소재 ${n}개의` : `${deps.label(arts.find(a => touched[0].key === deps.keyOf(a)))}의`} ${josa(elementName(lastId), '을를')} ${ro(st.text)} 바꿨어요.` };
    }
    if (st.action === 'omit') {
      let n = 0; const touched = []; for (const a of arts) { const id = idOf(a); if (id && deps.omit(a, id)) { n++; touched.push({ key: deps.keyOf(a), id: null }); } }   // 뺀 요소는 상자가 없어 소재 전체를 표시
      return n ? { done: true, steps: n, touched, line: `${n > 1 ? `소재 ${n}개에서` : `${deps.label(arts[0])}에서`} ${josa(name, '을를')} 뺐어요.` } : { fail: `${josa(name, '은는')} 뺄 수 없어요` };
    }
    // 모양 고치기 — 규칙으로 바로 된 지시만 나머지 소재에도(AI 는 소재 하나씩 · 수십 초). 규정으로 못 바꾸는 소재는 건너뛴다
    let done = 0, steps = 0, okFirst = null, firstFail = null, skipped = 0, stoppedAi = false, moved = null, blocked = '';
    const touched = [];
    for (const a of arts) {
      const id = idOf(a); if (!id) continue;
      if (okFirst && okFirst.path !== 'rule') { stoppedAi = true; break; }
      if (arts.length > 1) deps.select(deps.keyOf(a), id);
      const res = await deps.runner.run(a, id, st.instr, { signal, onBusy: setMsg });
      if (res.status === 'cancel') return { done: done > 0, steps, cancelled: true, line: done ? `${where} ${josa(name, '을를')} 고쳤어요.` : '' };
      if (res.status === 'done') {
        let n = res.steps ?? 1;
        setMsg('겹치는 곳이 없는지 보는 중…');
        const fix = deps.settle ? await deps.settle(a, id) : null;   // 다시 그려진 뒤 겹침 → 아래 글자 내리기, 못 맞추면 되돌림
        if (fix?.ok === false) { for (let i = 0; i < n; i++) deps.undo(); skipped++; blocked = fix.why; continue; }
        if (fix?.ok) { n += fix.steps; moved = fix.moved; }
        done++; steps += n; okFirst ??= res; touched.push({ key: deps.keyOf(a), id });
      } else { skipped++; firstFail ??= res; if (res.path === 'ai' || /로컬 앱|AI 서버/.test(res.msg ?? '')) break; }
    }
    if (!done) return { fail: blocked ? `그대로 뒀어요 — ${blocked}. 다른 줄을 줄이거나(「상세 조금 작게」) 덜 키워 볼까요?` : `${arts.length > 1 ? '' : `${deps.label(arts[0])} — `}${firstFail?.msg ?? '바꿀 게 없어요'}` };
    return { done: true, steps, touched, line: `${done > 1 || arts.length > 1 ? `소재 ${done}개의` : `${deps.label(arts[0])}의`} ${josa(name, '을를')} 고쳤어요 (${st.instr}).`,
      metas: [okFirst?.msg, moved ? `겹치지 않게 ${moved.join('·')}을(를) 아래로 옮겼어요` : '', blocked && arts.length > 1 ? '겹침 때문에 일부는 되돌렸어요' : '', skipped ? `규정 등으로 못 바꾼 소재 ${skipped}개는 그대로예요` : '', stoppedAi ? 'AI 수정은 소재 하나씩 해요 — 나머지는 그대로예요' : ''].filter(Boolean) };
  }

  // 12-28 문구 일부 바꾸기 — 「from」이 들어 있는 글자 요소마다 그 부분만 바꾼다(고른 것과 상관없이 모든 소재). 모양은 건드리지 않는다
  //   「2025년도」처럼 말했는데 소재엔 「2025년」만 있으면 끝의 「도」를 떼고 다시 찾는다
  function swapStep(st) {
    const arts = st.targets === 'all' || !st.targets ? deps.arts() : st.targets;
    const tries = [[st.from, st.text]];
    if (/도$/.test(st.from)) tries.push([st.from.slice(0, -1), st.text.replace(/도(?=\s|$)/, '')]);
    for (const [from, to] of tries) {
      let n = 0; const touched = [], arts1 = new Set();
      for (const a of arts) for (const e of deps.elements(a)) {
        if (!e.text || !e.text.includes(from) || String(e.id).includes(':') || /~\d/.test(String(e.id))) continue;   // 조각·줄은 건너뛴다(부모 요소에서 바꾼다)
        if (st.role && String(e.id).split('#')[0] !== st.role) continue;
        if (deps.replaceText(a, e.id, swapText(e.text, from, to))) { n++; arts1.add(a); touched.push({ key: deps.keyOf(a), id: e.id }); }
      }
      if (n) return { done: true, steps: n, touched, line: `「${from}」${josa(from, '을를').slice(from.length)} 「${to}」${/[가-힣]$/.test(to) ? josa(to, '으로로').slice(to.length) : '(으)로'} 바꿨어요 — 소재 ${arts1.size}개 · 글자 ${n}곳.` };
    }
    return { fail: `「${st.from}」${josa(st.from, '이가').slice(st.from.length)} 들어 있는 글자를 찾지 못했어요` };
  }

  // ── 이벤트 ──
  form.onsubmit = e => { e.preventDefault(); if (busy) { busy.ac.abort(); return; } const t = ta.value; ta.value = ''; send(t); };
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } e.stopPropagation(); });
  panel.addEventListener('keydown', e => { if (e.key === 'Escape' && busy) { e.preventDefault(); busy.ac.abort(); } });
  panel.onclick = e => {
    const s = e.target.closest('[data-sug]'); if (s) return send(s.dataset.sug);
    const b = e.target.closest('[data-ag]'); if (!b) return;
    const k = b.dataset.ag;
    if (k === 'clear') { if (busy) return; syncCampaign(); msgs = []; save(); draw(); ta.focus(); }
    else if (k === 'undo') undoLast();
  };
  // 마지막 에이전트 수정 되돌리기 — 대화창 버튼과 캔버스 이름표 「되돌리기」가 같이 쓴다
  function undoLast() {
    if (busy) return;
    syncCampaign();
    const m = [...msgs].reverse().find(x => x.who === 'agent' && x.steps > 0 && x.live); if (!m) return;
    deps.busy?.(true);
    try { for (let i = 0; i < m.steps; i++) deps.undo(); } finally { deps.busy?.(false); }
    m.live = false; deps.highlight?.([]); say('agent', '되돌렸어요.', { status: 'none' });
  }
  // 에이전트 수정 뒤 사람이 다른 편집을 하면 되돌리기 걸음 수가 어긋난다 — 그때부터는 대화창 「되돌리기」를 끈다(위쪽 ⌘Z 는 그대로)
  function expire() { syncCampaign(); let ch = false; for (const m of msgs) if (m.live) { m.live = false; ch = true; } if (ch) { save(); draw(); } }

  // 오른쪽 패널을 다시 그린 뒤 부른다 — 에이전트 탭이면 그 패널 밑에 대화창을 붙이고, 아니면 뗀다
  function mount(insp) {
    const on = !!deps.isOpen() && !!insp?.querySelector('.scope');
    insp?.classList.toggle('agentMode', on);
    if (!on) { panel.remove(); return; }
    if (panel.parentNode !== insp) { insp.appendChild(panel); syncCampaign(); draw(); }
    else drawTarget();
  }
  const focus = () => setTimeout(() => ta.focus(), 0);
  return {
    mount, send, focus, el: panel, undoLast, expire,
    get open() { return !!deps.isOpen(); },
    sync() { if (!panel.isConnected) return; syncCampaign(); if (!busy && !msgs.length) draw(); else drawTarget(); },
  };
}
