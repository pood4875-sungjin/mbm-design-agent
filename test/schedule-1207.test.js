import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekLanes, timeLabel, campaignEvents, mergeEvents, nudges, monthGrid, eventsOn, makeEvent, pendingMedia, addDays, md } from '../core/schedule.js';

// 12-07 캘린더 + 비서 넛지 — 공고에서 읽은 접수 기간이 저절로 일정이 되고, 다가오면 비서가 짚는다.
const camp = (over = {}) => ({
  id: 'gs', context: { core: { client: 'GS에너지', hiringType: '신입 공채', startDate: '2026-06-20', deadline: '2026-07-02', deadlineTime: '17:00' } },
  media: ['jasoseol', 'blind'],
  artifacts: [
    { specId: 'jasoseol-pc-premium-popup-pc', status: 'approved' },
    { specId: 'blind-pc-banner', status: 'draft' },
  ],
  ...over,
});

test('campaign start/deadline become one apply event', () => {
  const [e] = campaignEvents([camp()]);
  assert.equal(e.id, 'auto:gs:apply');
  assert.equal(e.title, 'GS에너지 신입 공채 접수');
  assert.equal(e.start, '2026-06-20');
  assert.equal(e.end, '2026-07-02');
  assert.equal(e.time, '17:00');
  assert.deepEqual(campaignEvents([camp({ context: { core: { client: 'A' } } })]), [], '마감 없으면 일정 없음');
  const only = campaignEvents([camp({ context: { core: { client: 'B', deadline: '2026-07-02' } } })])[0];
  assert.equal(only.start, '2026-07-02', '시작 없으면 마감 하루');
});

test('overrides edit or hide auto events without touching the campaign; own events merge in', () => {
  const c = camp();
  const store = { events: [{ id: 'm1', title: '블라인드 소재 전달', start: '2026-06-18', kind: 'deliver' }], overrides: { 'auto:gs:apply': { end: '2026-07-05' } } };
  const ev = mergeEvents([c], store);
  assert.deepEqual(ev.map(e => e.id), ['m1', 'auto:gs:apply']);
  assert.equal(ev[1].end, '2026-07-05');
  assert.equal(ev[0].end, '2026-06-18');
  assert.equal(c.context.core.deadline, '2026-07-02', '캠페인 기록은 그대로');
  assert.equal(mergeEvents([c], { overrides: { 'auto:gs:apply': { hidden: true } } }).length, 0);
});

test('assistant nudges the medium whose creatives are not approved yet', () => {
  const c = camp();
  assert.deepEqual(pendingMedia(c), ['blind']);
  const ev = mergeEvents([c], {});
  const [n] = nudges(ev, [c], '2026-06-25');
  assert.equal(n.text, 'GS에너지 신입 공채 접수가 6.20~7.2인데, 블라인드 소재 확인하셨나요?');
  assert.equal(n.campaignId, 'gs');
  assert.equal(nudges(ev, [c], '2026-06-01').length, 0, '시작 7일보다 전이면 조용');
  assert.equal(nudges(ev, [c], '2026-07-03').length, 0, '마감 지나면 조용');
  assert.equal(nudges(ev, [c], '2026-06-25', { [n.key]: true }).length, 0, '확인했어요 누르면 다시 안 꺼냄');
});

test('all approved → deadline reminder; own events nudge 3 days ahead', () => {
  const c = camp({ artifacts: [{ specId: 'jasoseol-x', status: 'approved' }, { specId: 'blind-x', status: 'approved' }] });
  const store = { events: [{ id: 'm1', title: '최종 소재 전달', start: '2026-06-30', kind: 'deliver' }] };
  const list = nudges(mergeEvents([c], store), [c], '2026-06-29');
  assert.equal(list[0].text, '내일 소재 전달 「최종 소재 전달」 일정이 있어요. 준비됐나요?');
  assert.equal(list.length, 2);
  assert.equal(list.find(n => n.campaignId).text, 'GS에너지 신입 공채 접수가 7.2(목)에 마감돼요(D-3). 소재는 모두 승인돼 있어요.');
  assert.equal(nudges(mergeEvents([c], {}), [c], '2026-06-25').length, 0, '다 승인됐으면 마감 3일 전까지 조용');
  assert.equal(nudges(mergeEvents([], store), [], '2026-06-27')[0].text, '6.30(화)에 소재 전달 「최종 소재 전달」 일정이 있어요(D-3). 준비됐나요?');
});

test('month grid, day lookup and event validation', () => {
  const g = monthGrid(2026, 6);   // 2026-07 — 1일이 수요일
  assert.equal(g.length, 42);
  assert.equal(g[0].date, '2026-06-28');
  assert.equal(g[3].date, '2026-07-01');
  assert.ok(g[3].inMonth && !g[0].inMonth);
  const ev = mergeEvents([camp()], {});
  assert.equal(eventsOn(ev, '2026-06-30').length, 1);
  assert.equal(eventsOn(ev, '2026-07-03').length, 0);
  assert.equal(makeEvent({ title: '', start: '2026-07-01' }, 'x').error, '제목을 적어 주세요');
  assert.equal(makeEvent({ title: 'a', start: '2026-07-05', end: '2026-07-01' }, 'x').event.end, '2026-07-05');
  assert.equal(addDays('2026-03-31', 1), '2026-04-01');
  assert.equal(md('2026-07-02'), '7.2(목)');
});

