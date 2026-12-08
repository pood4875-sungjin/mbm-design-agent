// 12-07 에이전트 대화로 고치기 — 말 한 줄 읽기(core/agentchat.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readAgentInstr, pickElement, agentSuggestions, josa } from '../core/agentchat.js';

test('readAgentInstr finds the element, scope and action', () => {
  assert.deepEqual(readAgentInstr('메인 문구 더 굵게'), { scope: 'one', role: 'main', action: 'edit', instr: '메인 문구 더 굵게' });
  const all = readAgentInstr('모든 소재 메인 문구 조금 크게');
  assert.equal(all.scope, 'all'); assert.equal(all.role, 'main'); assert.equal(all.instr, '메인 문구 조금 크게', '범위 말은 엔진에 넘기지 않는다');
  assert.equal(readAgentInstr('더 굵게').role, null, '요소를 말하지 않으면 고른 요소');
  assert.equal(readAgentInstr('로고 흑백으로').role, 'logo');
  assert.equal(readAgentInstr('키비주얼 왼쪽으로').role, 'kv');
  assert.equal(readAgentInstr('마감 날짜 굵게').role, 'date');
});

test('readAgentInstr reads text replacement and removal', () => {
  const r = readAgentInstr('메인 문구를 "2027 신입 공채"로 바꿔 줘');
  assert.equal(r.action, 'replace'); assert.equal(r.role, 'main'); assert.equal(r.text, '2027 신입 공채');
  assert.equal(readAgentInstr('서브 문구 빼 줘').action, 'omit');
  assert.equal(readAgentInstr('서브 삭제').action, 'omit');
  assert.equal(readAgentInstr('키비주얼 배경 제거').action, 'edit', '배경 제거는 누끼(그림 편집)지 요소 빼기가 아니다');
});

test('pickElement returns the first element of that role', () => {
  assert.equal(pickElement(['kv', 'main', 'main#1', 'sub'], 'main'), 'main');
  assert.equal(pickElement(['kv', 'sub'], 'main'), null);
  assert.equal(pickElement(['main'], null), null);
});

test('agentSuggestions follow the selected element', () => {
  assert.ok(agentSuggestions(null).some(s => /메인 문구/.test(s)));
  assert.ok(agentSuggestions('kv').some(s => /배경 제거/.test(s)));
});

test('josa picks the particle by the final consonant', () => {
  assert.equal(josa('메인 문구', '을를'), '메인 문구를');
  assert.equal(josa('키비주얼', '을를'), '키비주얼을');
  assert.equal(josa('로고', '이가'), '로고가');
  assert.equal(josa('상세', '은는'), '상세는');
  assert.equal(josa('신입 공채', '으로로'), '신입 공채로');
  assert.equal(josa('채용', '으로로'), '채용으로');
  assert.equal(josa('서울', '으로로'), '서울로');
});
