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
async function call(model, system, user, { maxTokens, images, onProgress, timeoutMs }) {
  const base = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com';
  const parts = [...images.map(i => ({ inlineData: { mimeType: i.mime || 'image/png', data: i.b64 } })), { text: user }];
  // Note: sampling parameters (temperature/top_p/top_k) are deprecated on the newest Gemini models, so they are not sent.
  const r = await fetch(`${base}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, { method: 'POST', signal: AbortSignal.timeout(timeoutMs), headers: { 'x-goog-api-key': key(), 'content-type': 'application/json' }, body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: maxTokens } }) });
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
module.exports = { complete, provider, extractJson, extractHtml };
