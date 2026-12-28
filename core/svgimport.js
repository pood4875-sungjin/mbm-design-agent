// SVG 불러오기 — 12-02 노션 「[UI] 홈화면」(11-25 U17 · 12-02 R4): 피그마·우리 앱이 내보낸 광고 SVG 한 장을 읽어
//   크기 → 매체 규격, 글자 → 메인·서브·상세, 그림 → 키비주얼·로고 로 나눈다.
// 결정(12-02, 사용자 「알아서 판단해줘」):
//   · 크기가 매체 규격(작업 크기 또는 제출 크기)과 같으면 그 규격 소재로 연다.
//   · 같은 규격이 없으면 비율이 가장 가까운 규격으로 열고, 그렇게 했다고 알린다. 앱에 규격 없는 자유 캔버스 흐름은 없다.
//   · 글자를 윤곽선으로 내보낸 SVG(피그마 기본값 「Outline text」)는 글자를 못 읽는다 — 그 사실을 알리고 그림·크기만 쓴다.
// 순수 함수(정규식 토큰) — Node 에서 시험한다(test/svgimport.test.js).

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = s => String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#'
  ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
  : ENT[e.toLowerCase()] ?? m);

function attrsOf(s) {
  const out = {};
  for (const m of String(s ?? '').matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) out[m[1]] = decode(m[3] ?? m[4] ?? '');
  // style="font-size: 40px; font-weight: 700" 도 속성처럼
  if (out.style) for (const d of out.style.split(';')) { const [k, v] = d.split(':').map(x => x?.trim()); if (k && v && out[k] == null) out[k] = v; }
  return out;
}

// 태그 토큰 — 주석·선언·CDATA 는 건너뛴다
function tokens(svg) {
  const src = String(svg ?? '').replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '').replace(/<!DOCTYPE[^>]*>/gi, '');
  const out = [];
  for (const m of src.matchAll(/<(\/?)([a-zA-Z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g)) {
    if (m[5] != null) { out.push({ t: 'text', v: m[5] }); continue; }
    out.push({ t: m[1] ? 'close' : 'open', name: m[2].toLowerCase(), a: m[1] ? {} : attrsOf(m[3]), self: !!m[4] });
  }
  return out;
}

const num = v => { const n = parseFloat(String(v ?? '').replace(/px$/, '')); return Number.isFinite(n) ? n : null; };

export function svgSize(svg) {
  const root = tokens(svg).find(t => t.t === 'open' && t.name === 'svg');
  if (!root) return null;
  const vb = String(root.a.viewBox ?? root.a.viewbox ?? '').trim().split(/[\s,]+/).map(Number);
  const w = num(root.a.width), h = num(root.a.height);
  if (w && h && !/%/.test(root.a.width) && !/%/.test(root.a.height)) return { w: Math.round(w), h: Math.round(h) };
  if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) return { w: Math.round(vb[2]), h: Math.round(vb[3]) };
  return null;
}

// 역할 이름 — 우리 앱 SVG 는 그룹·글자 id 가 역할 이름(svgexport 레이어 이름), 피그마는 레이어 이름이 id 로 온다
const ROLE_RX = [
  ['logo', /로고|logo/i],
  ['kv', /키\s*비주얼|키비|\bkv\b|key\s*visual/i],
  ['sub', /서브|sub/i],
  ['main', /메인|main|headline|타이틀|title/i],
  ['date', /날짜|기간|date|period/i],
  ['cta', /cta|버튼|button/i],
  ['detail', /상세|detail|본문|body|desc/i],
  ['bg', /지면|배경|background|\bbg\b|스크림|scrim/i],
];
export function roleOfName(name) {
  const s = String(name ?? '').replace(/[_-]+/g, ' ');
  for (const [r, rx] of ROLE_RX) if (rx.test(s)) return r;
  return null;
}

