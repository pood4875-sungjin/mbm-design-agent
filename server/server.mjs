#!/usr/bin/env node
// B 트랙 로컬 서버 — 정적 앱(저장소 전체, 캐시 없음) + POST /api/design (Claude 호출). 키는 서버만 안다.
//   node server/server.mjs [포트=4796]
//   키 찾는 순서: 환경변수 ANTHROPIC_API_KEY → server/.env (ANTHROPIC_API_KEY=…) → app/config.local.js (window.MBM_API_KEY) — 셋 다 gitignore
//   유료 호출은 /api/design 뿐이다. 앱이 「B 생성」 버튼을 눌렀을 때만 부른다.
import http from 'node:http';
import { readFileSync, existsSync, statSync, createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeClient, designLayout, analyzeKv, analyzeKvCli, ANALYZE_MODEL } from './design.js';
import { freeDesign, claudeCodeAvailable, enginesAvailable, API_ENGINE_ENABLED } from './freedesign.js';   // 자유 디자인(헤드리스 Claude Code 또는 API)
import { handleFreeLoop } from './freeloop.js';   // 자유 시안 평가 루프(/api/freeprefs · /api/freeloop/*) — 11-05 취향 학습
import { handleFreeJobs, handleFreeExtra } from './freejobs.js';   // 「AI 추가 제안」 백그라운드 작업(/api/freedesign/jobs) — 11-06 · 즉시 수정·통계(/api/freedesign/quick·stats) — 11-09
import { DEFAULT_MODEL, PRICES } from '../core/trackb/cost.js';
import { handleElementEdit } from './elementedit.js';
import { handleAgentPlan } from './agentplan.js';
import { handleKvEdit } from './kvedit.js';   // 11-10 저녁: 그림·로고 말로 고치기(배경 제거 — Claude 판단·검수 + 로컬 누끼 도구)
import { handleClaudeLink } from './claudelink.js';   // 11-10 개인 Claude 계정 연결(CLI) — 상태·로그인·그림 종류 판단·일반 질문   // 요소 하나 말로 고치기(11-10 — 캔버스 AI 아이콘)

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 4796);

