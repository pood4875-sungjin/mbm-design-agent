#!/usr/bin/env node
// 그래프 방식(단계별 감독관) 작은 시험 — 12-02 MPF 회의 「품질이 안 잡히면 그래프 방식(단계별 감독관) 검토」.
//   지금 방식(base): freeDesign 한 번 = 통째 설계 → 가이드 게이트 → 걸린 것만 재요청. 품질 신호(비어 보임·포인트색·덩어리감)는 참고로만 남는다.
//   그래프 방식(graph):
//     ① 배치 계획(AI, 그림 봄) → JSON 상자(키비주얼·글자 덩어리·로고) + 지면색·포인트색
//        감독 1(코드, 0초): 캔버스·안전 영역 안 · 덮는 면적(비어 보임) · 글자–주인공 겹침 · 로고 하한 · 포인트색/지면색이 KV 계열 → 걸리면 ①만 다시(최대 2번 더)
//     ② 조립(AI) = 지금 freeDesign 에 확정 배치안을 규칙 메모로 넣어 그대로 → 감독 2 = 기존 가이드 게이트(재요청 포함)
//     ③ 품질 감독(코드) = 렌더 측정의 참고 지적(비어 보임·덩어리감·포인트색·로고 작음 등) → 남으면 「그것만 고치기」 1번(freeRevise), 지적이 줄 때만 받는다
//   node scripts/graph-pilot.mjs <케이스,…> [--spec instagram-feed-1080] [--out _out/graph-pilot] [--only base|graph]
//   FREEDESIGN_CASES=<장부 폴더> 로 케이스 장부를 바꾼다. 결과: <out>/<케이스>--<base|graph>.{json,png} + _summary.json
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { ROOT, caseInput } from './lib/freedesign-case.mjs';
import { freeDesign, freeRevise, runClaudeCode, pickCompositions, compositionOf, measureFreeHtml, copyOptions, stripAssets } from '../server/freedesign.js';
import { kvPointHue, hexHsl, hueGap, LOGO_MIN } from '../core/aiquality.js';

const argv = process.argv.slice(2); const opt = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const caseIds = (argv[0] ?? '').split(',').filter(Boolean);
if (!caseIds.length) { console.error('사용: node scripts/graph-pilot.mjs <케이스,…> [--spec 규격] [--out 폴더] [--only base|graph]'); process.exit(2); }
const specId = opt('--spec', 'instagram-feed-1080'), only = opt('--only', null);
const out = path.resolve(opt('--out', path.join(ROOT, '_out/graph-pilot'))); mkdirSync(out, { recursive: true });

