// 12-02 노션 대시보드 재확인(11/27~11/30 새 요청 8 + 11-30 추가사항) — history/2026-12-02_노션_재확인_새요청_반영.md
import { test } from 'node:test';
import assert from 'node:assert/strict';

const setup = async () => {
  const { renderArtifact } = await import('../core/contract.js'); (await import('../core/generate.js')).registerAll();
  const { createContext } = await import('../core/context.js'); const { normalizeStyle } = await import('../core/style.js');
  return { renderArtifact, createContext, normalizeStyle };
};
const trace = h => JSON.parse(h.match(/data-trace="([^"]*)"/)[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
const BRIEF = '2026년 하반기 한국타이어앤테크놀로지 신입 공채\n9/9(수) ~ 9/27(일) 23:59\nR&D · Engineering · 품질 · 경영지원 · 마케팅/영업 등';

test('[공통] 채용 문구를 행사로 인식 — 「공채」 공고는 채용, 라벨 없는 직무 줄도 모집직무로', async () => {
  const { detectKind } = await import('../app/agent.js');
  const { extractRecruit } = await import('../core/brief.js');
  assert.equal(detectKind(BRIEF), 'recruit');
  assert.equal(detectKind('2026 신제품 세미나 12/5 코엑스 사전등록'), 'event', '행사 문구는 그대로 행사');
  const r = extractRecruit(BRIEF, new Date(2026, 11, 2));
  assert.equal(r.client, '한국타이어앤테크놀로지');
  assert.equal(r.hiringType, '신입 공채');
  assert.equal(r.role, 'R&D · Engineering · 품질 · 경영지원 · 마케팅/영업 등');
  assert.equal(r.deadline.slice(5), '09-27');
});

