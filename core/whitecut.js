// 흰 바탕 키비주얼 → 누끼(M 층 전처리, 11-25 사용자 판정 IF35·IF38·IS34 「흰 배경 키비를 어두운 배경이랑 잇는 건 살릴 수 없음, 차라리 누끼 따서 올리기」).
//   whiteBacked: 그림 가장자리 측정(meta.field.edges)으로 흰 바탕 그림인지 — 순수 함수.
//   cutMeta    : scripts/kv-whitecut.py 가 낸 { opaque, src, bbox, px } 로 메타를 누끼 모양으로(잘린 상자에 맞춰 비율·주인공 상자를 다시 잡는다).
//   실제 자르기(파이썬 PIL)는 scripts/lib/freedesign-case.mjs caseOf 가 부른다(스크립트 경로). 앱 경로는 아직 없음 — history 참고.
import { relLum } from './field.js';

export function whiteBacked(kvMeta) {
  const f = kvMeta?.field; if (!f || f.kind === 'cutout' || f.kind === 'texture' || f.kind === 'pattern' || (f.opaque ?? 1) < 0.5) return false;   // 질감·패턴은 바탕 자체라 누끼 대상 아님
  const E = Object.values(f.edges ?? {}).filter(e => e?.hex && (e.opaque ?? 1) >= 0.9); const L = E.map(e => relLum(e.hex));
  return L.filter(v => v > 0.85).length >= 3 || (L.some(v => v > 0.9) && L.filter(v => v > 0.4).length >= 3 && (f.lum ?? 0) >= 0.65);   // 흰 바탕 + 연한 유색 띠(변 하나 흰색·나머지 연녹)
}

export function cutMeta(meta, cut) {
  if (!cut?.bbox || !cut?.src) return meta;
  const [W, H] = cut.src, [x0, y0, x1, y1] = cut.bbox, bw = x1 - x0, bh = y1 - y0;
  const fc = meta?.field?.focus ?? meta?.focus ?? null;
  // 주인공 상자(원본 비율 0~1, 중심·크기) → 잘린 그림 비율로
  const focus = fc ? (() => { const cx = (fc.x * W - x0) / bw, cy = (fc.y * H - y0) / bh, w = Math.min(1, fc.w * W / bw), h = Math.min(1, fc.h * H / bh); return { x: Math.min(1, Math.max(0, cx)), y: Math.min(1, Math.max(0, cy)), w, h }; })() : null;
  const field = { kind: 'cutout', opaque: cut.opaque ?? 0.5, lum: meta?.field?.lum ?? null, whitecut: true, ...(focus ? { focus } : {}) };
  return { ...meta, kind: 'cutout', px: cut.px ?? [bw, bh], ar: +(bw / bh).toFixed(4), edge: null, focus, field };
}
