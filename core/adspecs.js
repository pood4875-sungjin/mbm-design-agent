// 매체 규격(core/media) → 렌더러 계약(SPECS) 진입.
//
// 매체 규정은 데이터에 산다(불변식 ⑤). 여기서는 그중 "우리가 이미지로 그리는 것"만 SPECS에 올린다.
//   제외: deliverable:false(매체가 직접 제작, 자료만 전달) · 텍스트 상품 · HTML 이메일 · 치수 없는 규격
// 렌더러는 채널 'ad' 하나다 — 매체가 달라도 그리는 문법은 같고, 규칙(rules)만 다르게 받는다.

import { MEDIA, EXTRACT } from './media.js';
import { SPECS } from './contract.js';
import { submitSize } from './lint.js';
import { ruleFileName } from './filename-rules.js';   // 11-15 매체별 파일명 표(노션 엑셀)

// 난이도·적용 차수(10-21 사용자 표, core/media/_extract.json stages): 하·1차 20(자소설 11·리멤버 8·비즈보드 1) → 중·2차 9 → 상·3차 10 → 4 로고·프로필·보조 12(표에 없는 B등급 9 + 캐치 3). 참고 규격은 5.
//   캔버스 줄·매체 고르기·규격 묶음이 이 순서를 따른다(사용자 「난이도 하를 제일 위에 생성되게」). 차수 안에서는 표에 적힌 매체 순(stages 배열 순), 4·5 는 보드 순(EXTRACT.order) 뒤 매체 JSON 순
export const STAGE_NAMES = EXTRACT.stageNames ?? {};
export function specStage(id) { const S = EXTRACT.stages ?? {}; for (const k of Object.keys(S)) if (S[k].includes(id)) return +k; return 5; }
const boardRank = id => { const i = EXTRACT.order.indexOf(id); return i >= 0 ? i : EXTRACT.order.length + Math.max(0, MEDIA.findIndex(m => m.id === id)); };
const mediumOfSpec = id => MEDIA.find(m => m.specs.some(s => s.id === id))?.id ?? null;
export function specRank(id, medium = null) { const st = specStage(id); const i = (EXTRACT.stages?.[st] ?? []).indexOf(id); return st * 1000 + (i >= 0 ? i : 500 + boardRank(medium ?? mediumOfSpec(id)) * 10); }
// 매체 순서 = 그 매체의 가장 앞 규격의 차수 순위(자소설 → 리멤버 → 카카오(비즈보드) → 네이버 → 에브리타임 → NAP → 블라인드 → 구글 → 잡다 → 인스타 → 당근 → 캐치). 규격 없는 매체는 보드 순 뒤
export function mediumRank(id) { const m = MEDIA.find(x => x.id === id); const ranks = (m?.specs ?? []).map(s => specRank(s.id, id)); return ranks.length ? Math.min(...ranks) : 6000 + boardRank(id); }

export function adSpecEntries() {
  const out = {};
  for (const m of MEDIA) {
    for (const s of m.specs) {
      // 전달물(assetOnly — 자소설 M시작배너패키지 로고 파일·이미지 파일, 10-16): 완성 배너가 아니라 파일 그대로 넘긴다. 보드 카드 + ZIP 파일을 위해 'asset' 채널 항목으로 올린다
      if (s.assetOnly && s.asset) {
        const isLogo = s.asset.item === '로고';
        out[s.id] = {
          id: s.id, channel: 'asset', track: 'online', unit: 'px', output: 'file',
          medium: m.id, mediumName: m.name, group: m.group,
          title: `${m.name} · ${s.name}`, label: s.platform ?? null, platform: s.platform ?? null,
          w: isLogo ? 600 : 720, h: isLogo ? 300 : 405, exportScale: 1, submitW: null, submitH: null,
          format: (s.asset.format ?? ['png']).map(f => String(f).toLowerCase()), maxKB: null, confidence: s.confidence,
          extract: s.extract === true, asset: s.asset, outsideTexts: [], rules: s, mediumRules: m,
          grade: EXTRACT.grades?.[s.id] ?? null,   // 규격 등급 A/B/C (core/media/_extract.json grades, 10-20)
        };
        continue;
      }
      if (s.deliverable === false) continue;
      const fmts = (s.format ?? []).map(f => String(f).toLowerCase());
      if (!fmts.length || fmts.every(f => f === 'text') || fmts.includes('html')) continue;
      if (!Number.isInteger(s.w) || !Number.isInteger(s.h)) continue;
      const submit = submitSize(s);
      out[s.id] = {
        id: s.id,
        channel: 'ad', track: 'online', unit: 'px', output: 'image',
        medium: m.id, mediumName: m.name, group: m.group,
        title: `${m.name} · ${s.name}`, label: s.platform ?? null, platform: s.platform ?? null,
        w: s.w, h: s.h, exportScale: s.exportScale ?? 1, submitW: submit.w, submitH: submit.h,
        format: fmts.filter(f => f !== 'text'), maxKB: s.maxKB ?? null,
        confidence: s.confidence,
        // 추출 규격인가 — 사용자 「컨시어지」 보드 목록 47(core/media/_extract.json). false 면 참고 규격: 기본 선택·전체 내보내기·케이스 라운드에서 빠지고, 「참고 규격 포함」을 켜야 보인다
        extract: s.extract === true,
        // 이미지 밖 텍스트 — 소재에 그리지 않고 매체 시스템에 따로 넘기는 글자 (검수 체크리스트·전달 세트에 쓴다)
        outsideTexts: (s.textLimits ?? []).filter(t => t.inImage === false || /이미지 밖/.test(String(t.field ?? ''))).map(t => ({ field: t.field, maxChars: t.maxChars ?? null, lines: t.lines ?? null })),
        grade: EXTRACT.grades?.[s.id] ?? null,   // 규격 등급 A/B/C (core/media/_extract.json grades, 10-20)
        rules: s,            // 검사기가 쓰는 규칙 원본 (참조)
        mediumRules: m,      // 글자색·글꼴·글자수 계산법 등 매체 공통 규칙
      };
    }
  }
  return out;
}

