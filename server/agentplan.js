// 에이전트 대화 — 말 한 줄을 계획으로: POST /api/agent-plan (12-07 사용자 「소재를 고르지 않아도 알아서 자연어를 해석해 디자인」).
//   앱(app/agentchat.js)이 규칙으로 대상을 못 정할 때만 부른다. 입력은 core/agentchat.js agentPlanBody, 출력 { say, steps, ms, model }.
//   호출: 헤드리스 Claude Code(`claude -p`, 로그인 계정 — API 키 안 씀) · sonnet · effort low · 도구 없음
import { runClaudeCode, claudeCodeAvailable } from './freedesign.js';
import { agentPlanPrompt, parsePlan } from '../core/agentchat.js';
import { parseOpsJson } from '../core/elementai.js';

export const PLAN_MODEL = process.env.AGENT_PLAN_MODEL ?? 'sonnet';
export const PLAN_EFFORT = process.env.AGENT_PLAN_EFFORT ?? 'low';

export async function handleAgentPlan(req, res, { json, readBody, run = runClaudeCode }) {
  if (req.method !== 'POST') return false;
  let b; try { b = JSON.parse((await readBody(req)).toString('utf8')); } catch (e) { json(res, 400, { error: '본문 JSON 오류: ' + e.message }); return true; }
  if (!String(b.text ?? '').trim()) { json(res, 400, { error: '말이 비었어요' }); return true; }
  if (!Array.isArray(b.arts) || !b.arts.length) { json(res, 400, { error: '소재 목록이 비었어요' }); return true; }
  if (run === runClaudeCode) {
    const cc = await claudeCodeAvailable();
    if (!cc.ok) { json(res, 503, { error: 'claude 명령을 찾지 못했어요 — Claude Code 설치 후 서버를 다시 켜 주세요' }); return true; }
    if (cc.loggedIn === false) { json(res, 503, { error: 'Claude Code 로그인이 필요해요 — 터미널에서 claude auth login' }); return true; }
  }
  const ac = new AbortController();
  res.on('close', () => { if (!res.writableEnded) ac.abort(); });
  const t0 = Date.now();
  try {
    const r = await run(agentPlanPrompt({ history: [], selected: null, ...b }), { model: PLAN_MODEL, effort: PLAN_EFFORT, tools: false, timeoutMs: 90_000, signal: ac.signal });
    const plan = parsePlan(parseOpsJson(r.text), { keys: b.arts.map(a => a.key), selectedKey: b.selected?.key ?? null });
    json(res, 200, { ...plan, ms: Date.now() - t0, model: r.model ?? PLAN_MODEL });
  } catch (e) {
    if (e?.cancelled) { if (!res.writableEnded) json(res, 499, { error: '취소됨' }); return true; }
    console.error('[agent-plan]', e?.message ?? e);
    json(res, 500, { error: e?.message ?? String(e), ms: Date.now() - t0 });
  }
  return true;
}