// ── 감독 1: 배치안 검사(코드) ─────────────────────────────────────────────
const QUALITY_HINT = /비어 보임|덩어리감|포인트색|지면색|여백이 너무 넓음|위 여백이 너무 넓음|로고 작음|타이포 강조/;
const area = b => Math.max(0, b.w) * Math.max(0, b.h);
const inter = (a, b) => area({ w: Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h: Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) });
function coverage(boxes, W, H, grid = 24) { let c = 0; for (let gy = 0; gy < grid; gy++) for (let gx = 0; gx < grid; gx++) { const px = (gx + 0.5) * W / grid, py = (gy + 0.5) * H / grid; if (boxes.some(b => b && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h)) c++; } return c / grid / grid; }
// 주인공 상자(그림 비율 좌표, 가운데 기준) → 캔버스 좌표. contain 이면 그림이 상자 안에 원본 비율로, cover 면 상자를 덮게 그린다고 본다
function focusBox(plan, kvMeta) {
  const f = kvMeta?.focus; const k = plan.kv; if (!f || !k || !kvMeta?.ar) return null;
  const ar = kvMeta.ar, boxAr = k.w / k.h; let iw, ih;
  if ((k.fit ?? 'contain') === 'cover' ? ar > boxAr : ar < boxAr) { ih = k.h; iw = ih * ar; } else { iw = k.w; ih = iw / ar; }
  const ix = k.x + (k.w - iw) / 2, iy = k.y + (k.h - ih) / 2;
  return { x: ix + (f.x - f.w / 2) * iw, y: iy + (f.y - f.h / 2) * ih, w: f.w * iw, h: f.h * ih };
}
export function planIssues(plan, { W, H, safe, kvMeta, logoAr, palette, composition }) {
  const out = [];
  if (!plan || typeof plan !== 'object') return ['배치안 JSON 이 없음'];
  for (const k of ['kv', 'text']) { const b = plan[k]; if (!b || ![b.x, b.y, b.w, b.h].every(Number.isFinite)) out.push(`${k} 상자 값이 없음(x,y,w,h 숫자)`); }
  if (out.length) return out;
  for (const k of ['kv', 'text', 'logo']) { const b = plan[k]; if (!b) continue; if (k !== 'kv' && (b.x < -1 || b.y < -1 || b.x + b.w > W + 1 || b.y + b.h > H + 1)) out.push(`${k} 상자가 캔버스(${W}×${H}) 밖으로 나감`); }
  if (safe) { const t = plan.text; if (t.x < safe.left - 1 || t.y < safe.top - 1 || t.x + t.w > W - safe.right + 1 || t.y + t.h > H - safe.bottom + 1) out.push(`글자 덩어리가 안전 여백(${safe.left}px) 밖 — 가장자리에서 ${safe.left}px 이상 띄운다`);
    const l = plan.logo; if (l && (l.x < safe.left - 1 || l.y < safe.top - 1 || l.x + l.w > W - safe.right + 1 || l.y + l.h > H - safe.bottom + 1)) out.push(`로고가 안전 여백(${safe.left}px) 밖`); }
  const kvClip = { x: Math.max(0, plan.kv.x), y: Math.max(0, plan.kv.y), w: Math.min(W, plan.kv.x + plan.kv.w) - Math.max(0, plan.kv.x), h: Math.min(H, plan.kv.y + plan.kv.h) - Math.max(0, plan.kv.y) };
  const cov = coverage([kvClip, plan.text, plan.logo], W, H);
  if (cov < 0.6) out.push(`비어 보임: 키비주얼·글자·로고가 덮는 면적 ${Math.round(cov * 100)}% < 60% — 그림이나 글자 덩어리를 키워 빈 자리를 없앤다(11-25 「비어 보임」)`);
  if (area(plan.text) < W * H * 0.12) out.push(`글자 덩어리가 너무 작음(캔버스의 ${Math.round(area(plan.text) / W / H * 100)}% < 12%) — 메인이 또렷하게 읽히는 크기로`);
  // 12-02 2회차: 주인공 감독 — 장부 주인공 좌표(meta.focus)가 있으면 그것, 사진처럼 비어 있으면 계획이 낸 subject 상자. 둘 다 본다
  const subs = [focusBox(plan, kvMeta), plan.subject && [plan.subject.x, plan.subject.y, plan.subject.w, plan.subject.h].every(Number.isFinite) ? plan.subject : null].filter(Boolean);
  if (!subs.length) out.push('subject 상자가 없음 — 키비주얼 주인공(사람·사물 본체)이 캔버스에서 놓일 자리를 x,y,w,h 로');
  for (const sb of subs) {
    const vis = inter(sb, { x: 0, y: 0, w: W, h: H }) / Math.max(1, area(sb)); if (vis < 0.85) out.push(`주인공이 잘림: 캔버스 안에 ${Math.round(vis * 100)}%만 보임(< 85%) — 키비주얼 상자를 옮기거나 줄여 주인공을 다 보이게`);
    const o = inter(sb, plan.text) / Math.max(1, area(plan.text)); if (o > 0.15) out.push(`글자 덩어리가 주인공을 ${Math.round(o * 100)}% 가림(> 15%) — 주인공을 피해 글자 자리를 옮긴다`);
  }
  if (plan.logo && logoAr) { const vw = Math.min(plan.logo.w, plan.logo.h * logoAr), vh = vw / logoAr;
    if (logoAr >= LOGO_MIN.wideAr && vw < W * LOGO_MIN.wideW) out.push(`로고 작음: 가로형 로고 보이는 폭 ${Math.round(vw)}px < ${Math.round(W * LOGO_MIN.wideW)}px(캔버스 폭 16%)`);
    if (logoAr < LOGO_MIN.wideAr && vh < Math.min(W, H) * LOGO_MIN.compactH) out.push(`로고 작음: 덩어리형 로고 보이는 높이 ${Math.round(vh)}px < ${Math.round(Math.min(W, H) * LOGO_MIN.compactH)}px`); }
  if (plan.logo && logoAr && Number.isFinite(plan.mainPx)) { const vw = Math.min(plan.logo.w, plan.logo.h * logoAr); if (vw > plan.mainPx * 2.4 + 1) out.push(`로고 보이는 폭 ${Math.round(vw)}px 가 메인 글자(${plan.mainPx}px) × 2.4 = ${Math.round(plan.mainPx * 2.4)}px 상한을 넘음 — 조립에서 줄어든다. 메인을 키우거나 로고를 상한 안으로`); }
  else if (plan.logo && !Number.isFinite(plan.mainPx)) out.push('mainPx(메인 글자 크기 px)가 없음');
  const kp = kvPointHue(palette);
  const pt = hexHsl(plan.point); if (kp && pt && pt.s >= 0.3) { const fam = [kp, ...(palette ?? []).slice(0, 2).map(hexHsl).filter(c => c && c.s >= 0.25)]; if (Math.min(...fam.map(f => hueGap(pt.h, f.h))) > 45) out.push(`포인트색 ${plan.point} 이 KV 주 색상 ${kp.hex} 계열과 멂 — KV 계열의 밝기 변주로`); }
  const gd = hexHsl(plan.ground); if (gd && palette?.length && gd.s >= 0.45 && gd.l > 0.2 && gd.l < 0.8) { const pal = palette.map(hexHsl).filter(Boolean); if (Math.min(...pal.map(p => hueGap(p.h, gd.h))) > 50) out.push(`지면색 ${plan.ground} 이 KV 와 멂 — KV 계열 또는 무채로`); }
  return out;
}

