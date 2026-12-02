// 12-02 룰베이스에 AI 시안 디자이너 판정(11-25, 115건) 옮기기 — 시험 KV(질감·흰 바탕 사물) 실측 meta 를 고정값으로(test/fixtures/kv-meta-1202.json)
//   ① 질감 KV 는 틀 규격에서도 작은 칸이 아니라 지면 전체(textureFull) — 매체 규정 칸(자소설·비즈보드 공식 칸)은 그대로
//   ② 이음매 없는 지면(seamless)이라도 그림 변 붙이기가 주인공을 칸 밖으로 밀면 주인공 기준 위치(카카오 PC 프로모 382px 칸)
//   ③ 덩어리형 로고 하한 — test/template-first.test.js 인스타 1080 로고 칸(195×39 → 54)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderAd } from '../core/renderers/ad.js';
import { adSpecEntries } from '../core/adspecs.js';
import { createContext } from '../core/context.js';
import { normalizeStyle } from '../core/style.js';

const M = JSON.parse(readFileSync(new URL('./fixtures/kv-meta-1202.json', import.meta.url), 'utf8'));
const specs = adSpecEntries();
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const ctx = createContext({ client: '라마바물산', hiringType: '경력 수시채용', role: '재무·회계·법무', deadline: '2026-04-30' }, 'recruit');
const style = meta => normalizeStyle({ colors: ['#1428A0'], keyVisual: PNG, kvMeta: meta });
const gate = html => JSON.parse(/data-trace="([^"]*)"/.exec(html)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&')).gate;

test('① 질감 KV: 인스타 1080·네이버 DA 1250·블라인드 피드 틀에서 지면 전체(textureFull), 자소설 PC 팝업·카카오 비즈보드는 칸 그대로', () => {
  for (const id of ['instagram-feed-1080', 'naver-gfa-mobile-da-1250x560', 'blind-feed-image']) assert.equal(gate(renderAd(ctx, style(M.texture), specs[id])).textureFull, true, id);
  for (const id of ['jasoseol-pc-premium-popup-pc', 'kakao-bizboard-mo']) assert.equal(gate(renderAd(ctx, style(M.texture), specs[id])).textureFull, false, id);
});

test('② 흰 바탕 사물(1000×600) × 카카오 PC 프로모 382px 칸: 그림 왼변 붙이기(left center) 대신 주인공 기준 위치', () => {
  const h = renderAd(ctx, style(M.whiteObject), specs['kakao-display-pc-promo']);
  const obj = /<div data-object="1"[^>]*>/.exec(h)[0];
  assert.doesNotMatch(obj, /left center\/cover/, '왼변 붙이기면 주인공(가운데)이 칸 밖 — 「Sa」만 보였다');
  assert.match(obj, /\d+% \d+%\/cover/);
});

test('④ 사진 지면: 브랜드색이 KV 대표색과 색상이 멀면 KV 색(사용자 「KV 색 쪽으로」) — 가까우면 브랜드 그대로', async () => {
  const { photoKvColour } = await import('../core/field.js');
  assert.equal(photoKvColour('#5B2C8F', ['#598BA8', '#E2D1C8', '#A5BDCB']), '#598BA8', 'KG 보라 × 하늘·베이지 사진 → KV 푸른 회색');
  assert.equal(photoKvColour('#1F4E9E', ['#3B78C8', '#E2D1C8']), null, '같은 파랑 계열이면 브랜드 그대로');
  assert.equal(photoKvColour('#5B2C8F', ['#DDDDDD', '#888888']), null, '무채 사진이면 브랜드 그대로(KV 색이 없다)');
});

test('⑤ 가로형 로고(8.5:1) 하한 16%(사용자 「16%로 키워」): 네이버 DA 1250 틀 칸 134 → 200 · 매체 공식 틀(카카오 PC 프로모)은 칸 그대로', () => {
  const st = normalizeStyle({ colors: ['#1428A0'], keyVisual: PNG, kvMeta: M.whiteObject, logo: PNG, logoTone: 'dark', logoMeta: { px: [1550, 182], tone: 'dark', solid: 0.5, colors: [{ hex: '#111111', share: 1 }] } });
  const nv = renderAd(ctx, st, specs['naver-gfa-mobile-da-1250x560']);
  assert.match(nv, /data-logo-slot="1" style="position:absolute;left:\d+px;top:\d+px;width:200px;/, '1250 × 16% = 200');
  const kk = renderAd(ctx, st, specs['kakao-display-pc-promo']);
  assert.match(kk, /data-logo-slot="1" style="position:absolute;left:\d+px;top:\d+px;width:127px;/, '카카오(글꼴 고정 공식 틀)는 칸이 규정');
});
