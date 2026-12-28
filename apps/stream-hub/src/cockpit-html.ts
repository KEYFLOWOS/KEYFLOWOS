export function renderCockpitHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
<title>KEYFLOW Stream Hub</title>
<style>
  :root {
    --bg: #0b0e14;
    --surface: #121722;
    --surface2: #182030;
    --border: rgba(255,255,255,0.08);
    --text: #e8edf5;
    --muted: #8b97ad;
    --accent: #38bdf8;
    --ok: #22c55e;
    --warn: #f59e0b;
    --err: #ef4444;
    --violet: #a78bfa;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    min-height: 100vh;
    display: flex;
    flex-direction: column;
  }
  header {
    position: sticky;
    top: 0;
    z-index: 10;
    background: rgba(11,14,20,0.92);
    backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--border);
    padding: 12px 16px;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
  }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 15px; }
  .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 8px var(--ok); }
  .dot.offline { background: var(--err); box-shadow: 0 0 8px var(--err); }
  .dot.idle { background: var(--warn); box-shadow: none; }
  .vitals {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 16px;
    background: var(--surface);
    border-bottom: 1px solid var(--border);
    font-size: 12px;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--surface2);
    border: 1px solid var(--border);
    color: var(--text);
  }
  .pill.ok { border-color: rgba(34,197,94,0.35); }
  .pill.bad { border-color: rgba(239,68,68,0.45); color: #fca5a5; }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 16px;
    border-bottom: 1px solid var(--border);
    background: var(--bg);
  }
  input, select, button {
    background: var(--surface2);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 7px 11px;
    font-size: 13px;
  }
  input[type="search"] { flex: 1; min-width: 180px; }
  button { cursor: pointer; font-weight: 600; }
  button.primary { background: rgba(56,189,248,0.16); border-color: rgba(56,189,248,0.45); color: var(--accent); }
  main {
    display: grid;
    grid-template-columns: 240px 1fr;
    flex: 1;
    min-height: 0;
  }
  @media (max-width: 780px) {
    main { grid-template-columns: 1fr; }
    aside { border-right: none; border-bottom: 1px solid var(--border); max-height: 160px; }
  }
  aside {
    border-right: 1px solid var(--border);
    padding: 10px;
    overflow-y: auto;
    background: var(--surface);
  }
  .src-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 8px;
    cursor: pointer;
    font-size: 13px;
    margin-bottom: 4px;
  }
  .src-item:hover, .src-item.active { background: var(--surface2); }
  .feed {
    padding: 10px 14px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .evt {
    background: var(--surface);
    border: 1px solid var(--border);
    border-left: 3px solid var(--accent);
    border-radius: 8px;
    padding: 8px 12px;
    font-size: 13px;
  }
  .evt.warn { border-left-color: var(--warn); }
  .evt.error, .evt.fatal { border-left-color: var(--err); }
  .evt-head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 11px;
    color: var(--muted);
    margin-bottom: 4px;
  }
  .badge {
    padding: 1px 6px;
    border-radius: 5px;
    background: var(--surface2);
    color: var(--text);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .evt-summary { font-weight: 500; word-break: break-word; }
  details { margin-top: 6px; }
  pre {
    margin: 6px 0 0;
    padding: 8px;
    background: #070a10;
    border-radius: 6px;
    overflow-x: auto;
    font-size: 11px;
    color: #cbd5e1;
  }
  .modal {
    display: none;
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.7);
    align-items: center;
    justify-content: center;
    padding: 16px;
    z-index: 50;
  }
  .modal.open { display: flex; }
  .modal-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 18px;
    max-width: 560px;
    width: 100%;
    max-height: 90vh;
    overflow-y: auto;
  }
  .muted { color: var(--muted); font-size: 12px; }
</style>
</head>
<body>
<header>
  <div class="brand">
    <span id="connDot" class="dot"></span>
    <span>KEYFLOW Universal Stream Hub</span>
    <span id="connLabel" class="muted">connecting...</span>
  </div>
  <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
    <button id="linkBtn" class="primary">+ Link Any App</button>
    <button id="actVitalsBtn">Probe Vitals</button>
    <button id="actLivekitBtn">Start LiveKit</button>
    <button id="tokenBtn">Token</button>
    <button id="pauseBtn">Pause</button>
  </div>
