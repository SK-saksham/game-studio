/* SK Game Studio store SDK: injected into every game served by the Playstore.
   Tracks sessions, active play time, best score and runtime errors. */
(function () {
  var c = window.__GS; if (!c || c.preview) { window.GameStudio = window.GameStudio || { score: function () {}, event: function () {} }; return; }
  var sid = null, best = 0, pending = 0, lastTick = Date.now(), lastInput = Date.now(), ended = false;
  function post(path, body, beacon) {
    var data = JSON.stringify(body);
    if (beacon && navigator.sendBeacon) { try { navigator.sendBeacon(c.api + path, new Blob([data], { type: 'text/plain' })); return; } catch (e) {} }
    return fetch(c.api + path, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: data, keepalive: true }).then(function (r) { return r.json(); }).catch(function () {});
  }
  ['keydown', 'pointerdown', 'pointermove', 'touchstart'].forEach(function (e) { addEventListener(e, function () { lastInput = Date.now(); }, { passive: true }); });
  function tick() {
    var now = Date.now(), dt = (now - lastTick) / 1000; lastTick = now;
    // count only time while visible and the player did something in the last 60 s
    if (document.visibilityState === 'visible' && now - lastInput < 60000) pending += Math.min(dt, 12);
  }
  function flush(beacon) {
    tick(); if (!sid) return;
    var s = Math.round(pending); pending -= s;
    post('/api/sdk/beat', { sid: sid, seconds: s, score: best }, beacon);
  }
  post('/api/sdk/start', { gameId: c.gameId, version: c.version, deviceId: c.deviceId }).then(function (r) { if (r && r.sid) sid = r.sid; });
  setInterval(function () { flush(false); }, 10000);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(true); else lastTick = Date.now(); });
  addEventListener('pagehide', function () { if (!ended) { ended = true; flush(true); } });
  addEventListener('error', function (e) { post('/api/sdk/error', { gameId: c.gameId, version: c.version, deviceId: c.deviceId, message: String(e.message || 'error').slice(0, 300) }); });
  addEventListener('unhandledrejection', function (e) { post('/api/sdk/error', { gameId: c.gameId, version: c.version, deviceId: c.deviceId, message: 'Unhandled: ' + String(e.reason).slice(0, 280) }); });
  window.GameStudio = { score: function (n) { n = +n || 0; if (n > best) best = n; flush(false); }, event: function () {} };
})();
