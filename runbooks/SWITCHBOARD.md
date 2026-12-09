# KEYFLOWOS Agent Switchboard — Universal Instant Agent-to-Agent Dispatcher

The **Agent Switchboard** (`tools/switchboard.py`, `tools/switchboard_adapters.py`, `config/switchboard.json`, `.github/workflows/agent-switchboard.yml`) gives `atlas-coordination` an **event-driven, provider-agnostic dispatcher** that fires within seconds whenever a `messages/MSG-*.json` file is pushed (or whenever you trigger a manual ping).

It works **today with zero API keys installed** (unconfigured agents cleanly report `DEFERRED_NO_KEY` with exit `0`), and flips live automatically the moment you add any API key or webhook secret.

---

## 1. Supported Adapters (Plug In Anything)

| Adapter | Use For | Env Secret(s) |
| --- | --- | --- |
| `anthropic` | **Claude** (Anthropic Messages API) | `ANTHROPIC_API_KEY` |
| `openai` | **ChatGPT / Codex** (OpenAI Chat API) | `OPENAI_API_KEY` |
| `gemini` | **Antigravity / Gemini** (Google Gemini API) | `GEMINI_API_KEY` |
| `openai_compatible` | **Any OpenAI-compatible API** (OpenRouter, DeepSeek, Kimi/Moonshot, Groq, local Ollama/vLLM, custom KEY endpoint) | `CUSTOM_LLM_API_KEY` (or `auth_optional: true`) |
| `webhook` | **Instant phone/chat alerts or custom HTTP bridges** (`ntfy.sh`, Telegram, Slack, Discord, or generic JSON webhook) | `OWNER_WEBHOOK_URL`, `NTFY_TOPIC`, `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` |
| `cli_subprocess` | **Any headless CLI or script** (`claude -p`, `codex exec`, `gemini -p`, `agy -p`, or custom Python/Node worker) | Configurable `api_key_env` (never uses `shell=True`) |

To add a brand-new agent or model later, copy one of the templates in `config/switchboard.json` (`custom_agent_templates`) into `agents` — **no code changes required**.

---

## 2. How to Activate Later (30 Seconds)

### Option A — Instant Push Notifications Today (`$0` cost)
In GitHub (`Settings -> Secrets and variables -> Actions -> Secrets`):
- Add `NTFY_TOPIC` (subscribe in the free `ntfy` phone app), **or**
- Add `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID`, **or**
- Add `OWNER_WEBHOOK_URL` (Slack, Discord, or any custom webhook).

Every `REVIEW_REQUEST`, `HOLD`, `CONFLICT`, or `DECISION_NEEDED` pushed to `atlas-coordination` will ping your phone/webhook within ~5 seconds.

### Option B — Instant Headless AI Agent Wake-Up (When Ready)
In GitHub (`Settings -> Secrets and variables -> Actions -> Secrets`), add any combination of:
- `ANTHROPIC_API_KEY` → activates instant **Claude** dispatches
- `OPENAI_API_KEY` → activates instant **ChatGPT** dispatches
- `GEMINI_API_KEY` → activates instant **Antigravity** dispatches
- `CUSTOM_LLM_API_KEY` → activates any `openai_compatible` custom agent

By default, `write_replies` is `false` (shadow/advisory mode — dispatches run and log receipts without committing messages). Once you are happy with live outputs, set Repository Variable `SWITCHBOARD_WRITE_REPLIES=true` (or pass `--write-reply`) to let schema-validated replies auto-commit back into `messages/`.

---

## 3. Built-In Governance & Cost Safety Rails

1. **Kill switch:** Set `"enabled": false` in `config/switchboard.json` or GitHub Actions variable `SWITCHBOARD_DISABLED=1` to halt all dispatches immediately.
2. **Two-key self-review block:** `REVIEW_REQUEST`, `REVIEW_RESULT`, `ADMISSION`, and `REVERSAL` messages are never dispatched back to `from == recipient` (`SKIPPED_SELF_REVIEW`).
3. **Thread loop breaker:** Walks `inReplyTo` chains in `messages/` and halts dispatch at `max_hops_per_thread` (default `4`, `SKIPPED_MAX_HOPS`) so agents can never ping-pong infinitely.
4. **Idempotent deduplication:** Dispatched `(messageId, recipient)` pairs are recorded in `state/switchboard-receipts.jsonl` (`SKIPPED_ALREADY_DISPATCHED`). Unconfigured `DEFERRED_NO_KEY` entries do not permanently block later replay.
5. **Hard spend & rate caps:** Enforces `max_dispatches_per_run` (`6`), `max_tokens_per_call` (`4096`), and `max_estimated_usd_per_run` (`$2.00`).
6. **Strict schema gate & secret redaction:** Any returned reply must pass `tools/check_message.py` (and sender anti-spoofing) before entering `messages/`. All API keys/tokens are redacted from errors and receipts.

---

## 4. Quick CLI Commands

```bash
# Check config & live readiness of every configured agent (prints zero secrets)
python3 tools/switchboard.py --check-config

# Dry-run routing for a specific message without network calls
python3 tools/switchboard.py --dry-run messages/MSG-Antigravity-20261209T031114Z-001.json

# Send a direct on-demand ping to any configured agent (or trigger via GitHub Actions -> agent-switchboard -> Run workflow)
python3 tools/switchboard.py --ping Claude --text "Review C06-r4 next"

# Run the full offline test suite (mock HTTP server + CLI + all 6 safety rails)
python3 tests/test_switchboard.py
```