test('campaign with unapproved creatives comes before a non-urgent own event', () => {
  const c = camp();
  const store = { events: [{ id: 'm1', title: '소재 회의', start: '2026-06-27', kind: 'meeting' }] };
  const list = nudges(mergeEvents([c], store), [c], '2026-06-25');
  assert.deepEqual(list.map(n => n.eventId), ['auto:gs:apply', 'm1']);
});

test('week lanes: multi-day bars span the week without overlapping; times read in Korean', () => {
  const days = ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'];
  const ev = [
    { id: 'a', title: '사내테스트', start: '2026-12-04', end: '2026-12-11' },
    { id: 'b', title: '자리 옮기는 날', start: '2026-12-08', end: '2026-12-08' },
    { id: 'c', title: '팀 회의', start: '2026-12-08', end: '2026-12-08', time: '10:00' },
    { id: 'd', title: '연차', start: '2026-12-11', end: '2026-12-15' },
  ];
  const segs = Object.fromEntries(weekLanes(ev, days).map(s => [s.ev.id, s]));
  assert.deepEqual([segs.a.col, segs.a.span, segs.a.cutL, segs.a.cutR, segs.a.lane], [0, 6, true, false, 0]);
  assert.deepEqual([segs.b.col, segs.b.lane], [2, 1]);
  assert.equal(segs.c.lane, 2, '종일 일정 아래에 시각 일정');
  assert.deepEqual([segs.d.col, segs.d.span, segs.d.cutR, segs.d.lane], [5, 2, true, 1]);
  assert.equal(timeLabel('10:00'), '오전 10시');
  assert.equal(timeLabel('14:30'), '오후 2:30');
  assert.equal(makeEvent({ title: 'x', start: '2026-12-08', time: '25:00' }, 'i').event.time, undefined);
});

test('periodFromText: 빠른 만들기 제목에서 기간·종류·시각을 읽는다(공고 파서와 같은 날짜 규칙)', async () => {
  const { periodFromText } = await import('../core/schedule.js');
  const T = '2026-12-07';
  assert.deepEqual(periodFromText('소재 전달 12.18~12.22', T), { start: '2026-12-18', end: '2026-12-22', kind: 'deliver', title: '' });
  assert.equal(periodFromText('블라인드 소재 12월 20일까지', T).start, '2026-12-20');
  assert.equal(periodFromText('회의 12/15', T).kind, 'meeting');
  const g = periodFromText('GS에너지 2025년 신입 공채. 접수 6.20(금)~7.2(수) 17시', T);
  assert.deepEqual([g.start, g.end, g.time, g.kind, g.title], ['2025-06-20', '2025-07-02', '17:00', 'apply', 'GS에너지 신입 공채 접수']);
  assert.equal(periodFromText('그냥 제목', T), null);
  assert.equal(periodFromText('v1.2 시안', T), null);   // 버전 번호는 날짜가 아니다
});

test('최근 캠페인 카드: 이름은 사이드바와 같은 순서 · 「N일 전」', async () => {
  const { recentName, agoKo } = await import('../app/recent.js');
  assert.equal(recentName({ context: { userName: '내 이름', core: { client: 'A' } } }), '내 이름');
  assert.equal(recentName({ context: { kind: 'recruit', core: { client: 'GS에너지', role: '일반' } } }), 'GS에너지 일반');
  const now = Date.parse('2026-12-07T12:00:00Z');
  assert.equal(agoKo('2026-12-07T11:59:40Z', now), '방금');
  assert.equal(agoKo('2026-12-07T09:00:00Z', now), '3시간 전');
  assert.equal(agoKo('2026-12-04T12:00:00Z', now), '3일 전');
  assert.equal(agoKo('2026-10-01T12:00:00Z', now), '2개월 전');
});

test('최근 캠페인 고정: 고정한 것 먼저(나중에 고정한 게 앞), 나머지는 최근 수정 순', async () => {
  const { orderRecent } = await import('../app/recent.js');
  const L = [{ id: 'a', savedAt: '2026-12-01' }, { id: 'b', savedAt: '2026-12-05' }, { id: 'c', savedAt: '2026-12-03' }, { id: 'd', savedAt: '2026-11-01' }];
  assert.deepEqual(orderRecent(L, []).map(x => x.id), ['b', 'c', 'a', 'd']);
  assert.deepEqual(orderRecent(L, ['d', 'a']).map(x => x.id), ['a', 'd', 'b', 'c']);
});
