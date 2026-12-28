// Campaign Style — 3경로(업로드·프리셋·AI 생성 추후) 어디서 와도 이 구조 하나로 정규화 (PRD 불변식 2)

import { normFills, paintFromBgImage, normStroke } from './paint.js';
import { FONTS, DEFAULT_FONT } from './fonts.js';
import { buildPalette, MODES } from './palette.js';
import { applyKvTypeOverride, isKvTypeOverride } from './kvtypes.js';
import { PRESETS, PRESET_KEYS } from './editlayout.js';
import { normGradient } from './gradient.js';
import { cleanAiSlots } from './aislots.js';

const HEX = /^#[0-9A-Fa-f]{6}$/;

// RGB → CMYK 근사(naive). 인쇄 사양서·화면 표기용 참고값이며,
// 실제 분판은 인쇄소 ICC 프로파일 기준이다(브라우저는 CMYK를 직접 출력하지 못함).
// 배경 이미지(11-18 노션) — 키비주얼(필수 영역이 있는 핵심 그림)과 따로, 소재 전체를 덮는 장식 그림. 꽉 채우기 · 전체 보기 · 반복
export function bgLayersOf(bg) {
  if (Array.isArray(bg?.layers)) return normFills(bg.layers, { allowImage: true, allowKv: true });
  const im = normBgImage(bg?.image); return im ? normFills([paintFromBgImage(im)], { allowImage: true }) : null;
}
export function normBgImage(v) {
  if (!v || typeof v !== 'object' || typeof v.src !== 'string' || !/^(data:image\/|https?:|file:|blob:)/.test(v.src)) return null;
  const num = (x, lo, hi, d) => Number.isFinite(+x) ? Math.min(hi, Math.max(lo, +x)) : d;
  return { src: v.src, fit: ['cover', 'contain', 'tile'].includes(v.fit) ? v.fit : 'cover', opacity: num(v.opacity, 0, 1, 1), tile: num(v.tile, 10, 100, 30), x: num(v.x, 0, 100, 50), y: num(v.y, 0, 100, 50), ...(v.name ? { name: String(v.name).slice(0, 80) } : {}) };
}
export function toCmyk(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const k = 1 - Math.max(r, g, b);
  if (k === 1) return [0, 0, 0, 100];
  const c = (1 - r - k) / (1 - k), m = (1 - g - k) / (1 - k), y = (1 - b - k) / (1 - k);
  return [c, m, y, k].map(v => Math.round(v * 100));
}
export function cmykText(hex) {
  const [c, m, y, k] = toCmyk(hex);
  return `C${c} M${m} Y${y} K${k}`;
}

