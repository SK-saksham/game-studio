// Parses LLM output that carries files in a delimiter format that survives code containing ``` fences:
//   === FILE: src/main.ts ===
//   ...content...
//   === END FILE ===
const SAFE = /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/;
function parseFiles(text, { exts = ['.ts', '.gd', '.tscn', '.json', '.md', '.txt'], maxFiles = 40, maxBytes = 400000 } = {}) {
  const files = {}, problems = []; const re = /^[ \t]*={3,}\s*FILE:\s*(.+?)\s*={3,}[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*={3,}\s*END FILE\s*={3,}/gm; let m, n = 0, total = 0;
  while ((m = re.exec(text))) {
    const p = m[1].replace(/^`+|`+$/g, '').replace(/^\.\//, ''); let body = m[2];
    const fence = body.match(/^\s*```[\w-]*\r?\n([\s\S]*?)\r?\n```\s*$/); if (fence) body = fence[1];
    if (!SAFE.test(p) || p.split('/').includes('..') || p.startsWith('/')) { problems.push('bad file path: ' + p); continue; }
    if (!exts.some(e => p.endsWith(e))) { problems.push('file type not allowed: ' + p); continue; }
    if (++n > maxFiles) { problems.push('too many files'); break; }
    total += body.length; if (total > maxBytes) { problems.push('output too large'); break; }
    files[p] = body.replace(/\s+$/, '') + '\n';
  }
  return { files, problems };
}
function stripFence(t) { const m = t.match(/```(?:json)?\s*([\s\S]*?)```/); return m ? m[1] : t; }
module.exports = { parseFiles, stripFence };