// 글자 — <text> 마다 { text, size, weight, x, y, hint(역할 이름) }. tspan 의 y 가 바뀌면 줄을 나눈다
export function svgTexts(svg) {
  const out = []; const stack = []; let cur = null;
  for (const tk of tokens(svg)) {
    if (tk.t === 'open') {
      const node = { name: tk.name, a: tk.a };
      if (tk.name === 'text' && !cur) {
        cur = { lines: [''], lastY: num(tk.a.y), size: num(tk.a['font-size']), weight: tk.a['font-weight'] ?? null, x: num(tk.a.x), y: num(tk.a.y),
          hint: [tk.a['data-name'], tk.a.id, ...stack.map(s => s.a.id ?? s.a['data-name'])].filter(Boolean) };
      } else if (tk.name === 'tspan' && cur) {
        const y = num(tk.a.y);
        if (y != null && cur.lastY != null && Math.abs(y - cur.lastY) > 0.5 && cur.lines[cur.lines.length - 1].trim()) cur.lines.push('');
        if (y != null) { cur.lastY = y; if (cur.y == null) cur.y = y; }
        if (cur.x == null) cur.x = num(tk.a.x);
        cur.size = cur.size ?? num(tk.a['font-size']);
        const s2 = num(tk.a['font-size']); if (s2 && s2 > (cur.size ?? 0)) cur.size = s2;
        cur.weight = cur.weight ?? tk.a['font-weight'] ?? null;
      }
      if (!tk.self) stack.push(node);
      continue;
    }
    if (tk.t === 'close') {
      // 짝이 맞는 데까지 꺼낸다(깨진 SVG 에도 견디게)
      const i = stack.map(s => s.name).lastIndexOf(tk.name);
      if (i >= 0) stack.length = i;
      if (tk.name === 'text' && cur) {
        const lines = cur.lines.map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
        if (lines.length) {
          const names = cur.hint;
          const role = names.map(roleOfName).find(Boolean) ?? null;
          out.push({ text: lines.join('\n'), lines, size: cur.size ?? 16, weight: cur.weight, x: cur.x ?? 0, y: cur.y ?? 0, role });
        }
        cur = null;
      }
      continue;
    }
    if (cur && stack.some(s => s.name === 'text')) cur.lines[cur.lines.length - 1] += decode(tk.v);
  }
  // 같은 글자를 칠 층마다 겹친 <text>(우리 SVG 의 그라데이션 글자)는 하나만
  const seen = new Set();
  return out.filter(t => { const k = `${t.text}|${Math.round(t.x)}|${Math.round(t.y)}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

// 그림 — <image>(바로 놓인 것) + 피그마식 <rect fill="url(#pattern)"> → <pattern><use href="#image"> → <image id> 를 잇는다
export function svgImages(svg) {
  const tks = tokens(svg);
  const imgById = new Map(), patUse = new Map(), direct = [], filled = [];
  const stack = []; let pat = null;
  const hrefOf = a => a['xlink:href'] ?? a.href ?? null;
  for (const tk of tks) {
    if (tk.t === 'close') { const i = stack.map(s => s.name).lastIndexOf(tk.name); if (i >= 0) stack.length = i; if (tk.name === 'pattern') pat = null; continue; }
    if (tk.t !== 'open') continue;
    const names = [tk.a['data-name'], tk.a.id, ...stack.map(s => s.a.id ?? s.a['data-name'])].filter(Boolean);
    if (tk.name === 'pattern') pat = tk.a.id ?? null;
    if (tk.name === 'use' && pat) { const h = hrefOf(tk.a); if (h?.startsWith('#')) patUse.set(pat, h.slice(1)); }
    if (tk.name === 'image') {
      const h = hrefOf(tk.a);
      if (tk.a.id) imgById.set(tk.a.id, { href: h, nw: num(tk.a.width), nh: num(tk.a.height) });
      if (pat && h && !h.startsWith('#')) { patUse.set(pat, `__inline_${pat}`); imgById.set(`__inline_${pat}`, { href: h, nw: num(tk.a.width), nh: num(tk.a.height) }); }
      const inDefs = stack.some(s => s.name === 'defs' || s.name === 'pattern');
      if (!inDefs && h && !h.startsWith('#')) direct.push({ href: h, x: num(tk.a.x) ?? 0, y: num(tk.a.y) ?? 0, w: num(tk.a.width) ?? 0, h: num(tk.a.height) ?? 0, names });
    }
    if ((tk.name === 'rect' || tk.name === 'path' || tk.name === 'circle' || tk.name === 'ellipse') && /url\(#/.test(tk.a.fill ?? '')) {
      const id = tk.a.fill.match(/url\(#([^)]+)\)/)?.[1];
      let w = num(tk.a.width), h = num(tk.a.height), x = num(tk.a.x) ?? 0, y = num(tk.a.y) ?? 0;
      if (tk.name === 'circle') { const r = num(tk.a.r) ?? 0; w = h = r * 2; x = (num(tk.a.cx) ?? 0) - r; y = (num(tk.a.cy) ?? 0) - r; }
      if (tk.name === 'path' && (w == null || h == null)) {   // 경로는 좌표 범위로 상자를 어림한다
        const ns = (tk.a.d ?? '').match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
        const xs = ns.filter((_, i) => i % 2 === 0), ys = ns.filter((_, i) => i % 2 === 1);
        if (xs.length && ys.length) { x = Math.min(...xs); y = Math.min(...ys); w = Math.max(...xs) - x; h = Math.max(...ys) - y; }
      }
      filled.push({ pattern: id, x, y, w: w ?? 0, h: h ?? 0, names });
    }
    if (!tk.self) stack.push({ name: tk.name, a: tk.a });
  }
  const out = direct.map(d => ({ href: d.href, x: d.x, y: d.y, w: d.w || 0, h: d.h || 0, role: d.names.map(roleOfName).find(r => r === 'logo' || r === 'kv') ?? null }));
  for (const f of filled) {
    const img = imgById.get(patUse.get(f.pattern));
    if (!img?.href) continue;   // 그라데이션 칠(url(#linearGradient))은 그림이 아니다
    out.push({ href: img.href, x: f.x, y: f.y, w: f.w, h: f.h, role: f.names.map(roleOfName).find(r => r === 'logo' || r === 'kv') ?? null });
  }
  return out.filter(o => /^data:image\//.test(o.href) || /^https?:/.test(o.href));
}

// 글자 역할 — 이름이 있으면 이름, 없으면 크기: 가장 큰 글자 = 메인, 메인보다 위·작은 글자 = 서브, 나머지 = 상세
export function classifyTexts(texts) {
  const t = texts.filter(x => x.role !== 'logo' && x.role !== 'bg' && x.role !== 'kv');
  const named = t.filter(x => x.role);
  const free = t.filter(x => !x.role);
  const out = { main: [], sub: [], detail: [], date: [], cta: [] };
  for (const x of named) (out[x.role] ?? out.detail).push(x);
  if (free.length) {
    const maxS = Math.max(...free.map(x => x.size));
    const mains = out.main.length ? [] : free.filter(x => x.size >= maxS * 0.92);
    const mainY = mains.length ? Math.min(...mains.map(x => x.y)) : (out.main[0]?.y ?? Infinity);
    for (const x of free) {
      if (mains.includes(x)) out.main.push(x);
      else if (!out.sub.length && x.y < mainY && x.size < maxS) out.sub.push(x);
      else out.detail.push(x);
    }
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => a.y - b.y || a.x - b.x);
  return out;
}

// 그림 역할 — 이름이 있으면 이름, 없으면 가장 넓은 그림 = 키비주얼, 지면의 6% 이하인 그림 중 가장 넓은 것 = 로고
export function classifyImages(images, size) {
  const area = i => Math.max(0, i.w) * Math.max(0, i.h);
  const A = (size?.w ?? 1) * (size?.h ?? 1);
  let kv = images.find(i => i.role === 'kv') ?? null, logo = images.find(i => i.role === 'logo') ?? null;
  const rest = images.filter(i => i !== kv && i !== logo).sort((a, b) => area(b) - area(a));
  if (!kv) kv = rest.find(i => area(i) > A * 0.06) ?? null;
  if (!logo) logo = rest.find(i => i !== kv && area(i) <= A * 0.06 && area(i) > 0) ?? null;
  return { kv, logo };
}

// 규격 — 작업 크기 또는 제출 크기가 같으면 exact, 아니면 비율이 가장 가까운 규격(같은 비율이면 넓이가 가까운 쪽)
export function matchSpec(size, entries) {
  if (!size) return null;
  const list = Array.isArray(entries) ? entries : Object.values(entries ?? {});
  const ads = list.filter(e => e.channel === 'ad' || e.track === 'online' || e.output === 'image');
  const same = e => (e.w === size.w && e.h === size.h) || (e.submitW === size.w && e.submitH === size.h);
  const exact = ads.filter(same);
  if (exact.length) return { exact: true, entry: exact.sort((a, b) => (b.extract ? 1 : 0) - (a.extract ? 1 : 0))[0], candidates: exact };
  const r = size.w / size.h, a = size.w * size.h;
  const score = e => Math.abs(Math.log((e.w / e.h) / r)) * 10 + Math.abs(Math.log((e.w * e.h) / a)) * 0.5 + (e.extract ? 0 : 0.05);
  const best = [...ads].sort((x, y) => score(x) - score(y))[0];
  return best ? { exact: false, entry: best, candidates: [best] } : null;
}

// 한 번에 — 앱이 쓰는 결과
export function readSvgAd(svg, entries) {
  const size = svgSize(svg);
  const texts = svgTexts(svg);
  const roles = classifyTexts(texts);
  const images = svgImages(svg);
  const { kv, logo } = classifyImages(images, size);
  const outlined = !texts.length && /<path\b/i.test(String(svg));
  const spec = matchSpec(size, entries);
  // 브리프 글 — 기존 규칙 파서(parseBriefRegex · extractRecruit)가 그대로 읽게 줄 단위로
  const brief = [
    ...roles.sub.map(x => x.lines.join(' ')),
    ...roles.main.map(x => x.lines.join(' ')),
    ...roles.date.map(x => x.lines.join(' ')),
    ...roles.detail.flatMap(x => x.lines),
    ...roles.cta.map(x => x.lines.join(' ')),
  ].filter(Boolean)
    // 상세 「라벨 ㅣ 값」(우리 틀·피그마 시안의 구분자) → 「라벨: 값」 — 규칙 파서가 라벨 줄로 읽게
    .map(l => l.replace(/^([^\sㅣ|:：]{2,8})\s*[ㅣ|│]\s*/, '$1: '))
    .join('\n');
  return { size, texts, roles, images, kv: kv?.href ?? null, logo: logo?.href ?? null, outlined, spec, brief };
}

// 12-28 노션 「SVG 불러오기 — 인식 실패/미지원 처리」: SVG 가 아니거나(확장자·형식) 깨졌으면(크기를 못 읽음) 이유를 말하고 멈춘다
export function svgFileProblem(name, type, text) {
  const ext = (String(name ?? '').match(/\.([a-z0-9]+)$/i) ?? [])[1]?.toLowerCase() ?? '';
  if (ext !== 'svg' && type !== 'image/svg+xml') return `SVG 파일만 불러올 수 있어요 — 「${name}」은 ${ext ? ext.toUpperCase() + ' ' : ''}파일이에요`;
  if (text == null) return null;
  if (!/<svg[\s>]/i.test(text)) return `「${name}」은 SVG 내용이 아니거나 손상된 파일이에요`;
  if (!/<\/svg>\s*$/i.test(text.trim())) return `「${name}」이 중간에 끊긴 SVG예요(손상) — 다시 내보내 주세요`;
  return null;
}
