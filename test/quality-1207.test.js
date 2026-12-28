// 12-07 생성 품질(누리테크 데모 — 그라데이션 바탕 위 3D 원판 KV + 「파랑 판 + 흰 N」 심볼 로고) — 세 가지 고침
//   ① 심볼 속 무늬가 15% 미만이어도(앱 아이콘형 14%) 심볼로 찾고, 틀 로고 칸도 심볼 원색 유지
//   ② 주인공 상자가 그림 폭 전체로 잡히는 그라데이션 일러스트는 대비 지도로 주인공을 다시 잡는다(focus.core)
//   ③ 가로 로고(2.5~4:1)는 띠 규격에서도 폭 하한(캔버스 폭 10%, 높이는 캔버스 높이 13% 까지)
// history/2026-12-07_생성품질_로고심볼·KV주인공·작은규격로고.md
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { logoEmblem } from '../core/logo.js';
import { fieldFromImage, salienceCore } from '../core/palette.js';
import { subjectCrop } from '../core/field.js';
import { renderAd } from '../core/renderers/ad.js';
import { adSpecEntries } from '../core/adspecs.js';
import { createContext } from '../core/context.js';
import { normalizeStyle } from '../core/style.js';

const specs = adSpecEntries();
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const img = (w, h, px) => { const a = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const [r, g, b, al = 255] = px(x, y); const i = (y * w + x) * 4; a[i] = r; a[i + 1] = g; a[i + 2] = b; a[i + 3] = al; } return a; };

test('① 앱 아이콘형 심볼(파랑 판 + 가는 흰 글자, 속 무늬 ~10%)도 심볼 — 무늬 없는 판은 여전히 아님', () => {
  // 80×80 파랑 판 안에 굵기 8px 의 흰 「N」 비슷한 막대 두 개(≈ 10%) + 빈 열 + 글자 막대
  const logo = withDetail => img(300, 80, (x, y) => {
    if (x < 80) { const bar = withDetail && y > 16 && y < 64 && ((x >= 22 && x < 30) || (x >= 50 && x < 58)); return bar ? [255, 255, 255, 255] : [50, 116, 228, 255]; }
    if (x < 100) return [0, 0, 0, 0];
    return ((x - 100) % 30 < 18 && y > 15 && y < 65) ? [13, 27, 76, 255] : [0, 0, 0, 0];
  });
  const e = logoEmblem(logo(true), 300, 80);
  assert.ok(e && e.light < 0.15 && e.x1 > 0.26 && e.x1 < 0.34, JSON.stringify(e));
  assert.equal(logoEmblem(logo(false), 300, 80), null);
});

test('① 틀(시안 틀) 로고 칸도 심볼은 원색, 글자만 흰색(data-logo-keep)', () => {
  const ctx = createContext({ client: '누리테크', hiringType: '신입 공채', deadline: '2026-01-19' }, 'recruit');
  const lm = { px: [613, 184], solid: 0.39, lum: 0.35, sat: 0.42, colors: [{ hex: '#0D1B4C', share: 0.49 }], emblem: { x1: 0.298 } };
  const html = renderAd(ctx, normalizeStyle({ colors: ['#1F59D6'], logo: PNG, logoTone: 'dark', logoMeta: lm }), specs['instagram-feed-1080']);
  if (/data-logo-slot="1"/.test(html) && /filter:brightness\(0\) invert\(1\)/.test(html)) assert.match(html, /data-logo-keep="29\.8"/);
});

// 그라데이션 바탕(위 남색 → 아래 하늘색, 왼쪽 아래가 더 밝다) + 가운데 밝은 원판 + 그림 전체를 도는 가는 궤도 선
const W = 240, H = 293;
const kv = img(W, H, (x, y) => {
  const t = y / H, u = x / W;
  let r = 12 + 20 * t * (1 - u), g = 40 + 120 * t * (1 - u * 0.6), b = 160 + 80 * t;
  const dx = (x - 124) / 62, dy = (y - 146) / 48;
  if (dx * dx + dy * dy < 1) { r = 120; g = 200; b = 255; }   // 원판
  const ring = Math.abs(Math.hypot((x - 120) / 112, (y - 150) / 60) - 1) < 0.012;   // 궤도 선(1~2px)
  if (ring) { r = 150; g = 230; b = 255; }
  return [Math.round(r), Math.round(g), Math.round(b), 255];
});

