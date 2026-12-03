// 12-02 노션 R4 「홈화면 — SVG 불러오기」: 피그마·우리 앱 SVG 를 규격 · 메인/서브/상세 · 키비주얼/로고로 나눈다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { svgSize, svgTexts, svgImages, classifyTexts, matchSpec, readSvgAd } from '../core/svgimport.js';
import { adSpecEntries } from '../core/adspecs.js';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
// 피그마 내보내기 꼴(Outline text 끔) — 레이어 이름 없는 글자, 그림은 pattern 칠
const FIGMA = `<svg width="580" height="400" viewBox="0 0 580 400" fill="none" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
<rect width="580" height="400" fill="#0A3D91"/>
<rect x="0" y="200" width="580" height="200" fill="url(#pattern0_1_2)"/>
<rect x="500" y="20" width="60" height="24" fill="url(#pattern1_1_2)"/>
<text fill="white" xml:space="preserve" style="white-space: pre" font-family="Pretendard" font-size="24" font-weight="bold"><tspan x="40" y="60">한국타이어앤테크놀로지</tspan></text>
<text fill="white" xml:space="preserve" style="white-space: pre" font-family="Pretendard" font-size="40" font-weight="bold"><tspan x="40" y="110">2026 하반기</tspan><tspan x="40" y="162">신입 공채</tspan></text>
<text fill="white" xml:space="preserve" style="white-space: pre" font-family="Pretendard" font-size="20"><tspan x="40" y="200">접수기간 ㅣ 9/9(수) ~ 9/27(일) 23:59</tspan></text>
<defs>
<pattern id="pattern0_1_2" patternContentUnits="objectBoundingBox" width="1" height="1"><use xlink:href="#image0_1_2" transform="scale(0.001)"/></pattern>
<pattern id="pattern1_1_2" patternContentUnits="objectBoundingBox" width="1" height="1"><use xlink:href="#image1_1_2"/></pattern>
<image id="image0_1_2" width="1024" height="512" xlink:href="${PNG}"/>
<image id="image1_1_2" width="200" height="80" xlink:href="${PNG}"/>
</defs>
</svg>`;

// 우리 앱 SVG 꼴 — 레이어 이름(id)이 역할
const OURS = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1080" height="1080" viewBox="0 0 1080 1080">
<g id="지면"><rect width="1080" height="1080" fill="#fff"/></g>
<g id="키비주얼"><image x="0" y="400" width="1080" height="680" preserveAspectRatio="none" xlink:href="${PNG}"/></g>
<g id="메인"><text xml:space="preserve" font-size="90" font-weight="700"><tspan x="70" y="200">신입사원 &amp; 인턴</tspan></text></g>
<g id="서브"><text font-size="50"><tspan x="70" y="100">에이케이플라자</tspan></text></g>
<g id="상세"><text font-size="40"><tspan x="70" y="300">모집직무 ㅣ 영업</tspan></text></g>
<g id="로고"><image x="900" y="60" width="120" height="40" xlink:href="${PNG}"/></g>
</svg>`;

test('크기: width/height, 없으면 viewBox', () => {
  assert.deepEqual(svgSize(FIGMA), { w: 580, h: 400 });
  assert.deepEqual(svgSize('<svg viewBox="0 0 320 50"></svg>'), { w: 320, h: 50 });
});

test('피그마: 글자 크기로 메인·서브·상세, 여러 tspan 은 줄', () => {
  const t = svgTexts(FIGMA);
  assert.equal(t.length, 3);
  assert.deepEqual(t[1].lines, ['2026 하반기', '신입 공채']);
  const r = classifyTexts(t);
  assert.equal(r.main[0].text, '2026 하반기\n신입 공채');
  assert.equal(r.sub[0].text, '한국타이어앤테크놀로지');
  assert.match(r.detail[0].text, /접수기간/);
});

test('피그마: pattern 칠 그림 — 넓은 것 키비주얼, 작은 것 로고', () => {
  const imgs = svgImages(FIGMA);
  assert.equal(imgs.length, 2);
  const r = readSvgAd(FIGMA, adSpecEntries());
  assert.ok(r.kv && r.logo);
});

test('우리 앱 SVG: 레이어 이름이 역할, 엔티티 풀기', () => {
  const r = readSvgAd(OURS, adSpecEntries());
  assert.equal(r.roles.main[0].text, '신입사원 & 인턴');
  assert.equal(r.roles.sub[0].text, '에이케이플라자');
  assert.equal(r.roles.detail[0].text, '모집직무 ㅣ 영업');
  assert.ok(r.kv && r.logo);
  assert.equal(r.brief.split('\n')[0], '에이케이플라자');
});

test('규격: 같은 크기면 그 규격, 없으면 가장 가까운 비율', () => {
  const E = adSpecEntries();
  const m = matchSpec({ w: 580, h: 400 }, E);
  assert.equal(m.exact, true);
  assert.equal(m.entry.w, 580); assert.equal(m.entry.h, 400);
  const n = matchSpec({ w: 1001, h: 999 }, E);
  assert.equal(n.exact, false);
  assert.ok(Math.abs(n.entry.w / n.entry.h - 1) < 0.05);
});

test('윤곽선 글자 SVG 는 글자 없음으로 알린다', () => {
  const r = readSvgAd('<svg width="300" height="250"><path d="M0 0L10 10Z" fill="#000"/></svg>', adSpecEntries());
  assert.equal(r.texts.length, 0);
  assert.equal(r.outlined, true);
});
