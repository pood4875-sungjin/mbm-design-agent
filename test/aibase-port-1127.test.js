// 11-27 AI 생성 개선 이식(옛 베이스 11-24·25 → origin 층 구조). L0 매체 값 · 규정 매체 틀 fix · 매체 독립 검수 → 게이트 · 하이라이트 면(L3 fix) ·
//   로고 보이는 크기(L1 fix) · 포인트색·배치·강조(참고) · 흰 바탕 KV 누끼(M). 렌더(Chrome) 없이 도는 것만.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { rulesForSpec, buildFreePrompt, buildRevisePrompt, validateFreeHtml, withMediaL0, gateIssues, gateHints, freeDesign } from '../server/freedesign.js';
import { applyTemplateFix, applyMinFont, mediaFix } from '../core/templatefix.js';
import { highlightOff, highlightIssues, highlightBand, applyHighlightFix, badgeHighlightNotes, HL_PAD } from '../core/highlight.js';
import { logoMinNeed, kvPointHue, pointColorNotes, layoutQualityNotes, emphasisNotes } from '../core/aiquality.js';
import { fixLogoGrow } from '../core/freequick.js';
import { whiteBacked, cutMeta } from '../core/whitecut.js';
import { auditOne, mediaGateIssues } from '../scripts/media-audit.mjs';
import { SPECS } from '../core/contract.js';

const brief = { client: '가나다', hiringType: '공개채용', role: '개발', startDate: '2026-03-02', deadline: '2026-03-20' };

// ── 1. L0 매체 값
test('L0 rulesForSpec: 자소설 행당 15자 × 2줄 · 카카오 메인 2줄 + 카피 전체 4줄(6줄 합산 안 함)·폭·투명 · 블라인드 최소 48px · 리멤버 검정/흰색 택1', () => {
  const j = rulesForSpec('jasoseol-pc-premium-popup-pc');
  const jm = j.textLimits.find(t => t.role === 'main'); assert.equal(jm.perLine, 15); assert.equal(jm.lines, 2);
  assert.ok(j.regulated); assert.equal(j.template.rows.main.px, 35); assert.equal(j.template.rows.detail.labelWeight, 700);
  const k = rulesForSpec('kakao-bizboard-mo');
  assert.equal(k.textLimits.find(t => t.role === 'main').lines, 2); assert.equal(k.totalLines, 4);
  assert.deepEqual(k.copyWidth, { min: 240, max: 526 }); assert.ok(k.transparentBg);
  assert.deepEqual(k.template.rows.main.twoLine, { px: 43, pitch: 54 }); assert.equal(k.template.rows.date.px, 38);
  assert.equal(rulesForSpec('blind-feed-image').minFontPx, 48);
  const r = rulesForSpec('remember-main-top-pc'); assert.equal(r.textColors, null); assert.deepEqual(r.textColorChoice, ['#000000', '#FFFFFF']); assert.ok(r.textColorsUniform);
  assert.equal(rulesForSpec('google-gdn-580x400').template, null);   // 규정 아닌 매체는 틀 값을 L0 로 넘기지 않는다
});