// ── ① 배치 계획 프롬프트 ────────────────────────────────────────────────
function planPrompt(inp, comp, { prev = null, issues = null } = {}) {
  const r = inp.rules, W = r.w, H = r.h, sa = r.safeArea ?? {}, m = inp.kv?.meta ?? {};
  const copy = copyOptions(inp.brief ?? {}, inp.specId);
  const L = [];
  L.push(`# 채용 광고 ${W}×${H} — 1단계: 배치 계획만 (HTML 은 다음 단계)`);
  L.push(`첫 번째 그림은 키비주얼(가로:세로 ${(m.ar ?? 1).toFixed(2)}, 종류 ${m.kind ?? m.field?.kind ?? '?'})${inp.logo ? ', 두 번째 그림은 로고' : ''}.`);
  L.push(`구성: ${comp.name} — ${comp.hint}`);
  L.push(`글감(대략): 메인 후보 「${(copy.main ?? [])[0] ?? ''}」 · 서브 「${(copy.sub ?? [])[0] ?? ''}」 · 접수기간·모집직무 정보 2~3줄.`);
  L.push(`안전 여백: 글자·로고는 가장자리에서 ${sa.left ?? 43}px 안쪽.`);
  L.push(`KV 대표색: ${(m.colors ?? []).slice(0, 4).join(' ')}`);
  L.push('');
  L.push('## 하지 말 것');
  L.push('- 빈 자리가 크게 남는 배치(키비주얼·글자·로고가 캔버스의 60% 이상을 덮게)');
  L.push('- 글자 덩어리가 그림의 주인공(사람·사물 본체)을 가리는 배치');
  L.push('- 로고를 작게(가로로 긴 로고는 폭이 캔버스 폭의 16% 이상, 덩어리형은 높이가 짧은 변의 5% 이상)');
  L.push('- KV 와 먼 포인트색·지면색(포인트색은 KV 주 색상 계열의 밝기 변주, 지면은 KV 계열이나 무채)');
  L.push('- 「글자 왼쪽 · 키비주얼 오른쪽」을 세로 직선으로 반 나눈 단순 분할');
  L.push('- 키비주얼을 잘라 쓰면서 주인공(사람·사물 본체)이 잘리거나 빠지는 배치(주인공은 85% 이상 캔버스 안에) — 사진은 하늘·빈 바닥만 남기지 않는다');
  L.push('- 로고 보이는 폭이 메인 글자 크기 × 2.4 를 넘는 배치(넘으면 조립에서 줄어든다)');
  if (prev && issues?.length) { L.push(''); L.push('## 이전 배치안이 감독 검사에서 걸렸다 — 아래만 고친다'); L.push('```json'); L.push(JSON.stringify(prev)); L.push('```'); for (const i of issues) L.push(`- ${i}`); }
  L.push('');
  L.push('## 출력 — JSON 코드 블록 하나만(px, 캔버스 왼쪽 위 기준). 다른 말 없이');
  L.push('```json');
  L.push(`{"kv":{"x":0,"y":0,"w":${W},"h":${H},"fit":"cover|contain"},"text":{"x":..,"y":..,"w":..,"h":..,"align":"left|center"},"logo":{"x":..,"y":..,"w":..,"h":..},"ground":"#RRGGBB","point":"#RRGGBB","subject":{"x":..,"y":..,"w":..,"h":..},"mainPx":..,"reason":"한 줄"}`);
  L.push('```');
  L.push('- kv 상자는 캔버스 밖으로 넘쳐도 된다(잘라 쓰기). text 상자는 메인·서브·정보를 모두 담는 글자 덩어리 전체.');
  L.push('- subject = 키비주얼 주인공이 이 배치에서 캔버스 위에 놓이는 상자(캔버스 px). mainPx = 메인 글자 크기(px).');
  return L.join('\n');
}
const parsePlan = t => { const m = /```(?:json)?\s*([\s\S]*?)```/.exec(String(t ?? '')) ?? /(\{[\s\S]*\})/.exec(String(t ?? '')); try { return JSON.parse(m[1]); } catch { return null; } };
const planNotes = p => [
  `(12-02 그래프 시험) 확정 배치안 — 1단계 감독을 통과한 값이다. 상자 위치·크기를 ±3% 안에서 그대로 쓴다: 키비주얼 x${Math.round(p.kv.x)} y${Math.round(p.kv.y)} ${Math.round(p.kv.w)}×${Math.round(p.kv.h)}(${p.kv.fit ?? 'cover'}) · 글자 덩어리 x${Math.round(p.text.x)} y${Math.round(p.text.y)} ${Math.round(p.text.w)}×${Math.round(p.text.h)}(${p.text.align ?? 'left'} 정렬)${Number.isFinite(p.mainPx) ? ` · 메인 글자 약 ${Math.round(p.mainPx)}px` : ''}${p.logo ? ` · 로고 x${Math.round(p.logo.x)} y${Math.round(p.logo.y)} ${Math.round(p.logo.w)}×${Math.round(p.logo.h)}` : ''}`,
  `(12-02 그래프 시험) 지면색 ${p.ground} · 포인트색 ${p.point} — 하이라이트·태그·강조 글자는 이 포인트색의 밝기 변주로만`,
];

