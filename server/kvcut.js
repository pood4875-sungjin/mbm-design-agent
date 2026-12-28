// 바탕 있는 키비주얼 → 누끼본(12-10 사용자 「누끼를 따서 배경컬러라도 바꾼다던지 뭔가 여러 방식이 있을것 같은데」).
//   앱 AI 생성(/api/freedesign/jobs)에서도 서버가 scripts/kv-cut.py 로 누끼본을 만들어, 3안 중 한 안(지면 축 recolor)이 「원본 / 누끼」 두 장을 받는다.
//   흰 바탕만이 아니라 단색·단순 그라데이션 바탕도 다룬다. 품질 검사(잘림·헤일로·너덜한 가장자리)에 걸리면 ok:false — 그 방식은 쓰지 않는다.
//   파이썬(PIL)이 없거나 실패하면 ok:false(작업은 그대로 — 누끼 안만 빠진다).
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cutMeta } from '../core/whitecut.js';
import { PYTHON } from './platform.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = path.join(ROOT, 'scripts/kv-cut.py');
const CACHE = new Map(); const CACHE_MAX = 40;

// 누끼 대상이 될 수 있는 KV 인가(메타만으로 — 실제 판정은 스크립트 품질 검사)
export function cuttable(meta) {
  const f = meta?.field ?? {}; const kind = f.kind ?? meta?.kind;
  if (kind === 'cutout' || kind === 'texture' || kind === 'pattern') return false;
  return (f.opaque ?? 1) >= 0.5;
}

const run = (args, timeoutMs) => new Promise((res, rej) => execFile(PYTHON, args, { timeout: timeoutMs, maxBuffer: 1 << 20 }, (e, out, err) => e ? rej(new Error(String(err || e.message).slice(-300))) : res(String(out))));

// kv: { dataUrl, meta } → { ok, why[], info, dataUrl(누끼 PNG), meta(누끼 모양으로 다시 잡은 메타), bg }
export async function cutKv(kv, { timeoutMs = 20_000 } = {}) {
  if (!kv?.dataUrl) return { ok: false, why: ['키비주얼 없음'] };
  if (!cuttable(kv.meta)) return { ok: false, why: ['누끼 대상 아님(이미 누끼·질감·패턴)'] };
  const key = createHash('sha1').update(kv.dataUrl).digest('hex');
  if (CACHE.has(key)) return CACHE.get(key);
  const m = /^data:image\/([a-z+]+);base64,(.+)$/i.exec(kv.dataUrl);
  if (!m) return { ok: false, why: ['data URL 아님'] };
  const dir = mkdtempSync(path.join(tmpdir(), 'kvcut-'));
  let out;
  try {
    const src = path.join(dir, `kv.${m[1] === 'jpeg' ? 'jpg' : m[1].replace('+xml', '')}`), dst = path.join(dir, 'cut.png');
    writeFileSync(src, Buffer.from(m[2], 'base64'));
    const info = JSON.parse(String(await run([SCRIPT, src, dst], timeoutMs)).trim().split('\n').pop());
    out = info.ok
      ? { ok: true, why: [], info, bg: info.bg ?? null, dataUrl: `data:image/png;base64,${readFileSync(dst).toString('base64')}`, meta: cutMeta(kv.meta ?? {}, info) }
      : { ok: false, why: info.why ?? ['품질 미달'], info };
  } catch (e) { out = { ok: false, why: [`누끼 실패: ${String(e?.message ?? e).slice(0, 120)}`] }; }
  finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
  CACHE.set(key, out); if (CACHE.size > CACHE_MAX) CACHE.delete(CACHE.keys().next().value);
  return out;
}
