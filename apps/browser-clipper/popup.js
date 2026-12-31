import { extractActiveTabClip, validateClipperEndpointUrl } from './clipper-extract.js';

let lastClip = null;

function setStatus(message, isError = false) {
  const el = document.getElementById('status');
  if (!el) return;
  el.textContent = message;
  el.style.color = isError ? '#f87171' : '#86efac';
}

async function handleClipActiveTab() {
  if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) {
    setStatus('Chrome MV3 activeTab API unavailable in this environment.', true);
    return;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    setStatus('No active browser tab found.', true);
    return;
  }

  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (maxTitle, maxSel, maxExcerpt) => {
      const clean = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
      const sel = clean(window.getSelection?.()?.toString() ?? '', maxSel);
      const title = clean(document.title ?? '', maxTitle);
      const body = clean(document.body?.innerText ?? '', maxExcerpt);
      return {
        source: 'browser_clipper_mv3',
        capturedAtIso: new Date().toISOString(),
        url: window.location?.href ?? '',
        title,
        selection: sel,
        excerpt: sel || body,
      };
    },
    args: [240, 8000, 4000],
  });

  const captured = results?.[0]?.result;
  if (!captured) {
    setStatus('Unable to read active tab content.', true);
    return;
  }

  lastClip = captured;
  const preview = document.getElementById('clipPreview');
  if (preview) {
    preview.value = `${captured.title}\n${captured.url}\n\n${captured.excerpt}`.trim();
  }
  setStatus('Clipped active tab (nothing sent yet).');
}

async function handleSendClip() {
  const apiOrigin = document.getElementById('apiOrigin')?.value ?? '';
  const businessId = (document.getElementById('businessId')?.value ?? '').trim();
  const token = (document.getElementById('bearerToken')?.value ?? '').trim();
  const previewText = (document.getElementById('clipPreview')?.value ?? '').trim();

  const originCheck = validateClipperEndpointUrl(apiOrigin);
  if (!originCheck.ok) {
    setStatus(originCheck.error, true);
    return;
  }
  if (!businessId || !token) {
    setStatus('Business ID and ephemeral Bearer token are required.', true);
    return;
  }
  if (!previewText) {
    setStatus('Clip the active tab or enter a note first.', true);
    return;
  }

  const form = new FormData();
  form.append('title', lastClip?.title || 'Browser Clip');
  form.append('text', previewText);
  if (lastClip?.url) form.append('url', lastClip.url);
  form.append('channel', 'browser_clipper_mv3');

  const endpoint = `${originCheck.origin}/data-inbox/businesses/${encodeURIComponent(businessId)}/mobile-share`;
  setStatus('Sending to KEYFLOW Data Inbox…');

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    if (!res.ok) {
      setStatus(`Inbox rejected capture (HTTP ${res.status}).`, true);
      return;
    }
    setStatus('Captured safely in KEYFLOW OS Data Inbox.');
  } catch (err) {
    setStatus(err instanceof Error ? err.message : 'Network error sending capture', true);
  }
}

document.getElementById('clipBtn')?.addEventListener('click', () => {
  void handleClipActiveTab();
});
document.getElementById('sendBtn')?.addEventListener('click', () => {
  void handleSendClip();
});

// Keep extractActiveTabClip statically referenced for bundlers/auditors.
export { extractActiveTabClip };
