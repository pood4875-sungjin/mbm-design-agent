#!/usr/bin/env node
// 룰 렌더에 AI 시안 디자이너 판정(11-25, 115건) 다섯 가지를 대 본다 — guide-trace 가 남긴 <id>.json(DOM 실측)만 읽는다.
//   node scripts/rule-verdict-audit.mjs <trace 폴더> <케이스 폴더> [--json out.json]
//   ① 로고 작음(보이는 크기 하한 core/aiquality.js LOGO_MIN) ② 포인트색이 KV 계열 밖(색 글자·지면) ③ 흰 바탕 그림이 어두운 지면에(흰 네모)
//   ④ 비어 보임(글자 덩어리 + 그림이 덮는 면적) ⑤ 자소설 정보 줄 간격(날짜↔상세 너무 넓음)
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { logoMinNeed, kvPointHue, hexHsl, hueGap } from '../core/aiquality.js';

const [TR, CS] = process.argv.slice(2); const jo = process.argv.indexOf('--json');
if (!TR || !CS) { console.error('사용: node scripts/rule-verdict-audit.mjs <trace 폴더> <케이스 폴더> [--json out.json]'); process.exit(2); }
const lum = hex => { const c = /^#?([0-9a-f]{6})$/i.exec(hex ?? ''); if (!c) return null; const n = parseInt(c[1], 16); const f = v => { v /= 255; return v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92; }; return 0.2126 * f(n >> 16 & 255) + 0.7152 * f(n >> 8 & 255) + 0.0722 * f(n & 255); };
const COV_MIN = 0.42;   // 덮는 면적이 이보다 작으면 「비어 보임」(AI 쪽 layoutQualityNotes 와 같은 문턱)
const rows = [];
for (const f of readdirSync(TR).filter(f => f.endsWith('.json') && f !== 'summary.json')) {
  const T = JSON.parse(readFileSync(path.join(TR, f), 'utf8')); const id = T.id; if (!id || !T.specs) continue;
  const mp = path.join(CS, id, 'meta.json'); const meta = existsSync(mp) ? JSON.parse(readFileSync(mp, 'utf8')) : {};
  const kvHue = kvPointHue(meta.colors ?? []); const kvHues = (meta.colors ?? []).slice(0, 3).map(hexHsl).filter(c => c && c.s >= 0.2 && c.l > 0.1 && c.l < 0.92).map(c => c.h); const far = h => kvHues.length ? Math.min(...kvHues.map(k => hueGap(h, k))) : 0;   // KV 대표색 앞 셋 중 가장 가까운 것과의 차(11-25 밤 오탐 정리와 같은 방식) const edges = meta.field?.edges ?? null;
  const edges = meta.field?.edges ?? null;
  const whiteKv = (meta.field?.flatEdges || (edges && Object.values(edges).every(e => lum(e?.hex ?? e) > 0.8))) && lum(meta.field?.edges?.top?.hex ?? meta.colors?.[0]) > 0.8;
  for (const [specId, S] of Object.entries(T.specs)) {
    const m = S.measure; if (!m) continue; const W = S.w, H = S.h; const iss = [];
    const mold = !!S.ad?.['data-mold'];
    // ①
    if (m.logo?.box && m.logo.nat) { const n = logoMinNeed({ logo: m.logo.box, logoNat: m.logo.nat, W, H }); if (n) iss.push({ k: 'logo', mold, msg: `로고 ${n.visible.w}×${n.visible.h} (×${n.scale} 필요)` }); }
    // ②
    if (kvHue) {
      for (const t of m.texts ?? []) { const c = hexHsl(t.colorHex); if (c && c.s >= 0.25 && c.l > 0.15 && c.l < 0.9 && far(c.h) > 45) iss.push({ k: 'point', msg: `${t.role} 글자색 ${t.colorHex} — KV 대표색에서 ${Math.round(far(c.h))}°` }); }
      for (const s of S.trace?.field?.stops ?? []) { const c = hexHsl(s); if (c && c.s >= 0.35 && c.l > 0.15 && c.l < 0.85 && far(c.h) > 45) { iss.push({ k: 'point', msg: `지면 ${s} — KV 대표색(${(meta.colors ?? []).slice(0, 3).join(' ')})에서 ${Math.round(far(c.h))}°` }); break; } }
    }
    // ③
    if (whiteKv) { const st = S.trace?.field?.stops ?? []; const dark = st.some(s => lum(s) < 0.25); if (dark && !(m.objects ?? []).every(o => o.cutout)) iss.push({ k: 'white', msg: `흰 바탕 그림 + 어두운 지면 ${st.join('→')}` }); }
    // ④
    const tb = (m.texts ?? []).map(t => t.box).filter(Boolean);
    if (tb.length) { const L = Math.min(...tb.map(b => b.x)), Tp = Math.min(...tb.map(b => b.y)), R = Math.max(...tb.map(b => b.x + b.w)), B = Math.max(...tb.map(b => b.y + b.h));
      const boxes = [{ x: L, y: Tp, w: R - L, h: B - Tp }, ...(m.objects ?? []).map(o => o.box ?? o.bbox).filter(Boolean)];
      const g = 24; let cov = 0; for (let gy = 0; gy < g; gy++) for (let gx = 0; gx < g; gx++) { const px = (gx + .5) * W / g, py = (gy + .5) * H / g; if (boxes.some(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h)) cov++; }
      const r = cov / g / g; if (r < COV_MIN) iss.push({ k: 'empty', msg: `덮는 면적 ${Math.round(r * 100)}%` }); }
    // ⑤
    if (/^jasoseol/.test(specId)) { const d = (m.texts ?? []).find(t => t.role === 'date'), e = (m.texts ?? []).find(t => t.role === 'detail');
      if (d?.ink && e?.ink) { const [a, b] = d.ink.y < e.ink.y ? [d, e] : [e, d]; const gap = b.ink.y - (a.ink.y + a.ink.h); if (gap > a.fs * 0.8) iss.push({ k: 'jasogap', msg: `정보 줄 사이 ${Math.round(gap)}px (글자 ${a.fs}px의 ${(gap / a.fs).toFixed(2)}배)` }); } }
    rows.push({ id, specId, W, H, mold, iss });
  }
}
const K = ['logo', 'point', 'white', 'empty', 'jasogap']; const KO = { logo: '① 로고 작음', point: '② 포인트색 KV 밖', white: '③ 흰 바탕 + 어두운 지면', empty: '④ 비어 보임', jasogap: '⑤ 자소설 정보 줄 간격' };
console.log(`칸 ${rows.length} · 케이스 ${new Set(rows.map(r => r.id)).size}`);
for (const k of K) { const hit = rows.filter(r => r.iss.some(i => i.k === k)); console.log(`${KO[k]}: ${hit.length}칸`); for (const r of hit.slice(0, 40)) console.log(`   ${r.id} · ${r.specId}${r.mold ? ' (틀)' : ''} · ${r.iss.filter(i => i.k === k).map(i => i.msg).join(' / ')}`); }
if (jo > 0) writeFileSync(process.argv[jo + 1], JSON.stringify(rows, null, 1));
