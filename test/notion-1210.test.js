// 12-10 노션 새 요청 6건 — 공고 상세 썸네일형만 · 비즈보드 AD 줄 제거 · NAP 새 가이드 유형 자동 · 인스타 로고 70 여백 · 글상자 자동 크기 · 상세 라벨/내용 조각
import { test } from 'node:test';
import assert from 'node:assert/strict';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const setup = async () => {
  const { renderArtifact, SPECS } = await import('../core/contract.js'); (await import('../core/generate.js')).registerAll();
  const { createContext } = await import('../core/context.js'); const { normalizeStyle } = await import('../core/style.js');
  const { renderAd, autoTextBoxes, fixedTextGuide } = await import('../core/renderers/ad.js');
  const { adSpecEntries } = await import('../core/adspecs.js');
  return { renderArtifact, SPECS, createContext, normalizeStyle, renderAd, autoTextBoxes, fixedTextGuide, specs: adSpecEntries() };
};
const trace = h => JSON.parse(h.match(/data-trace="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
const CORE = { client: '에이크미', hiringType: '정기 공채사원 모집', season: '2027년', startDate: '2026-11-16', deadline: '2026-11-29', role: '구매, 판매관리, 품질관리', subText: '(주)에이크미', headline: '2027년\n정기 공채사원 모집' };
const CUT = { ar: 1.2, px: [1200, 1000], colors: ['#203060'], field: { kind: 'cutout', opaque: 0.3, lum: 0.5, flatEdges: 0, edges: {}, focus: { x: 0.5, y: 0.5, w: 0.8, h: 0.9, parts: 1, others: [], density: 0.6 } } };
const PHOTO = { ar: 1.5, px: [1500, 1000], colors: ['#203060'], field: { kind: 'photo', opaque: 1, lum: 0.3, flatEdges: 0, edges: {}, quadrants: { tl: '#101018', tr: '#111122', bl: '#000', br: '#222' } } };

test('[리멤버] 공고 상세 상단·사이드 = 썸네일형만 — 누끼·「전체에 깔기」도 썸네일 칸 안, 오브젝트형 칸·풀이미지 없음', async () => {
  const { createContext, normalizeStyle, renderAd, specs } = await setup();
  const ctx = createContext(CORE, 'recruit');
  for (const id of ['remember-job-top-pc', 'remember-job-top-mo', 'remember-job-side-pc', 'remember-job-side-mo']) {
    const mold = specs[id].rules.safeArea.measuredFromTemplate.mold;
    assert.equal(mold.thumbOnly, true, id); assert.equal(mold.imageCutout, undefined, `${id} 오브젝트형 칸 없음`);
    for (const [kvMeta, kvUse] of [[CUT, 'auto'], [PHOTO, 'full']]) {
      const tr = trace(renderAd(ctx, normalizeStyle({ colors: ['#1E5BE6'], keyVisual: PNG, kvMeta, kvUse }), specs[id]));
      assert.ok(tr.rules.includes('templateMold.thumbOnly'), `${id} ${kvUse}`);
      assert.ok(!tr.rules.includes('templateMold.cutoutZone'), `${id} ${kvUse} 오브젝트형 칸 안 씀`);
      assert.ok(!tr.gate.photoFull && !tr.gate.textureFull, `${id} ${kvUse} 풀이미지 아님`);
    }
  }
  // 상단 PC 는 메인 중간 배너 썸네일형 규격, 상단 MO 는 사이드 MO 규격
  const box = id => { const { x, y, w, h } = specs[id].rules.safeArea.measuredFromTemplate.mold.image; return { x, y, w, h }; };
  assert.deepEqual(box('remember-job-top-pc'), box('remember-main-mid-pc'));
  assert.deepEqual(specs['remember-job-top-mo'].rules.safeArea.measuredFromTemplate.mold.rows, specs['remember-job-side-mo'].rules.safeArea.measuredFromTemplate.mold.rows);
});

test('[리멤버] 검수 mold.thumbOnly — 풀이미지·오브젝트형 칸이면 걸린다', async () => {
  const GC = await import('../core/guidecheck.js');
  const rule = GC.RULES.find(r => r.id === 'mold.thumbOnly'); assert.ok(rule);
  const mold = { image: { x: 10, y: 0, w: 100, h: 50 }, thumbOnly: true };
  const C = (gate, rules = []) => ({ trace: { gate: { template: true, ...gate }, rules, mold: { k: 1 } }, spec: { rules: { safeArea: { measuredFromTemplate: { mold } } } }, objects: [] });
  assert.equal(GC.thumbOnlyEval(C({})).ok, true);
  assert.equal(GC.thumbOnlyEval(C({ photoFull: true })).ok, false, '풀이미지');
  assert.equal(GC.thumbOnlyEval(C({}, ['templateMold.cutoutZone'])).ok, false, '오브젝트형 칸');
});

test('[NAPDSP] 비즈보드 960×300 — AD 알약·「nap dsp 광고입니다」 없고 글자는 세로 가운데', async () => {
  const { createContext, normalizeStyle, renderAd, specs } = await setup();
  const html = renderAd(createContext(CORE, 'recruit'), normalizeStyle({ colors: ['#1E5BE6'], keyVisual: PNG, kvMeta: PHOTO }), specs['nap-dsp-bizboard-960x300']);
  assert.doesNotMatch(html, /data-ad-tag="1"|nap dsp 광고입니다/);
  const mold = specs['nap-dsp-bizboard-960x300'].rules.safeArea.measuredFromTemplate.mold;
  assert.equal(mold.rows.adTag, undefined); assert.equal(mold.vCenter, true);
});

test('[NAPDSP] 새 가이드 유형 — 메인 줄 수로 자동(320×50·320×100: 1·2줄 · 300×250·320×480: 2·3줄), 고른 유형(style.moldType)이 이긴다', async () => {
  const { createContext, normalizeStyle, renderArtifact } = await setup();
  const st = normalizeStyle({ colors: ['#2B6CA3'] });
  const typeOf = (sid, core, s = st) => trace(renderArtifact(sid, createContext({ ...CORE, ...core }, 'recruit'), s)).mold.type;
  assert.equal(typeOf('nap-dsp-band-320x50', { headline: '정기 공채' }), 'O', '짧은 한 줄 → 1줄 유형');
  assert.equal(typeOf('nap-dsp-band-320x50', {}), 'T', '두 줄 → 2줄 유형');
  assert.equal(typeOf('nap-dsp-band-320x100', {}), 'T');
  assert.equal(typeOf('nap-dsp-full-300x250', {}), 'T');
  assert.equal(typeOf('nap-dsp-full-300x250', { headline: '2027년\n정기 공채사원\n대규모 모집' }), 'H', '세 줄 → 3줄 유형');
  assert.equal(typeOf('nap-dsp-full-320x480', { headline: '2027년\n정기 공채사원\n대규모 모집' }), 'H');
  assert.equal(typeOf('nap-dsp-full-320x480', {}, normalizeStyle({ colors: ['#2B6CA3'], moldType: 'H' })), 'H', '고른 유형');
  const tr = trace(renderArtifact('nap-dsp-full-320x480', createContext(CORE, 'recruit'), st));
  assert.ok(tr.rules.includes('templateMold.typeAuto'));
  assert.equal(tr.mold.rows.main.px, 27);
});

test('[인스타그램] 로고는 70px 안전 여백 안(1080 기준)', async () => {
  const { createContext, normalizeStyle, renderAd, specs } = await setup();
  const ctx = createContext(CORE, 'recruit');
  for (const id of Object.keys(specs).filter(id => /^instagram-/.test(id))) {
    const S = specs[id]; const html = renderAd(ctx, normalizeStyle({ colors: ['#1E5BE6'], keyVisual: PNG, kvMeta: PHOTO, logo: PNG, logoTone: 'dark', logoMeta: { px: [1043, 304], tone: 'dark' } }), S);
    const m = html.match(/data-logo-slot="1" style="position:absolute;left:([\d.]+)px;top:([\d.]+)px;width:([\d.]+)px;height:([\d.]+)px/); if (!m) continue;
    const [x, y, w] = m.slice(1).map(Number), k = S.w / 1080, LI = 70 * k;
    assert.ok(y >= LI - 1 && x >= LI - 1 && x + w <= S.w - LI + 1, `${id} 로고 (${x},${y}) ${w} — 여백 ${LI}`);
  }
});

test('[공통] 글상자 자동 크기 — 고정 가이드 아닌 규격은 줄 상한·말줄임·잘림을 걷고(넘침은 검수 「확인 필요」), 고정 가이드는 그대로', async () => {
  const { autoTextBoxes, fixedTextGuide, specs } = await setup();
  const html = '<div data-ad="1" style="width:300px"><div data-field="main" style="font-size:20px;max-height:48px;overflow:hidden;-webkit-line-clamp:2;text-overflow:ellipsis">긴 문구</div><div data-field="sub" style="white-space:nowrap;max-width:100%">한 줄</div><div data-field="cta" style="overflow:hidden">버튼</div></div>';
  const free = Object.values(specs).find(s => !fixedTextGuide(s)); const fixed = Object.values(specs).find(s => fixedTextGuide(s));
  assert.ok(free && fixed, '두 종류 규격이 모두 있다');
  const a = autoTextBoxes(html, { ...free, w: 300 });
  assert.match(a, /data-text-box="auto"/);
  assert.match(a, /data-field="main" style="[^"]*max-height:none;-webkit-line-clamp:unset;overflow:visible;text-overflow:clip" data-autosize="1"/);
  assert.match(a, /data-field="sub" style="[^"]*white-space:normal;width:max-content;max-width:300px"/, '한 줄 글은 소재 폭까지 늘고 넘치면 줄바꿈');
  assert.match(a, /data-field="cta" style="overflow:hidden">/, 'CTA 는 그대로');
  const f = autoTextBoxes(html, fixed);
  assert.match(f, /data-text-box="fixed"/); assert.equal(f.replace(' data-text-box="fixed"', ''), html);
  const GC = await import('../core/guidecheck.js');
  const r = GC.RULES.find(x => x.id === 'text.boxOverflow'); assert.ok(r); assert.equal(r.level, 'warn');
});

test('[공통] 글자 크기 상자(bw)는 고정 가이드가 아니면 줄 상한·말줄임도 걷는다', async () => {
  const { applyElementEdits } = await import('../core/elementedit.js');
  const html = '<div data-ad="1" data-text-box="auto" style="width:300px"><div data-field="main" style="position:absolute;left:0px;top:0px;width:100px;font-size:20px;max-height:48px;overflow:hidden;-webkit-line-clamp:2;display:-webkit-box">긴 문구</div></div>';
  const out = applyElementEdits(html, { main: { bw: 160 } });
  assert.doesNotMatch(out.match(/data-field="main" style="([^"]*)"/)[1], /line-clamp:2|-webkit-box|overflow:hidden/);
  const fx = applyElementEdits(html.replace('data-text-box="auto"', 'data-text-box="fixed"'), { main: { bw: 160 } });
  assert.match(fx, /-webkit-line-clamp:2/, '고정 가이드는 줄 상한 유지');
});

test('[공통] 상세 라벨·내용 조각 — id detail:label:i / detail:value:i, style.detailParts 일 때 data-part 를 달고 따로 고친다', async () => {
  const { createContext, normalizeStyle, renderAd, specs } = await setup();
  const E = await import('../core/elementedit.js');
  assert.equal(E.partId('detail', 'label', 0), 'detail:label:0'); assert.equal(E.partId('detail#1', 'value', 2), 'detail#1:value:2');
  assert.deepEqual(E.parseElementId('detail#1:value:2'), { role: 'detail', n: 1, part: 'value', row: 2 });
  assert.equal(E.isPartId('detail~1'), false); assert.equal(E.elementName('detail:label:0'), '상세 · 1행 라벨');
  const ctx = createContext(CORE, 'recruit'), S = specs['google-gdn-580x400'];
  const plain = renderAd(ctx, normalizeStyle({ colors: ['#2B6CA3'] }), S);
  assert.doesNotMatch(plain, /data-part="/, '기본 그림은 조각 표시 없음');
  const html = renderAd(ctx, { ...normalizeStyle({ colors: ['#2B6CA3'] }), detailParts: true }, S);
  const parts = E.listParts(html);
  assert.ok(parts.some(p => p.id === 'detail:label:0') && parts.some(p => p.id === 'detail:value:0'), JSON.stringify(parts));
  const out = E.applyElementEdits(html, { 'detail:label:0': { color: '#FF0000' } });
  const host = out.match(/data-part="label" data-row="0"[^>]*>/)[0];
  assert.match(host, /#FF0000/i, '라벨 조각만 색이 바뀐다');
  assert.doesNotMatch(out.match(/data-part="value" data-row="0"[^>]*>/)[0], /#FF0000/i);
});
