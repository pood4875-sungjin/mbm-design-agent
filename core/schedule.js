// 12-07 일정 관리 + 비서 넛지 — 화면 없이 도는 순수 로직(app/calendar.js 가 그린다).
// 사용자 「캘린더 기능 넣어서 일정을 관리할 수 있는 곳 · 에이전트 캐릭터가 그 일정에 대해 알려 주고 넛지」
//   일정 = ① 캠페인에서 저절로 나온 일정(공고 파서가 읽은 접수 시작·마감 → context.core.startDate·deadline)
//          ② 사람이 캘린더에서 넣은 일정(소재 전달일·회의 등)
//   ①은 캠페인 기록을 고치지 않는다 — 캘린더에서 바꾼 날짜·제목·숨김은 overrides 에만 남는다.
//   저장(앱 로컬, 사용자 결정)은 app/calendar.js 가 localStorage 한 키에 { events, overrides, acks } 로 한다.

import { MEDIUM_KO } from './inputcheck.js';
import { extractRecruit, normDate } from './brief.js';

export const KIND_LABEL = { apply: '접수 기간', deliver: '소재 전달', meeting: '회의', etc: '기타' };
export const KINDS = Object.keys(KIND_LABEL);
const DAY = 86400000;
const WD = ['일', '월', '화', '수', '목', '금', '토'];

export const emptyStore = () => ({ v: 1, events: [], overrides: {}, acks: {} });

export function normStore(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  return {
    v: 1,
    events: Array.isArray(s.events) ? s.events.filter(e => e && e.id && isDate(e.start)) : [],
    overrides: s.overrides && typeof s.overrides === 'object' ? s.overrides : {},
    acks: s.acks && typeof s.acks === 'object' ? s.acks : {},
  };
}

export const isDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
export const iso = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
const parse = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd); };
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);   // b - a (일)
export const addDays = (d, n) => iso(new Date(parse(d).getTime() + n * DAY + 12 * 3600000));   // 정오 기준 — 서머타임 경계에서 하루 밀리지 않게
/** 「6.20(금)」 */
export const md = d => { const t = parse(d); return `${t.getMonth() + 1}.${t.getDate()}(${WD[t.getDay()]})`; };
const mdShort = d => { const t = parse(d); return `${t.getMonth() + 1}.${t.getDate()}`; };
export const dday = n => n === 0 ? '오늘' : n > 0 ? `D-${n}` : `D+${-n}`;

/** 캠페인 이름 — 「GS에너지 신입 공채」 */
export function campaignName(c) {
  const core = c?.context?.core ?? {};
  return [core.client, core.hiringType].filter(Boolean).join(' ') || c?.context?.userName || c?.id || '캠페인';
}

/** 캠페인 기록 → 저절로 나온 일정(접수 기간 한 줄). 마감이 없으면 일정도 없다. */
export function campaignEvents(campaigns) {
  const out = [];
  for (const c of campaigns ?? []) {
    const core = c?.context?.core ?? {};
    if (!isDate(core.deadline)) continue;
    const start = isDate(core.startDate) && core.startDate <= core.deadline ? core.startDate : core.deadline;
    out.push({
      id: `auto:${c.id}:apply`, auto: true, campaignId: c.id, kind: 'apply',
      title: `${campaignName(c)} 접수`, start, end: core.deadline,
      time: core.deadlineTime ?? null,
    });
  }
  return out;
}

/** 캠페인 일정 + 사람이 넣은 일정, 덮어쓴 값 적용 · 숨긴 것 뺌 · 시작일 순 */
export function mergeEvents(campaigns, store) {
  const s = normStore(store);
  const auto = campaignEvents(campaigns).map(e => {
    const o = s.overrides[e.id];
    if (!o) return e;
    if (o.hidden) return null;
    const x = { ...e, ...pick(o, ['title', 'start', 'end', 'memo']), edited: true };
    if (x.end && x.end < x.start) x.end = x.start;
    return x;
  }).filter(Boolean);
  const own = s.events.map(e => ({ ...e, end: isDate(e.end) && e.end >= e.start ? e.end : e.start }));
  return [...auto, ...own].sort((a, b) => a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
}
const pick = (o, ks) => Object.fromEntries(ks.filter(k => o[k] != null && o[k] !== '').map(k => [k, o[k]]));

/** 그날에 걸친 일정 */
export const eventsOn = (events, day) => events.filter(e => e.start <= day && (e.end ?? e.start) >= day);

/** 달력 6주 칸(일요일 시작) — [{ date, inMonth }] 42개 */
export function monthGrid(year, month0) {
  const first = new Date(year, month0, 1);
  const start = new Date(year, month0, 1 - first.getDay());
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    return { date: iso(d), inMonth: d.getMonth() === month0 };
  });
}

