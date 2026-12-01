// AI 자유 시안 — 디자이너 판정(11-25, 115건)에서 나온 자동 보조값. 순수 함수(렌더 측정값 → 문장).
//   · logoMinIssues  : 로고 실제 보이는 크기 하한(L1 — 「로고 너무 작아서 안 보임」 IF13~15·IS7~15). server/freedesign.js 가 키워 보고(fixLogoGrow), 메인 × 2.4 상한(logo-big)과 부딪히면 참고로 내린다.
//   · pointColorNotes: 포인트색 한 계열 · KV 주 색상 계열 · 지면색(「하이라이트 컬러 안 어울림, 차라리 블루톤」 IF29·G28·IS29 등)
//   · layoutQualityNotes: 넓은 패딩 · 덩어리감 · 비어 보임(IF6·IF9·IF10)
//   · emphasisNotes  : 고객사 이름만 강조(11-24 「타이포 강조 다양하게」)
//   뒤 셋은 docs/ai-quality-standard.md 「디자인 품질은 점수로 — 게이트가 아니다」에 따라 참고(hint)만 — 반려하지 않는다.
import { TEMPLATE_NORMS } from './template-norms.js';

export const hexHsl = hex => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? '').trim()); if (!m) return null; const n = parseInt(m[1], 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; if (!d) return { h: 0, s: 0, l }; const s = d / (1 - Math.abs(2 * l - 1)); const h = (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; return { h: (h + 360) % 360, s, l }; };
export const hueGap = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };

// ── 로고 보이는 크기(contain 이면 원본 비율로 실제 그려진 크기)
export const LOGO_MIN = { wideAr: 4, wideW: 0.16, compactH: 0.05 };   // 가로로 긴 로고(가로:세로 ≥ 4)는 보이는 폭 ≥ 캔버스 폭 16%, 덩어리형은 보이는 높이 ≥ 짧은 변 5%
export function logoVisibleSize(logo, logoNat) {
  if (!logo || !logoNat?.[0] || !logoNat?.[1]) return null;
  const ar = logoNat[0] / logoNat[1]; const vw = Math.min(logo.w, logo.h * ar); return { w: vw, h: vw / ar, ar };
}
// 반환 { issue, scale } | null — scale = 상자를 몇 배 키우면 하한에 닿나
export function logoMinNeed({ logo, logoNat, W, H }) {
  const v = logoVisibleSize(logo, logoNat); if (!v || !W) return null;
  const short = Math.min(W, H); const wide = v.ar >= LOGO_MIN.wideAr;
  const need = wide ? W * LOGO_MIN.wideW / v.w : short * LOGO_MIN.compactH / v.h;
  if (need <= 1.01) return null;
  return { scale: +need.toFixed(3), visible: { w: Math.round(v.w), h: Math.round(v.h) },
    issue: `L1 logo-small: 보이는 로고 ${Math.round(v.w)}×${Math.round(v.h)}px — ${wide ? `가로형 로고는 폭 ${Math.round(W * LOGO_MIN.wideW)}px 이상` : `덩어리형 로고(가로:세로 ${v.ar.toFixed(1)})는 높이 ${Math.round(short * LOGO_MIN.compactH)}px 이상`}(11-25 사용자 「로고 너무 작아서 안 보임」 — 자동으로 키운다)` };
}