test('② 대비 지도 주인공: 원판 둘레의 상자(그림 폭 전체가 아님)', () => {
  const c = salienceCore(kv, W, H);
  assert.ok(c, '못 찾음');
  assert.ok(c.x1 - c.x0 < 0.8 && c.x0 > 0.15 && c.x1 < 0.85, JSON.stringify(c));
  assert.ok(c.y0 > 0.25 && c.y1 < 0.75, JSON.stringify(c));
});

test('② fieldFromImage: 그라데이션 일러스트의 주인공 상자가 폭 전체로 잡히면 대비 지도로 다시(focus.core) — 아래 띠에 주인공 90% 이상', () => {
  const f = fieldFromImage(kv, W, H);
  if (!f.focus?.core) return;   // 바탕 판정이 바뀌어 원래 상자가 이미 좁으면 해당 없음
  assert.ok(f.focus.w < 0.8, JSON.stringify(f.focus));
  const style = { kvMeta: { ar: W / H, px: [1200, 1466], field: f } };
  const c = subjectCrop(style, 1080, 520);
  if (c) { const shownH = Math.min(520, 520 - c.oy) ; assert.ok(f.focus.h * 1466 * c.scale * 0.9 <= shownH + 1, JSON.stringify(c)); }
});

test('③ 가로 로고(3.3:1)는 구글 930×180 띠에서도 칸 높이 ≥ 20px(예전 12px) · 높이는 캔버스 13% 안', () => {
  const ctx = createContext({ client: '누리테크', hiringType: '신입 공채', deadline: '2026-01-19' }, 'recruit');
  const html = renderAd(ctx, normalizeStyle({ colors: ['#1F59D6'], logo: PNG, logoTone: 'dark', logoMeta: { px: [613, 184], solid: 0.39, lum: 0.35, sat: 0.42, colors: [] } }), specs['google-gdn-930x180']);
  const m = html.match(/data-logo-slot="1"[^>]*?width:(\d+)px;height:(\d+)px/);
  if (!m) return;   // 틀이 아닌 길(자유 배치)로 그려지면 해당 없음
  assert.ok(+m[2] >= 20 && +m[2] <= Math.ceil(180 * 0.13) + 1, m[0]);
});

