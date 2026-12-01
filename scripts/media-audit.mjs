#!/usr/bin/env node
// 매체 가이드 독립 검수(11-24 사용자 「다 돌리고 매체가이드 맞는지 돌리고 — 검수를 많이」) — AI 자유 시안(renderFree 의 *.audit.json)을
//   lint(core/lint.js)와 따로, 매체 JSON(core/media/*.json)의 규격 값을 직접 읽어 보드 8칸(+글자색)마다 ✓ / ✗ / – 로 다시 잰다.
//   lint 와 겹치는 칸도 일부러 다시 잰다(두 번째 의견). 판정은 숫자에서만 — 못 재면 「–」(사람 확인).
//
//   node scripts/media-audit.mjs <폴더 …> [--out 보고서.json] [--md 보고서.md]
//     폴더 아래(재귀) *.audit.json 을 모두 읽는다. 규격 = audit.specId
//
// 칸(보드 순서): 사이즈 · 포맷·용량 · 폰트 스타일 · 폰트 크기 · 폰트 웨이트 · 텍스트 갯수 · 폰트 영역 · 비주얼 영역 · 배경 컬러 · 글자색
//   11-27 AI 게이트 연결(server/freedesign.js gateIssues): ✗ 칸 중 lint·validate 가 이미 막는 칸(GATE_SKIP_ITEMS)과 샘플 틀 실측(src:'mold' — L2 참고)은 빼고 L0 반려 사유로.
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { MEDIA } from '../core/media.js';
import { colorDistance } from '../core/palette.js';

const argv = process.argv.slice(2); const opt = k => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const dirs = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1].startsWith('--')));

const specOf = id => { for (const m of MEDIA) { const s = (m.specs ?? []).find(x => x.id === id); if (s) return { s, m }; } return null; };
const ROLE_KO = { main: /메인/, sub: /서브/, detail: /상세|부가|직무/, date: /날짜|기간|상세|부가/, notice: /고지|안내/ };
const FIXED = /변경 불가|변경 금지|고정|수정 불가/;

function walk(d, out = []) { for (const f of readdirSync(d)) { const p = path.join(d, f); const st = statSync(p); if (st.isDirectory()) walk(p, out); else if (f.endsWith('.audit.json')) out.push(p); } return out; }

// 글자 굵기 — 최종 HTML 의 data-field 인라인 style(없으면 null)
function weightsOf(html) {
  const w = {}; for (const m of String(html ?? '').matchAll(/<[a-z]+\b[^>]*data-field="(\w+)"[^>]*style="([^"]*)"/gi)) { const fw = /font-weight\s*:\s*(\d+|bold|normal)/i.exec(m[2]); if (fw) w[m[1]] = fw[1] === 'bold' ? 700 : fw[1] === 'normal' ? 400 : +fw[1]; }
  return w;
}

