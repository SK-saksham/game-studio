// Automated store review: the "Play Protect" gate every game must pass before it's listed.
const crypto = require('crypto');
const { three } = require('./templates3d/shell');
const THREE_HASH = crypto.createHash('sha256').update(three).digest('hex');
const START = '/*THREE-VENDOR-START*/', END = '/*THREE-VENDOR-END*/';
// The bundled three.js is allowed only if byte-identical to the vendored copy; anything else in that block is checked normally.
function stripVendor(html) {
  const a = html.indexOf(START), b = html.indexOf(END);
  if (a < 0 || b < a) return html;
  const inner = html.slice(a + START.length, b);
  return crypto.createHash('sha256').update(inner).digest('hex') === THREE_HASH ? html.slice(0, a) + html.slice(b + END.length) : html;
}
function reviewHtml(html0) {
  const html = stripVendor(html0 || '');
  const problems = [];
  if (!html || html.length < 500) problems.push('Game file is empty or too small.');
  if (html0.length > 1_500_000) problems.push('Game exceeds the 1.5 MB size limit.');
  if (!/<canvas|<div|<body/i.test(html)) problems.push('No visible content (canvas or DOM) found.');
  const banned = [[/\bXMLHttpRequest\b/, 'XMLHttpRequest'], [/\bWebSocket\b/, 'WebSocket'], [/\bfetch\s*\(/, 'fetch() network call'], [/navigator\.sendBeacon/, 'sendBeacon'], [/\beval\s*\(/, 'eval()'], [/document\.cookie/, 'cookie access'], [/(?:src|href)\s*=\s*["']https?:\/\//i, 'external resource'], [/window\.(top|parent)\b/, 'access to the host page']];
  for (const [re, name] of banned) if (re.test(html)) problems.push('Policy violation: ' + name + ' is not allowed in store games.');
  return { passed: problems.length === 0, problems };
}
module.exports = { reviewHtml };
