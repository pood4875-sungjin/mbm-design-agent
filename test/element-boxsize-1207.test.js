// 12-07 사용자 「(글자 모서리) 줄이고 늘리는 게 그 박스 영역을 조절하는 거여야 — 피그마랑 같게」
//   글자 요소 bw·bh = 글상자 폭·높이(px). 글자 크기(font-size)는 그대로, 높이는 min-height(글이 넘치면 글 높이까지)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normElementEdits, applyElementEdits, withElementEdit } from '../core/elementedit.js';

test('bw·bh 저장 — 반올림 · 글자만(kv·logo 는 버림) · 너무 작은 폭은 버림', () => {
  assert.deepEqual(normElementEdits({ date: { bw: 300.4, bh: 50.6 } }), { date: { bw: 300, bh: 51 } });
  assert.equal(normElementEdits({ date: { bw: 2 } }), null);
  assert.equal(normElementEdits({ kv: { bw: 300, bh: 50 } }), null);
});

test('bw·bh 그리기 — 폭 고정 · min-height · 글자 크기와 줄 수 상한은 안 건드림(상한은 풀림)', () => {
  const html = '<div data-field="date" style="font-size:20px;width:100%;max-height:40px">6.20</div>';
  const out = applyElementEdits(html, { date: { bw: 300, bh: 50 } });
  assert.match(out, /width:300px/);
  assert.match(out, /min-height:50px/);
  assert.match(out, /font-size:20px/);
  assert.doesNotMatch(out, /width:100%/);
  assert.doesNotMatch(out, /max-height:40px/);
});

test('옮기면 글상자 크기는 남는다(병합)', () => {
  const e = withElementEdit({ date: { bw: 300, bh: 50 } }, 'date', { dx: 10, dy: 0 });
  assert.equal(e.date.bw, 300); assert.equal(e.date.dx, 10);
});