async function finalMeasure(inp, html, name) {
  if (!html) return null;
  for (let k = 0; k < 3; k++) {   // 헤드리스 Chrome 이 동시 실행 중 가끔 비정상 종료(코드 2) — 다시 잰다
    try { const g = await measureFreeHtml(inp, html, out, name); return g ? { png: g.png, issues: g.issues, hints: g.hints } : null; }
    catch (e) { if (k === 2) return { error: String(e?.message ?? e).slice(0, 200), issues: [], hints: [] }; }
  }
}
// 12-02 2회차: 「배치안대로 됐나」 감독 — 조립 결과 실측(글자 덩어리·로고 보이는 크기)을 계획과 비교
function conformIssues(plan, a, logoAr) {
  const out = []; const m = a?.measure; if (!plan || !m) return out;
  const tb = (m.texts ?? []).filter(t => t.role !== 'notice' && t.bbox).map(t => t.bbox);
  if (tb.length) { const L = Math.min(...tb.map(b => b.x)), T = Math.min(...tb.map(b => b.y)), R = Math.max(...tb.map(b => b.x + b.w)), B = Math.max(...tb.map(b => b.y + b.h)); const u = { x: L, y: T, w: R - L, h: B - T };
    const iou = inter(u, plan.text) / Math.max(1, area(u) + area(plan.text) - inter(u, plan.text)); if (iou < 0.4) out.push(`배치안과 다름: 글자 덩어리 실측 x${Math.round(u.x)} y${Math.round(u.y)} ${Math.round(u.w)}×${Math.round(u.h)} — 계획 x${Math.round(plan.text.x)} y${Math.round(plan.text.y)} ${Math.round(plan.text.w)}×${Math.round(plan.text.h)}(겹침 ${Math.round(iou * 100)}%)`); }
  const lb = m.logo?.bbox; if (plan.logo && lb && logoAr) { const vw = Math.min(lb.w, lb.h * logoAr), pw = Math.min(plan.logo.w, plan.logo.h * logoAr); if (vw < pw * 0.8) out.push(`배치안과 다름: 로고 보이는 폭 ${Math.round(vw)}px — 계획 ${Math.round(pw)}px(메인 글자를 키워 상한 안에서 로고를 계획 크기로)`); }
  return out;
}
const callsOf = r => (r?.calls ?? []).map(c => ({ kind: c.kind, ms: c.ms, model: c.model }));