export function registerAdSpecs() {
  for (const [id, e] of Object.entries(adSpecEntries())) SPECS[id] = e;
}

// 같은 소재 묶기 — 상품(패키지)이 달라도 규정이 글자 하나 다르지 않으면 파일은 한 장이면 된다.
// (자소설 프리미엄·스탠다드의 채용공고배너 160×600처럼.) 출처·메모·예시처럼 "어디서 읽었나"만 다른 값은 비교에서 뺀다.
// 크기만 같고 규정이 다른 지면(네이버 네이티브 PC/MO 342×228)은 묶지 않는다 — 글자수·여백이 달라 다른 소재다.
const NOT_RULES = new Set(['id', 'name', 'source', 'note', 'examples', 'textLimitsSource', 'layoutNotes', 'original']);
function rulesOnly(v) {
  if (Array.isArray(v)) {
    const a = v.map(rulesOnly);
    return a.every(x => typeof x === 'string') ? [...a].sort() : a;
  }
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.keys(v).filter(k => !NOT_RULES.has(k)).sort().map(k => [k, rulesOnly(v[k])]));
  }
  return v;
}
export function adSpecSignature(entry) { return JSON.stringify([entry.medium, rulesOnly(entry.rules)]); }

// 고른 매체에서 실제로 만들 소재 목록 — [{ id, medium, entry, twins:[같은 파일을 쓰는 다른 규격 id] }]
// extractOnly: 추출 규격(47)만 — 참고 규격은 뺀다. 같은 파일을 쓰는 쌍은 둘 다 추출이어야 묶이고, 쌍 중 하나만 추출이면 그 하나만 남는다.
export function adSpecGroups(media = null, { extractOnly = false } = {}) {
  const seen = new Map();
  for (const e of Object.values(adSpecEntries())) {
    if (media && !media.includes(e.medium)) continue;
    if (extractOnly && !e.extract) continue;
    const sig = adSpecSignature(e);
    const g = seen.get(sig);
    if (g) g.twins.push(e.id);
    else seen.set(sig, { id: e.id, medium: e.medium, entry: e, twins: [] });
  }
  // 규격은 차수 순(하 → 중 → 상 → 로고·프로필·보조 → 참고), 같은 차수·매체 안에서는 매체 JSON 순서(안정 정렬)
  return [...seen.values()].sort((a, b) => specRank(a.id, a.medium) - specRank(b.id, b.medium));
}

// 추출 규격만 — 앱 기본 선택·전체 내보내기·케이스 라운드의 기본 범위
export function extractSpecGroups(media = null) { return adSpecGroups(media, { extractOnly: true }); }

