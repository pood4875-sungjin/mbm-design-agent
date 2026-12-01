// 규정 매체 글자 값 강제(11-24 사용자 「AI 추론도 매체 가이드는 무조건」, 11-27 origin 층 구조로 이식) — 자소설·리멤버·카카오 비즈보드는 매체가
//   글자 크기·굵기·색·자간 변경을 막는다(L0). AI 가 지시를 받아도 메인 안 포인트색 강조를 넣는 일이 남아(dev 시험 6/6), 측정 전에 글자 요소를 틀 값으로 맞춘다(fix 층).
//   자리(x·top)는 강제하지 않는다 — 공식 샘플 틀 실측이라 docs/ai-rule-layers.md 의 L2(참고). 예외 하나: 상세 줄 간격(date→detail 피치, 디자이너 판정 JP37~42·JM1~39).
//   순수 함수. rules = server/freedesign.js rulesForSpec 결과(rules.template = templateOf, rules.regulated)
const ROLES = ['main', 'sub', 'detail', 'date', 'notice'];

export function setProp(st, prop, val) {
  const re = new RegExp(`(^|;)\\s*${prop}\\s*:[^;]*`, 'i');
  return re.test(st) ? st.replace(re, `$1${prop}:${val}`) : `${st.replace(/;?\s*$/, '')};${prop}:${val}`.replace(/^;/, '');
}
const lumOf = hex => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})/i.exec(String(hex ?? '').trim()); if (!m) return null; let s = m[1]; if (s.length === 3) s = [...s].map(c => c + c).join(''); const n = parseInt(s, 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 255000; };
// 글자 요소 안 인라인 강조(span·b·strong·em·mark 의 color·font-size·font-weight·background·letter-spacing)를 걷어낸다 — 라벨 굵기(labelWeight)는 틀 값으로
function stripInner(inner, { keepLabel, labelWeight = null }) {
  let first = true;
  return inner.replace(/<(span|b|strong|em|mark|i)\b([^>]*)>/gi, (tag, n, attrs) => {
    const isLabel = first && keepLabel; first = false;
    // 11-25 사용자 「접수기간 볼드라도 해줘야지」(JM6) — 라벨 굵기는 틀 값(labelWeight)
    if (isLabel && labelWeight) { const m0 = /style="([^"]*)"/.exec(attrs); return m0 ? tag.replace(m0[0], `style="${setProp(m0[1], 'font-weight', String(labelWeight))}"`) : tag.replace(/>$/, ` style="font-weight:${labelWeight}">`); }
    const m = /style="([^"]*)"/.exec(attrs); if (!m) return isLabel || !/^(b|strong|mark)$/i.test(n) ? tag : `<span${attrs}>`;
    let st = m[1].replace(/(^|;)\s*(color|background(-color)?|font-size|letter-spacing|padding(-top|-bottom)?|border-radius|box-decoration-break|-webkit-box-decoration-break)\s*:[^;]*/gi, '$1');
    if (!isLabel) st = st.replace(/(^|;)\s*font-weight\s*:[^;]*/gi, '$1');
    st = st.replace(/;{2,}/g, ';').replace(/^;|;$/g, '');
    return tag.replace(m[0], `style="${st}"`);
  });
}
export function applyTemplateFix(html, rules) {
  const t = rules?.template; if (!rules?.regulated || !t?.rows) return { html, fixes: [] };
  const fixes = []; let uniform = null;
  const choice = rules.textColorChoice ?? null;
  const out = String(html).replace(/(<([a-zA-Z][\w-]*)\b([^>]*\bdata-field="(\w+)"[^>]*)>)([\s\S]*?)(<\/\2>)/g, (all, open, tag, attrs, role, inner, close) => {
    if (!ROLES.includes(role)) return all;
    const r = t.rows[role] ?? (role === 'date' ? t.rows.detail : null); const m = /style="([^"]*)"/.exec(open); if (!m) return all;
    let st = m[1]; const before = st;
    const two = role === 'main' && r?.twoLine && /<br\s*\/?>/i.test(inner);
    const px = two ? r.twoLine.px : r?.px, pitch = two ? r.twoLine.pitch : r?.pitch;
    if (px) st = setProp(st, 'font-size', `${px}px`);
    if (pitch) st = setProp(st, 'line-height', `${pitch}px`);
    if (r?.weight) st = setProp(st, 'font-weight', String(r.weight));
    st = setProp(st, 'letter-spacing', '0');
    st = st.replace(/(^|;)\s*transform\s*:[^;]*/gi, '$1').replace(/^;/, '');
    if (role === 'main' && choice?.length) {   // 리멤버 — 검정·흰색 중 지금 색에 가까운 쪽
      const cur = (/(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(st) ?? [])[1]?.trim(); const l = lumOf(cur);
      const want = l == null ? null : [...choice].sort((a, b) => Math.abs(lumOf(a) - l) - Math.abs(lumOf(b) - l))[0];
      if (want && String(cur).toLowerCase() !== want.toLowerCase()) st = setProp(st, 'color', want);
    }
    const tc = rules.textColors ?? null;
    const col = role === 'main' ? (tc?.main ?? r?.color ?? null) : role === 'notice' ? null : (r?.color ?? (role === 'detail' ? tc?.extra : null) ?? tc?.sub?.[0] ?? null);   // 카카오 부가정보 = extra(#949494)
    if (col) st = setProp(st, 'color', col);
    if (role === 'main') uniform = (/(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(st) ?? [])[1]?.trim() ?? null;
    const lab = role === 'detail' || role === 'date';
    const inner2 = stripInner(inner, { keepLabel: lab, labelWeight: lab ? r?.labelWeight ?? null : null });
    if (st !== before || inner2 !== inner) fixes.push(role);
    return open.replace(m[0], `style="${st}"`) + inner2 + close;
  });
  let h = out;
  // 11-25 사용자 「접수기간 모집직무 간격 너무 넓음」(JP37~42 · JM1~39) — 틀의 상세는 「라벨 : 값」 줄들이 한 덩어리(줄 간격 = 틀 pitch).
  //   AI 가 date·detail 을 따로 띄워 놓으면 detail top 을 date top + pitch × date 줄 수로 붙인다(상대 간격 — 덩어리 자리는 AI 그대로)
  const dr = t.rows.detail;
  if (dr?.pitch) {
    const topOf = role => { const m = new RegExp(`<[a-zA-Z][\\w-]*\\b[^>]*data-field="${role}"[^>]*style="([^"]*)"[^>]*>([\\s\\S]*?)</`).exec(h); if (!m) return null; const y = /(?:^|;)\s*top\s*:\s*(-?[\d.]+)px/i.exec(m[1]); return y ? { top: +y[1], lines: (m[2].match(/<br\s*\/?>/gi) ?? []).length + 1 } : null; };
    const d = topOf('date'), e = topOf('detail');
    if (d && e && e.top > d.top) { const want = +(d.top + dr.pitch * d.lines).toFixed(1); if (Math.abs(e.top - want) > 1) { h = h.replace(/(<[a-zA-Z][\w-]*\b[^>]*data-field="detail"[^>]*style=")([^"]*)(")/, (a, p, st, q) => p + setProp(st, 'top', `${want}px`) + q); fixes.push('detail-pitch'); } }
  }
  // 모든 문구 1색(자소설 textColorsUniform · 리멤버 택1) — 규정 글자색이 따로 없으면 메인 색으로 맞춘다
  if ((rules.textColorsUniform || choice) && uniform && !rules.textColors?.main) {
    const h2 = h.replace(/(<[a-zA-Z][\w-]*\b[^>]*\bdata-field="(sub|detail|date)"[^>]*style=")([^"]*)(")/g, (a, p, role, st, q) => p + setProp(st, 'color', uniform) + q);
    if (h2 !== h) { h = h2; fixes.push('uniform-color'); }
  }
  return { html: h, fixes: [...new Set(fixes)] };
}

// 매체 최소 글자 크기(11-25 3차 검증: 블라인드 「이미지 안 글자 최소 48px」을 41안이 어김 — 날짜·직무 36px). 그 아래 글자를 최소값으로(줄 간격은 비율 유지). 고지(notice)는 제외
export function applyMinFont(html, minPx) {
  if (!(minPx > 0)) return { html, fixes: [] };
  const fixes = [];
  const out = String(html).replace(/(<[a-zA-Z][\w-]*\b[^>]*\bdata-field="(main|sub|date|detail)"[^>]*style=")([^"]*)(")/g, (a, p, role, st, q) => {
    const fs = /(?:^|;)\s*font-size\s*:\s*([\d.]+)px/i.exec(st); if (!fs || +fs[1] >= minPx) return a;
    const k = minPx / +fs[1]; let st2 = setProp(st, 'font-size', `${minPx}px`);
    const lh = /(?:^|;)\s*line-height\s*:\s*([\d.]+)px/i.exec(st); if (lh) st2 = setProp(st2, 'line-height', `${Math.round(+lh[1] * k)}px`);
    fixes.push(`${role} ${fs[1]}→${minPx}px`); return p + st2 + q;
  });
  // 글자 요소 안쪽 span 의 작은 font-size(라벨 등)도 최소값으로 — data-field 요소 안에서만
  const out2 = out.replace(/(<([a-zA-Z][\w-]*)\b[^>]*\bdata-field="(?:main|sub|date|detail)"[^>]*>)([\s\S]*?)(<\/\2>)/g, (all, open, tag, inner, close) =>
    open + inner.replace(/(<(?:span|b|strong|em|i)\b[^>]*style="[^"]*font-size\s*:\s*)([\d.]+)(px)/gi, (a, p, v, u) => +v < minPx ? (fixes.push(`inner ${v}→${minPx}px`), p + minPx + u) : a) + close);
  return { html: out2, fixes };
}

// L0 fix 층 묶음 — 규정 매체 틀 값 + 매체 최소 글자. server/freedesign.js 가 측정 전·자동 고침 후보마다 부른다
export function mediaFix(html, rules) {
  let h = String(html ?? ''); const fixes = [];
  if (rules?.regulated) { const t = applyTemplateFix(h, rules); h = t.html; fixes.push(...t.fixes); }
  if (rules?.minFontPx) { const t = applyMinFont(h, rules.minFontPx); h = t.html; fixes.push(...t.fixes); }
  return { html: h, fixes };
}