/** 캠페인에서 승인 안 된 소재가 남은 매체(매체 순서 그대로) */
export function pendingMedia(c) {
  const media = c?.media ?? [];
  const arts = c?.artifacts ?? [];
  const left = [];
  for (const m of media) {
    const mine = arts.filter(a => String(a.specId ?? '').startsWith(m + '-') || a.medium === m);
    if (!mine.length || mine.some(a => a.status !== 'approved')) left.push(m);
  }
  return left;
}
const mediumName = m => MEDIUM_KO[m] ?? m;

/**
 * 비서가 먼저 꺼낼 말 — 가까운 순.
 *   접수 기간: 시작 7일 전부터 마감일까지. 승인 안 된 소재가 남은 매체가 있으면 그 매체를 짚는다.
 *   사람이 넣은 일정: 3일 전부터 그날까지(끝낸 일정 제외).
 * 「확인했어요」(acks[key])를 누른 말은 다시 꺼내지 않는다 — key 에 날짜가 들어 있어 날짜를 바꾸면 다시 나온다.
 */
export function nudges(events, campaigns, today, acks = {}) {
  const byId = new Map((campaigns ?? []).map(c => [c.id, c]));
  const out = [];
  for (const e of events) {
    const end = e.end ?? e.start;
    const toStart = daysBetween(today, e.start), toEnd = daysBetween(today, end);
    if (e.kind === 'apply') {
      if (toEnd < 0 || toStart > 7) continue;
      const c = e.campaignId ? byId.get(e.campaignId) : null;
      const name = e.title.replace(/\s*접수$/, '');
      const range = e.start === end ? `${mdShort(end)} 마감` : `${mdShort(e.start)}~${mdShort(end)}`;
      const left = c ? pendingMedia(c) : [];
      const open = toStart <= 0;
      let text;
      if (left.length) {
        const who = left.length > 1 ? `${mediumName(left[0])} 외 ${left.length - 1}곳` : mediumName(left[0]);
        text = `${name} 접수가 ${range}인데, ${who} 소재 확인하셨나요?`;
      } else if (open) {
        if (toEnd > 3) continue;   // 소재가 다 승인됐거나 캠페인 없는 일정 — 마감 3일 전부터만 짚는다
        const tail = c ? ' 소재는 모두 승인돼 있어요.' : '';
        text = toEnd === 0 ? `${name} 접수가 오늘 마감이에요.${tail}` : `${name} 접수가 ${md(end)}에 마감돼요(${dday(toEnd)}).${tail}`;
      } else {
        text = `${name} 접수가 ${dday(toStart)}에 시작해요(${range}). 소재 전달 일정 확인하셨나요?`;
      }
      const days = open ? toEnd : toStart;
      out.push({ key: `${e.id}@${e.start}~${end}`, eventId: e.id, campaignId: e.campaignId ?? null, text, days, date: open ? end : e.start, urgent: open && toEnd <= 3, left });
    } else {
      if (e.done || toStart < 0 && toEnd < 0) continue;
      if (toStart > 3) continue;
      const when = toStart <= 0 ? (toEnd === 0 ? '오늘까지' : `${md(end)}까지`) : toStart === 1 ? '내일' : `${md(e.start)}에`;
      const what = KIND_LABEL[e.kind] && e.kind !== 'etc' ? `${KIND_LABEL[e.kind]} 「${e.title}」` : `「${e.title}」`;
      out.push({ key: `${e.id}@${e.start}~${end}`, eventId: e.id, campaignId: e.campaignId ?? null, text: `${when} ${what} 일정이 있어요${toStart > 1 ? `(${dday(toStart)})` : ''}. 준비됐나요?`, days: Math.max(0, toStart), date: toStart > 0 ? e.start : end, urgent: toStart <= 1, left: [] });
    }
  }
  // 순서: 급한 것(마감 3일 안·내일 일정) → 승인 안 된 소재가 남은 캠페인 → 가까운 날
  return out.filter(n => !acks[n.key]).sort((a, b) => (b.urgent - a.urgent) || ((b.left.length > 0) - (a.left.length > 0)) || a.days - b.days);
}