test('L0 프롬프트: 행당 글자수·글자 수 셈·투명 배경·공식 틀(글자 값 고정 / 자리는 L2 참고)·타이포 방향 고정', () => {
  const p = buildFreePrompt({ specId: 'jasoseol-pc-premium-popup-pc', brief, rules: rulesForSpec('jasoseol-pc-premium-popup-pc') }, { style: 'typehero' });
  assert.match(p, /main: \*\*행당 최대 15자\*\* × 최대 2줄/);
  assert.match(p, /글자 수 셈: 영문·특수문자 2글자 = 1글자/);
  assert.match(p, /## 매체 공식 틀 — 글자 값은 고정/); assert.match(p, /- main: 글자 35px · 굵기 700/);
  assert.match(p, /참고 자리\(L2 — 공식 샘플 실측, 구성에 따라 옮겨도 된다\)/);
  assert.match(p, /타이포 방향: 매체 고정/); assert.doesNotMatch(p, /굵기 대비 혼합|굵은 디스플레이/);
  const k = buildFreePrompt({ specId: 'kakao-bizboard-mo', brief, rules: rulesForSpec('kakao-bizboard-mo') }, { style: 'bleed' });
  assert.match(k, /배경 투명 필수/); assert.match(k, /카피 전체 줄 수: 모든 글자 합쳐 최대 4줄/); assert.match(k, /카피 한 줄 폭: 최소 240px · 최대 526px/);
  const r = buildFreePrompt({ specId: 'remember-main-top-pc', brief, rules: rulesForSpec('remember-main-top-pc') });
  assert.match(r, /#000000 또는 #FFFFFF 중 \*\*하나를 골라 모든 글자 같은 색\*\*/); assert.doesNotMatch(r, /글자색 규정: 메인 #000000/);
  const g = buildFreePrompt({ specId: 'google-gdn-580x400', brief, rules: rulesForSpec('google-gdn-580x400') }, { style: 'bleed' });
  assert.doesNotMatch(g, /매체 공식 틀/);
  assert.match(buildRevisePrompt({ specId: 'blind-feed-image', brief, rules: rulesForSpec('blind-feed-image') }, { html: '<div></div>', instruction: 'x' }), /이미지 안 글자 최소 48px/);
});

test('L0 검증: 행당 글자수는 줄마다 · 카피 전체 줄 수 · 리멤버 글자색 택1', () => {
  const rules = rulesForSpec('jasoseol-pc-premium-popup-pc');
  const mk = (spec, w, h, inner) => `<div data-ad="1" data-spec="${spec}" data-free="1" style="position:relative;width:${w}px;height:${h}px;overflow:hidden;font-family:'Pretendard'">${inner}</div>`;
  const e = validateFreeHtml(mk('jasoseol-pc-premium-popup-pc', 550, 400, '<div data-field="main" style="position:absolute;left:30px;top:118px">가나다 2026 상반기 신입사원 공채<br>모집</div>'), { specId: 'jasoseol-pc-premium-popup-pc', rules, brief: { client: '가나다' } }).errors;
  assert.ok(e.some(x => /main 1째 줄 \d+자 — 행당 최대 15자/.test(x)), e.join('\n'));
  const kr = rulesForSpec('kakao-bizboard-mo');
  const k = validateFreeHtml(mk('kakao-bizboard-mo', 960, 300, '<div data-field="main" style="position:absolute">가나다<br>공개채용</div><div data-field="sub" style="position:absolute">가나다</div><div data-field="detail" style="position:absolute">개발<br>개발</div>'), { specId: 'kakao-bizboard-mo', rules: kr, brief }).errors;
  assert.ok(k.some(x => /카피 전체 5줄 — 매체 규정 최대 4줄/.test(x)), k.join('\n'));
  const rr = rulesForSpec('remember-main-top-pc');
  const r = validateFreeHtml(mk('remember-main-top-pc', 2240, 360, '<div data-field="main" style="position:absolute;color:#222222">가나다 공개채용</div>'), { specId: 'remember-main-top-pc', rules: rr, brief }).errors;
  assert.ok(r.some(x => /메인 글자색 #222222 — 규정 #000000 또는 #FFFFFF 중 하나/.test(x)), r.join('\n'));
});

test('withMediaL0: 앱 모양 rules(매체 JSON 원문 textLimits·리멤버 textColors)에 서버 L0 칸을 덮는다 — 서버 모양은 그대로', () => {
  const sp = SPECS['remember-main-top-pc'];
  const app = { w: sp.w, h: sp.h, textLimits: sp.rules.textLimits, textColors: sp.mediumRules.textColors, fonts: { allowed: ['Pretendard'], required: 'Pretendard' } };
  const r = withMediaL0(app, 'remember-main-top-pc');
  assert.deepEqual(r.textLimits.map(t => t.role), ['main', 'detail']); assert.equal(r.textColors, null); assert.deepEqual(r.textColorChoice, ['#000000', '#FFFFFF']); assert.ok(r.regulated);
  assert.deepEqual(r.fonts, app.fonts);   // L0 칸 밖은 앱 값
  const s = { ...rulesForSpec('google-gdn-580x400'), textLimits: [{ role: 'main', maxChars: 3, lines: 1 }] };
  assert.equal(withMediaL0(s, 'google-gdn-580x400'), s);
  assert.throws(() => withMediaL0(null, '없는-규격'));
});

// ── 2. 규정 매체 글자 값 fix(자리는 그대로)
test('templatefix 자소설: 메인 강조 걷기 · 35px/700/줄 간격 44 · 자간 0 · left 는 그대로(L2) · 1색 · 상세 라벨 굵기 700 · 상세 줄 간격 붙이기', () => {
  const r = rulesForSpec('jasoseol-pc-premium-popup-pc');
  const html = '<div data-field="main" style="left:20px;top:106px;font-size:40px;font-weight:800;letter-spacing:-0.03em;color:#FFFFFF">가나다 2026<br><span style="color:#CFE6B4;font-size:44px">신입사원 공채</span></div><div data-field="date" style="left:20px;top:250px;font-size:15px;color:#DDDDDD"><b style="font-weight:600">접수기간 :</b> 3.2</div><div data-field="detail" style="left:20px;top:300px;font-size:15px;color:#DDDDDD"><b>모집직무 :</b> 개발</div>';
  const x = applyTemplateFix(html, r);
  assert.match(x.html, /data-field="main" style="left:20px;top:106px;font-size:35px;font-weight:700;letter-spacing:0;color:#FFFFFF;line-height:44px"/);
  assert.doesNotMatch(x.html, /#CFE6B4|font-size:44px/);
  assert.match(x.html, /data-field="detail" style="[^"]*top:277px[^"]*font-size:17px[^"]*color:#FFFFFF/);   // 250 + 27 × 1줄
  assert.match(x.html, /<b style="font-weight:700">접수기간 :<\/b>/); assert.match(x.html, /<b style="font-weight:700">모집직무 :<\/b>/);
  assert.ok(x.fixes.includes('detail-pitch') && x.fixes.includes('uniform-color'));
});

test('templatefix 카카오·리멤버: 두 줄 메인 43/54 · 날짜 줄 38px #696969 · 리멤버 메인은 검정/흰색 중 가까운 쪽 · 규정 아닌 매체는 그대로', () => {
  const k = applyTemplateFix('<div data-field="main" style="left:41px;top:65px;font-size:48px;color:#222">가나다<br><span style="color:#13A04A">신입사원</span> 채용</div><div data-field="date" style="left:41px;top:207px;font-size:18px">2.1 - 2.12</div>', rulesForSpec('kakao-bizboard-mo'));
  assert.match(k.html, /font-size:43px[^"]*line-height:54px|line-height:54px[^"]*font-size:43px/); assert.match(k.html, /color:#191919/);
  assert.match(k.html, /data-field="date" style="[^"]*font-size:38px[^"]*color:#696969/); assert.doesNotMatch(k.html, /#13A04A/);
  const r = applyTemplateFix('<div data-field="main" style="font-size:60px;color:#EEE">가나다</div><div data-field="detail" style="font-size:20px;color:#999">접수기간</div>', rulesForSpec('remember-main-top-pc'));
  assert.match(r.html, /data-field="main" style="font-size:48px;color:#FFFFFF;font-weight:600;letter-spacing:0"/); assert.match(r.html, /data-field="detail" style="[^"]*color:#FFFFFF/);
  const h = '<div data-field="main" style="font-size:80px"><span style="color:red">a</span></div>';
  assert.equal(applyTemplateFix(h, rulesForSpec('instagram-feed-1080')).html, h);
});

test('applyMinFont(블라인드 48px) · mediaFix 묶음', () => {
  const x = applyMinFont('<div data-field="date" style="top:368px;font-size:36px;line-height:44px"><span style="font-size:30px">접수기간</span> 1.2~1.9</div><div data-field="main" style="font-size:85px">가나다</div>', 48);
  assert.match(x.html, /data-field="date" style="top:368px;font-size:48px;line-height:59px"/);
  assert.match(x.html, /<span style="font-size:48px">/); assert.match(x.html, /font-size:85px/);
  const m = mediaFix('<div data-field="detail" style="font-size:30px">직무</div>', rulesForSpec('blind-feed-image'));
  assert.match(m.html, /font-size:48px/); assert.deepEqual(m.fixes, ['detail 30→48px']);
});

test('freeDesign(mock): 규정 매체 안은 측정 전에 틀 값으로 고쳐져 나온다(강조 span 색 없음 · 35px)', async () => {
  const html = `<div data-ad="1" data-spec="jasoseol-pc-premium-popup-pc" data-free="1" style="position:relative;width:550px;height:400px;overflow:hidden;font-family:'Pretendard';background:#0E2A47"><div data-field="main" style="position:absolute;left:30px;top:118px;font-size:40px;font-weight:800;color:#FFFFFF">가나다<br><span style="color:#4FA3FF">공개채용</span></div><div data-field="date" style="position:absolute;left:30px;top:252px;font-size:15px;color:#FFFFFF">접수기간 3.2(월) - 3.20(금)</div></div>`;
  const res = await freeDesign({ specId: 'jasoseol-pc-premium-popup-pc', brief, kv: null, logo: null, brand: {}, n: 1, styles: ['typehero'] }, { run: async () => ({ text: '```html\n' + html + '\n```\nNOTES: x' }) });
  const v = res.variants[0];
  assert.ok(v.ok, (v.errors ?? []).join(' · ')); assert.match(v.html, /font-size:35px/); assert.doesNotMatch(v.html, /#4FA3FF/);
  assert.ok(v.tries.some(t => t.autofix?.[0]?.role === 'media-l0'));
});

// ── 3. 매체 독립 검수 → 게이트
const auditOf = (specId, texts, extra = {}) => ({ specId, html: '', measure: { w: SPECS[specId].w, h: SPECS[specId].h, bytes: 1000, texts, objects: [], fontFamily: 'Pretendard' }, lint: { issues: [] }, ...extra });
const tx = (role, fontPx, color, x = 80, y = 100) => ({ role, fontPx, color, lines: 1, bbox: { x, y, w: 300, h: fontPx * 1.2 } });
test('media-audit: 리멤버 글자색은 검정/흰색 택1 + 1색 · 규정 크기 · 게이트 문장은 lint 몫·샘플 틀(L2) 칸을 뺀다', () => {
  const ok = auditOne(auditOf('remember-main-top-pc', [tx('main', 48, '#FFFFFF'), tx('detail', 28, '#FFFFFF', 80, 176)]));
  assert.equal(ok.items.find(i => i.item === '글자색').ok, true); assert.equal(ok.items.find(i => i.item === '폰트 크기').ok, true);
  const bad = auditOne(auditOf('remember-main-top-pc', [tx('main', 56, '#FFFFFF'), tx('detail', 28, '#000000', 80, 176)]));
  assert.equal(bad.items.find(i => i.item === '글자색').ok, false); assert.equal(bad.items.find(i => i.item === '폰트 크기').ok, false);
  const g = mediaGateIssues(bad); assert.ok(g.some(x => /^L0 매체 폰트 크기: main 56px ≠ 규정 메인문구 48px/.test(x))); assert.ok(g.some(x => /^L0 매체 글자색/.test(x)));
  assert.deepEqual(mediaGateIssues({ items: [{ item: '사이즈', ok: false, msg: 'x' }, { item: '비주얼 영역', ok: false, msg: 'y', src: 'mold' }, { item: '글자색', ok: false, msg: 'z' }] }, { lintCodes: ['color'] }), []);
});

test('gateIssues: L0 매체·L3 하이라이트·L1 로고 작음(상한 안에서만) / 상한에 막히면 참고(gateHints)', () => {
  const base = { specId: 'instagram-feed-1080', measure: { w: 1080, h: 1080, texts: [{ role: 'main', fontPx: 96 }], logo: { bbox: { x: 80, y: 960, w: 100, h: 40 } } } };
  const lm = logoMinNeed({ logo: base.measure.logo.bbox, logoNat: [400, 80], W: 1080, H: 1080 });
  assert.ok(lm && lm.scale > 1.7 && lm.scale < 1.8);
  const is = gateIssues({ ...base, mediaIssues: ['L0 매체 폰트 크기: x'], hlIssues: ['L3 hl-pad: y'], logoMin: lm });
  assert.ok(is.includes('L0 매체 폰트 크기: x') && is.includes('L3 hl-pad: y') && is.some(x => /^L1 logo-small/.test(x)));
  const small = { ...base, measure: { ...base.measure, texts: [{ role: 'main', fontPx: 40 }] }, logoMin: lm, hints: ['포인트색이 두 계열: …'] };   // 상한 96 < 173
  assert.ok(!gateIssues(small).some(x => /logo-small/.test(x)));
  const h = gateHints(small); assert.ok(h[0].startsWith('포인트색') && /^로고 작음\(참고/.test(h[1]));
});

test('fixLogoGrow: 모서리 기준·가운데 기준 두 후보(비율 유지)', () => {
  const html = `<div data-ad="1" data-spec="x" style="position:relative;width:1080px;height:1080px"><img data-logo="1" src="{{LOGO}}" style="position:absolute;left:80px;top:960px;width:100px;height:40px;object-fit:contain"></div>`;
  const c = fixLogoGrow(html, { x: 80, y: 960, w: 100, h: 40 }, 1.5);
  assert.equal(c.length, 2); assert.match(c[0].html, /left:80px;top:960px;width:150px;height:60px/); assert.match(c[1].html, /left:55px;top:950px;width:150px;height:60px/);
  assert.equal(fixLogoGrow(html, { x: 80, y: 960, w: 100, h: 40 }, 1), null);
});

// ── 4. 하이라이트 면(L3 fix)
const wide = { role: 'main', k: 0, fs: 92, h: 136, inkTop: 31, inkBot: 115, color: '#60CDFC' };
test('하이라이트 면: 위로 넓으면 다시 그림 · 띠 = 잉크 ± 0.1em · 메인·서브만 고치고 정보 뱃지는 참고만', () => {
  assert.ok(highlightOff(wide)); assert.ok(!highlightOff({ ...wide, h: 100, inkTop: 10, inkBot: 90, fs: 100 }));
  const [, y, h] = /0 ([\d.]+)px\/100% ([\d.]+)px/.exec(highlightBand(wide)).map(Number);
  assert.ok(Math.abs((wide.inkTop - y) - (y + h - wide.inkBot)) < 0.01); assert.ok(Math.abs(wide.inkTop - y - wide.fs * HL_PAD) < 0.01);
  const html = '<div data-field="main" style="font-size:92px">가나다 <span style="background:#60CDFC;color:#0A0F1C;padding:0 12px;border-radius:4px">경력</span></div><div data-field="date"><span style="background:#60CDFC">접수기간</span></div>';
  const r = applyHighlightFix(html, [wide, { ...wide, role: 'date' }]);
  assert.equal(r.fixed, 1); assert.match(r.html, /background:linear-gradient\(#60CDFC,#60CDFC\) 0 21.8px\/100% 102.4px no-repeat;color:#0A0F1C;padding:0 12px;"/);
  assert.match(r.html, /data-field="date"><span style="background:#60CDFC">/);
  assert.equal(highlightIssues([wide, { ...wide, role: 'date' }]).length, 1);
  assert.equal(badgeHighlightNotes([{ role: 'date', k: 0, fs: 14, h: 24, inkTop: 9, inkBot: 20 }]).length, 1);   // 위 9 · 아래 4
  assert.equal(badgeHighlightNotes([{ role: 'date', k: 0, fs: 14, h: 24, inkTop: 7, inkBot: 17 }]).length, 0);   // 넓어도 위아래 같으면 프리셋 뱃지 그대로
});

// ── 5. 참고(hint) 품질
test('포인트색 참고: 두 계열 · KV 주 색상과 멂(살색은 낮춰 봄) · KV 대표색 계열은 통과', () => {
  assert.equal(kvPointHue(['#F2C9A8', '#2F6FD6']).hex, '#2F6FD6');   // 살색 하이라이트보다 파랑
  const two = pointColorNotes({ html: '<div data-field="main"><span style="color:#E8833A">경력</span></div><div data-field="date"><span style="background:#3A7BE8">접수</span></div>', kvPalette: ['#2F6FD6'] });
  assert.ok(two.some(x => x.startsWith('포인트색이 두 계열'))); assert.ok(two.some(x => x.startsWith('포인트색이 KV 와 멂')));
  assert.deepEqual(pointColorNotes({ html: '<div data-field="main"><span style="color:#2BA84A">신입</span></div>', kvPalette: ['#1E5FBF', '#2DA44E'] }), []);
  assert.ok(pointColorNotes({ html: '<div data-field="main">x</div>', kvPalette: ['#2F6FD6'], aiGround: '#2E9E3A' }).some(x => x.startsWith('지면색이 KV 와 멂')));
});

test('배치 참고(넓은 패딩·덩어리감·비어 보임 — 규정 매체 제외) · 강조가 고객사 이름뿐', () => {
  const t = (role, px, x, y, w, h) => ({ role, fontPx: px, bbox: { x, y, w, h } });
  const loose = layoutQualityNotes({ texts: [t('main', 80, 60, 500, 600, 160), t('date', 38, 60, 840, 400, 50)], objects: [], W: 1080, H: 1080, specId: 'instagram-feed-1080' });
  assert.ok(loose.some(x => x.startsWith('위 여백이 너무 넓음'))); assert.ok(loose.some(x => x.startsWith('덩어리감 없음'))); assert.ok(loose.some(x => x.startsWith('비어 보임')));
  assert.deepEqual(layoutQualityNotes({ texts: [t('main', 80, 60, 90, 700, 180), t('date', 38, 60, 300, 400, 50)], objects: [{ bbox: { x: 300, y: 400, w: 780, h: 680 } }], W: 1080, H: 1080, specId: 'instagram-feed-1080' }), []);
  assert.deepEqual(layoutQualityNotes({ texts: [t('main', 35, 30, 300, 300, 80)], objects: [], W: 550, H: 400, specId: 'jasoseol-pc-premium-popup-pc', regulated: true }), []);
  assert.equal(emphasisNotes('<div data-field="main"><span style="color:#f00">가나다</span> 공개채용</div>', '가나다').length, 1);
  assert.deepEqual(emphasisNotes('<div data-field="main">가나다 <span style="color:#f00">공개채용</span></div>', '가나다'), []);
});

// ── 6. 흰 바탕 KV → 누끼(M)
test('whiteBacked · cutMeta: 흰 변 3개 이상이면 누끼 대상, 잘린 상자로 주인공·비율을 다시 잡는다', () => {
  const e = hex => ({ hex, opaque: 1 });
  assert.ok(whiteBacked({ field: { kind: 'illust', lum: 0.8, edges: { top: e('#FFFFFF'), left: e('#FDFDFD'), right: e('#FEFEFE'), bottom: e('#333333') } } }));
  assert.ok(!whiteBacked({ field: { kind: 'cutout', edges: { top: e('#FFFFFF'), left: e('#FFFFFF'), right: e('#FFFFFF') } } }));
  assert.ok(!whiteBacked({ field: { kind: 'photo', lum: 0.4, edges: { top: e('#3A5F80'), left: e('#2B4A66'), right: e('#FFFFFF'), bottom: e('#223344') } } }));
  const m = cutMeta({ ar: 1, px: [1000, 1000], field: { kind: 'illust', lum: 0.8, focus: { x: 0.5, y: 0.5, w: 0.4, h: 0.4 } } }, { opaque: 0.6, src: [1000, 1000], bbox: [250, 250, 750, 750], px: [500, 500] });
  assert.equal(m.kind, 'cutout'); assert.equal(m.field.kind, 'cutout'); assert.deepEqual(m.px, [500, 500]); assert.equal(m.ar, 1);
  assert.deepEqual(m.focus, { x: 0.5, y: 0.5, w: 0.8, h: 0.8 });
});

test('kv-whitecut.py: 흰 바탕 테두리만 투명 · 원본 좌표 bbox 를 낸다(PIL 없으면 건너뜀)', t => {
  try { execFileSync('python3', ['-c', 'import PIL']); } catch { t.skip('PIL 없음'); return; }
  const d = mkdtempSync(path.join(tmpdir(), 'whitecut-')); const src = path.join(d, 'in.png'), dst = path.join(d, 'out.png');
  execFileSync('python3', ['-c', `from PIL import Image, ImageDraw\nim = Image.new('RGB', (200, 100), (255, 255, 255))\nImageDraw.Draw(im).rectangle([60, 20, 139, 79], fill=(30, 90, 200))\nim.save(${JSON.stringify(src)})`]);
  const out = JSON.parse(execFileSync('python3', [path.resolve('scripts/kv-whitecut.py'), src, dst]).toString());
  assert.deepEqual(out.src, [200, 100]); assert.ok(out.bbox[0] >= 55 && out.bbox[0] <= 61 && out.bbox[2] >= 139 && out.bbox[2] <= 145, JSON.stringify(out));
  assert.ok(out.opaque > 0.8); assert.ok(existsSync(dst) && readFileSync(dst).length > 0);
});
