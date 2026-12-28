// 에이전트 대화로 고치기(12-07 사용자 「피그마처럼 에이전트와 대화를 통해 수정하는 걸 넣고 싶은데」) — 말 한 줄 읽기.
//   편집 화면 왼쪽 대화창(app/agentchat.js)이 쓴다. 순수 함수(브라우저 접근 없음) — test/agentchat.test.js
//   readAgentInstr(text) → { scope:'one'|'all', role|null, action:'edit'|'replace'|'swap'|'omit', text?, from?, needPlan?, instr }
//     scope  : 「모든 소재·전체 소재·전부」면 all — 아니면 지금 고른 소재 하나
//     role   : 말에 요소 이름이 있으면 그 요소(메인 문구·서브·날짜·상세·로고·키비주얼…). 없으면 null = 지금 고른 요소
//     action : 「"새 문구"로 바꿔」 = replace(글자 내용) · 「빼 줘·지워」 = omit(요소 빼기) · 나머지 = edit(모양 — 요소 AI 엔진으로)

// 순서가 중요하다 — 앞의 것이 먼저 맞는다(「키비주얼 로고」 같은 겹침은 드물지만 그림 쪽을 먼저)
const ROLE_WORDS = [
  ['kv', /키\s?비주얼|메인\s?(?:그림|이미지)|배경\s?(?:그림|이미지)|그림|이미지|일러스트|사진/],
  ['logo', /로고|CI\b/i],
  ['main', /메인\s?(?:문구|카피|타이틀)?|타이틀|헤드\s?(?:라인|카피)|제목|큰\s?글자/],
  ['sub', /서브\s?(?:문구|카피)?|부제|보조\s?문구/],
  ['date', /날짜|기간|일정|마감/],
  ['detail', /상세|모집\s?직무|직무|세부/],
  ['advertiser', /기업명|회사명|광고주/],
  ['cta', /버튼|CTA/i],
  ['chip', /뱃지|배지|칩/],
];
const ALL_RE = /(?:모든|전체|모두의?|전\s?)\s?(?:소재|매체|사이즈|규격)|소재\s?(?:전부|모두|다)|전부|다\s?같이|일괄/;
const OMIT_RE = /(?:빼|삭제|지워|없애|제거)(?:\s?(?:줘|주세요|줄래|봐|요))?\s*[.!]?\s*$/;
// 「"새 문구"로 바꿔」 · 「‘…’으로 변경」 · 「「…」로 수정」
const REPLACE_RE = /["“”'‘’「『]([^"“”'‘’」』]+)["“”'‘’」』]\s*(?:로|으로|라고)\s*(?:바꿔|바꾸|변경|수정|고쳐|써)/;

// 12-28 노션 「에이전트 오류」: 「'2025년'을 '2027년 상반기'로 바꿔」 = 문구 일부 바꾸기(swap) — 그 글이 들어 있는 모든 소재·요소에서
const SWAP_RE = /["“”'‘’「『]([^"“”'‘’」』]+)["“”'‘’」』]\s*(?:을|를|이라고\s?(?:쓴|적힌|작성된)\s?(?:걸|것을|부분을)?)?\s*(?:모두\s?|전부\s?|다\s?)?["“”'‘’「『]([^"“”'‘’」』]+)["“”'‘’」』]\s*(?:로|으로|라고)\s*(?:바꿔|바꾸|변경|수정|고쳐|써)/;
// 따옴표 없이 「…로 바꿔·넣어」 = 문구 내용일 수도 모양일 수도 — 모양 말(색·크기·정렬…)이 없으면 규칙으로 정하지 않고 Claude 계획에 맡긴다
const CONTENT_RE = /(?:로|으로|라고)\s*(?:넣어|바꿔|바꾸|변경|수정|고쳐|교체|써\s?줘)/;
const LOOK_RE = /색|컬러|크게|작게|굵|얇|두껍|정렬|왼쪽|오른쪽|가운데|위로|아래로|위쪽|아래쪽|줄\b|한\s?줄|두\s?줄|자간|행간|투명|밝|어둡|진하|연하|흑백|폰트|글꼴|서체|볼드|bold|크기|키워|줄여|배경\s?(?:제거|지워)|누끼/i;