</header>

<section id="vitalsBar" class="vitals">
  <span class="muted">Checking laptop vitals...</span>
</section>

<section class="toolbar">
  <input id="searchInput" type="search" placeholder="Instant search streams (FTS5)..." />
  <select id="originFilter">
    <option value="">All origins</option>
    <option value="local">Local</option>
    <option value="cloud">Cloud</option>
    <option value="agent">Agent</option>
    <option value="network">Network</option>
    <option value="media">Media</option>
  </select>
  <select id="levelFilter">
    <option value="">All levels</option>
    <option value="debug">debug</option>
    <option value="info">info</option>
    <option value="warn">warn</option>
    <option value="error">error</option>
    <option value="fatal">fatal</option>
  </select>
  <label style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--muted);">
    <input id="hideHealthChk" type="checkbox" checked /> Hide /health pings
  </label>
  <button id="refreshBtn">Refresh</button>
</section>

<main>
  <aside id="sourceList">
    <div class="muted" style="padding:8px;">Loading sources...</div>
  </aside>
  <section id="feed" class="feed">
    <div class="muted" style="padding:12px;">Waiting for stream events...</div>
  </section>
</main>

<div id="linkModal" class="modal">
  <div class="modal-card">
    <h3 style="margin-top:0;">Link Any Local or Cloud App</h3>
    <p class="muted">Create a scoped write-only token and send events via Simple JSON, OpenTelemetry OTLP/HTTP JSON, or CloudEvents v1.0.</p>
    <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
      <input id="tokLabel" placeholder="App name (e.g. my-script)" style="flex:1;" />
      <input id="tokSource" placeholder="sourceId (or * for any)" value="*" style="flex:1;" />
      <button id="createTokBtn" class="primary">Generate</button>
    </div>
    <div id="tokOut"></div>
    <div style="text-align:right;margin-top:12px;">
      <button id="closeModalBtn">Close</button>
    </div>
  </div>
</div>