test('[공통] 이미지 그라데이션 0% — 각도로 적은 모서리(대각) 녹임도 걷힌다', async () => {
  const { scaleMaskGradients } = await import('../core/renderers/ad.js');
  const g = 'linear-gradient(135.42deg,transparent 0%,rgba(0,0,0,0.5) 10%,#000 28%)';
  assert.equal(scaleMaskGradients(g, { top: 0, right: 0, bottom: 0, left: 0 }), 'linear-gradient(#000,#000)');
  assert.match(scaleMaskGradients(g, { top: 100, left: 100 }), /#000 56%/, '135deg = 왼쪽·위 변');
  assert.equal(scaleMaskGradients(g, { right: 0, bottom: 0 }), g, '다른 변만 0 이면 그대로');
});

test('[GDN·인스타·NAP] 기본 설정 — 서브 / 메인 / 상세(라벨 ㅣ 값) · 크기·행간·굵기 · 최소 크기', async () => {
  const { renderArtifact, createContext, normalizeStyle } = await setup();
  const ctx = createContext({ client: '선일다이파스', hiringType: '정기 공채사원 모집', season: '2027년', startDate: '2026-11-16', deadline: '2026-11-29', role: '구매, 판매관리, 품질관리, 설계개발', subText: '(주)선일다이파스', headline: '2027년\n정기 공채사원 모집' }, 'recruit');
  const st = normalizeStyle({ colors: ['#2B6CA3'] });
  const want = { 'google-gdn-580x400': [40, 24, 20], 'google-gdn-970x250': [40, 24, 20], 'google-gdn-300x600': [40, 30, 20], 'google-gdn-300x1050': [40, 30, 20], 'google-gdn-930x180': [40, 24, 20], 'instagram-feed-1080': [90, 50, 40], 'nap-dsp-full-320x480': [27, 13, 14] };   // 12-10 NAP 새 가이드(s6_nap.png): 320×480 메인 27 · 서브 13 · 상세 14, 300×250 은 서브 없음(아래)
  for (const [sid, [M, S, D]] of Object.entries(want)) {
    const tr = trace(renderArtifact(sid, ctx, st)); const R = tr.mold.rows;
    assert.equal(R.main.px, M, `${sid} 메인`); assert.equal(R.main.weight, 700);
    assert.equal(R.sub?.px, S, `${sid} 서브 칸이 열린다`); assert.equal(R.sub.text, '(주)선일다이파스');
    assert.ok(R.detail?.px <= D && R.detail.px >= Math.round(D * 0.8), `${sid} 상세 ${R.detail?.px} — 기본 ${D}, 문구가 넘치면 틀 최소(pxMin)까지 줄여 온전히(12-14 공통 가이드 「축약 금지」)`);
    if (sid === 'google-gdn-930x180') assert.equal(R.detail.items.length, 1, '930×180 상세 최대 1줄');
    else assert.ok(R.detail.items.some(i => i.label === '모집기간') && R.detail.items.some(i => i.label === '모집직무'), `${sid} 상세 라벨`);
  }
  // 320×50·320×100 은 서브 없음(노션 「NAPDSP 320x50·320x100 제외」) · 12-10 새 가이드 300×250 도 서브 줄이 없다
  { const R = trace(renderArtifact('nap-dsp-full-300x250', ctx, st)).mold.rows; assert.equal(R.main.px, 20); assert.equal(R.detail.px, 11); assert.ok(R.detail.items.some(i => i.label === '모집기간') && R.detail.items.some(i => i.label === '모집직무')); }
  for (const sid of ['nap-dsp-band-320x50', 'nap-dsp-band-320x100', 'nap-dsp-full-300x250']) assert.equal(trace(renderArtifact(sid, ctx, st)).mold.rows.sub, undefined, sid);
  // 행간·굵기·최소 크기는 틀 값(매체 JSON)
  const { SPECS } = await import('../core/contract.js');
  const mold = SPECS['google-gdn-580x400'].rules.safeArea.measuredFromTemplate.mold;
  assert.equal(mold.rows.main.pitch, 52); assert.equal(mold.rows.main.pxMin, 30);
  assert.equal(mold.rows.detail.pitch, 32); assert.equal(mold.rows.detail.weight, 500); assert.equal(mold.rows.detail.labelSep, ' ㅣ');
  assert.equal(mold.image.fill, 'width'); assert.equal(SPECS['google-gdn-970x250'].rules.safeArea.measuredFromTemplate.mold.image.fill, 'height');
});

test('[공통] 최소 크기만 제한 — 넘치는 메인은 틀 pxMin 까지 줄여 넣는다(GDN 580 메인 40 → 30 아래로는 안 감)', async () => {
  const { renderArtifact, createContext, normalizeStyle } = await setup();
  const h = renderArtifact('google-gdn-580x400', createContext({ client: '에이크미', hiringType: '채용', startDate: '2026-11-16', deadline: '2026-11-29', role: '구매', headline: '2027년 하반기 정기 공채사원 대규모 모집 안내' }, 'recruit'), normalizeStyle({ colors: ['#2B6CA3'] }));
  const px = +h.match(/data-field="main"[^>]*font-size:([\d.]+)px/)[1];
  assert.ok(px <= 40 && px >= 30, `메인 ${px}px`);
});

test('[디맨드젠] 새 매체 — 이미지 4종 + 로고 1종, 최대 5,120KB, 9:16 안전 영역', async () => {
  const { SPECS } = await import('../core/contract.js'); (await import('../core/generate.js')).registerAll();
  const ids = ['demandgen-landscape-1200x628', 'demandgen-square-1200x1200', 'demandgen-portrait-960x1200', 'demandgen-vertical-1080x1920', 'demandgen-logo-1200'];
  for (const id of ids) { assert.ok(SPECS[id], id); assert.equal(SPECS[id].maxKB ?? SPECS[id].rules?.maxKB, 5120, id); }
  const sa = SPECS['demandgen-vertical-1080x1920'].rules.safeArea;
  assert.deepEqual([sa.top, sa.bottom, sa.left, sa.right], [288, 672, 48, 192]);
  const { extractSpecGroups } = await import('../core/adspecs.js');
  assert.ok(ids.every(id => extractSpecGroups(['demandgen']).some(g => g.id === id)), '추출 목록');
});

// ── 12-02 2차(노션 「진행하라고」): 일부 반영 4건 마무리 · 확인 요청·보류 다시 보기 · 새 요청([잡다] 하단태그 유무 자동 전환)
const trOf = h => trace(h);
const CORE2 = { client: '선일다이파스', hiringType: '정기 공채사원 모집', season: '2027년', startDate: '2026-11-16', deadline: '2026-11-29', role: '구매, 판매관리, 품질관리, 설계개발', subText: '(주)선일다이파스', headline: '2027년\n정기 공채사원 모집' };

test('[NAPDSP] 320×50·320×100 유형 — style.moldType 으로 고르고(12-10 새 가이드: O 메인 1줄 · T 2줄), 고르지 않으면 메인 줄 수로, 틀 안에', async () => {
  const { renderArtifact, createContext, normalizeStyle } = await setup();
  const ctx = createContext(CORE2, 'recruit');
  for (const [sid, H] of [['nap-dsp-band-320x50', 50], ['nap-dsp-band-320x100', 100]]) {
    const seen = new Set();
    for (const t of ['O', 'T']) {
      const tr = trOf(renderArtifact(sid, ctx, normalizeStyle({ colors: ['#2B6CA3'], moldType: t })));
      assert.equal(tr.mold.type, t, `${sid} ${t}`);
      const R = tr.mold.rows; seen.add(JSON.stringify(Object.keys(R).sort()) + R.main.y);
      for (const r of Object.values(R).filter(r => r && r.y != null)) assert.ok(r.y + (r.pitch ?? r.px * 1.2) * Math.min(r.lines ?? 1, 2) <= H + 1, `${sid} ${t} ${JSON.stringify(r).slice(0, 80)} 틀 안`);
    }
    assert.equal(seen.size, 2, `${sid} 유형마다 자리가 다르다`);
    assert.equal(trOf(renderArtifact(sid, ctx, normalizeStyle({ colors: ['#2B6CA3'] }))).mold.type, 'T', `${sid} 두 줄 타이틀이면 2줄 유형`);
  }
  assert.equal(normalizeStyle({ moldType: 'B' }).moldType, 'B');
  assert.equal(normalizeStyle({ moldType: 'x; drop' }).moldType, undefined);
});

test('[잡다] 하단태그 유무 자동 전환 — 태그를 모두 지우면 태그 없는 틀(서브 y64 · 메인 y102), 하나라도 있으면 태그 있는 틀', async () => {
  const { renderArtifact, createContext, normalizeStyle } = await setup();
  const base = { client: '선일다이파스', hiringType: '신입 채용', startDate: '2026-11-16', deadline: '2026-11-29', role: '구매, 판매관리' };
  const rowsOf = core => trOf(renderArtifact('jobda-main-pc', createContext({ ...base, ...core }, 'recruit'), normalizeStyle({ colors: ['#2B6CA3'] }))).mold.rows;
  const withT = rowsOf({}), none = rowsOf({ tags: [] }), one = rowsOf({ tags: ['정규직'] });
  assert.equal(withT.tags.y, 174); assert.equal(withT.main.y, 74);
  assert.equal(none.tags, undefined); assert.equal(none.sub.y, 64); assert.equal(none.main.y, 102);
  assert.equal(one.tags.y, 174, '일부만 지워 태그가 남으면 태그 있는 틀 유지');
});

test('[공통] 영문 고객사명 — 첫 줄이 영문 한 낱말이어도 고객사(「Coupang ⏎ 물류 신입 채용」), 다른 영문 사례 그대로', async () => {
  const { extractRecruit } = await import('../core/brief.js');
  const d = new Date(2026, 11, 2);
  assert.equal(extractRecruit('Coupang\n물류 신입 채용\n지원기간: 12.1 - 12.15', d).client, 'Coupang');
  assert.equal(extractRecruit('AK PLAZA\n경력 전문직 채용 모집\n지원기간: 11.18(수) - 12.2(수)', d).client, 'AK PLAZA');
  assert.equal(extractRecruit('LG CNS 신입 공채 12/1~12/14', d).client, 'LG CNS');
  assert.equal(extractRecruit('2026 ㈜한독 신입/경력 공채', d).client, '㈜한독');
});

test('[디맨드젠] 첨부 엑셀 — 최소 크기 · 이미지 밖 문구(byte)·CTA · 디지털 묶음 · 9:16 메인이 안전 영역 안에서 말줄임 없이', async () => {
  const { SPECS } = await import('../core/contract.js'); (await import('../core/generate.js')).registerAll();
  const want = { 'demandgen-landscape-1200x628': [600, 314], 'demandgen-square-1200x1200': [300, 300], 'demandgen-portrait-960x1200': [480, 600], 'demandgen-vertical-1080x1920': [600, 1067], 'demandgen-logo-1200': [128, 128] };
  for (const [id, [w, h]] of Object.entries(want)) { const m = SPECS[id].minSize ?? SPECS[id].rules?.minSize; assert.deepEqual([m.w, m.h], [w, h], id); }
  const { MEDIA } = await import('../core/media.js');
  const dg = MEDIA.find(m => m.id === 'demandgen');
  assert.equal(dg.group, '디지털');
  assert.deepEqual(dg.adText.items.map(i => i.maxBytes), [40, 90, 90]);
  assert.ok(dg.adText.cta.includes('자세히 알아보기') && dg.adText.cta.length === 18);
  const { renderArtifact, createContext, normalizeStyle } = await setup();
  const h = renderArtifact('demandgen-vertical-1080x1920', createContext(CORE2, 'recruit'), normalizeStyle({ colors: ['#2B6CA3'], logo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', logoMeta: { px: [400, 100] } }));
  const m = h.match(/data-field="main"[^>]*line-clamp:(\d)[^>]*>([^<]*)</);
  assert.ok(+m[1] >= 2, `메인 줄 수 ${m[1]} — 한 줄 말줄임 아님`);
});

test('[공통] 패키지 묶음 — 노션 첨부 엑셀 「패키지 구성」 상품 이름', async () => {
  const { SPECS } = await import('../core/contract.js'); (await import('../core/generate.js')).registerAll();
  const { packageOf } = await import('../core/adspecs.js');
  const P = id => packageOf(SPECS[id]);
  assert.equal(P('google-gdn-930x180'), 'GDN 배너 세트 (5종)'); assert.equal(P('google-gdn-580x400'), 'GDN 배너 세트 (5종)');
  assert.equal(P('nap-dsp-band-320x50'), 'NAP DSP 세트 (띠배너·전면배너·비즈보드)'); assert.equal(P('nap-dsp-bizboard-960x300'), P('nap-dsp-full-320x480'));
  assert.equal(P('nap-dsp-pc-970x90'), 'PC 배너 가로형 970×90');
  assert.equal(P('catch-center-object-pc'), '중앙 배너'); assert.equal(P('catch-center-logo-mo'), '중앙 배너');
  assert.equal(P('naver-gfa-native-mo-342x228'), P('naver-gfa-native-mo-profile-300'));
  assert.equal(P('blind-brand-logo'), '피드 이미지 광고');
  assert.equal(P('jasoseol-pc-premium-popup-pc'), 'PC프리미엄패키지', '엑셀과 같던 묶음은 그대로');
});

test('[공통] 배경 이미지 보완 — 크기(scale) · 반복 방향(가로만/세로만)', async () => {
  const { renderArtifact, createContext, normalizeStyle } = await setup();
  const src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const st = layers => normalizeStyle({ colors: ['#2B6CA3'], background: { mode: 'auto', layers } });
  const h1 = renderArtifact('instagram-feed-1080', createContext(CORE2, 'recruit'), st([{ type: 'image', src, fit: 'tile', tile: 20, rep: 'x', opacity: 50 }]));
  assert.match(h1, /data-bg-image="1"[^>]*background-repeat:repeat-x/);
  const h2 = renderArtifact('instagram-feed-1080', createContext(CORE2, 'recruit'), st([{ type: 'image', src, fit: 'cover', scale: 150, opacity: 50 }]));
  assert.match(h2, /data-bg-image="1"[^>]*transform:scale\(1\.5\)/);
  const h3 = renderArtifact('instagram-feed-1080', createContext(CORE2, 'recruit'), st([{ type: 'image', src, fit: 'cover', opacity: 50 }]));
  assert.doesNotMatch(h3, /data-bg-image="1"[^>]*transform:scale/, '크기 100% 는 예전 그림 그대로');
});

test('[NAPDSP·인스타·GDN] 최대 편집 사이즈 제한 해제 · [NAPDSP] 비즈보드 = 카카오 가이드 글자색', async () => {
  const { normalizeStyle } = await import('../core/style.js');
  assert.deepEqual(normalizeStyle({ roleScale: { main: 2.5, sub: 0.2 } }).roleScale, { main: 2.5, sub: 0.6 }, '상한 4 · 하한 0.6');
  const src = (await import('node:fs')).readFileSync(new URL('../app/app.js', import.meta.url), 'utf8');
  // 12-10 노션 「시안 적용 후 편집 제한」: 모든 규격 4배까지(규정 크기는 locks.size 가 따로 막는다)
  assert.match(src, /const roleScaleMax = \(\) => 4;/, '글자 크기 상한 4배');
  assert.equal((src.match(/Math\.min\(1\.6, Math\.max\(0\.6,/g) ?? []).length, 0, '앱의 1.6 고정 상한이 남지 않는다');
  const { SPECS } = await import('../core/contract.js'); (await import('../core/generate.js')).registerAll();
  const nap = SPECS['nap-dsp-bizboard-960x300'].rules, kakao = SPECS['kakao-bizboard-mo'].rules;
  assert.equal(nap.textColors.main, kakao.textColors.main); assert.deepEqual(nap.textColors.sub, kakao.textColors.sub);
  const nm = nap.safeArea.measuredFromTemplate.mold.rows, km = kakao.safeArea.measuredFromTemplate.mold.rows;
  // 12-28 노션 검수: 카카오 비즈보드 줄 y·행간은 피그마 「카카오 비즈보드(MO)」 값으로 바뀌었다(메인 58 · 상세 44) — NAP 비즈보드 틀은 이번에 안 건드려 글자 크기·칸·색만 같은지 본다
  for (const r of ['main', 'sub']) for (const k of ['px', 'x', 'w', 'color']) assert.equal(nm[r][k], km[r][k], `${r}.${k}`);
});