async function runBase(inp, comp, caseId) {
  const t0 = Date.now(); let r = null, err = null;
  try { r = await freeDesign({ ...inp, styles: [comp.id], n: 1, review: false, thirdTry: true }, {}); } catch (e) { err = String(e?.message ?? e); }
  const v = r?.variants?.[0];
  const fin = await finalMeasure(inp, v?.html, `${caseId}--base`);
  return { mode: 'base', caseId, comp: comp.id, ok: !!v?.ok, ms: Date.now() - t0, calls: callsOf(r), errors: v?.errors ?? [err], fin, html: v?.html ? stripAssets(v.html, { kv: inp.kv?.dataUrl, logo: inp.logo?.dataUrl }) : null };
}

async function runGraph(inp, comp, caseId) {
  const t0 = Date.now(); const r = inp.rules, W = r.w, H = r.h, sa = r.safeArea ?? {};
  const images = [{ name: 'kv', dataUrl: inp.kv.dataUrl }, ...(inp.logo ? [{ name: 'logo', dataUrl: inp.logo.dataUrl }] : [])];
  const logoAr = inp._logoAr ?? null;
  const ctx = { W, H, safe: { top: sa.top ?? 43, right: sa.right ?? 43, bottom: sa.bottom ?? 43, left: sa.left ?? 43 }, kvMeta: inp.kv.meta, logoAr, palette: inp.kv.meta?.colors ?? [], composition: comp.id };
  const steps = []; const calls = [];
  // ① 배치 계획 + 감독 1
  let plan = null, issues = null, prev = null;
  for (let k = 0; k < 3; k++) {
    const p = planPrompt(inp, comp, { prev, issues });
    const t = Date.now(); let res;
    try { res = await runClaudeCode(p, { images, imageMode: 'stream', tools: false, effort: 'low', timeoutMs: 240_000 }); }
    catch (e) { steps.push({ node: 'plan', try: k + 1, error: String(e?.message ?? e) }); calls.push({ kind: 'plan', ms: Date.now() - t, failed: true }); continue; }
    calls.push({ kind: 'plan', ms: res.ms ?? Date.now() - t, model: res.model ?? null });
    const cand = parsePlan(res.text); const iss = planIssues(cand, ctx);
    steps.push({ node: 'plan', try: k + 1, plan: cand, issues: iss });
    prev = cand; issues = iss;
    if (!iss.length) { plan = cand; break; }
  }
  if (!plan && prev && !planIssues(prev, ctx).some(i => /값이 없음|JSON/.test(i))) plan = prev;   // 3번 다 걸려도 형식이 맞으면 마지막 안으로 진행(남은 지적은 기록)
  // ② 조립(기존 freeDesign + 확정 배치안) — 감독 2 = 기존 가이드 게이트
  const rules = plan ? { ...r, notes: [...(r.notes ?? []), ...planNotes(plan)] } : r;
  let v = null, res2 = null, err = null;
  try { res2 = await freeDesign({ ...inp, rules, styles: [comp.id], n: 1, review: false, thirdTry: true }, {}); v = res2.variants?.[0]; } catch (e) { err = String(e?.message ?? e); }
  calls.push(...callsOf(res2));
  steps.push({ node: 'build', ok: !!v?.ok, errors: v?.errors ?? [err], hints: v?.gate?.hints ?? [] });
  // ③ 품질 감독 — 참고 지적이 남으면 그것만 고치기 1번, 지적이 줄 때만 받는다
  let html = v?.html ?? null, ok = !!v?.ok;
  let c0 = []; if (ok && plan) { try { const g = await measureFreeHtml(inp, html, out, `${caseId}--graph-build`); c0 = conformIssues(plan, g?.audit, logoAr); } catch {} }
  steps.push({ node: 'conform', issues: c0 });
  const q0 = [...(v?.gate?.hints ?? []).filter(h => QUALITY_HINT.test(h)), ...c0];
  if (ok && q0.length) {
    let rv = null;
    try { rv = await freeRevise({ ...inp, rules, prev: { html }, prompt: `품질·배치안 감독 지적만 고친다 — 구성·문구는 그대로:\n${q0.map(h => `- ${h}`).join('\n')}` }, {}); } catch (e) { steps.push({ node: 'quality', error: String(e?.message ?? e) }); }
    calls.push(...callsOf(rv));
    const w = rv?.variants?.[0]; let c1 = []; if (w?.ok && plan) { try { const g = await measureFreeHtml(inp, w.html, out, `${caseId}--graph-revise`); c1 = conformIssues(plan, g?.audit, logoAr); } catch {} }
    const q1 = [...(w?.gate?.hints ?? []).filter(h => QUALITY_HINT.test(h)), ...c1];
    const take = !!w?.ok && q1.length < q0.length;
    steps.push({ node: 'quality', before: q0, after: q1, ok: !!w?.ok, taken: take });
    if (take) html = w.html;
  } else steps.push({ node: 'quality', before: q0, skipped: !ok ? '조립 반려' : '지적 없음' });
  const fin = await finalMeasure(inp, html, `${caseId}--graph`);
  return { mode: 'graph', caseId, comp: comp.id, ok, ms: Date.now() - t0, calls, plan, steps, errors: v?.errors ?? [err], fin, html: html ? stripAssets(html, { kv: inp.kv?.dataUrl, logo: inp.logo?.dataUrl }) : null };
}

