// 12-10 노션 「[공통] 레이아웃 시안 가이드 추가 전달」 — 생성 프롬프트 가이드 절 · 반려(반전·말줄임) · 권장 측정(3항 가이드) · 자기 검토 100점표와 90점 미만 재검토
import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutGuideLines, guideLayoutType, guideHardIssues, guideSoftIssues, extractScore, buildReviewPrompt, REVIEW_PASS, REVIEW_RUBRIC, isSoftIssue, buildFreePrompt, rulesForSpec } from '../server/freedesign.js';

test('비율별 유형 — 가이드 표', () => {
  assert.equal(guideLayoutType(1080, 1080).id, 'base');
  assert.equal(guideLayoutType(580, 400).id, 'rect');
  assert.equal(guideLayoutType(970, 250).id, 'wide');
  assert.equal(guideLayoutType(1200, 628).id, 'wide');
  assert.equal(guideLayoutType(728, 90).id, 'ultrawide');
  assert.equal(guideLayoutType(300, 600).id, 'vertical');
  assert.equal(guideLayoutType(300, 1050).id, 'tall');
});

test('생성 프롬프트에 가이드 절 — 매체 규정이 먼저, 가로형만 2단·줄 수', () => {
  const wide = layoutGuideLines('google-gdn-970x250', rulesForSpec('google-gdn-970x250')).join('\n');
  assert.match(wide, /매체 규정.*먼저/); assert.match(wide, /2단 금지/); assert.match(wide, /Cover/); assert.match(wide, /반전 금지/); assert.match(wide, /외톨이/); assert.match(wide, /말줄임/); assert.match(wide, /4\.5:1/);
  const sq = layoutGuideLines('x', { w: 1080, h: 1080 }).join('\n');
  assert.doesNotMatch(sq, /2단 금지/); assert.match(sq, /기본형/);
  const p = buildFreePrompt({ specId: 'google-gdn-970x250', rules: rulesForSpec('google-gdn-970x250'), brief: { client: '테스트', role: '영업', startDate: '9.28', deadline: '10.12' } });
  assert.ok(p.includes('## 레이아웃 시안 가이드'));
});

test('반려: 그림 반전 · 말줄임', () => {
  assert.equal(guideHardIssues('<img data-kv="1" src="a" style="transform:scale(-1,1)">').length, 1);
  assert.equal(guideHardIssues('<div data-object="1" style="transform:translateX(10px)"></div>').length, 0);
  assert.equal(guideHardIssues('<div data-field="detail" style="-webkit-line-clamp:2">x</div>').length, 1);
});

const T = (role, x, y, w, h, extra = {}) => ({ role, text: role, fontPx: 20, bbox: { x, y, w, h }, ...extra });
test('권장(측정): 그룹 간격 위계 · 가로형 2단·줄 수 · 외톨이 · 대비 목표 — 모두 soft', () => {
  const a = { measure: { w: 970, h: 250, texts: [T('sub', 40, 30, 300, 20), T('main', 40, 80, 400, 40, { lines: 2 }), T('date', 40, 130, 200, 20), T('detail', 300, 130, 300, 20)] },
    lineEnds: [{ role: 'main', n: 2, last: '용', widow: true }], contrast: [{ role: 'date', ratio: 3.5 }] };
  const out = guideSoftIssues(a);
  assert.ok(out.some(x => /그룹 간격: 서브↔메인 30px ≥ 메인↔상세 10px/.test(x)), out.join('\n'));
  assert.ok(out.some(x => /가로형 2단/.test(x)));
  assert.ok(out.some(x => /가로형 줄 수: 메인 2줄/.test(x)));
  assert.ok(out.some(x => /외톨이 글자/.test(x)));
  assert.ok(out.some(x => /대비: date 3.5:1 — 목표 4.5/.test(x)));
  assert.ok(out.every(isSoftIssue), '가이드 권장은 반려하지 않는다');
  const good = { measure: { w: 970, h: 250, texts: [T('sub', 40, 20, 200, 16), T('main', 40, 40, 400, 40), T('date', 40, 110, 200, 20), T('detail', 40, 138, 300, 20)] }, contrast: [{ role: 'date', ratio: 6 }] };
  assert.deepEqual(guideSoftIssues(good), []);
});