// ── 포인트색
// KV 주 포인트 색상 — 대표색 중 채도 높은 것(살색 계열은 낮춰 본다). 11-25 판정: 폰 일러스트는 살색 하이라이트 ✗ → 「차라리 블루톤」, 잔디 사진은 하늘 회청 ✗
export function kvPointHue(kvPalette) {
  let best = null;
  for (const hx of kvPalette ?? []) { const c = hexHsl(hx); if (!c || c.s < 0.25 || c.l < 0.12 || c.l > 0.9) continue; const skin = c.h >= 5 && c.h <= 40 && c.l > 0.55; const sc = c.s * (skin ? 0.3 : 1) * (0.6 + 0.4 * (1 - Math.abs(c.l - 0.45))); if (!best || sc > best.sc) best = { ...c, hex: hx, sc }; }
  return best;
}
export function pointColorNotes({ html, kvPalette, aiGround = null }) {
  const out = []; const used = [];
  for (const m of String(html ?? '').matchAll(/<[a-zA-Z][\w-]*\b[^>]*data-field="(\w+)"[^>]*>([\s\S]*?)<\/(?:div|p|h\d)>/g))
    for (const c of m[0].replace(/data:[^"')]+/g, '').matchAll(/#([0-9a-f]{6})\b/gi)) { const hs = hexHsl(c[0]); if (hs && hs.s >= 0.18 && hs.l > 0.15 && hs.l < 0.92) used.push({ role: m[1], hex: c[0].toUpperCase(), ...hs }); }
  // ① 한 안의 포인트색은 한 계열 — 태그·하이라이트·강조 글자가 서로 다른 색상이면 (IF8 「접수기간 탭도 보라톤으로」)
  if (used.length > 1) { let gap = 0, pair = null; for (const x of used) for (const y of used) { const g = hueGap(x.h, y.h); if (g > gap) { gap = g; pair = [x, y]; } }
    if (gap > 35) out.push(`포인트색이 두 계열: ${pair[0].role} ${pair[0].hex} · ${pair[1].role} ${pair[1].hex}(색상 ${Math.round(gap)}° 차) — 하이라이트·태그·강조 글자는 한 포인트 색상의 밝기 변주로(11-25 「탭도 보라톤으로」)`); }
  // ② 포인트색은 KV 주 색상 계열 — KV 대표색 앞 두 개(살색 제외) 중 하나와 가까우면 KV 계열로 본다(11-25 밤 오탐 정리: 초록 KV 의 초록 강조)
  const kp = kvPointHue(kvPalette);
  const fam = [kp, ...(kvPalette ?? []).slice(0, 2).map(hexHsl).filter(c => c && c.s >= 0.25 && c.l > 0.12 && c.l < 0.9 && !(c.h >= 5 && c.h <= 40 && c.l > 0.55))].filter(Boolean);
  if (kp) {
    const far = used.filter(u => u.s >= 0.3 && Math.min(...fam.map(f => hueGap(u.h, f.h))) > 45);
    if (far.length) out.push(`포인트색이 KV 와 멂: ${[...new Set(far.map(u => `${u.role} ${u.hex}`))].join(' · ')} — KV 주 색상 ${kp.hex}(${Math.round(kp.h)}°) 계열의 밝기 변주가 더 어울린다(11-25 「하이라이트 컬러 안 어울림, 차라리 블루톤」)`);
    if (aiGround) { const g = hexHsl(aiGround); const pal = (kvPalette ?? []).map(hexHsl).filter(Boolean); if (g && pal.length && g.s >= 0.45 && g.l > 0.2 && g.l < 0.8 && Math.min(...pal.map(p => hueGap(p.h, g.h))) > 50) out.push(`지면색이 KV 와 멂: 지면 ${aiGround}(${Math.round(g.h)}°) — KV 주 색상 ${kp.hex} 계열 또는 무채로(11-25 「키비 뒤 bg 그린톤 안 어울림」)`); }
  }
  return out;
}

// ── 배치 품질(11-25 「너무 넓은 패딩 · 덩어리감 없음 · 비어 보임은 지양」) — 규정 매체는 틀이 정하므로 제외
export function layoutQualityNotes({ texts, objects, W, H, specId, regulated = false }) {
  if (regulated || !texts?.length || !W) return [];
  const out = []; const n = TEMPLATE_NORMS[specId]; const short = Math.min(W, H);
  const bx = texts.map(t => t.bbox); const L = Math.min(...bx.map(b => b.x)), T = Math.min(...bx.map(b => b.y)), Rr = Math.max(...bx.map(b => b.x + b.w)), B = Math.max(...bx.map(b => b.y + b.h));
  const main = texts.find(t => t.role === 'main'); const mpx = main?.fontPx ?? 40;
  const centered = Math.abs((L + Rr) / 2 - W / 2) < W * 0.06, vcentered = Math.abs((T + B) / 2 - H / 2) < H * 0.08;
  if (n) {
    if (!centered && L / short > n.padL[2] * 1.15) out.push(`여백이 너무 넓음(왼쪽 ${Math.round(L)}px — 과거 통과 소재 상위10% ${Math.round(n.padL[2] * short)}px 초과): 글자 덩어리를 바깥으로(11-25 「너무 넓은 패딩 지양」)`);
    if (!vcentered && T / short > n.padT[2] * 1.15) out.push(`위 여백이 너무 넓음(${Math.round(T)}px — 상위10% ${Math.round(n.padT[2] * short)}px 초과): 글자 덩어리를 위로 당기거나 그림을 키운다`);
  }
  const st = [...texts].filter(t => t.role !== 'notice').sort((a, b) => a.bbox.y - b.bbox.y);
  for (let i = 1; i < st.length; i++) { const a = st[i - 1].bbox, b = st[i].bbox; if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) <= 0) continue; const g = b.y - (a.y + a.h);
    if (g > mpx) { out.push(`덩어리감 없음: ${st[i - 1].role}→${st[i].role} 사이 ${Math.round(g)}px(메인 글자 ${mpx}px보다 큼) — 글자를 한 묶음으로(11-25 「덩어리감 없음 지양」)`); break; } }
  const boxes = [{ x: L, y: T, w: Rr - L, h: B - T }, ...(objects ?? []).map(o => o.bbox).filter(Boolean)];
  const grid = 24; let cov = 0; for (let gy = 0; gy < grid; gy++) for (let gx = 0; gx < grid; gx++) { const px = (gx + 0.5) * W / grid, py = (gy + 0.5) * H / grid; if (boxes.some(b => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h)) cov++; }
  if (cov / (grid * grid) < 0.45) out.push(`비어 보임: 글자·그림이 덮는 면적 ${Math.round(cov / grid / grid * 100)}% — 그림이나 글자를 키워 빈 자리를 채운다(11-25 「비어 보임」)`);
  return out;
}

// ── 타이포 강조가 고객사 이름뿐(11-24 「타이포 강조 다양하게」 — 네 브리프 모두 고객사 이름만 포인트색). 정적: 메인 안 인라인 강조 요소의 글자
export function emphasisOf(html) {
  const m = /<([a-z0-9]+)\b[^>]*data-field="main"[^>]*>([\s\S]*?)<\/\1>/i.exec(String(html ?? '')); if (!m) return [];
  const out = [];
  for (const e of m[2].matchAll(/<(span|b|strong|em|mark|i)\b([^>]*)>([\s\S]*?)<\/\1>/gi)) {
    if (!/(color|font-size|font-weight|background)\s*:/i.test(e[2]) && !/^(b|strong|mark)$/i.test(e[1])) continue;
    const t = e[3].replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); if (t) out.push(t);
  }
  return out;
}
export function emphasisNotes(html, client) {
  const em = emphasisOf(html); const c = String(client ?? '').replace(/\s+/g, '');
  if (!em.length || !c) return [];
  return em.every(t => c.includes(t.replace(/\s+/g, ''))) ? [`타이포 강조가 고객사 이름뿐: 「${em.join('」「')}」 — 이 광고만의 말(채용 종류·직무·핵심어)이 먼저 읽히게(11-24 「타이포 강조 다양하게」)`] : [];
}