/** 사람이 넣는 일정 하나 — 빈 제목·잘못된 날짜를 거른다. 끝이 시작보다 앞이면 시작으로 맞춘다 */
export function makeEvent(input, id) {
  const title = String(input.title ?? '').trim();
  if (!title) return { error: '제목을 적어 주세요' };
  if (!isDate(input.start)) return { error: '시작 날짜를 골라 주세요' };
  const end = isDate(input.end) && input.end >= input.start ? input.end : input.start;
  const kind = KINDS.includes(input.kind) ? input.kind : 'etc';
  const ev = { id, title, start: input.start, end, kind };
  if (input.campaignId) ev.campaignId = input.campaignId;
  if (String(input.memo ?? '').trim()) ev.memo = String(input.memo).trim();
  if (input.done) ev.done = true;
  if (isTime(input.time)) ev.time = input.time;
  return { event: ev };
}

export const isTime = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
/** 「오전 10시」「오후 2:30」 */
export function timeLabel(t) {
  if (!isTime(t)) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : '시'}`;
}

/**
 * 12-07 구글 캘린더식 주 단위 배치 — 한 주(7일)에 걸친 일정을 칸 줄(lane)에 놓는다.
 *   여러 날 일정은 주 안에서 이어진 막대 하나(col·span), 주를 넘으면 cutL·cutR.
 *   순서: 시작이 이른 것 → 긴 것 → 시각 없는 것(종일) → 시각 순. 겹치지 않게 가장 위 빈 줄을 쓴다.
 */
export function weekLanes(events, days) {
  const first = days[0], last = days[days.length - 1];
  const segs = events
    .filter(e => e.start <= last && (e.end ?? e.start) >= first)
    .map(e => {
      const end = e.end ?? e.start;
      const s0 = e.start < first ? first : e.start, e0 = end > last ? last : end;
      return { ev: e, col: daysBetween(first, s0), span: daysBetween(s0, e0) + 1, cutL: e.start < first, cutR: end > last, multi: e.start !== end };
    })
    .sort((a, b) => a.col - b.col || b.span - a.span || (!!a.ev.time - !!b.ev.time) || String(a.ev.time ?? '').localeCompare(String(b.ev.time ?? '')) || a.ev.title.localeCompare(b.ev.title));
  const used = [];   // used[lane] = 그 줄에서 차지한 칸들
  for (const sg of segs) {
    let lane = 0;
    while ((used[lane] ??= new Set()) && [...Array(sg.span).keys()].some(i => used[lane].has(sg.col + i))) lane++;
    for (let i = 0; i < sg.span; i++) used[lane].add(sg.col + i);
    sg.lane = lane;
  }
  return segs;
}

/* ── 12-07 사용자 「기간 파악해서 캘린더에 넣어주는 기능」 ──
 *   글(공고 붙여 넣기 · 빠른 만들기 제목)에서 기간을 찾아 일정 값으로. 날짜 읽기는 공고 파서(core/brief.js)와 같은 규칙.
 *   - 「6.20(금)~7.2(수) 17시」 → 6.20~7.2, 시각 17:00(마감 시각)
 *   - 「12월 20일까지」 → 그날 하루
 *   - 표시 없는 날짜 하나(「회의 12/15」「12월 15일 회의」)도 그날로 — 제목 칸은 짧은 글이라 공고처럼 헷갈릴 일이 적다
 *   - 종류는 낱말로: 접수·채용·공채·모집 → 접수 기간 · 회의·미팅 → 회의 · 소재·전달·시안·납품 → 소재 전달
 *   못 찾으면 null */
export function periodFromText(text, today = iso(new Date())) {
  const t = String(text ?? '');
  if (!t.trim()) return null;
  const now = new Date(`${today}T00:00`);
  const r = extractRecruit(t, now);
  let start = r.startDate ?? r.deadline ?? null, end = r.deadline ?? null;
  if (!start) {
    const m = t.match(/(\d{4}\s?[-./년]\s?\d{1,2}\s?[-./월]\s?\d{1,2}\s?일?|\d{1,2}\s?월\s?\d{1,2}\s?일|(?<![\dA-Za-z.])\d{1,2}\s?[./]\s?\d{1,2}(?![\d.]))(\s?\([월화수목금토일]\))?/);
    const d = m && normDate(m[0], now);
    if (!d) return null;
    start = end = d;
  }
  if (!isDate(start)) return null;
  if (!isDate(end) || end < start) end = start;
  const kind = /회의|미팅|킥오프|리뷰/.test(t) ? 'meeting'
    : /소재|전달|시안|납품|보고/.test(t) ? 'deliver'
    : r.client || /접수|채용|공채|모집|지원/.test(t) ? 'apply' : null;
  const title = r.client ? `${r.client}${r.hiringType ? ` ${r.hiringType}` : ''} 접수` : '';
  const out = { start, end, kind, title };
  if (isTime(r.deadlineTime)) out.time = r.deadlineTime;
  return out;
}