// 게이트(L0 block)에 올리지 않는 칸 — 사이즈·텍스트 갯수·배경 컬러는 lint 가 막고, 포맷·용량은 내보내기 몫(GATE_SKIP_LINT), 폰트 스타일은 validateFreeHtml 이 막는다
export const GATE_SKIP_ITEMS = new Set(['사이즈', '포맷·용량', '텍스트 갯수', '배경 컬러', '폰트 스타일']);
export function mediaGateIssues(r, { lintCodes = [] } = {}) {
  return (r?.items ?? []).filter(i => i.ok === false && !GATE_SKIP_ITEMS.has(i.item) && i.src !== 'mold' && !(i.item === '글자색' && lintCodes.includes('color'))).map(i => `L0 매체 ${i.item}: ${i.msg} — 매체 가이드 값 그대로`);
}
export function auditOne(a) {
  const hit = specOf(a.specId); if (!hit) return null;
  const { s, m } = hit; const M = a.measure; const R = [];
  const add = (item, ok, msg) => R.push({ item, ok, msg });
  const addSrc = (src, item, ok, msg) => R.push({ item, ok, msg, src });   // src 'mold' = 공식 샘플 틀 실측(AI 에겐 L2 참고 — 게이트에 안 올림)
  if (!M) { add('측정', false, '측정 실패'); return { specId: a.specId, medium: m.id, items: R }; }
  const sc = s.exportScale ?? 1;
  // 1 사이즈
  if (s.w && s.h) add('사이즈', M.w === s.w * sc && M.h === s.h * sc, `${M.w}×${M.h} (규격 ${s.w * sc}×${s.h * sc})`); else add('사이즈', null, '규격 수치 없음');
  // 2 포맷·용량 — 용량 사다리로 맞춘 것(fitted)이 있으면 그 값
  const fmts = [].concat(s.format ?? m.format ?? []).map(x => String(x).toLowerCase());
  const bytes = a.fitted?.bytes ?? M.bytes, fmt = a.fitted ? 'jpg' : 'png';
  const kbOk = s.maxKB ? bytes / 1024 <= s.maxKB : true;
  add('포맷·용량', (!fmts.length || fmts.includes(fmt) || (fmt === 'jpg' && fmts.includes('jpeg'))) && kbOk, `${fmt} ${(bytes / 1024).toFixed(0)}KB${s.maxKB ? ` (상한 ${s.maxKB}KB)` : ''}${fmts.length ? ` · 허용 ${fmts.join('/')}` : ''}`);
  // 3 폰트 스타일
  const fr = s.fonts?.required === false ? null : (s.fonts?.required ?? m.fonts?.required ?? null);
  if (fr) add('폰트 스타일', String(M.fontFamily ?? '').toLowerCase().includes(String(fr).toLowerCase()), `${M.fontFamily} (규정 ${fr})`); else add('폰트 스타일', true, `자유 (${M.fontFamily})`);
  // 4 폰트 크기 — fontSizes(역할 → px) 고정 · textLimits minFontPx
  const fsz = s.fontSizes ? Object.entries(s.fontSizes).filter(([k, v]) => typeof v === 'number') : [];
  const moldRows = s.safeArea?.measuredFromTemplate?.mold?.rows ?? null;   // 규정 매체(글꼴 고정)는 틀 줄 크기도 고정 — 리멤버 48/28 · 카카오 46(두 줄 43)/38
  const fontFixed = !!(s.fonts?.required ?? m.fonts?.required) && s.fonts?.required !== false;
  if (fontFixed && moldRows && !fsz.length) for (const [role, v] of Object.entries(moldRows)) if (v.px) fsz.push([{ main: '메인문구', sub: '서브문구', detail: '상세문구', date: '상세문구' }[role] ?? role, v.px, role, s.mainTwoLine?.px && role === 'main' ? s.mainTwoLine.px : null]);
  const fixedSize = FIXED.test(String(m.fonts?.note ?? '') + String(s.fonts?.note ?? '') + (s.textLimits ?? []).map(t => t.note ?? '').join(' '));
  const sizeMsgs = []; let sizeOk = fsz.length || s.minFontPx || (s.textLimits ?? []).some(t => t.minFontPx) ? true : null;
  for (const t of M.texts ?? []) {
    const ent = fsz.find(([k]) => ROLE_KO[t.role]?.test(k));
    if (ent) { const want = ent[3] && t.lines > 1 ? ent[3] : ent[1]; const d = t.fontPx - want; const bad = fixedSize ? Math.abs(d) > 1 : d < -1; if (bad) { sizeOk = false; sizeMsgs.push(`${t.role} ${t.fontPx}px ≠ 규정 ${ent[0]} ${want}px${fixedSize ? '(변경 불가)' : ''}`); } }
    const mn = s.minFontPx ?? (s.textLimits ?? []).find(x => x.minFontPx)?.minFontPx;
    if (mn && t.fontPx < mn && t.role !== 'notice') { sizeOk = false; sizeMsgs.push(`${t.role} ${t.fontPx}px < 최소 ${mn}px`); }
  }
  add('폰트 크기', sizeOk, sizeMsgs.join(' · ') || (fsz.length ? `규정 ${fsz.map(([k, v]) => `${k} ${v}`).join(' · ')}${fixedSize ? ' (변경 불가)' : ''} 안` : sizeOk ? '최소 크기 안' : '규정 없음'));
  // 5 폰트 웨이트 — 매체 메모의 역할별 굵기(메인 Bold/SemiBold, 부가 Regular)
  const note = [m.fonts?.note, s.fonts?.note, ...(s.textLimits ?? []).map(t => `${t.field}: ${t.note ?? ''}`)].filter(Boolean).join(' / ');
  const W = weightsOf(a.html); const wantMain = /메인[^/]{0,20}(Bold|볼드)/i.test(note) ? (/SemiBold/i.test(note) ? 600 : 700) : null;
  const wantSub = /(서브|부가)[^/]{0,24}Regular/i.test(note) ? 400 : null;
  if (wantMain || wantSub) { const msgs = []; let ok = true;
    if (wantMain && W.main != null && Math.abs(W.main - wantMain) > 100) { ok = false; msgs.push(`main ${W.main} (규정 ${wantMain})`); }
    for (const r of ['sub', 'detail', 'date']) if (wantSub && W[r] != null && W[r] > 500) { ok = false; msgs.push(`${r} ${W[r]} (규정 Regular)`); }
    add('폰트 웨이트', ok, msgs.join(' · ') || `규정 메인 ${wantMain ?? '-'} · 부가 ${wantSub ?? '-'} 안`);
  } else add('폰트 웨이트', null, '규정 없음(자유)');
  // 6 텍스트 갯수 — lint 의 chars·lines 판정을 그대로 옮긴다(같은 계산을 두 번 하지 않는다)
  const lintIs = a.lint?.issues ?? []; const cnt = lintIs.filter(i => /chars|lines|main-client/.test(i.code));
  add('텍스트 갯수', cnt.length ? false : (s.textLimits ?? []).length ? true : null, cnt.map(i => i.msg).join(' · ') || ((s.textLimits ?? []).length ? '글자 수·줄 수 규정 안' : '규정 없음'));
  // 7 폰트 영역 — 템플릿 문구 열(textColumn)·카피 영역(copyArea) 밖으로 나간 글자
  const sa = s.safeArea ?? {}; const col = sa.measuredFromTemplate?.textColumn ?? null, ca = sa.copyArea ?? null;
  if (col || ca) { const box = ca ? { x: ca.x ?? 0, y: ca.y ?? 0, w: ca.w, h: ca.h } : { x: col.x, y: 0, w: col.w, h: s.h }; const tol = Math.max(4, s.w * 0.02);
    const out = (M.texts ?? []).filter(t => t.bbox.x < box.x - tol || t.bbox.x + t.bbox.w > box.x + box.w + tol || (ca && (t.bbox.y < box.y - tol || t.bbox.y + t.bbox.h > box.y + box.h + tol)));
    addSrc(ca ? 'official' : 'mold', '폰트 영역', !out.length, out.length ? out.map(t => `${t.role} x${Math.round(t.bbox.x)}~${Math.round(t.bbox.x + t.bbox.w)} (영역 x${box.x}~${box.x + box.w})`).join(' · ') : `템플릿 문구 영역 안(x${box.x}~${box.x + box.w})`);
  } else add('폰트 영역', lintIs.some(i => i.code === 'safe-area') ? false : null, lintIs.find(i => i.code === 'safe-area')?.msg ?? '영역 수치 없음(안전영역만)');
  // 8 비주얼 영역 — objectBox / 템플릿 이미지 영역에 KV 가 걸치는지(중심이 영역 안)
  const ib = s.objectBox ?? sa.measuredFromTemplate?.image ?? null; const kv = (M.objects ?? [])[0]?.bbox;
  if (ib && kv && ib.w && ib.h) { const ix = ib.x ?? 0, iy = ib.y ?? 0; const cx = kv.x + kv.w / 2, cy = kv.y + kv.h / 2;
    const inside = cx >= ix - 2 && cx <= ix + ib.w + 2 && cy >= iy - 2 && cy <= iy + ib.h + 2;
    addSrc(s.objectBox ? 'official' : 'mold', '비주얼 영역', inside, `KV 중심 (${Math.round(cx)},${Math.round(cy)}) · 템플릿 이미지 영역 x${ix} y${iy} ${ib.w}×${ib.h}`);
  } else add('비주얼 영역', null, ib ? 'KV 측정 없음' : '규정 없음(자유)');
  // 9 배경 컬러 — 금지색(lint bg-banned)
  const bb = lintIs.filter(i => /bg-banned/.test(i.code));
  add('배경 컬러', bb.length ? false : (m.backgroundColors?.banned?.length ? true : null), bb.map(i => i.msg).join(' · ') || (m.backgroundColors?.banned?.length ? `금지색 ${m.backgroundColors.banned.join(' ')} 아님` : '금지색 규정 없음'));
  // 10 글자색 — textColors 고정(main/sub)
  const tc = s.textColors ?? m.textColors;
  const choice = !s.textColors && tc?.main === '#000000' && (tc.sub ?? []).includes('#FFFFFF') ? ['#000000', '#FFFFFF'] : null;   // 리멤버 — 검정 또는 흰색 택1(11-27: 메인 검정·서브 흰색으로 읽던 것)
  if (choice) { const cs = (M.texts ?? []).filter(t => t.role !== 'notice' && t.color); const bad = cs.filter(t => !choice.some(c => colorDistance(t.color, c) < 0.04)); const one = new Set(cs.map(t => String(t.color).toUpperCase())).size <= 1;
    add('글자색', cs.length ? !bad.length && one : null, `${cs.map(t => `${t.role} ${t.color}`).join(' · ') || '?'} (규정 ${choice.join(' 또는 ')} 중 하나로 모든 글자 같은 색)`);
  } else if (tc?.main) { const mt = (M.texts ?? []).find(t => t.role === 'main'); const d = mt?.color ? colorDistance(mt.color, tc.main) : null;
    add('글자색', d == null ? null : d < 0.04, `main ${mt?.color ?? '?'} (규정 ${tc.main})`);
  } else add('글자색', null, '규정 없음');
  return { specId: a.specId, medium: m.id, items: R };
}