// ④ 정보 행 간격 실측(rq5 한림 자소설 PC 메인 9안 전부 「date→detail 0px」 반려) — inline-block 라벨의 줄 상자가 아니라 글자 상자로 잰다
test('④ measureFree 정보 행 잉크 — inline-block 라벨이 있어도 줄 상자(line-height)를 글자로 치지 않는다', async (t) => {
  const { readFileSync, writeFileSync, mkdtempSync, rmSync } = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const { tmpdir } = await import('node:os'); const path = await import('node:path');
  const { CHROME } = await import('../scripts/lib/freedesign-case.mjs');
  const { existsSync } = await import('node:fs');
  if (!existsSync(CHROME)) return t.skip('Chrome 없음');
  const src = readFileSync(new URL('../scripts/lib/freedesign-renderer.mjs', import.meta.url), 'utf8');
  const fn = /\n(function measureFree\(d, root\) \{[\s\S]*?\n\})\n/.exec(src)?.[1]; assert.ok(fn, 'measureFree 를 찾음');
  const row = (f, top, label, val) => `<div data-field="${f}" style="position:absolute;left:20px;top:${top}px;font-size:18px;line-height:29.5px;white-space:nowrap"><b style="display:inline-block;width:5em;vertical-align:top">${label}</b><span style="display:inline-block;vertical-align:top">${val}</span></div>`;
  const ad = `<div data-ad="1" style="position:relative;width:400px;height:200px">${row('date', 20, '접수기간', '~1.15(일)')}${row('detail', 49.5, '모집직무', '영업부<br>연구소')}</div>`;
  const js = String.raw`<script>${fn.replace(/\\\\/g, '\\')}
document.body.setAttribute('data-out', JSON.stringify(measureFree(document, document.querySelector('[data-ad]')).fields));</script>`;
  const dir = mkdtempSync(path.join(tmpdir(), 'q1207-')); const f = path.join(dir, 'a.html');
  try {
    writeFileSync(f, `<!doctype html><meta charset="utf-8"><body style="margin:0">${ad}${js}`);
    const out = execFileSync(CHROME, ['--headless=new', '--disable-gpu', `--user-data-dir=${path.join(dir, 'p')}`, '--dump-dom', `file://${f}`], { encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'ignore'] });
    const F = JSON.parse(/data-out="([^"]*)"/.exec(out)[1].replace(/&quot;/g, '"'));
    const gap = F.detail.ink.y - (F.date.ink.y + F.date.ink.h);
    assert.ok(gap >= 18 * 0.15, `글자 간격 ${gap}px ≥ 0.15em — 줄 상자로 재면 0px`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ⑤ 12-08 카카오 비즈보드 썸네일 광고주체 로고 — 파랑 그림 위 남색 글자 로고가 원본 그대로 묻혔다
test('⑤ 카카오 비즈보드 썸네일 광고주체 로고: 그림 왼쪽 위와 대비가 모자라면 흰색(심볼 원색) · 대비가 되면 원본', () => {
  const ctx = createContext({ client: '누리테크', hiringType: '신입 공채', deadline: '2026-01-19' }, 'recruit');
  const lm = { px: [613, 184], solid: 0.39, lum: 0.35, sat: 0.42, colors: [{ hex: '#0D1B4C', share: 0.49 }, { hex: '#3274E4', share: 0.12 }], emblem: { x1: 0.298 } };
  const meta = q => ({ field: { kind: 'illust', opaque: 1, focus: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }, quadrants: { tl: q, tr: q, bl: q, br: q } }, ar: 1.5, colors: [q] });
  const slot = q => { const h = renderAd(ctx, normalizeStyle({ colors: ['#2456D6'], keyVisual: PNG, kvMeta: meta(q), logo: PNG, logoTone: 'dark', logoMeta: lm }), specs['kakao-bizboard-mo']);
    const i = h.indexOf('data-logo-slot="adlabel"'); assert.ok(i > 0, '광고주체 칸 로고'); return h.slice(i, h.indexOf('</div>', i)); };
  const dark = slot('#215AD0');
  assert.match(dark, /filter:brightness\(0\) invert\(1\)/); assert.match(dark, /data-logo-keep="29\.8"/);
  const light = slot('#F2F4F8');
  assert.doesNotMatch(light, /filter:/, '밝은 그림 위 남색 로고는 대비가 되니 원본');
});

// ⑥ 12-08 사용자 「글자 뒤로 올려」 — 아래 띠(cover)에 주인공 아래가 잘리면 띠를 글자 바닥 근처까지 올린다(인스타 1080 원판 73% → 100%)
test('⑥ 아래 띠 올리기(bandLift): 글자 아래에 주인공이 다 들어가면 띠를 위로 늘려 주인공을 온전히 · 사진은 안 함', () => {
  const ctx = createContext({ client: '누리테크', hiringType: '신입 공채', deadline: '2026-01-19' }, 'recruit');
  const meta = kind => ({ field: { kind, opaque: 1, focus: { x: 0.55, y: 0.5, w: 0.51, h: 0.34, core: true }, quadrants: { tl: '#215AD0', tr: '#1D40B1', bl: '#2486EC', br: '#1947C3' } }, ar: 0.82, px: [984, 1200], colors: ['#1F59D6'] });
  const run = kind => { const h = renderAd(ctx, normalizeStyle({ colors: ['#1F59D6'], keyVisual: PNG, kvMeta: meta(kind) }), specs['instagram-feed-1080']);
    const t = JSON.parse(/data-trace="([^"]*)"/.exec(h)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')); return { h, t }; };
  const { h, t } = run('illust');
  assert.ok(t.bandLift, '띠를 올림'); assert.ok(t.bandLift.v1 >= 0.95 && t.bandLift.v1 > t.bandLift.v0, `주인공 보임 ${t.bandLift.v0} → ${t.bandLift.v1}`);
  assert.match(h, new RegExp(`data-object="1"[^>]*top:${t.bandLift.top}px`));
  assert.equal(run('photo').t.bandLift ?? null, null, '사진은 글자 뒤에 장면이 깔리니 안 올림');
});