// 매체 소재 파일명(10-28 담당자 한희하 실제 양식) — `(기업명)_(매체)_상품명(상품 내 배너이름/사이즈규격)`
//   예) 드라마앤컴퍼니_리멤버_메인상단배너_PC_2240x360 · 세아제강_자소설닷컴_PC프리미엄패키지_PC팝업배너_1100x800
//   · 상품명/배너이름은 규격 이름(spec.rules.name)에서 — 「PC프리미엄패키지 - PC팝업배너」는 「 - 」 앞이 상품, 뒤가 배너. 괄호 설명(「(Mobile/APP)」·「(PDF 명칭: …)」)은 뺀다
//   · 플랫폼(PC/MO)은 배너이름에 이미 들어 있지 않을 때만 붙인다(리멤버 「메인 상단 배너 (PC)」→ 메인상단배너_PC)
//   · 치수는 제출 크기(exportScale 반영 — 매체가 받는 파일 그대로)
//   · 매체 JSON 에 fileName(NAP DSP 「기업명_띠배너_320*50(640*100)」)이 있으면 그 양식 우선 — 「기업명」만 바꿔 넣고 파일명에 못 쓰는 문자(*·괄호)는 정리
//   · 직무·회차는 넣지 않는다 — 회차는 ZIP 폴더명(v회차)으로
// 11-15 노션 「파일명 수정」: 엑셀 「소재 10곳 파일명 총 정리」 표(core/filename-rules.js)에 있는 규격은 그 꼴이 먼저 — 아래 규칙은 표에 없는 규격만
export function adFileNameOf({ client, mediumName, spec, ext = 'png', date = new Date() }) {
  const ruled = ruleFileName(spec?.id, { client, date });
  if (ruled) return `${ruled}.${ext}`;
  const clean = v => String(v ?? '').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  const compact = v => String(v ?? '').replace(/\([^)]*\)/g, '').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '').slice(0, 40);   // 이름 조각: 괄호 설명 제거 + 띄어쓰기 없이
  const W = spec?.submitW ?? spec?.w, H = spec?.submitH ?? spec?.h;
  const size = W && H ? `${W}x${H}` : null;
  const tpl = spec?.rules?.fileName ?? spec?.fileName ?? null;
  if (tpl) {
    const body = String(tpl).replace(/기업명/g, clean(client) || '기업명').replace(/\*/g, 'x').replace(/\s*\(([^)]*)\)/g, '_$1').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
    return `${body}.${ext}`;
  }
  const name = String(spec?.rules?.name ?? spec?.title ?? spec?.id ?? '');
  const i = name.indexOf(' - ');
  const product = i > 0 ? compact(name.slice(0, i)) : null;
  // 이름 속 치수(「GDN 고정 배너 580×400」)는 맨 뒤 size 와 겹치니 뺀다 · 줄표는 구분자로(11-02 실제 ZIP)
  const banner = compact((i > 0 ? name.slice(i + 3) : name).replace(/\s*\d+\s*[×x*]\s*\d+/g, '')).replace(/^[—–-]+/, '').replace(/[—–]+/g, '_');
  const platform = String(spec?.platform ?? spec?.rules?.platform ?? '').toUpperCase();
  const plat = platform && !new RegExp(`(^|[^A-Z])${platform}([^A-Z]|$)`).test(banner.toUpperCase()) ? platform : null;
  // 사람이 만든 파일 양식(노션 파일명 수정): 기업명_매체_상품명 (배너이름) · 상품이 없으면 기업명_GDN_(580_400)
  const short = String(mediumName ?? '').replace(/닷컴$/, '').replace(/^구글\s*GDN$/i, 'GDN').replace(/\s*\(.*\)$/, '');
  const sizeTag = W && H ? `(${W}_${H})` : null;
  const banner2 = [banner, plat].filter(Boolean).join('_');
  const tail = product ? `${product} (${banner2})` : /GDN/i.test(short) ? sizeTag : [banner2, sizeTag].filter(Boolean).join(' ');
  return `${[clean(client), clean(short), tail].filter(Boolean).join('_')}.${ext}`;
}

// 11-17 노션 재검수 [15]: 같은 파일을 쓰는 쌍둥이 규격(자소설 PC채용공고 프리미엄/스탠다드 · M채팅목록 로고 프리미엄/스탠다드 — 보드 카드 「+1 같이 추출」)은
//   한 번 그린 그림을 쌍둥이 이름으로도 ZIP 에 넣는다. 엑셀 「소재 10곳 파일명 총 정리」 4행(스탠다드 PC채용공고)·8행(M스탠다드 로고) 이름이 실제 ZIP 에 나오게.
//   files = exportAdFiles 결과([{ spec, name, … }]) · twinsOf(specId) = 같이 추출할 규격 id · nameOf(twinId, file) = 그 규격의 파일명. 같은 이름은 두 번 넣지 않는다
export function withTwinFiles(files, twinsOf, nameOf) {
  const out = [], seen = new Set(files.map(f => f.name));
  for (const f of files) {
    out.push(f);
    for (const id of twinsOf(f.spec?.id ?? f.a?.specId) ?? []) {
      const name = nameOf(id, f); if (!name || seen.has(name)) continue; seen.add(name);
      out.push({ ...f, twinOf: f.spec?.id ?? null, twinId: id, name });   // twinId: SVG 도 이 규격 이름으로(11-18 노션)
    }
  }
  return out;
}