export function readAgentInstr(text) {
  const t = String(text ?? '').trim();
  const scope = ALL_RE.test(t) ? 'all' : 'one';
  const roles = ROLE_WORDS.filter(([, re]) => re.test(t)).map(([r]) => r);
  const role = roles[0] ?? null;
  // 따옴표 없이 「2025년도라고 작성된 걸 모두 2027년 상반기로 변경해줘」 — 「…라고 작성된/적힌/쓴」이 있을 때만(모양 말과 헷갈리지 않게)
  const sw = t.match(SWAP_RE) ?? t.match(/^(.+?)\s?(?:이?라고|으로|로)\s?(?:작성된|적힌|쓰인|쓴|써진|적어\s?둔|되어\s?있는|된)\s?(?:걸|것을|것|거|부분을?|문구를?|글자를?)?\s*(?:모두|전부|다)?\s*(.+?)\s?(?:으로|로)\s*(?:바꿔|바꾸|변경|수정|고쳐)/);
  if (sw && sw[1].trim() !== sw[2].trim()) return { scope: 'all', role: null, action: 'swap', from: sw[1].trim(), text: sw[2].trim(), instr: t };
  const rep = t.match(REPLACE_RE);
  if (rep && roles.length <= 1) return { scope, role, action: 'replace', text: rep[1].trim(), instr: t };
  // 요소를 둘 이상 말하거나(「메인은 …로, 서브는 …로」) 따옴표 없는 문구 바꾸기 말이면 규칙으로 한 단계에 몰지 않는다 — role 을 비워 계획(Claude)으로
  if (roles.length > 1 || rep || (CONTENT_RE.test(t) && !LOOK_RE.test(t))) return { scope, role: null, roles, action: 'edit', needPlan: true, instr: t };
  // 「배경 제거」는 그림 편집(누끼)이지 요소 빼기가 아니다
  if (OMIT_RE.test(t) && !/배경\s?(?:제거|지워|없애|빼)/.test(t)) return { scope, role, action: 'omit', instr: t };
  return { scope, role, action: 'edit', instr: t.replace(ALL_RE, '').replace(/\s{2,}/g, ' ').trim() || t };
}

// 말한 요소가 고른 소재에 없을 때 쓸 첫 요소 — 같은 역할 중 첫 번째(main, main#1 … 중 main)
export function pickElement(ids, role) {
  if (!role) return null;
  return ids.find(id => String(id).split('#')[0] === role) ?? null;
}

// 첫 화면 추천 말 — 고른 요소가 있으면 그 요소에 맞게(요소 AI 팝오버 suggestionsFor 와 같은 결)
export function agentSuggestions(role) {
  if (role === 'kv') return ['키비주얼 배경 제거', '키비주얼 조금 크게', '키비주얼 왼쪽으로'];
  if (role === 'logo') return ['로고 조금 크게', '로고 흑백으로'];
  if (role) return ['더 굵게', '조금 크게', '브랜드색으로'];
  return ['메인 문구 더 굵게', '서브 문구 빼 줘', '모든 소재 메인 문구 조금 크게'];
}

// 조사 — 마지막 글자 받침으로(「메인 문구를」「로고를」「키비주얼을」). 한글이 아니면 숫자·영문 읽기 대신 앞엣것(을·이·은·으로)
export function josa(word, pair) {
  const w = String(word ?? ''), ch = w.charCodeAt(w.length - 1);
  const [withB, noB] = { '을를': ['을', '를'], '이가': ['이', '가'], '은는': ['은', '는'], '으로로': ['으로', '로'] }[pair] ?? ['', ''];
  if (!(ch >= 0xac00 && ch <= 0xd7a3)) return w + withB;
  const jong = (ch - 0xac00) % 28;
  if (pair === '으로로' && jong === 8) return w + '로';   // ㄹ 받침은 「로」
  return w + (jong ? withB : noB);
}

