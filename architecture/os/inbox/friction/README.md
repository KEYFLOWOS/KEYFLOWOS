---
kind: inbox
writers: [human, local-dev-flight-recorder]
---

# Friction Packet Inbox

Captured founder/developer Flight Recorder packets land here when
`KEYFLOW_FRICTION_INBOX_DIR=architecture/os/inbox/friction` is enabled during
local development.

## Workflow (Obeys `architecture/os/OS.md` & `EXECUTION_CONTROL_STANDARD.md`)

1. Capture friction in-app with `Shift + Alt + .` (or automatic 5xx/slow/rage-click detectors).
2. Synthesize top-priority bounded Execution Packets:

   ```bash
   node scripts/os/friction-to-packets.mjs --top 3
   ```

3. Hand any synthesized packet to an agent on an `impl/*` branch:
   - Write a failing regression spec / eval fixture first (negative control).
   - Implement the minimal fix.
   - Open a PR for human review and merge (never auto-merge or auto-deploy).
4. Mark the friction cluster `SHIPPED` in `/admin/friction` with the commit SHA; after 72h with zero recurrences, mark `VERIFIED_RESOLVED` and archive the YAML packet.