// 11-25 노션 「산출물 패키지 단위 묶음 배치 및 소재 타이틀 표기 개선」 · 「좌측 패널 업데이트」(패키지 단위):
//   패키지(상품) = 규격 이름 「 - 」·「 — 」 앞(자소설 「PC프리미엄패키지 - PC팝업배너」). 없으면 이름에서 플랫폼 괄호·치수를 뺀 것(리멤버 「메인 상단 배너 (PC)」→ 메인 상단 배너).
//   NAP DSP 처럼 늘 전 규격이 같이 나가는 매체는 매체 전체가 한 패키지(노션 표 「NAPDSP | 전체가 하나의 패키지」).
const ONE_PACKAGE_MEDIA = new Set(['nap-dsp']);
// 12-02 노션 첨부 엑셀 「패키지 구성」(시트 1) 이 정한 상품 이름 — 규격 이름에서 나눈 것과 다른 곳만 적는다.
//   GDN 930×180 도 「GDN 배너 세트 (5종)」 · NAP 세트(띠·전면·비즈보드)와 PC 가로형 970/728 은 단일 상품 · 캐치 중앙 배너(PC·MO 이미지 + MO 로고)
//   · 네이버 네이티브 M통합/PC(썸네일 + 프로필) · 블라인드 피드 이미지 광고(+ 브랜드 로고) · 디맨드젠(이미지 4 + 로고)
const PACKAGE_TABLE = [
  [/^google-gdn-/, 'GDN 배너 세트 (5종)'],
  [/^nap-dsp-pc-970x90$/, 'PC 배너 가로형 970×90'],
  [/^nap-dsp-pc-728x90$/, 'PC 배너 가로형 728×90'],
  [/^nap-dsp-/, 'NAP DSP 세트 (띠배너·전면배너·비즈보드)'],
  [/^catch-center-/, '중앙 배너'],
  [/^naver-gfa-native-mo-/, '네이티브 M통합'],
  [/^naver-gfa-native-pc-/, '네이티브 PC'],
  [/^blind-(feed-image|brand-logo)$/, '피드 이미지 광고'],
  [/^demandgen-/, '디맨드젠 이미지형'],
];
export function packageOf(spec) {
  if (!spec) return null;
  const hit = PACKAGE_TABLE.find(([re]) => re.test(String(spec.id ?? '')));
  if (hit) return hit[1];
  if (ONE_PACKAGE_MEDIA.has(spec.medium)) return spec.mediumName ?? spec.medium;
  const name = String(spec.rules?.name ?? spec.title ?? spec.id ?? '');
  const m = name.match(/^(.+?)\s+[-—]\s+/);
  const base = (m ? m[1] : name).replace(/\s*\([^)]*\)/g, '').replace(/\s*\d+\s*[×x*]\s*\d+.*$/, '').trim();
  return base || null;
}
// 보드 카드 타이틀 = 내보내기 파일명에서 기업명·매체명·날짜·확장자를 뺀 것(노션: 「타이틀 규칙이 내보내기 파일명과 같도록 — 파일명에서 매체명만 제외」, 예 「PC프리미엄패키지 · PC채용공고배너」)
export function boardTitleOf(spec, fileName, { client = '' } = {}) {
  if (!spec) return '';
  const medium = String(spec.mediumName ?? '');
  const shorts = [medium, medium.replace(/닷컴$/, ''), medium.replace(/\s*\(.*\)$/, ''), medium.replace(/\s+/g, '_'), medium.replace(/\s*\(.*\)$/, '').replace(/\s+/g, '_')].filter(Boolean);
  let s = String(fileName ?? '').replace(/\.[a-z0-9]+$/i, '');
  const cl = String(client ?? '').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_');
  s = s.replace(/(\d+)_(\d+)/g, '$1×$2').replace(/(\d+)x(\d+)/g, '$1×$2');   // 치수는 한 덩어리로(「580_400」→ 580×400)
  if (cl) { s = s.split(cl).join('_'); const raw = String(client ?? '').trim(); if (raw) s = s.split(raw).join('_'); }   // 기업명(띄어쓰기는 _ 로 바뀌어 들어간다 — 「ACME_PLAZA」)
  const parts = s.split('_').filter(p => p && p !== cl && !/^\d{8}$/.test(p) && !shorts.includes(p) && !(p.length >= 2 && medium.replace(/\s+/g, '').startsWith(p)) && !medium.split(/[\s()]+/).includes(p));   // 「카카오」(매체명 카카오톡의 앞부분)
  s = parts.join('_');
  for (const sh of shorts) s = s.replace(new RegExp(`^${sh.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*`), '');   // 「잡다 메인 배너」 → 「메인 배너」
  s = s.replace(/\(([^)]*)\)/g, ' · $1').replace(/_/g, ' · ').replace(/\s*·\s*·\s*/g, ' · ').replace(/^\s*·\s*|\s*·\s*$/g, '').replace(/\s{2,}/g, ' ').trim();
  return s || String(spec.rules?.name ?? spec.title ?? spec.id);
}
