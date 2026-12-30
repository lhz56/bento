// The pull request a command or tool has just opened, from what it printed.
import { execFile } from 'node:child_process';

const TOOL = /create_pull_request|pull_request_create|create_merge_request/;
const COMMAND = /(?:^|[\s;&|(])(?:gh\s+pr\s+create|glab\s+mr\s+create)\b/;
/** might this call open a pull request? */
export const opensPr = (tool, input) =>
  TOOL.test(String(tool)) ||
  COMMAND.test(typeof input === 'string' ? input : String(input?.command || input?.cmd || ''));

/** @returns {Promise<null | { url: string, number: number, title: string, body: string, base: string }>} */
export async function pullRequest({ tool_input: input = {}, tool_response = '', cwd }) {
  const said = typeof tool_response === 'string' ? tool_response : JSON.stringify(tool_response);
  const m = /https:\/\/[^\s"'\\<>]+\/(?:pull|pulls|merge_requests)\/(\d+)/.exec(said);
  if (!m) return null;
  const pr = {
    url: m[0],
    number: Number(m[1]),
    title: String(input.title || ''),
    body: String(input.body || input.description || ''),
    base: String(input.base || input.baseBranch || input.target_branch || ''),
  };
  if (!COMMAND.test(typeof input === 'string' ? input : String(input.command || ''))) return pr;
  // (its words are often in a file or a script, so ask the same tool that opened it)
  const out = await new Promise((r) =>
    execFile(
      'gh',
      ['pr', 'view', pr.url, '--json', 'title,body,baseRefName'],
      { cwd, timeout: 8000, windowsHide: true, env: { ...process.env, GH_PROMPT_DISABLED: '1' } },
      (e, o) => r(e ? '' : o),
    ),
  );
  try {
    const v = JSON.parse(String(out));
    return { ...pr, title: v.title || '', body: v.body || '', base: v.baseRefName || '' };
  } catch {
    return { ...pr, title: '', body: '' };
  }
}
