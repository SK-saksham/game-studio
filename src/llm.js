// LLM client: Google Gemini (the only supported provider). Returns null if no key is configured (the studio then runs offline).
// Responses are streamed so long code generations never hit request timeouts.
//   GEMINI_API_KEY (or GOOGLE_API_KEY)  required
//   GEMINI_MODEL       model for planning/design/review   (default: gemini-flash-latest, always the newest Flash)
//   GEMINI_CODE_MODEL  model for writing/fixing game code (default: gemini-4-argon; falls back to GEMINI_MODEL if unavailable)
//   GEMINI_BASE_URL    override endpoint (used by tests)
const key = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
const provider = () => (key() ? 'gemini' : null);
async function* sse(res) {
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true }); let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line.startsWith('data:')) { const d = line.slice(5).trim(); if (d && d !== '[DONE]') { try { yield JSON.parse(d); } catch { /* partial */ } } } }
  }
}
// Network layer: retries transient failures, honours HTTPS_PROXY / HTTP_PROXY (Node's built-in fetch ignores them), and turns the
// unhelpful "fetch failed" into a message that says what is actually wrong (DNS, firewall, proxy, certificate...).
let dispatcher; const proxyUrl = () => process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || '';
function getDispatcher() { if (dispatcher !== undefined) return dispatcher; dispatcher = null; const p = proxyUrl(); if (p && !process.env.GEMINI_BASE_URL) { try { const { ProxyAgent } = require('undici'); dispatcher = new ProxyAgent(p); } catch { /* undici missing: direct */ } } return dispatcher; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
function netError(e) {
  const c = e.cause || e, code = c.code || c.name || '', msg = c.message || String(e);
  const hint = /ENOTFOUND|EAI_AGAIN/.test(code) ? 'DNS lookup failed: check your internet connection or DNS (try 8.8.8.8).'
    : /ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|CONNECT_TIMEOUT|TimeoutError/.test(code + msg) ? 'The connection timed out: a firewall, VPN or school/office network may be blocking generativelanguage.googleapis.com. If you use a proxy set HTTPS_PROXY=http://host:port. Also try NODE_OPTIONS=--dns-result-order=ipv4first.'
    : /ECONNREFUSED/.test(code) ? 'Connection refused: check GEMINI_BASE_URL (leave it unset) and any local proxy.'
    : /ECONNRESET|SOCKET|UND_ERR/.test(code + msg) ? 'The connection was reset: a proxy or antivirus may be interrupting HTTPS. Try another network.'
    : /CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(code + msg) ? 'Certificate error: your network inspects HTTPS. Set NODE_EXTRA_CA_CERTS=/path/to/your-company-ca.pem.' : 'Check your internet connection.';
  const err = new Error(`Cannot reach Google Gemini (${code || 'network error'}: ${msg}). ${hint}`); err.network = true; return err;
}
async function netFetch(url, init) {
  for (let attempt = 0; ; attempt++) {
    try { const d = getDispatcher(); return await fetch(url, d ? { ...init, dispatcher: d } : init); }
    catch (e) { const c = e.cause || e, code = (c.code || '') + (c.message || ''); if (attempt < 2 && /ECONNRESET|ETIMEDOUT|EAI_AGAIN|SOCKET|UND_ERR|ENETUNREACH/.test(code)) { await sleep(800 * (attempt + 1)); continue; } throw netError(e); }
  }
}
async function call(model, system, user, { maxTokens, images, onProgress, timeoutMs }) {
  const base = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
  const parts = [...images.map(i => ({ inlineData: { mimeType: i.mime || 'image/png', data: i.b64 } })), { text: user }];
  // Note: sampling parameters (temperature/top_p/top_k) are deprecated on the newest Gemini models, so they are not sent.
  const r = await netFetch(`${base}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, { method: 'POST', signal: AbortSignal.timeout(timeoutMs), headers: { 'x-goog-api-key': key(), 'content-type': 'application/json' }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: maxTokens } }) });
  if (!r.ok) { const e = new Error(`Gemini ${r.status} (${model}): ${(await r.text()).slice(0, 300)}`); e.status = r.status; throw e; }
  let out = '';
  for await (const ev of sse(r)) {
    if (ev.error) throw new Error('Gemini stream error: ' + JSON.stringify(ev.error).slice(0, 200));
    if (ev.promptFeedback && ev.promptFeedback.blockReason) throw new Error('Gemini blocked the prompt: ' + ev.promptFeedback.blockReason);
    const c = ev.candidates && ev.candidates[0]; if (!c || !c.content || !c.content.parts) continue;
    for (const p of c.content.parts) if (p.text && !p.thought) { out += p.text; onProgress && onProgress(out.length); }
  }
  return out;
}
/** @param opts {maxTokens, heavy (use the code model), images: [{mime,b64}], onProgress(chars), timeoutMs} */
async function complete(system, user, opts = {}) {
  if (!provider()) return null;
  const o = { maxTokens: opts.maxTokens || 8000, images: opts.images || [], onProgress: opts.onProgress, timeoutMs: opts.timeoutMs || 600000 };
  const fast = process.env.GEMINI_MODEL || 'gemini-flash-latest', model = opts.heavy ? (process.env.GEMINI_CODE_MODEL || 'gemini-4-argon') : fast;
  try { return await call(model, system, user, o); }
  catch (e) { if (model !== fast && (e.status === 404 || e.status === 400 || e.status === 403)) return call(fast, system, user, o); throw e; }
}
function extractJson(t) {
  const m = t.match(/```(?:json)?\s*([\s\S]*?)```/); const s = m ? m[1] : t;
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  return JSON.parse(s.slice(a, b + 1));
}
function extractHtml(t) {
  const m = t.match(/```(?:html)?\s*([\s\S]*?)```/); const s = (m ? m[1] : t).trim();
  const i = s.toLowerCase().indexOf('<!doctype'); return i >= 0 ? s.slice(i) : s;
}
/** Quick connectivity test: one tiny request. Returns {ok, model, ms} or {ok:false, error}. */
async function check() {
  if (!provider()) return { ok: false, error: 'GEMINI_API_KEY is not set.' }; const t0 = Date.now(), model = process.env.GEMINI_MODEL || 'gemini-flash-latest';
  try { await call(model, 'Reply with the single word OK.', 'ping', { maxTokens: 16, images: [], timeoutMs: 20000 }); return { ok: true, model, ms: Date.now() - t0 }; } catch (e) { return { ok: false, model, error: e.message.replace(/AIza[\w-]+/g, '***') }; }
}
module.exports = { complete, provider, extractJson, extractHtml, check };