const clampPct = v => Number.isFinite(+v) ? Math.max(0, Math.min(100, Math.round(+v))) : null;
export function normKvFade(f) {
  if (!f || typeof f !== 'object') return null;
  const all = clampPct(f.all), out = {};
  for (const s0 of ['top', 'right', 'bottom', 'left']) { const v = clampPct(f[s0]) ?? all; if (v != null) out[s0] = v; }
  return Object.keys(out).length && Object.values(out).some(v => v !== 50) ? out : null;   // 모두 50(규칙 그대로)이면 없는 것과 같다
}
export function normalizeStyle(input = {}) {
  const colors = input.colors ?? [];
  for (const c of colors) {
    if (!HEX.test(c)) throw new Error(`hex 컬러 형식이 아님: ${c}`);
  }
  const mode = MODES[input.mode] ? input.mode : 'light';
  return {
    keyVisual: input.keyVisual ?? null,
    // 규격 모양별 키비주얼(11-02 Notion N4 「기본·가로·세로 3가지 첨부 → 소재별 사이즈에 맞는 그림 자동 적용」) — { wide?:{keyVisual,kvMeta}, tall?:{…} }. 없으면 기본 그림 하나
    ...(input.kvVariants && (input.kvVariants.wide?.keyVisual || input.kvVariants.tall?.keyVisual) ? { kvVariants: input.kvVariants } : {}),
    kvReadability: input.kvReadability ?? null,
    // 키비주얼 유형 직접 지정(10-12 결정 5) — null = 자동. 유형 id(photo …) 또는 세분 유형 id(photo-portrait …). 렌더러·검수는 지정을 입힌 kvMeta 를 본다
    kvTypeOverride: isKvTypeOverride(input.kvTypeOverride) ? input.kvTypeOverride : null,
    // 11-10 Claude 가 고른 추가 시안 방향(core/variants.js preferAiSlot) — 후보 순서만 바꾼다. 없으면 키 없음
    ...(cleanAiSlots(input.aiSlots) ? { aiSlots: cleanAiSlots(input.aiSlots) } : {}),
    // 10-22 하이브리드: AI 배경 도형(캔버스 몫) — 없으면 키 없음
    ...(Array.isArray(input.aiShapes) && input.aiShapes.length ? { aiShapes: input.aiShapes.filter(sh => HEX.test(sh?.color ?? '') && [sh.x, sh.y, sh.w, sh.h].every(Number.isFinite)).slice(0, 4) } : {}),
    // 10-22 하이브리드: AI 그림 상자(캔버스 몫)·녹일 변 — 없으면 키를 두지 않는다(기본 그림 바이트 동일)
    ...(input.aiKvBox && [input.aiKvBox.x, input.aiKvBox.y, input.aiKvBox.w, input.aiKvBox.h].every(Number.isFinite) && input.aiKvBox.w > 0 && input.aiKvBox.h > 0 ? { aiKvBox: { x: input.aiKvBox.x, y: input.aiKvBox.y, w: input.aiKvBox.w, h: input.aiKvBox.h }, aiFade: Object.fromEntries(['left', 'right', 'top', 'bottom'].map(k => [k, Math.max(0, Math.min(0.6, Number(input.aiFade?.[k]) || 0))])), ...(input.aiKvOrig ? { aiKvOrig: input.aiKvOrig, aiKvMetaOrig: input.aiKvMetaOrig ?? null } : {}) } : {}),
    kvMeta: applyKvTypeOverride(input.kvMeta ?? null, isKvTypeOverride(input.kvTypeOverride) ? input.kvTypeOverride : null),                 // {ar, edge} — 비율 대응·여백 색   // {banner:{text,scrim},...} — 업로드 시 앱이 측정
    // 사진 쓰임 — auto: 한쪽 칸에 넣고 지면으로 녹인다(한독) · full: 지면 전체에 깔고 글자 쪽에 스크림(코엑스·원광대병원·호반). 담당자가 고른다 — 자동으로 켜면 다른 유형과 충돌한다
    kvUse: ['full', 'part'].includes(input.kvUse) ? input.kvUse : 'auto',
    // 11-25 노션 「이미지 그라데이션 조정」: 키비주얼 가장자리 녹임 세기 % — { all } 또는 { top, right, bottom, left }(0 = 녹임 없음 · 50 = 규칙 그대로 · 100 = 두 배). 없으면 키를 두지 않는다(기본 그림 바이트 동일)
    ...(normKvFade(input.kvFade) ? { kvFade: normKvFade(input.kvFade) } : {}),
    // 12-02 노션 NAPDSP 「320x50·320x100 유형 3가지」: 틀 유형(mold.types 의 id — A·B·C). 소재별 개별값으로 쓴다. 없으면 키를 두지 않는다
    ...(/^[A-Z]$/.test(String(input.moldType ?? '')) ? { moldType: input.moldType } : {}),
    ...(input.detailParts === true ? { detailParts: true } : {}),   // 12-10 상세 라벨·값 따로 고르기 — 화면(app)이 켜면 렌더러가 data-part 조각 표시를 단다
    // 오브젝트 누끼(선택) — 투명 PNG 필수 자리·상자 자리에만 쓰는 두 번째 그림. 키비주얼은 배경 노릇을 그대로 한다(2026-10-06)
    object: input.object ?? null,
    objectMeta: input.objectMeta ?? null,
    // 레퍼런스(참고용, 10-28 담당자 「키비주얼 등록과 전체 디자인 레퍼런스 등록 분리」) — 공고문·전 시안·무드 이미지. 저장·카드 썸네일만, 렌더러·A+AI 판단에는 절대 넘기지 않는다
    //   (공고문을 키비주얼 칸에 넣고 누끼를 오브젝트에 넣으면 일부 소재가 공고문을 키비주얼로 그리던 문제의 분리 칸). data URL 만, 최대 8장
    references: Array.isArray(input.references) ? input.references.filter(r => typeof r === 'string' && /^data:image\//.test(r)).slice(0, 8) : [],
    mode,
    palette: buildPalette({
      primary: colors[0] ?? '#2456D6',
      secondary: colors[1],
      accent: colors[2],
      mode,
    }),
    fonts: {
      heading: FONTS[input.fonts?.heading] ? input.fonts.heading : DEFAULT_FONT,   // 11-17: 기본 Pretendard(10-15 밤~11-17 은 카카오 빅산스). 규정 매체는 렌더러가 Pretendard 강제
      body: FONTS[input.fonts?.body] ? input.fonts.body : DEFAULT_FONT,
    },
    logo: input.logo ?? null,
    // 지면(배경) — 기본은 키비주얼에서 읽는다(core/field.js). 사람이 고정할 수 있는 것은 단색/그라데이션과 색 하나뿐이다.
    background: {
      mode: ['solid', 'gradient'].includes(input.background?.mode) ? input.background.mode : 'auto',
      color: HEX.test(input.background?.color ?? '') ? input.background.color.toUpperCase() : null,
      // 직접 그라데이션(11-02 N3, 피그마식 편집기 app/gradedit.js) — mode 'gradient' 일 때만 쓴다. 단색으로 바꿨다 돌아와도 남아 있게 값은 지우지 않는다
      ...(normGradient(input.background?.gradient) ? { gradient: normGradient(input.background.gradient) } : {}),
      // 11-18 노션 「배경 이미지 삽입 및 채우기·편집 기능 확장」: 지면 위·키비주얼 아래에 까는 장식 그림 {src, fit:'cover'|'contain'|'tile', opacity 0~1, tile 10~100(짧은 변 %), x·y 0~100(%)}
      // 11-23 피그마식 채우기 층(core/paint.js): 지면 위·키비주얼 아래에 쌓는 칠 목록(0번 = 아래). 단색·선형·방사형·이미지 + 층 불투명도·숨김.
      //   예전 배경 이미지 한 장(image)은 층 하나로 옮긴다 — 저장 모양은 layers 하나
      ...(() => { const L = bgLayersOf(input.background); return L ? { layers: L } : {}; })(),
      // 10-22 하이브리드: AI 가 정한 지면 {stops:[#hex 1~3], angle, text:'light'|'dark'|null, melt:0|0.3~0.75} — 글자색 대비·녹임 상한은 렌더러 규칙이 그대로 검사한다
      ...(input.background?.ai && Array.isArray(input.background.ai.stops) && input.background.ai.stops.every(c => HEX.test(c)) && (input.background.ai.stops.length || input.background.ai.melt > 0) ? { ai: { stops: input.background.ai.stops.slice(0, 3).map(c => c.toUpperCase()), angle: Number.isFinite(input.background.ai.angle) ? input.background.ai.angle : 180, text: ['light', 'dark'].includes(input.background.ai.text) ? input.background.ai.text : null, melt: Number.isFinite(input.background.ai.melt) ? input.background.ai.melt : 0 } } : {}),
    },
    // 상세 라벨 알약 톤 — 'tint'(기본: 밝은 지면 검정 7%·어두운 지면 흰 20%, 코엑스 카드 '모집분야') · 'brand'(브랜드색 채움, 구글 예시 일화·비씨) · 'plain'(알약 없이 굵은 글자). 10-06 사용자 "찐한 노랑 말고 진한 노랑/블랙 7%"
    chipTone: ['tint', 'brand', 'plain'].includes(input.chipTone) ? input.chipTone : 'tint',
    // 메인 두 톤 강조색(선택, 기본 없음) — 사람이 브랜드 보조색을 적어 줄 때만(Figma 9월 공채 #00FFE2·#0026B3). 짐작하지 않는다: palette.accent(자동 생성)와 다르다.
    // 렌더러는 지면 대비 4.5:1 이상일 때만 메인 속 채용구분에 쓴다(core/canon.js mainAccent)
    accent: HEX.test(input.accent ?? '') ? input.accent.toUpperCase() : null,
    // 편집 프리셋(10-14, core/editlayout.js PRESETS) — 캠페인 일괄 값. 'auto'(기본)면 키를 두지 않는다(렌더 결과·저장 모양이 예전과 같게)
    ...Object.fromEntries(PRESET_KEYS.filter(k => input[k] && input[k] !== 'auto' && PRESETS[k].choices[input[k]]).map(k => [k, input[k]])),
    colorsManual: !!input.colorsManual,
    ...(normStroke(input.stroke) ? { stroke: normStroke(input.stroke) } : {}),   // 11-23 테두리(피그마 Stroke) — 소재 안쪽 선
    textTone: ['dark', 'light'].includes(input.textTone) ? input.textTone : 'auto',
    ...(typeof input.tpl === 'string' && input.tpl ? { tpl: input.tpl } : {}),
    ...(input.roleColors && typeof input.roleColors === 'object' ? { roleColors: Object.fromEntries(['main', 'sub', 'detail'].filter(k => HEX.test(input.roleColors[k] ?? '')).map(k => [k, input.roleColors[k].toUpperCase()])) } : {}),   // 글자별 색(N6)
    ...(input.roleScale && typeof input.roleScale === 'object' ? { roleScale: Object.fromEntries(['main', 'sub', 'detail'].filter(k => Number.isFinite(input.roleScale[k]) && input.roleScale[k] !== 1).map(k => [k, Math.min(4, Math.max(0.6, input.roleScale[k]))])) } : {}),   // 글자별 크기 배율(N6) · 12-02 상한 4(새 가이드 틀 「최대 편집 사이즈 제한 해제」 — 다른 규격의 1.6 상한은 앱 roleScaleMax 가 지킨다)
    textColor: HEX.test(input.textColor ?? '') ? input.textColor.toUpperCase() : null,   // 직접 고른 글자색(11-02 컨시어지 「브랜드컬러 외 폰트 색상 지정」) — 규정 없는 매체에서만 렌더러가 쓴다(core/renderers/ad.js customFg). null = 톤(textTone)대로   // 글자색 톤(10-19 사용자 「폰트 컬러 다크/라이트 선택」) — 규정 없는 매체에서 'dark' = #333 글자 · 'light' = 흰 글자. 'auto' 는 지면 밝기로   // 사람이 색 자리를 손으로 고쳤다(10-19) — 지면이 주색을 따라간다(core/field.js palette-manual)
    ...(input.logoAsKv === true ? { logoAsKv: true } : {}),   // 11-17 노션 N2: 비즈보드 「이미지 대신 로고 사용」(보통 소재 개별값 overrides.style — core/logokv.js). 꺼짐이면 키 없음
    logoMono: input.logoMono ?? null,    // 단색 변환용 로고(글자 속까지 지운 사본, core/logo.js prepLogoRGBA mono) — 렌더러가 흰/검정 단색으로 바꿀 때만 쓴다(10-12 결정 12)
    logoLight: input.logoLight ?? null,   // 어두운 지면용(흰색) 로고 — 없으면 렌더러가 원색 로고를 흰 판 위에 올린다
    // 올린 원본(손질 전) — 전달물(자소설 M시작배너 로고 500px↑·이미지 720px↑)은 손질본이 아니라 원본 파일을 그대로 넘긴다(10-16). 손질본과 같으면 비워 둔다
    logoOrig: typeof input.logoOrig === 'string' && input.logoOrig !== input.logo ? input.logoOrig : null,
    kvOrig: typeof input.kvOrig === 'string' && input.kvOrig !== input.keyVisual ? input.kvOrig : null,
    // 올린 로고의 밝기 — 'light'(흰색 로고만: 지면은 어두운 브랜드색이어야 한다) · 'dark'(원색/진한 로고만) · 'both'(둘 다). 앱이 업로드 때 잰다
    logoTone: ['light', 'dark', 'both'].includes(input.logoTone) ? input.logoTone : null,
    // 로고 실측(core/logo.js logoMeta) — px(원본 크기)·solid(트림 상자 안 불투명 몫: 타일 로고 ≥ 0.85)·lum·sat·colors(대표색 3 + 몫 — 지면과 같은 색이면 단색, 10-12). 렌더러가 세로 로고 크기·타일 로고 반전 여부를 정한다
    logoMeta: input.logoMeta && Array.isArray(input.logoMeta.px) ? { px: input.logoMeta.px, solid: input.logoMeta.solid ?? null, lum: input.logoMeta.lum ?? null, sat: input.logoMeta.sat ?? null, colors: Array.isArray(input.logoMeta.colors) ? input.logoMeta.colors : null, emblem: input.logoMeta.emblem?.x1 > 0 ? { x1: input.logoMeta.emblem.x1 } : null } : null,   // emblem: 왼쪽 색 심볼 경계(단색 변환 때 심볼은 원색, 10-14 t1014)
    mood: input.mood ?? [],
    presetId: input.presetId ?? null,
    // 인쇄 사양 — 근사 CMYK(사양서·미리보기 표기용)
    cmyk: {
      primary: toCmyk(colors[0] ?? '#2456D6'),
      secondary: toCmyk(buildPalette({ primary: colors[0] ?? '#2456D6', secondary: colors[1], mode }).secondary),
    },
  };
}