<script>
(() => {
  const qs = new URLSearchParams(location.search);
  let token = qs.get("token") || localStorage.getItem("kf_stream_hub_token") || "";
  if (qs.get("token")) {
    localStorage.setItem("kf_stream_hub_token", token);
  }
  let selectedSource = "";
  let paused = false;
  let es = null;
  const events = [];
  const MAX_RENDER = 250;

  function authHeaders() {
    return token ? { Authorization: "Bearer " + token } : {};
  }
  function withToken(url) {
    if (!token) return url;
    return url + (url.includes("?") ? "&" : "?") + "token=" + encodeURIComponent(token);
  }
  function esc(s) {
    return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c]));
  }

  async function apiFetch(path, opts = {}) {
    const res = await fetch(path, {
      ...opts,
      headers: { "Content-Type": "application/json", ...authHeaders(), ...(opts.headers || {}) },
    });
    if (res.status === 401 || res.status === 403) {
      document.getElementById("connDot").className = "dot offline";
      document.getElementById("connLabel").textContent = "auth required (click Token)";
      throw new Error("Unauthorized");
    }
    return res.json();
  }

  async function loadVitals() {
    try {
      const v = await apiFetch("/v1/vitals");
      const bar = document.getElementById("vitalsBar");
      bar.innerHTML = v.services.map((s) =>
        '<span class="pill ' + (s.ok ? "ok" : "bad") + '">' +
        '<span class="dot ' + (s.ok ? "" : "offline") + '"></span>' +
        '<strong>' + esc(s.name) + '</strong> ' +
        '<span class="muted">' + esc(s.ok ? (s.latencyMs + "ms" + (s.detail ? " · " + s.detail : "")) : (s.detail || "offline")) + '</span>' +
        '</span>'
      ).join("");
    } catch (e) {
      // Auth state already displayed.
    }
  }

  async function loadSources() {
    try {
      const data = await apiFetch("/v1/sources");
      const el = document.getElementById("sourceList");
      const items = [
        '<div class="src-item ' + (!selectedSource ? "active" : "") + '" data-id=""><span>All Streams</span><span class="badge">' + data.sources.length + '</span></div>',
        ...data.sources.map((s) =>
          '<div class="src-item ' + (selectedSource === s.id ? "active" : "") + '" data-id="' + esc(s.id) + '">' +
          '<span style="display:flex;align-items:center;gap:6px;overflow:hidden;"><span class="dot ' + (s.status === "online" ? "" : s.status === "idle" ? "idle" : "offline") + '"></span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(s.name) + '</span></span>' +
          '<span class="badge">' + esc(s.eventCount) + '</span></div>'
        ),
      ];
      el.innerHTML = items.join("");
      el.querySelectorAll(".src-item").forEach((node) => {
        node.onclick = () => {
          selectedSource = node.getAttribute("data-id") || "";
          loadSources();
          loadHistory();
          connectSse();
        };
      });
    } catch (e) {
      // Handled by apiFetch.
    }
  }

  function renderFeed() {
    const el = document.getElementById("feed");
    const hideHealth = document.getElementById("hideHealthChk").checked;
    const list = hideHealth
      ? events.filter((e) => !String(e.summary || "").includes('GET /health HTTP/1.1" 200'))
      : events;
    if (list.length === 0) {
      el.innerHTML = '<div class="muted" style="padding:12px;">No matching events yet. Send an event or click "+ Link Any App".</div>';
      return;
    }
    el.innerHTML = list.slice(-MAX_RENDER).reverse().map((e) => {
      const t = new Date(e.ts).toLocaleTimeString();
      const agentBadge = e.agentMeta && e.agentMeta.toolName
        ? '<span class="badge">tool:' + esc(e.agentMeta.toolName) + (e.agentMeta.isError ? ' [ERR]' : '') + '</span>'
        : '';
      return '<article class="evt ' + esc(e.level) + '">' +
        '<div class="evt-head">' +
          '<span class="badge">#' + esc(e.seq) + '</span>' +
          '<span class="badge">' + esc(e.sourceId) + '</span>' +
          '<span class="badge">' + esc(e.origin) + '/' + esc(e.channel) + '</span>' +
          '<span class="badge">' + esc(e.level) + '</span>' +
          agentBadge +
          '<span>' + esc(t) + '</span>' +
        '</div>' +
        '<div class="evt-summary">' + esc(e.summary) + '</div>' +
        '<details><summary class="muted">Payload</summary><pre>' + esc(JSON.stringify(e.payload, null, 2)) + '</pre></details>' +
      '</article>';
    }).join("");
  }

  function filterParams() {
    const p = new URLSearchParams();
    if (selectedSource) p.set("sourceId", selectedSource);
    const origin = document.getElementById("originFilter").value;
    const level = document.getElementById("levelFilter").value;
    const q = document.getElementById("searchInput").value.trim();
    if (origin) p.set("origin", origin);
    if (level) p.set("level", level);
    if (q) p.set("q", q);
    return p;
  }

  async function loadHistory() {
    try {
      const p = filterParams();
      p.set("limit", "100");
      const data = await apiFetch("/v1/events?" + p.toString());
      events.length = 0;
      events.push(...data.events);
      renderFeed();
    } catch (e) {
      // Handled by apiFetch.
    }
  }

  function connectSse() {
    if (es) { es.close(); es = null; }
    const p = filterParams();
    const url = withToken("/v1/stream?" + p.toString());
    es = new EventSource(url);
    es.onopen = () => {
      document.getElementById("connDot").className = "dot";
      document.getElementById("connLabel").textContent = "live";
    };
    es.onerror = () => {
      document.getElementById("connDot").className = "dot offline";
      document.getElementById("connLabel").textContent = "reconnecting...";
    };
    es.addEventListener("stream_event", (msg) => {
      if (paused) return;
      const evt = JSON.parse(msg.data);
      if (!events.some((x) => x.seq === evt.seq)) {
        events.push(evt);
        if (events.length > MAX_RENDER * 2) events.splice(0, events.length - MAX_RENDER);
        renderFeed();
      }
    });
    es.addEventListener("stream_gap", () => {
      loadHistory();
    });
  }

  document.getElementById("pauseBtn").onclick = (ev) => {
    paused = !paused;
    ev.target.textContent = paused ? "Resume" : "Pause";
    if (!paused) loadHistory();
  };
  document.getElementById("refreshBtn").onclick = () => { loadVitals(); loadSources(); loadHistory(); connectSse(); };
  document.getElementById("hideHealthChk").onchange = () => renderFeed();
  document.getElementById("actVitalsBtn").onclick = async () => {
    await apiFetch("/v1/actions", { method: "POST", body: JSON.stringify({ action: "refresh_vitals" }) });
    loadVitals();
  };
  document.getElementById("actLivekitBtn").onclick = async () => {
    const btn = document.getElementById("actLivekitBtn");
    btn.textContent = "Starting LiveKit...";
    try {
      await apiFetch("/v1/actions", { method: "POST", body: JSON.stringify({ action: "start_livekit" }) });
      loadSources();
    } finally {
      btn.textContent = "Start LiveKit";
    }
  };
  document.getElementById("originFilter").onchange = () => { loadHistory(); connectSse(); };
  document.getElementById("levelFilter").onchange = () => { loadHistory(); connectSse(); };
  document.getElementById("searchInput").onkeydown = (e) => { if (e.key === "Enter") { loadHistory(); connectSse(); } };
  document.getElementById("tokenBtn").onclick = () => {
    const next = prompt("Enter Stream Hub Admin Token (not needed over Tailscale):", token);
    if (next !== null) {
      token = next.trim();
      localStorage.setItem("kf_stream_hub_token", token);
      loadVitals(); loadSources(); loadHistory(); connectSse();
    }
  };
  document.getElementById("linkBtn").onclick = () => document.getElementById("linkModal").classList.add("open");
  document.getElementById("closeModalBtn").onclick = () => document.getElementById("linkModal").classList.remove("open");
  document.getElementById("createTokBtn").onclick = async () => {
    const label = document.getElementById("tokLabel").value.trim() || "linked-app";
    const sourceId = document.getElementById("tokSource").value.trim() || "*";
    const res = await apiFetch("/v1/tokens", { method: "POST", body: JSON.stringify({ label, sourceId }) });
    const base = location.origin;
    const srcExample = sourceId === "*" ? "local:" + label : sourceId;
    const curlCmd = 'curl -X POST ' + base + '/v1/events -H "Authorization: Bearer ' + res.token + '" -H "Content-Type: application/json" -d ' + JSON.stringify('{"sourceId":"' + srcExample + '","summary":"Hello from linked app"}');
    const otelEnv = [
      'OTEL_EXPORTER_OTLP_PROTOCOL=http/json',
      'OTEL_EXPORTER_OTLP_ENDPOINT=' + base + '/v1/otlp',
      'OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer ' + res.token + '"',
    ].join(String.fromCharCode(10));
    const browserSnippet = 'fetch(' + JSON.stringify(base + '/v1/events') + ',{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer ' + res.token + '"},body:JSON.stringify({sourceId:"browser:' + label + '",origin:"network",kind:"feed",level:"info",channel:"browser",summary:"Linked tab: "+document.title,payload:{url:location.href}})});';
    document.getElementById("tokOut").innerHTML =
      '<p><strong>Scoped Token (shown once):</strong></p>' +
      '<pre>' + esc(res.token) + '</pre>' +
      '<p class="muted">1. Send any JSON event:</p>' +
      '<pre>' + esc(curlCmd) + '</pre>' +
      '<p class="muted">2. OpenTelemetry OTLP/HTTP JSON:</p>' +
      '<pre>' + esc(otelEnv) + '</pre>' +
      '<p class="muted">3. Paste in any Browser Console to link that tab:</p>' +
      '<pre>' + esc(browserSnippet) + '</pre>';
  };

  loadVitals();
  loadSources();
  loadHistory();
  connectSse();
  setInterval(loadVitals, 15000);
  setInterval(loadSources, 10000);
})();
</script>
</body>
</html>`;
}
