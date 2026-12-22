# KEYFLOW OS Sovereign Clipper (Manifest V3 — UH-09)

Minimal-permission Chrome / Edge / Brave browser extension that lets a user explicitly clip leads, receipts, invoices, or notes from the currently active tab into KEYFLOW OS Data Inbox.

## Zero-Creep Privacy & Security Contract
- **Minimal Permissions Only:** `["activeTab", "scripting"]`. Zero `<all_urls>`, zero `host_permissions` wildcards, zero background service-worker scraping, zero `cookies`/`history`/`tabs` permissions.
- **User-Initiated Only:** Nothing runs on any page until the user clicks **Clip Active Tab**.
- **No Credential Persistence:** Ephemeral Bearer tokens stay in popup memory only and are never written to `localStorage`, `sessionStorage`, or `chrome.storage`.
- **Fail-Closed Transport:** Outbound uploads strictly require `https://` and block loopback, private RFC 1918, and cloud metadata (`169.254.169.254`) hosts.

## Load Unpacked (Chrome / Edge / Brave)
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `apps/browser-clipper/`.
3. Open any page, click the extension icon, click **Clip Active Tab**, review the extracted text, and click **Send to Inbox**.