// ── Claude 계획(12-07 사용자 「소재를 선택하지 않더라도 알아서 판단해서 자연어를 해석해 디자인 — 클로드 계정 연결까지 했는데」) ──
//   규칙으로 대상을 못 정할 때(고른 소재가 없거나 · 요소를 말하지 않았거나) 로컬 서버 POST /api/agent-plan(claude -p)이 계획만 낸다.
//   실제 고치기는 앱이 한다 — 단계마다 요소 AI 엔진(규칙 → Claude 요소 수정) · 글자 바꾸기 · 빼기, 그리고 겹침 맞추기.
export const PLAN_ROLES = ['main', 'sub', 'date', 'detail', 'advertiser', 'cta', 'chip', 'kv', 'logo'];
export const PLAN_MAX_STEPS = 6;

/** 앱 → 서버 본문. arts: [{ key, label, W, H, elements:[{ id, text? }] }] — 글자는 앞 40자만 */
export function agentPlanBody({ text, selected = null, arts = [], history = [] }) {
  return {
    text: String(text ?? '').slice(0, 500),
    selected: selected?.key ? { key: selected.key, element: selected.elId ?? null } : null,
    arts: arts.slice(0, 40).map(a => ({ key: a.key, label: String(a.label ?? '').slice(0, 80), size: `${a.W}×${a.H}`, elements: (a.elements ?? []).map(e => (e.text ? `${e.id}「${String(e.text).replace(/\s+/g, ' ').slice(0, 40)}」` : e.id)) })),
    history: history.slice(-6).map(m => `${m.who === 'user' ? '사용자' : '에이전트'}: ${String(m.text ?? '').slice(0, 200)}`),
  };
}

export function agentPlanPrompt(b) {
  return [
    '너는 채용·행사 광고 소재 편집 에이전트다. 담당자의 말을 읽고 「어느 소재의 어느 요소를 어떻게 고칠지」 계획만 JSON 하나로 낸다. 실제 수정은 앱이 한다.',
    '',
    '## 소재 목록 (key · 이름 · 크기 · 요소)',
    ...b.arts.map(a => `- ${a.key} · ${a.label} · ${a.size} · ${a.elements.join(', ')}`),
    '',
    `## 지금 고른 것: ${b.selected ? `${b.selected.key}${b.selected.element ? ` › ${b.selected.element}` : ''}` : '없음'}`,
    ...(b.history.length ? ['', '## 최근 대화', ...b.history] : []),
    '',
    `## 담당자 말\n${b.text}`,
    '',
    '## 출력 — JSON 하나만, 설명 없이',
    '{"say":"담당자에게 한두 문장(한국어 해요체, 무엇을 할지)","steps":[{"targets":"selected"|"all"|["key",...],"element":"main","action":"edit"|"replace"|"swap"|"omit","instr":"그 요소 하나에 줄 짧은 모양 지시","text":"replace·swap 일 때 새 문구","from":"swap 일 때 찾을 글"}]}',
    '',
    '## 규칙',
    `- element 는 요소 역할: ${PLAN_ROLES.join(', ')} (main=메인 문구·타이틀, sub=서브, date=날짜·기간, detail=상세·모집직무, advertiser=기업명, kv=키비주얼 그림, logo=로고). 그 소재에 있는 요소만.`,
    '- instr 는 요소 하나에 대한 모양 지시로 짧게: 「조금 크게」「더 굵게」「브랜드색으로」「가운데 정렬」「자간 좁게」「한 줄로」「왼쪽으로」 등. 여러 가지면 단계를 나눈다.',
    '- 「크게」 같은 말은 다른 글자와 겹치지 않을 정도로(앱이 겹치면 아래 글자를 내리거나 되돌린다). 「눈에 띄게」「임팩트 있게」처럼 막연하면 메인 문구를 조금 크게·굵게 같은 구체 지시로 바꿔 준다.',
    '- 문구 내용을 통째로 바꾸라는 말이면 action=replace 와 text(소재마다 그 요소에 넣을 새 문구 전체). 문구의 일부만 바꾸라는 말(「2025년을 2027년 상반기로」)이면 action=swap, from=찾을 글, text=바꿀 글 — 요소 목록의 글자를 보고 그 글이 실제로 들어 있는 요소를 element 로(여러 역할이면 단계를 나눈다). 빼라는 말이면 omit.',
    '- 「전체 적용해줘」「모든 소재에」처럼 앞 요청을 넓히는 말이면 **바로 앞 사용자 요청 하나만** 대상을 넓힌다. 최근 대화에 있던 다른 수정(색감·크기 등)은 다시 하지 않는다. 이번 말에서 요청하지 않은 모양 수정은 절대 넣지 않는다.',
    '- 문구 내용을 바꾸라는 말에는 모양 지시(edit)를 섞지 않는다.',
    '- 요청 전체를 다 할 수 없어도(예: 「다른 소재를 인스타그램 디자인처럼」) 할 수 있는 부분(메인 문구 크기·굵기·정렬, 글자색, 브랜드색 등 요소별 모양)은 단계로 내고, 못 하는 부분(새 레이아웃 만들기)만 say 에 밝힌다. 할 수 있는 걸 통째로 거절하지 않는다.',
    '- targets: 고른 소재가 있고 말에 다른 대상이 없으면 "selected". 「전부·모든」이면 "all". 매체·크기를 말하면(「인스타」「세로형」「GDN」) 목록에서 맞는 key 들.',
    '- 고른 것도 없고 말에도 대상이 없으면 "all" 로 하되 say 에 모든 소재에 적용한다고 밝힌다.',
    `- steps 는 최대 ${PLAN_MAX_STEPS}개. 할 수 없는 요청(새 소재 만들기, 그림 새로 그리기 등)이면 steps 를 비우고 say 에 이유와 대안을 쓴다.`,
  ].join('\n');
}

