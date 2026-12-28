// 12-14 Windows 에서도 돌게 — 외부 프로그램(claude · python · Chrome) 실행 경로를 운영체제별로 고른다.
//   Mac/Linux 는 예전 그대로('claude', 'python3'). Windows 는 npm 이 까는 claude.cmd 를 shell 없이 못 띄워서(Node 18.20+)
//   claude.exe(네이티브 설치) → npm 전역 cli.js(node 로 실행) 순서로 찾는다. 인자에 긴 프롬프트가 들어가므로 shell:true 는 쓰지 않는다.
import { existsSync } from 'node:fs';
import path from 'node:path';

export const IS_WIN = process.platform === 'win32';
const pathDirs = () => String(process.env.PATH ?? process.env.Path ?? '').split(path.delimiter).filter(Boolean);

let _claude = null;
function resolveClaude() {
  if (!IS_WIN) return { cmd: 'claude', pre: [] };
  const home = process.env.USERPROFILE ?? '';
  const exes = [...pathDirs().map(d => path.join(d, 'claude.exe')), path.join(home, '.local', 'bin', 'claude.exe')];
  for (const f of exes) if (existsSync(f)) return { cmd: f, pre: [] };
  const npmDirs = [...pathDirs(), process.env.APPDATA ? path.join(process.env.APPDATA, 'npm') : ''].filter(Boolean);
  for (const d of npmDirs) for (const js of ['cli.js', 'cli.mjs']) {
    const f = path.join(d, 'node_modules', '@anthropic-ai', 'claude-code', js);
    if (existsSync(f)) return { cmd: process.execPath, pre: [f] };
  }
  return { cmd: 'claude', pre: [] };   // 못 찾으면 ENOENT → 앱이 「Claude Code 설치 필요」로 보여 준다
}
/** claude CLI 실행 — [명령, 인자] (Windows 는 claude.exe 또는 node cli.js) */
export function claudeCmd(args) { _claude ??= resolveClaude(); return [_claude.cmd, [..._claude.pre, ...args]]; }

/** 파이썬 실행 이름 — Windows 는 보통 python3 가 없다 */
export const PYTHON = process.env.PYTHON ?? (IS_WIN ? 'python' : 'python3');

/** 헤드리스 Chrome 경로(미리보기 렌더) */
export function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  if (IS_WIN) {
    const c = [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map(d => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    return c.find(existsSync) ?? c[0];
  }
  if (process.platform === 'linux') return 'google-chrome';
  return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
}
