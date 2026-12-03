// 12-02 측정 실패는 통과가 아니다 — 동시 렌더 중 헤드리스 Chrome 이 실패하면 글자–사진 겹침·주인공·로고 보임 검사가 조용히 빠진 채 통과로 보였다
//   (그래프 시험: 자동차·어두운 사진이 조립 게이트는 통과, 같은 HTML 을 다시 재니 「주인공 겹침」). 측정이 빠지면 막고, AI 에게 다시 그리라고 하지 않는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gateIssues, isMeasureFail, measureFailIssue, freeDesign, freeRevise, rulesForSpec, KV_PLACEHOLDER } from '../server/freedesign.js';

const KV = 'data:image/png;base64,iVBORw0KGgo=';
const html = `<div data-ad="1" data-spec="google-gdn-580x400" data-free="1" style="position:relative;width:580px;height:400px;overflow:hidden;font-family:'Pretendard'"><div data-object="1" style="position:absolute;left:300px;top:0;width:280px;height:400px;background:url('${KV_PLACEHOLDER}') center/cover"></div><div data-field="main" style="position:absolute;left:30px;top:133px;font-size:32px;color:#fff">마이다스<br>대규모 공개채용</div></div>`;
const brief = { client: '마이다스', hiringType: '대규모 공개채용', season: '2025 하반기' };
const inp = { specId: 'google-gdn-580x400', brief, kv: { dataUrl: KV, meta: { kind: 'photo' } }, logo: null, rules: rulesForSpec('google-gdn-580x400'), styles: ['bleed'], n: 1 };

test('게이트: 렌더 측정 일부가 빠지면(partial) 「측정 빠짐」 사유로 막는다', () => {
  const g = gateIssues({ partial: ['글자 뺀 렌더', '주인공 실측'] });
  assert.equal(g.length, 2);
  assert.ok(g.every(isMeasureFail));
  assert.match(g[0], /^측정 빠짐: 글자 뺀 렌더 실패/);
  assert.deepEqual(gateIssues({ partial: [] }), []);
  assert.ok(isMeasureFail(measureFailIssue(new Error('Command failed\nTeardown'))));
  assert.ok(isMeasureFail('규정 measure: 측정 실패'));
  assert.ok(!isMeasureFail('대비 main 2:1 < 3:1'));
});

test('freeDesign: 측정이 throw 하면 통과가 아니라 반려 · AI 재요청 없음', async () => {
  const prompts = []; const run = async p => { prompts.push(p); return { text: '```html\n' + html + '\n```\nNOTES: x', ms: 1 }; };
  const out = await freeDesign(inp, { run, measure: async () => { throw new Error('Chrome code 2'); } });
  const v = out.variants[0];
  assert.equal(v.ok, false, '못 잰 안은 통과가 아니다');
  assert.ok(v.errors.every(isMeasureFail), v.errors.join(' / '));
  assert.equal(prompts.length, 1, '측정 실패는 디자인 문제가 아니라 다시 그리게 하지 않는다');
});

test('freeDesign: 측정 빠짐만 남으면 재요청 없이 반려, 진짜 위반이 섞이면 예전처럼 재요청', async () => {
  const p1 = []; const r1 = async p => { p1.push(p); return { text: '```html\n' + html + '\n```', ms: 1 }; };
  const o1 = await freeDesign(inp, { run: r1, measure: async () => ({ issues: gateIssues({ partial: ['글자 뺀 렌더'] }) }) });
  assert.equal(o1.variants[0].ok, false); assert.equal(p1.length, 1);
  const p2 = []; const r2 = async p => { p2.push(p); return { text: '```html\n' + html + '\n```', ms: 1 }; };
  let n = 0; const o2 = await freeDesign(inp, { run: r2, measure: async () => (++n === 1 ? { issues: ['대비 main 2:1 < 3:1', ...gateIssues({ partial: ['로고 보임 실측'] })] } : { issues: [] }) });
  assert.equal(p2.length, 2, '진짜 위반이 있으면 고치기 요청'); assert.ok(o2.variants[0].ok);
});

test('freeRevise: 측정이 throw 하면 반려 · 다시 고치기 요청 없음', async () => {
  const prompts = []; const run = async p => { prompts.push(p); return { text: '```html\n' + html + '\n```\nNOTES: x', ms: 1 }; };
  const out = await freeRevise({ ...inp, prev: { html: html.replace(KV_PLACEHOLDER, KV) }, prompt: '배경 더 차분하게' }, { run, measure: async () => { throw new Error('Chrome code 2'); } });
  assert.equal(out.variants[0].ok, false);
  assert.equal(prompts.length, 1);
});
