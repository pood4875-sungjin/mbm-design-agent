// 12-28 노션 검수 매체 4건 — 카카오 비즈보드 가이드 수치 · 에브리타임 가이드 + 레이아웃 선택(유형) · 디맨드젠 파일명·소재 이름 · 자소설 자동 글자색
import { test } from 'node:test';
import assert from 'node:assert/strict';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const setup = async () => {
  (await import('../core/generate.js')).registerAll();
  const { createContext } = await import('../core/context.js'); const { normalizeStyle } = await import('../core/style.js');
  const { renderAd } = await import('../core/renderers/ad.js');
  const { adSpecEntries } = await import('../core/adspecs.js');
  return { createContext, normalizeStyle, renderAd, specs: adSpecEntries() };
};
const trace = h => JSON.parse(h.match(/data-trace="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
const field = (h, role) => h.match(new RegExp(`data-field="${role}"[^>]*style="([^"]*)"`))?.[1] ?? null;
const css = (st, k) => st?.match(new RegExp(`(?:^|;)${k}:([^;]*)`))?.[1] ?? null;
const colTop = h => Number(h.match(/data-text-col="1" style="[^"]*top:([\d.]+)px/)?.[1]);
// 고객사명 없는 가상 브리프
const CORE = { client: '에이크미', hiringType: '신입 공개채용', season: '2027', startDate: '2027-01-05', deadline: '2027-01-19', deadlineTime: '17:00', role: '개발, 데이터' };
const NODATE = { client: '에이크미', hiringType: '신입 공개채용', season: '2027', role: '개발, 데이터' };
const CUT = { ar: 1.2, px: [1200, 1000], colors: ['#203060'], field: { kind: 'cutout', opaque: 0.3, lum: 0.5, flatEdges: 0, edges: {}, focus: { x: 0.5, y: 0.5, w: 0.8, h: 0.9, parts: 1, others: [], density: 0.6 } } };
const PHOTO = { ar: 1.5, px: [1500, 1000], colors: ['#203060'], field: { kind: 'photo', opaque: 1, lum: 0.3, flatEdges: 0, edges: {}, quadrants: { tl: '#101018', tr: '#111122', bl: '#000', br: '#222' } } };
const moldOf = (specs, id) => specs[id].rules.safeArea.measuredFromTemplate.mold;

test('[카카오] 비즈보드 960×300 한줄형 — 메인 46/58 글상자 (43,92) · 상세 38 자간 −0.1% 행간 44 (43,161)', async () => {
  const { createContext, normalizeStyle, renderAd, specs } = await setup();
  const sp = specs['kakao-bizboard-mo']; assert.equal(sp.w, 960); assert.equal(sp.h, 300);
  const R = moldOf(specs, 'kakao-bizboard-mo').rows;
  assert.equal(R.main.px, 46); assert.equal(R.main.pitch, 58); assert.equal(R.main.x, 43); assert.equal(R.main.w, 526);
  assert.equal(R.sub.px, 38); assert.equal(R.sub.pitch, 44); assert.equal(R.sub.ls, -0.1);
  const h = renderAd(createContext({ ...CORE, hiringType: '채용' }, 'recruit'), normalizeStyle({ colors: ['#1E5BE6'], keyVisual: PNG, kvMeta: PHOTO }), sp);
  const m = field(h, 'main'), s = field(h, 'sub');
  assert.equal(colTop(h), 92, '메인 글상자 top 92');
  assert.equal(css(m, 'font-size'), '46px'); assert.equal(css(m, 'line-height'), '58px');
  assert.equal(colTop(h) + parseFloat(css(s, 'top')), 161, '상세 글상자 top 161');
  assert.equal(css(s, 'font-size'), '38px'); assert.equal(css(s, 'line-height'), '44px'); assert.equal(css(s, 'letter-spacing'), '-0.001em');
});

test('[카카오] 비즈보드 두줄형 — 메인 43 줄 상자 (43,72)·(43,126) · 상세 (43,186)', async () => {
  const { createContext, normalizeStyle, renderAd, specs } = await setup();
  const sp = specs['kakao-bizboard-mo'];
  const h = renderAd(createContext({ ...CORE, hiringType: '경력 수시채용', client: '에이크미솔루션즈' }, 'recruit'), normalizeStyle({ colors: ['#1E5BE6'], keyVisual: PNG, kvMeta: CUT }), sp);
  const m = field(h, 'main'), s = field(h, 'sub');
  assert.ok(trace(h).rules.includes('templateMold.mainTwoLineClient'), '두줄형');
  assert.equal(css(m, 'font-size'), '43px'); assert.equal(css(m, 'line-height'), '54px');
  // 줄 간격 54 상자의 첫 줄 가운데 = 피그마 줄 상자 (72, 높이 43) 가운데 93.5
  assert.ok(Math.abs(colTop(h) + 27 - 93.5) < 0.6, `첫 줄 가운데 ${colTop(h) + 27}`);
  assert.ok(Math.abs(colTop(h) + parseFloat(css(s, 'top')) - 186) < 0.6, '상세 top 186');
});

test('[에브리타임] 커뮤니티보드 유형 4가지 — 그라데이션형/썸네일형 × 두줄형/세줄형, 수치', async () => {
  const { specs } = await setup();
  const M = moldOf(specs, 'everytime-community-board');
  assert.equal(specs['everytime-community-board'].w, 1029); assert.equal(specs['everytime-community-board'].h, 258);
  assert.deepEqual(M.types.map(t => t.id), ['A', 'B', 'C', 'D']);
  assert.equal(M.typeAuto, 'detail');
  const [A, B, C, D] = M.types;
  // 두줄형: 메인 49 (40,74) 610×45 · 서브 38 (40,144) 610×35
  assert.deepEqual([A.rows.main.px, A.rows.main.x, A.rows.main.w, A.rows.main.pitch], [49, 40, 610, 45]);
  assert.deepEqual([A.rows.sub.px, A.rows.sub.pitch], [38, 35]);
  // 세줄형: 메인 45 (40,52) · 서브 36 (40,109) · 상세 25 (40,176)
  assert.deepEqual([B.rows.main.px, B.rows.sub.px, B.rows.date.px], [45, 36, 25]);
  // y = 글상자 top + (행간 − 글자 × 1.2)/2 (glyphTop 기준)
  const top = r => Math.round((r.y - (r.pitch - r.px * 1.2) / 2) * 10) / 10;
  assert.deepEqual([top(A.rows.main), top(A.rows.sub), top(B.rows.main), top(B.rows.sub), top(B.rows.date)], [74, 144, 52, 109, 176]);
  for (const t of [A, B]) assert.deepEqual(t.logo && [t.logo.x, t.logo.y, t.logo.w, t.logo.h], [834, 28, 155, 35]);
  for (const t of [C, D]) { assert.deepEqual([t.image.x, t.image.y, t.image.w, t.image.h], [669, 40, 320, 178]); assert.ok(t.image.radius > 0); assert.equal(t.over.kv, 'slot'); assert.deepEqual(t.rows, t === C ? A.rows : B.rows, '글자는 그라데이션형과 같다'); }
});

test('[에브리타임] 커뮤니티보드 자동 유형 — 상세(접수기간)가 있으면 세줄형, 없으면 두줄형 · 사진은 썸네일형 · 고른 유형 우선', async () => {
  const { createContext, normalizeStyle, renderAd, specs } = await setup();
  const sp = specs['everytime-community-board'];
  const r = (core, kvMeta, extra = {}) => { const h = renderAd(createContext(core, 'recruit'), normalizeStyle({ colors: ['#1E5BE6'], keyVisual: PNG, logo: PNG, kvMeta, ...extra }), sp); return { h, tr: trace(h) }; };
  assert.deepEqual(r(CORE, CUT).tr.moldType, { id: 'B', name: '그라데이션 세줄', auto: true });
  assert.deepEqual(r(NODATE, CUT).tr.moldType, { id: 'A', name: '그라데이션 두줄', auto: true });
  assert.equal(r({ ...CORE, omit: 'date' }, CUT).tr.moldType.id, 'A', '날짜를 뺐으면 두줄형');
  assert.equal(r(CORE, PHOTO).tr.moldType.id, 'D', '바탕 있는 그림 → 썸네일 세줄');
  assert.equal(r(NODATE, PHOTO).tr.moldType.id, 'C');
  const c = r(CORE, PHOTO, { moldType: 'C' });
  assert.deepEqual(c.tr.moldType, { id: 'C', name: '썸네일 두줄', auto: false }, '고른 유형은 자동보다 먼저');
  assert.ok(/data-slot-round="1"/.test(c.h), '둥근 썸네일 칸');
  assert.ok(c.tr.gate.hasKv, '투명 배경 규격이어도 썸네일 칸에는 사진');
  assert.equal(field(c.h, 'date'), null, '두줄형은 날짜 줄 없음');
  // 세줄형은 셋째 줄(상세) = 날짜, 서브 칸은 적은 서브 문구
  const d = r({ ...CORE, subText: '자소서 없는 간편지원' }, CUT);
  assert.equal(d.tr.moldType.id, 'B'); assert.ok(field(d.h, 'sub') && field(d.h, 'date'));
  assert.equal(css(field(d.h, 'date'), 'font-size'), '25px');
  assert.ok(/data-logo-slot="1" style="position:absolute;left:834px;top:28px;width:155px;height:35px/.test(d.h), '그라데이션형 로고 칸');
});

test('[에브리타임] 홈 배너 640×200 · 홈 카드 720×480 새 가이드 수치', async () => {
  const { createContext, normalizeStyle, renderAd, specs } = await setup();
  const hb = moldOf(specs, 'everytime-home-banner');
  assert.deepEqual([hb.rows.main.px, hb.rows.main.pitch, hb.rows.main.lines, hb.rows.main.x, hb.rows.main.w], [32, 49, 2, 20, 360]);
  assert.deepEqual([hb.rows.sub.px, hb.rows.sub.pitch], [24, 25]);
  assert.deepEqual([hb.logo.x, hb.logo.y, hb.logo.w, hb.logo.h], [465, 20, 155, 35]);
  const hc = moldOf(specs, 'everytime-home-card-image');
  assert.deepEqual([hc.rows.sub.px, hc.rows.main.px, hc.rows.main.pitch, hc.rows.detail.px, hc.rows.detail.pitch, hc.rows.detail.lines], [40, 50, 68, 26, 58, 2]);
  assert.deepEqual([hc.logo.x, hc.logo.y, hc.logo.w, hc.logo.h], [465, 20, 155, 35]);
  const ctx = createContext({ ...CORE, subText: '자소서 없는 간편지원' }, 'recruit');
  const h = renderAd(ctx, normalizeStyle({ colors: ['#1E5BE6'], keyVisual: PNG, kvMeta: CUT }), specs['everytime-home-card-image']);
  const top = colTop(h);
  // 서브 (50,55) h40 · 메인 첫 줄 가운데 158 · 상세 첫 줄 가운데 342
  assert.equal(top + parseFloat(css(field(h, 'sub'), 'top')), 55);
  assert.equal(top + parseFloat(css(field(h, 'main'), 'top')) + 34, 158);
  assert.equal(top + parseFloat(css(field(h, 'detail'), 'top')) + 29, 342);
  const b = renderAd(ctx, normalizeStyle({ colors: ['#1E5BE6'], keyVisual: PNG, kvMeta: CUT }), specs['everytime-home-banner']);
  assert.equal(colTop(b) + parseFloat(css(field(b, 'main'), 'top')) + 24.5, 52, '홈 배너 메인 첫 줄 가운데 = (20,37) h30 가운데');
  assert.equal(colTop(b) + parseFloat(css(field(b, 'sub'), 'top')), 139);
});

test('[디맨드젠] 파일명 5종 · 소재 이름', async () => {
  const { ruleFileName } = await import('../core/filename-rules.js');
  const { specs } = await setup();
  const want = {
    'demandgen-square-1200x1200': ['정사각형', '에이크미_디맨드젠_정사각형(1200x1200)', 1200, 1200],
    'demandgen-portrait-960x1200': ['세로(카테고리)', '에이크미_디맨드젠_세로_카테고리(960x1200)', 960, 1200],
    'demandgen-landscape-1200x628': ['가로', '에이크미_디맨드젠_가로(1200x628)', 1200, 628],
    'demandgen-vertical-1080x1920': ['세로(9:16)', '에이크미_디맨드젠_세로_9x16(1080x1920)', 1080, 1920],
    'demandgen-logo-1200': ['로고', '에이크미_디맨드젠_로고(1200x1200)', 1200, 1200],
  };
  for (const [id, [name, file, w, h]] of Object.entries(want)) {
    assert.equal(specs[id].title, `구글 디맨드젠 · ${name}`, id); assert.equal(specs[id].w, w); assert.equal(specs[id].h, h);
    assert.equal(ruleFileName(id, { client: '에이크미' }), file);
  }
});

test('[자소설] 밝은 지면 자동 글자색 #000000(틀 7개)', async () => {
  const { MEDIA } = await import('../core/media.js');
  const { createContext, normalizeStyle, renderAd, specs } = await setup();
  const molds = MEDIA.find(m => m.id === 'jasoseol').specs.map(s => s.safeArea?.measuredFromTemplate?.mold).filter(Boolean);
  assert.ok(molds.length >= 7);
  for (const m of molds) { assert.notEqual(m.color, '#555555'); if (m.color) assert.equal(m.color, '#000000'); }
  const ctx = createContext(CORE, 'recruit');
  const light = renderAd(ctx, normalizeStyle({ colors: ['#F4F4F4'], keyVisual: null }), specs['jasoseol-pc-premium-popup-pc']);
  assert.equal(css(field(light, 'main'), 'color'), '#000000');
});
