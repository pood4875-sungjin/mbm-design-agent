// 12-28 노션 검수 반영 — 에이전트 글자 바꾸기(swap)·여러 요소 지시, SVG 불러오기 전 파일 검사
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readAgentInstr, parsePlan } from '../core/agentchat.js';
import { svgFileProblem } from '../core/svgimport.js';

test('따옴표 두 개 「A을 B로 바꿔」 = 모든 소재 글자 바꾸기', () => {
  const r = readAgentInstr("'2025년'을 '2027년 상반기'로 바꿔줘");
  assert.equal(r.action, 'swap'); assert.equal(r.scope, 'all');
  assert.equal(r.from, '2025년'); assert.equal(r.text, '2027년 상반기');
});

test('따옴표 없이 「…라고 작성된 걸 모두 Y로 변경」도 바꾸기로 읽는다', () => {
  const r = readAgentInstr('2025년도라고 작성된걸 모두 2027년도 상반기로 변경해줘');
  assert.equal(r.action, 'swap');
  assert.equal(r.from, '2025년도'); assert.equal(r.text, '2027년도 상반기');
});

test('요소 여럿의 문구를 한꺼번에 말하면 계획(AI)으로 넘긴다', () => {
  const r = readAgentInstr('메인문구를 누리테크 신입 공채로 넣어주고 서브를 2026년 상반기로 넣어줘');
  assert.equal(r.needPlan, true);
  assert.ok(r.roles.includes('main') && r.roles.includes('sub'));
});

test('모양 지시는 예전처럼 한 요소 편집', () => {
  const r = readAgentInstr('메인 문구 브랜드색으로 바꿔');
  assert.equal(r.action, 'edit'); assert.equal(r.role, 'main'); assert.ok(!r.needPlan);
});

test('parsePlan 은 swap 단계를 받는다(from ≠ text)', () => {
  const st = parsePlan({ steps: [{ targets: 'all', action: 'swap', from: '2025년', text: '2027년' }] }, { keys: ['a'] }).steps[0];
  assert.equal(st.action, 'swap'); assert.equal(st.from, '2025년'); assert.equal(st.text, '2027년');
  assert.equal(parsePlan({ steps: [{ targets: 'all', action: 'swap', from: 'x', text: 'x' }] }, { keys: ['a'] }).steps.length, 0);
});

test('SVG 아닌 파일·깨진 SVG 는 불러오기 전에 이유와 함께 막는다', () => {
  assert.match(svgFileProblem('logo.png', 'image/png', null), /SVG 파일만/);
  assert.match(svgFileProblem('a.svg', '', 'hello'), /SVG 내용이 아니거나/);
  assert.match(svgFileProblem('a.svg', '', '<svg width="10" height="10"><rect'), /끊긴/);
  assert.equal(svgFileProblem('a.svg', '', '<svg width="10" height="10"></svg>\n'), null);
});

test('글자 바꾸기: 뒤에 같은 낱말이 이미 있으면 겹치지 않게', async () => {
  const { swapText } = await import('../core/agentchat.js');
  assert.equal(swapText('2026년 상반기', '2026년', '2027년도 상반기'), '2027년도 상반기');
  assert.equal(swapText('2026년\n상반기 신입', '2026년', '2027년도 상반기'), '2027년도 상반기 신입');
  assert.equal(swapText('2026년 신입 공채', '2026년', '2027년도 상반기'), '2027년도 상반기 신입 공채');
  assert.equal(swapText('접수 2026년', '2026년', '2027년'), '접수 2027년');
});