/** Claude 응답 → 실행할 단계(목록에 없는 key·역할은 버린다) */
export function parsePlan(raw, { keys = [], selectedKey = null } = {}) {
  const ks = new Set(keys);
  const say = typeof raw?.say === 'string' ? raw.say.trim().slice(0, 300) : '';
  const steps = (Array.isArray(raw?.steps) ? raw.steps : []).slice(0, PLAN_MAX_STEPS).map(s => {
    const role = String(s?.element ?? '').split('#')[0];
    if (!PLAN_ROLES.includes(role) && s?.action !== 'swap') return null;
    const action = ['edit', 'replace', 'swap', 'omit'].includes(s?.action) ? s.action : 'edit';
    let targets = s?.targets;
    if (targets === 'selected') targets = selectedKey ? [selectedKey] : 'all';
    if (targets !== 'all') { targets = (Array.isArray(targets) ? targets : [targets]).filter(k => ks.has(k)); if (!targets.length) return null; }
    const instr = String(s?.instr ?? '').trim().slice(0, 120);
    const text = String(s?.text ?? '').trim().slice(0, 200);
    if (action === 'edit' && !instr) return null;
    if (action === 'replace' && !text) return null;
    const from = String(s?.from ?? '').trim().slice(0, 200);
    if (action === 'swap' && (!from || from === text)) return null;
    return { targets, role: PLAN_ROLES.includes(role) ? role : null, action, instr, text, ...(action === 'swap' ? { from } : {}) };
  }).filter(Boolean);
  return { say, steps };
}

// 12-28 재검수: 글자 바꾸기(swap) — from 을 모두 to 로. to 가 「… 상반기」처럼 낱말로 끝나고 원래 글이 바로 뒤에 같은 낱말을 이미 갖고 있으면
//   (「2026년 상반기」에서 「2026년」 → 「2027년도 상반기」) 겹친 낱말 하나를 지운다(「2027년도 상반기 상반기」 방지)
export function swapText(text, from, to) {
  let out = String(text ?? '').split(from).join(to);
  const last = /\s/.test(to.trim()) ? to.trim().split(/\s+/).pop() : null;
  if (last) { const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); out = out.replace(new RegExp(`${esc(to)}(\\s+)${esc(last)}(?![가-힣A-Za-z0-9])`, 'g'), to); }
  return out;
}