test('자기 검토 100점표 — 프롬프트와 점수 읽기', () => {
  const rp = buildReviewPrompt({ specId: 'google-gdn-970x250', rules: rulesForSpec('google-gdn-970x250') }, { html: '<div data-ad="1"></div>', png: '/tmp/r.png' });
  for (const [k, , max] of REVIEW_RUBRIC) assert.ok(rp.includes(`${k} n/${max}`));
  assert.ok(rp.includes(`${REVIEW_PASS}점 미만이면 반드시 고친 HTML`)); assert.ok(rp.includes('(공통 가이드)'));
  const s = extractScore('SCORE: 95 | 메시지 20/25 · 레이아웃 16/20 · 타이포 12/15 · 이미지 12/15 · 브랜드 8/10 · 컬러 8/10 · 정보 5/5');
  assert.equal(s.total, 81, '항목 합이 우선(총점을 부풀려 적어도 합으로)');
  assert.equal(extractScore('SCORE: 92').total, 92); assert.equal(extractScore('ISSUES: 없음'), null);
});

test('90점 미만이면 고친 안을 한 번 더 검토, 90 이상이면 멈춤', async () => {
  const { freeDesign, KV_PLACEHOLDER, LOGO_PLACEHOLDER } = await import('../server/freedesign.js');
  const html = (top = 150) => `<div data-ad="1" data-spec="google-gdn-970x250" data-free="1" style="position:relative;width:970px;height:250px;overflow:hidden;font-family:'Pretendard';background:#0E3B2E">
<div data-object="1" style="position:absolute;left:0;top:0;width:970px;height:250px;background:url('${KV_PLACEHOLDER}') right/cover no-repeat"></div>
<img data-logo="1" src="${LOGO_PLACEHOLDER}" style="position:absolute;left:40px;top:28px;width:90px;height:26px;object-fit:contain">
<div data-field="main" style="position:absolute;left:40px;top:66px;font-size:40px;line-height:50px;font-weight:800;color:#fff;letter-spacing:-0.02em">테스트 신입사원 채용</div>
<div data-field="date" style="position:absolute;left:40px;top:${top}px;font-size:18px;line-height:28px;color:#fff"><b>접수기간</b> 9.28 - 10.12</div>
<div data-field="detail" style="position:absolute;left:40px;top:${top + 30}px;font-size:18px;line-height:28px;color:#fff"><b>모집직무</b> 영업</div></div>`;
  const scores = [70, 93]; const kinds = [];
  const run = async (prompt, o) => { kinds.push(o?.kind ?? 'gen');
    if (/자기 검토/.test(prompt)) { const sc = scores.shift(); return { text: `SCORE: ${sc}\nISSUES:\n- 간격\n` + (sc < 90 ? '```html\n' + html(152) + '\n```\n' : '') + 'NOTES: x' }; }
    return { text: '```html\n' + html() + '\n```\nNOTES: g' }; };
  const render = async () => ({ png: null, auto: [] });
  const kv = { dataUrl: 'data:image/png;base64,AAAA', meta: { px: [800, 400], ar: 2, field: { kind: 'photo', opaque: 1 } } };
  const logo = { dataUrl: 'data:image/png;base64,AAAA', tone: 'light' };
  const out = await freeDesign({ specId: 'google-gdn-970x250', styles: ['typo'], review: true, kv, logo, brief: { client: '테스트', hiringType: '신입사원 채용', role: '영업', startDate: '9.28', deadline: '10.12' } }, { run, render, concurrency: 1 });
  const v = out.variants[0];
  assert.ok(v.review, JSON.stringify(v.errors));
  assert.equal(v.review.rounds.length, 2, JSON.stringify(v.review));
  assert.equal(v.review.score, 70); assert.equal(v.review.finalScore, 93); assert.equal(v.review.fixed, true);
});