function loadKey() {
  if (process.env.ANTHROPIC_API_KEY?.trim()) return { key: process.env.ANTHROPIC_API_KEY.trim(), from: '환경변수' };
  const env = path.join(HERE, '.env');
  if (existsSync(env)) {
    const m = /^\s*ANTHROPIC_API_KEY\s*=\s*["']?([^"'\s#]+)/m.exec(readFileSync(env, 'utf8'));
    if (m) return { key: m[1], from: 'server/.env' };
  }
  const local = path.join(ROOT, 'app/config.local.js');
  if (existsSync(local)) {
    const m = /MBM_API_KEY\s*=\s*['"](sk-ant-[A-Za-z0-9_-]{20,})['"]/.exec(readFileSync(local, 'utf8'));
    if (m) return { key: m[1], from: 'app/config.local.js' };
  }
  return { key: '', from: '없음' };
}
// 루프 묶음 PNG 렌더(헤드리스 Chrome, scripts/lib/freedesign-renderer.mjs) — 없으면 png 없이 진행
let _render = null; const loopRender = (e, dir) => { if (!_render) throw new Error('렌더러 미적재'); return _render(e, dir); };
import('../scripts/lib/freedesign-renderer.mjs').then(m => { _render = m.renderFree; }).catch(e => console.warn('[freeloop] 렌더러 적재 실패(png 없이 진행):', e.message));
const KEY = loadKey();
const client = KEY.key ? makeClient(KEY.key) : null;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon' };

const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const readBody = req => new Promise((ok, no) => { const c = []; let n = 0; req.on('data', d => { n += d.length; if (n > 40 * 1024 * 1024) { no(new Error('본문이 40MB 를 넘습니다')); req.destroy(); } c.push(d); }); req.on('end', () => ok(Buffer.concat(c))); req.on('error', no); });

export const markServer = html => html.replace('/*MBM_RUNTIME*/null', "'server'");
function serveStatic(req, res) {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/v\/[^/]+\//, '/');   // scripts/serve.py 와 같은 /v/<값>/ 벗기기
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (p === '/app/config.local.js' && !existsSync(file)) { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); return res.end('// config.local.js 없음 — 키는 server/.env 나 환경변수에서\n'); }
  if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('404 ' + p); }
  res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store, max-age=0' });
  // 11-17 서버 표시(app/runtime.js) — html 의 자리표시를 'server' 로: 앱이 첫 그리기 전에 「AI 켬」을 안다(공개 링크는 그대로 null = 규칙판)
  if (path.extname(file).toLowerCase() === '.html') return res.end(markServer(readFileSync(file, 'utf8')));
  createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'GET' && u.pathname === '/api/health') {
      const cc = await claudeCodeAvailable();
      return json(res, 200, { ok: true, hasKey: !!client, keyFrom: KEY.from, model: DEFAULT_MODEL, analyzeModel: ANALYZE_MODEL, models: Object.entries(PRICES).map(([id, p]) => ({ id, label: p.label, in: p.in, out: p.out })), freedesign: { claudeCode: cc.ok, version: cc.version, loggedIn: cc.loggedIn, api: API_ENGINE_ENABLED && !!client, engines: enginesAvailable({ client, cc: cc.ok }), jobs: true, modes: ['suggest', 'revise', 'spread'], quick: true, stats: true }, elementEdit: true, kvEdit: true, agentPlan: true });
    }
    if (u.pathname.startsWith('/api/claude/') || u.pathname === '/api/kvjudge') { if (await handleClaudeLink(req, res, u, { json, readBody })) return; }
    if (u.pathname === '/api/element-edit') { if (await handleElementEdit(req, res, { json, readBody })) return; }
    if (u.pathname === '/api/agent-plan') { if (await handleAgentPlan(req, res, { json, readBody })) return; }   // 12-07 에이전트 대화 — 말 → 계획
    if (u.pathname === '/api/kv-edit') { if (await handleKvEdit(req, res, { json, readBody })) return; }
    if (u.pathname === '/api/freedesign/quick' || u.pathname === '/api/freedesign/stats') { if (await handleFreeExtra(req, res, u, { json, readBody })) return; }   // 즉시 수정(LLM 없음)·속도 통계 — 11-09
    if (u.pathname.startsWith('/api/freedesign/jobs')) { if (await handleFreeJobs(req, res, u, { json, readBody, client, freeDesign })) return; }   // 백그라운드 작업(큐) — 아래 동기 호출과 같은 엔진
    if (req.method === 'POST' && u.pathname === '/api/freedesign') {   // 자유 디자인 — engine 'claude-code'(로그인 계정, 키 없음) | 'api'(키 있을 때)
      let body; try { body = JSON.parse((await readBody(req)).toString('utf8')); } catch (e) { return json(res, 400, { error: '본문 JSON 오류: ' + e.message }); }
      if (body.engine === 'api' && !API_ENGINE_ENABLED) body.engine = 'claude-code';   // API 경로는 FREEDESIGN_API=1 일 때만(11-09)
      if (body.engine === 'api' && !client) return json(res, 503, { error: 'API 키가 없습니다 — engine:"claude-code" 를 쓰거나 server/.env 에 ANTHROPIC_API_KEY=… 를 넣고 서버를 다시 켜 주세요' });
      if (body.engine !== 'api') { const cc = await claudeCodeAvailable(); if (!cc.ok) return json(res, 503, { error: 'claude 명령을 찾지 못했습니다 — Claude Code 설치 후 서버를 다시 켜 주세요' }); if (cc.loggedIn === false) return json(res, 503, { error: 'Claude Code 가 로그인돼 있지 않습니다 — 터미널에서 `claude auth login` 한 번' }); }
      try { const out = await freeDesign(body, { client }); return json(res, 200, out); }
      catch (e) { console.error('[freedesign]', e?.message ?? e); return json(res, 500, { error: e?.message ?? String(e) }); }
    }
    if (req.method === 'POST' && u.pathname === '/api/analyze') {   // 하이브리드: 그림 판단 1회(캠페인당)
      let body; try { body = JSON.parse((await readBody(req)).toString('utf8')); } catch (e) { return json(res, 400, { error: '본문 JSON 오류: ' + e.message }); }
      // 11-10: 키가 없으면(또는 engine 'claude-code') 개인 Claude 계정(CLI)으로 — 사용자 「API 빼고 CLI」
      // 11-10 결정 「지금은 로컬 앱 · 로그인 기반, API 는 나중에」: server/.env 에 키가 있어도 Claude 계정(CLI)이 먼저. API 는 ANALYZE_ENGINE=api 이거나 engine:'api' 로 부를 때만
      if (!client || (body.engine !== 'api' && process.env.ANALYZE_ENGINE !== 'api')) { try { return json(res, 200, await analyzeKvCli(body)); } catch (e) { const { friendlyError } = await import('./claudelink.js'); const f = friendlyError(e); console.error('[analyze cli]', f.error); return json(res, f.code, { error: f.error }); } }
      try { const out = await analyzeKv(client, body); return json(res, 200, out); }
      catch (e) { console.error('[analyze]', e?.status ?? '', e?.message ?? e); return json(res, e?.status && e.status >= 400 && e.status < 600 ? e.status : 500, { error: e?.message ?? String(e) }); }
    }
    if (req.method === 'POST' && u.pathname === '/api/design') {
      if (!client) return json(res, 503, { error: 'API 키가 없습니다 — server/.env 에 ANTHROPIC_API_KEY=… 를 넣고 서버를 다시 켜 주세요' });
      let body; try { body = JSON.parse((await readBody(req)).toString('utf8')); } catch (e) { return json(res, 400, { error: '본문 JSON 오류: ' + e.message }); }
      try { const out = await designLayout(client, body); return json(res, 200, out); }
      catch (e) { console.error('[design]', e?.status ?? '', e?.message ?? e); return json(res, e?.status && e.status >= 400 && e.status < 600 ? e.status : 500, { error: e?.message ?? String(e) }); }
    }
    if (u.pathname.startsWith('/api/freeprefs') || u.pathname.startsWith('/api/freeloop/')) { if (await handleFreeLoop(req, res, u, { json, readBody, client, render: loopRender })) return; }
    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res);
    res.writeHead(405); res.end();
  } catch (e) { json(res, 500, { error: e?.message ?? String(e) }); }
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`B 트랙 서버 http://localhost:${PORT}/app/ab.html — 키: ${KEY.from}${client ? '' : ' (없음 → /api/design 503)'} · 모델 기본 ${DEFAULT_MODEL}`);
});
