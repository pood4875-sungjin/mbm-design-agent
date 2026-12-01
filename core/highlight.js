// 하이라이트 면 위아래 여백(11-24 사용자 「면 넣으려면 타이포 위아래 여백 고려해서 — 넘치면 안 돼」「지금은 위로도 너무 넓어」 · 11-25 G17) — L3 fix.
//   AI 는 강조 span 에 background 색만 깐다 → 면이 글꼴 상자(content area)나 줄 상자 전체가 되어, 한글 글꼴은 글자 위쪽이 아래보다 훨씬 넓게 비었다.
//   렌더 실측(글자 잉크 위·아래 = 기준선 ± actualBoundingBox, scripts/lib/freedesign-renderer.mjs MEASURE 의 out.hl)으로
//   면을 「잉크 + 위아래 같은 여백」 띠로 다시 그린다(linear-gradient 띠). 좌우 padding 은 AI 것 그대로.
//   메인·서브 강조만 고친다. 정보 블록 라벨 뱃지(origin 프리셋 — 줄 상자 전체가 뱃지)는 위아래 차이만 참고로 적는다(11-25 G31).
export const HL_PAD = 0.1;   // 위아래 여백 = 글자 크기 × 0.1 (같은 값)
export const HL_TOL = 0.04;  // 위·아래 여백 차가 이보다 크거나, 여백이 0.05em 미만(넘침)·0.2em 초과(벙벙)면 다시 그린다
export const HL_ROLES = ['main', 'sub'];

// 측정 하나: { role, k(그 글자 요소 안에서 배경 있는 요소 순번), fs, h(요소 상자 높이), inkTop, inkBot(요소 상자 위에서 잰 px), color }
export function highlightOff(m) {
  const top = m.inkTop, bot = m.h - m.inkBot, em = m.fs;
  return Math.abs(top - bot) > em * HL_TOL || Math.min(top, bot) < em * 0.05 || Math.max(top, bot) > em * 0.2;
}
// 게이트(L3) — 메인·서브 강조 면만
export function highlightIssues(list = []) {
  return list.filter(m => HL_ROLES.includes(m.role) && highlightOff(m)).map(m => `L3 hl-pad: 하이라이트 면 여백 ${m.role} 위 ${Math.round(m.inkTop)}px · 아래 ${Math.round(m.h - m.inkBot)}px(글자 ${m.fs}px) — 위아래 같게 ${Math.round(m.fs * HL_PAD)}px(자동으로 다시 그린다)`);
}
// 참고(hint) — 정보 블록 라벨 뱃지의 위아래 여백 차(뱃지는 줄 상자 전체라 넓은 건 괜찮고, 위아래가 다르면 어긋나 보인다)
export function badgeHighlightNotes(list = []) {
  return list.filter(m => !HL_ROLES.includes(m.role) && Math.abs(m.inkTop - (m.h - m.inkBot)) > m.fs * 0.12).map(m => `라벨 뱃지 위아래 여백 다름 ${m.role}: 위 ${Math.round(m.inkTop)}px · 아래 ${Math.round(m.h - m.inkBot)}px(11-25 「태그 패딩 안 맞아 보임」)`);
}
export function highlightBand(m, pad = HL_PAD) {
  const p = m.fs * pad, y = Math.max(0, m.inkTop - p), h = Math.min(m.h - y, m.inkBot - m.inkTop + 2 * p);
  return `linear-gradient(${m.color},${m.color}) 0 ${+y.toFixed(1)}px/100% ${+h.toFixed(1)}px no-repeat`;
}

// HTML 적용 — data-field(main|sub) 요소 안에서 style 에 단색 background 가 있는 요소를 순서대로 세어 측정 k 와 맞춘다. 둥근 모서리는 띠와 어긋나 뺀다.
export function applyHighlightFix(html, list = []) {
  const byRole = {}; for (const m of list) if (HL_ROLES.includes(m.role) && highlightOff(m)) (byRole[m.role] ??= {})[m.k] = m;
  if (!Object.keys(byRole).length) return { html, fixed: 0 };
  let fixed = 0;
  const out = String(html).replace(/(<([a-zA-Z][\w-]*)\b[^>]*\bdata-field="(main|sub)"[^>]*>)([\s\S]*?)(<\/\2>)/g, (all, open, tag, role, inner, close) => {
    const want = byRole[role]; if (!want) return all; let k = -1;
    const body = inner.replace(/<([a-zA-Z]+)\b([^>]*)\bstyle="([^"]*)"/g, (t, n, pre, st) => {
      if (!/(^|;)\s*background(-color)?\s*:\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\))\s*(;|$)/i.test(st)) return t;
      k++; const m = want[k]; if (!m) return t;
      const st2 = st.replace(/(^|;)\s*background(-color)?\s*:[^;]*/i, `$1background:${highlightBand(m)}`).replace(/(^|;)\s*border-radius\s*:[^;]*/i, '$1');
      fixed++; return `<${n}${pre}style="${st2}"`;
    });
    return open + body + close;
  });
  return { html: out, fixed, moves: fixed ? [{ role: 'highlight', fixed }] : [] };
}
