// Verifies the Gemini client against a local fake Gemini server: request shape, streaming, thought-part filtering, model fallback, no-key behaviour.
const http = require('http'), assert = require('assert');
(async () => {
  const seen = []; const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => { const body = JSON.parse(b); seen.push({ url: q.url, key: q.headers['x-goog-api-key'], body }); if (/gemini-4-argon/.test(q.url) && process.env.FAKE_NO_CODE_MODEL) { r.writeHead(404); return r.end('{"error":"model not found"}'); }
    r.writeHead(200, { 'content-type': 'text/event-stream' }); const ch = t => `data: ${JSON.stringify({ candidates: [{ content: { parts: t } }] })}\n\n`; r.write(ch([{ text: 'Hel' }])); r.write(ch([{ text: 'secret', thought: true }, { text: 'lo' }])); r.end(ch([{ text: '!' }])); }); });
  await new Promise(r => srv.listen(0, r)); process.env.GEMINI_BASE_URL = `http://127.0.0.1:${srv.address().port}`;
  const llm = require('../src/llm'); delete process.env.GEMINI_API_KEY; delete process.env.GOOGLE_API_KEY; assert.strictEqual(llm.provider(), null); assert.strictEqual(await llm.complete('s', 'u'), null);
  process.env.GEMINI_API_KEY = 'k123'; assert.strictEqual(llm.provider(), 'gemini'); let prog = 0;
  assert.strictEqual(await llm.complete('SYS', 'USER', { maxTokens: 123, onProgress: n => { prog = n; } }), 'Hello!'); assert.strictEqual(prog, 6);
  const q = seen[0]; assert(q.url.startsWith('/v1beta/models/gemini-flash-latest:streamGenerateContent?alt=sse')); assert.strictEqual(q.key, 'k123'); assert.strictEqual(q.body.systemInstruction.parts[0].text, 'SYS'); assert.strictEqual(q.body.contents[0].parts[0].text, 'USER'); assert.strictEqual(q.body.generationConfig.maxOutputTokens, 123); assert(!('temperature' in q.body.generationConfig));
  await llm.complete('s', 'u', { heavy: true }); assert(/gemini-4-argon/.test(seen[1].url));
  await llm.complete('s', 'u', { images: [{ mime: 'image/png', b64: 'AAA' }] }); assert.strictEqual(seen[2].body.contents[0].parts[0].inlineData.data, 'AAA');
  process.env.FAKE_NO_CODE_MODEL = '1'; assert.strictEqual(await llm.complete('s', 'u', { heavy: true }), 'Hello!'); assert(/gemini-flash-latest/.test(seen[seen.length - 1].url));
  console.log('GEMINI CLIENT TESTS PASSED'); srv.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