const summary = [];
const CONC = Math.max(1, Number(opt('--conc', 2)) || 2); let nextCase = 0;
const worker = async () => { while (nextCase < caseIds.length) await runCase(caseIds[nextCase++]); };
async function runCase(caseId) {
  const inp = caseInput(caseId, specId);
  const lm = inp.logo ? (await import('./lib/freedesign-case.mjs')).caseOf(caseId).c.logoMeta?.px : null; inp._logoAr = lm ? lm[0] / lm[1] : null;
  const comp = compositionOf(pickCompositions(inp.kv?.meta ?? null, inp.rules, 1)[0]);
  const jobs = [only !== 'graph' && runBase(inp, comp, caseId), only !== 'base' && runGraph(inp, comp, caseId)].filter(Boolean);
  for (const rec of await Promise.all(jobs)) {
    writeFileSync(path.join(out, `${caseId}--${rec.mode}.json`), JSON.stringify(rec, null, 1));
    const q = (rec.fin?.hints ?? []).filter(h => QUALITY_HINT.test(h));
    const line = { caseId, mode: rec.mode, comp: rec.comp, ok: rec.ok, sec: Math.round(rec.ms / 1000), calls: rec.calls.length, gateIssues: rec.fin?.issues?.length ?? null, qualityHints: q.length, hints: q, png: rec.fin?.png ? path.relative(out, rec.fin.png) : null };
    summary.push(line); console.log(`${caseId} ${rec.mode}: ${rec.ok ? '통과' : '반려'} · ${line.sec}s · 호출 ${line.calls} · 게이트 ${line.gateIssues} · 품질 지적 ${line.qualityHints}`);
  }
}
await Promise.all(Array.from({ length: CONC }, worker));
writeFileSync(path.join(out, '_summary.json'), JSON.stringify(summary, null, 1));