if (dirs.length && process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {   // CLI 로 돌릴 때만(renderer 가 import 할 때 argv 를 폴더로 오해하지 않게)
  const rows = [];
  for (const d of dirs) for (const f of walk(d)) { let a; try { a = JSON.parse(readFileSync(f, 'utf8')); } catch { continue; } const r = auditOne(a); if (r) rows.push({ file: f, ...r }); }
  const items = [...new Set(rows.flatMap(r => r.items.map(i => i.item)))];
  const tally = Object.fromEntries(items.map(it => [it, { ok: 0, bad: 0, na: 0 }]));
  for (const r of rows) for (const i of r.items) tally[i.item][i.ok === true ? 'ok' : i.ok === false ? 'bad' : 'na']++;
  const bySpec = {}; for (const r of rows) { const b = (bySpec[r.specId] ??= { n: 0, clean: 0, bad: {} }); b.n++; const bad = r.items.filter(i => i.ok === false); if (!bad.length) b.clean++; for (const i of bad) b.bad[i.item] = (b.bad[i.item] ?? 0) + 1; }
  const rep = { n: rows.length, clean: rows.filter(r => !r.items.some(i => i.ok === false)).length, tally, bySpec, rows };
  if (opt('--out')) writeFileSync(opt('--out'), JSON.stringify(rep, null, 1));
  const L = [`# 매체 가이드 독립 검수 — ${rows.length}안 · 전 칸 통과 ${rep.clean}`, '', '| 칸 | ✓ | ✗ | – |', '|---|---|---|---|', ...items.map(it => `| ${it} | ${tally[it].ok} | ${tally[it].bad} | ${tally[it].na} |`), '', '## 규격별', '', '| 규격 | 안 | 전 칸 통과 | 걸린 칸 |', '|---|---|---|---|', ...Object.entries(bySpec).map(([k, b]) => `| ${k} | ${b.n} | ${b.clean} | ${Object.entries(b.bad).map(([i, n]) => `${i} ${n}`).join(' · ') || '-'} |`), '', '## ✗ 목록', '', ...rows.flatMap(r => r.items.filter(i => i.ok === false).map(i => `- ${path.relative(process.cwd(), r.file).replace('.audit.json', '')} · **${i.item}** — ${i.msg}`))];
  if (opt('--md')) writeFileSync(opt('--md'), L.join('\n'));
  console.log(L.slice(0, 20).join('\n'));
}
