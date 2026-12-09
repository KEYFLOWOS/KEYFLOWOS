"""switchboard_adapters.py — Provider-agnostic transport adapters for the KEYFLOWOS Agent Switchboard.

Supports any agent backend with zero external SDK dependencies (Python 3.12 stdlib only):
  - anthropic         : Anthropic Messages API (Claude)
  - openai            : OpenAI Chat Completions API (ChatGPT / Codex)
  - openai_compatible : Any OpenAI-compatible endpoint (OpenRouter, DeepSeek, Kimi, Groq, Ollama, vLLM, KEY API)
  - gemini            : Google Gemini generateContent API (Antigravity / Gemini)
  - webhook           : Instant notifications / custom HTTP webhooks (generic JSON, ntfy, Telegram, Slack, Discord)
  - cli_subprocess    : Any headless CLI runner (claude -p, codex exec, gemini -p, agy -p, or custom script)

Security guarantees:
  - Never hardcodes credentials; reads exclusively from configured env var names.
  - Redacts any secret value from all error messages and receipts.
  - Fails gracefully with status='DEFERRED_NO_KEY' when an API key / webhook is not configured yet.
  - Uses argv list execution (shell=False) for CLI subprocesses to prevent shell injection.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class AdapterResult:
    agent: str
    adapter: str
    status: str  # DISPATCHED | DEFERRED_NO_KEY | SKIPPED_DISABLED | DRY_RUN | FAILED
    model: str = ""
    latency_ms: int = 0
    raw_text: str = ""
    parsed_reply: Optional[Dict[str, Any]] = None
    input_tokens: int = 0
    output_tokens: int = 0
    estimated_usd: float = 0.0
    detail: str = ""
    error: str = ""
    extra: Dict[str, Any] = field(default_factory=dict)


def redact_secrets(text: str, secrets: List[str]) -> str:
    """Scrub any known secret strings from logs or error details."""
    out = text or ""
    for sec in secrets:
        if sec and len(sec) >= 4:
            out = out.replace(sec, "[REDACTED]")
    # Also redact common query param patterns (?key=...)
    out = re.sub(r"([?&](?:key|token|api_key)=)[^&\s]+", r"\1[REDACTED]", out, flags=re.IGNORECASE)
    return out


def extract_json_object(text: str) -> Optional[Dict[str, Any]]:
    """Best-effort extraction of a peopleworks.atlas.message.v1 JSON object from model output."""
    if not text:
        return None
    stripped = text.strip()
    # Direct JSON
    if stripped.startswith("{"):
        try:
            obj = json.loads(stripped)
            if isinstance(obj, dict):
                return obj
        except Exception:
            pass
    # Fenced ```json ... ``` block
    m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", stripped, flags=re.DOTALL | re.IGNORECASE)
    if m:
        try:
            obj = json.loads(m.group(1))
            if isinstance(obj, dict):
                return obj
        except Exception:
            pass
    # First outermost braces fallback
    first = stripped.find("{")
    last = stripped.rfind("}")
    if first != -1 and last > first:
        try:
            obj = json.loads(stripped[first : last + 1])
            if isinstance(obj, dict):
                return obj
        except Exception:
            pass
    return None


def estimate_cost(in_tok: int, out_tok: int, cfg: Dict[str, Any]) -> float:
    cin = float(cfg.get("cost_per_1m_input_usd", 0.0) or 0.0)
    cout = float(cfg.get("cost_per_1m_output_usd", 0.0) or 0.0)
    return round((in_tok / 1_000_000.0) * cin + (out_tok / 1_000_000.0) * cout, 6)


def _http_post_json(
    url: str,
    payload: Any,
    headers: Dict[str, str],
    timeout: int,
    secrets: List[str],
    raw_bytes: Optional[bytes] = None,
) -> Dict[str, Any]:
    body = raw_bytes if raw_bytes is not None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url=url, data=body, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status_code = resp.getcode()
            resp_bytes = resp.read()
            resp_text = resp_bytes.decode("utf-8", errors="replace")
            try:
                parsed = json.loads(resp_text) if resp_text.strip() else {}
            except Exception:
                parsed = {"raw": resp_text}
            return {"ok": 200 <= status_code < 300, "status_code": status_code, "data": parsed, "text": resp_text}
    except urllib.error.HTTPError as e:
        err_body = ""
        try:
            err_body = e.read().decode("utf-8", errors="replace")[:500]
        except Exception:
            pass
        return {
            "ok": False,
            "status_code": e.code,
            "error": redact_secrets(f"HTTP {e.code}: {err_body}", secrets),
        }
    except Exception as e:  # noqa: BLE001
        return {
            "ok": False,
            "status_code": 0,
            "error": redact_secrets(f"{type(e).__name__}: {e}", secrets),
        }


def resolve_secret(env_name: str, env: Dict[str, str]) -> str:
    if not env_name:
        return ""
    return (env.get(env_name) or "").strip()


def check_agent_readiness(agent_name: str, cfg: Dict[str, Any], env: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
    """Return non-secret readiness status for an agent entry."""
    env_map = env if env is not None else dict(os.environ)
    adapter = cfg.get("adapter", "")
    if not cfg.get("enabled", True):
        return {"agent": agent_name, "adapter": adapter, "ready": False, "state": "DISABLED", "reason": "disabled in config"}

    if adapter == "webhook":
        has_url = bool(resolve_secret(cfg.get("webhook_url_env", ""), env_map))
        has_ntfy = bool(resolve_secret(cfg.get("ntfy_topic_env", ""), env_map))
        has_tg = bool(
            resolve_secret(cfg.get("telegram_bot_token_env", ""), env_map)
            and resolve_secret(cfg.get("telegram_chat_id_env", ""), env_map)
        )
        if has_url or has_ntfy or has_tg:
            channels = [c for c, ok in [("webhook_url", has_url), ("ntfy", has_ntfy), ("telegram", has_tg)] if ok]
            return {"agent": agent_name, "adapter": adapter, "ready": True, "state": "READY", "reason": f"channels={','.join(channels)}"}
        return {
            "agent": agent_name,
            "adapter": adapter,
            "ready": False,
            "state": "DEFERRED_NO_KEY",
            "reason": "no webhook/ntfy/telegram env vars set",
        }

    key_env = cfg.get("api_key_env", "")
    auth_optional = bool(cfg.get("auth_optional", False))
    if adapter == "cli_subprocess":
        cmd = cfg.get("command") or []
        if not cmd:
            return {"agent": agent_name, "adapter": adapter, "ready": False, "state": "MISCONFIGURED", "reason": "empty command"}
        if key_env and not auth_optional and not resolve_secret(key_env, env_map):
            return {"agent": agent_name, "adapter": adapter, "ready": False, "state": "DEFERRED_NO_KEY", "reason": f"missing env {key_env}"}
        return {"agent": agent_name, "adapter": adapter, "ready": True, "state": "READY", "reason": f"cli={cmd[0]}"}

    if auth_optional and not key_env:
        return {"agent": agent_name, "adapter": adapter, "ready": True, "state": "READY", "reason": "auth_optional=true"}
    if key_env and resolve_secret(key_env, env_map):
        return {"agent": agent_name, "adapter": adapter, "ready": True, "state": "READY", "reason": f"env {key_env} present"}
    return {
        "agent": agent_name,
        "adapter": adapter,
        "ready": False,
        "state": "DEFERRED_NO_KEY",
        "reason": f"missing env {key_env or '<unset>'}",
    }


def dispatch_to_agent(
    agent_name: str,
    cfg: Dict[str, Any],
    prompt: str,
    message_obj: Dict[str, Any],
    timeout_seconds: int = 90,
    max_tokens_cap: int = 4096,
    dry_run: bool = False,
    env: Optional[Dict[str, str]] = None,
) -> AdapterResult:
    """Dispatch a prompt/message to any configured agent adapter."""
    env_map = env if env is not None else dict(os.environ)
    adapter = cfg.get("adapter", "")
    model = cfg.get("model", "")

    if not cfg.get("enabled", True):
        return AdapterResult(agent=agent_name, adapter=adapter, status="SKIPPED_DISABLED", model=model, detail="agent disabled in config")

    readiness = check_agent_readiness(agent_name, cfg, env_map)
    if dry_run:
        return AdapterResult(
            agent=agent_name,
            adapter=adapter,
            status="DRY_RUN",
            model=model,
            detail=f"dry-run ({readiness['state']}: {readiness['reason']})",
        )

    if not readiness["ready"]:
        return AdapterResult(
            agent=agent_name,
            adapter=adapter,
            status=readiness["state"],
            model=model,
            detail=readiness["reason"],
        )

    max_tokens = min(int(cfg.get("max_tokens", max_tokens_cap)), int(max_tokens_cap))
    sys_prompt = cfg.get("system_prompt", "")
    t0 = time.monotonic()

    if adapter == "anthropic":
        res = _dispatch_anthropic(agent_name, cfg, sys_prompt, prompt, max_tokens, timeout_seconds, env_map)
    elif adapter in ("openai", "openai_compatible"):
        res = _dispatch_openai_compat(agent_name, cfg, sys_prompt, prompt, max_tokens, timeout_seconds, env_map)
    elif adapter == "gemini":
        res = _dispatch_gemini(agent_name, cfg, sys_prompt, prompt, max_tokens, timeout_seconds, env_map)
    elif adapter == "webhook":
        res = _dispatch_webhook(agent_name, cfg, prompt, message_obj, timeout_seconds, env_map)
    elif adapter == "cli_subprocess":
        res = _dispatch_cli(agent_name, cfg, sys_prompt, prompt, timeout_seconds, env_map)
    else:
        res = AdapterResult(agent=agent_name, adapter=adapter, status="FAILED", model=model, error=f"unknown adapter: {adapter}")

    res.latency_ms = int((time.monotonic() - t0) * 1000)
    return res


def _dispatch_anthropic(
    agent: str, cfg: Dict[str, Any], sys_prompt: str, prompt: str, max_tokens: int, timeout: int, env: Dict[str, str]
) -> AdapterResult:
    api_key = resolve_secret(cfg.get("api_key_env", "ANTHROPIC_API_KEY"), env)
    model = cfg.get("model", "claude-sonnet-4-6")
    url = cfg.get("base_url", "https://api.anthropic.com/v1/messages")
    payload: Dict[str, Any] = {
        "model": model,
        "max_tokens": max_tokens,
        "messages": [{"role": "user", "content": prompt}],
    }
    if sys_prompt:
        payload["system"] = sys_prompt
    headers = {
        "Content-Type": "application/json",
        "x-api-key": api_key,
        "anthropic-version": cfg.get("anthropic_version", "2023-06-01"),
    }
    headers.update(cfg.get("extra_headers") or {})
    r = _http_post_json(url, payload, headers, timeout, [api_key])
    if not r["ok"]:
        return AdapterResult(agent=agent, adapter="anthropic", status="FAILED", model=model, error=r.get("error", "request failed"))
    data = r["data"]
    blocks = data.get("content") or []
    text = "\n".join(b.get("text", "") for b in blocks if isinstance(b, dict) and b.get("type") == "text").strip()
    usage = data.get("usage") or {}
    in_tok = int(usage.get("input_tokens", 0) or 0)
    out_tok = int(usage.get("output_tokens", 0) or 0)
    return AdapterResult(
        agent=agent,
        adapter="anthropic",
        status="DISPATCHED",
        model=model,
        raw_text=text,
        parsed_reply=extract_json_object(text),
        input_tokens=in_tok,
        output_tokens=out_tok,
        estimated_usd=estimate_cost(in_tok, out_tok, cfg),
        detail=f"http={r['status_code']}",
    )


def _dispatch_openai_compat(
    agent: str, cfg: Dict[str, Any], sys_prompt: str, prompt: str, max_tokens: int, timeout: int, env: Dict[str, str]
) -> AdapterResult:
    adapter = cfg.get("adapter", "openai")
    api_key = resolve_secret(cfg.get("api_key_env", ""), env)
    model = cfg.get("model", "gpt-5")
    url = cfg.get("base_url", "https://api.openai.com/v1/chat/completions")
    messages = []
    if sys_prompt:
        messages.append({"role": "system", "content": sys_prompt})
    messages.append({"role": "user", "content": prompt})
    payload = {
        "model": model,
        "max_tokens": max_tokens,
        "messages": messages,
    }
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    headers.update(cfg.get("extra_headers") or {})
    r = _http_post_json(url, payload, headers, timeout, [api_key])
    if not r["ok"]:
        return AdapterResult(agent=agent, adapter=adapter, status="FAILED", model=model, error=r.get("error", "request failed"))
    data = r["data"]
    choices = data.get("choices") or []
    text = ""
    if choices and isinstance(choices[0], dict):
        msg_obj = choices[0].get("message") or {}
        text = (msg_obj.get("content") or "").strip()
    usage = data.get("usage") or {}
    in_tok = int(usage.get("prompt_tokens", 0) or 0)
    out_tok = int(usage.get("completion_tokens", 0) or 0)
    return AdapterResult(
        agent=agent,
        adapter=adapter,
        status="DISPATCHED",
        model=model,
        raw_text=text,
        parsed_reply=extract_json_object(text),
        input_tokens=in_tok,
        output_tokens=out_tok,
        estimated_usd=estimate_cost(in_tok, out_tok, cfg),
        detail=f"http={r['status_code']}",
    )


def _dispatch_gemini(
    agent: str, cfg: Dict[str, Any], sys_prompt: str, prompt: str, max_tokens: int, timeout: int, env: Dict[str, str]
) -> AdapterResult:
    api_key = resolve_secret(cfg.get("api_key_env", "GEMINI_API_KEY"), env)
    model = cfg.get("model", "gemini-2.5-pro")
    url_tpl = cfg.get("base_url", "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent")
    url = url_tpl.format(model=urllib.parse.quote(model, safe=""))
    sep = "&" if "?" in url else "?"
    full_url = f"{url}{sep}key={urllib.parse.quote(api_key, safe='')}"
    payload: Dict[str, Any] = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"maxOutputTokens": max_tokens},
    }
    if sys_prompt:
        payload["systemInstruction"] = {"parts": [{"text": sys_prompt}]}
    headers = {"Content-Type": "application/json"}
    headers.update(cfg.get("extra_headers") or {})
    r = _http_post_json(full_url, payload, headers, timeout, [api_key])
    if not r["ok"]:
        return AdapterResult(agent=agent, adapter="gemini", status="FAILED", model=model, error=r.get("error", "request failed"))
    data = r["data"]
    cands = data.get("candidates") or []
    text = ""
    if cands and isinstance(cands[0], dict):
        parts = ((cands[0].get("content") or {}).get("parts")) or []
        text = "\n".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()
    meta = data.get("usageMetadata") or {}
    in_tok = int(meta.get("promptTokenCount", 0) or 0)
    out_tok = int(meta.get("candidatesTokenCount", 0) or 0)
    return AdapterResult(
        agent=agent,
        adapter="gemini",
        status="DISPATCHED",
        model=model,
        raw_text=text,
        parsed_reply=extract_json_object(text),
        input_tokens=in_tok,
        output_tokens=out_tok,
        estimated_usd=estimate_cost(in_tok, out_tok, cfg),
        detail=f"http={r['status_code']}",
    )


def _dispatch_webhook(
    agent: str, cfg: Dict[str, Any], prompt: str, message_obj: Dict[str, Any], timeout: int, env: Dict[str, str]
) -> AdapterResult:
    sent_channels: List[str] = []
    errors: List[str] = []
    secrets: List[str] = []

    mid = message_obj.get("messageId", "unknown")
    mtype = message_obj.get("type", "MESSAGE")
    sender = message_obj.get("from", "unknown")
    summary = message_obj.get("summary", "")
    short_line = f"[KEYFLOWOS {mtype}] {sender} -> {', '.join(message_obj.get('to') or [])} | {mid}: {summary[:300]}"

    # 1. Generic / Slack / Discord webhook URL
    wurl = resolve_secret(cfg.get("webhook_url_env", ""), env)
    if wurl:
        secrets.append(wurl)
        fmt = cfg.get("webhook_format", "auto")
        if fmt == "slack" or (fmt == "auto" and "hooks.slack.com" in wurl):
            payload: Dict[str, Any] = {"text": short_line}
        elif fmt == "discord" or (fmt == "auto" and "discord.com/api/webhooks" in wurl):
            payload = {"content": short_line[:1900]}
        else:
            payload = {
                "event": "keyflowos.switchboard.ping",
                "agent": agent,
                "message": message_obj,
                "summary_line": short_line,
            }
        r = _http_post_json(wurl, payload, {"Content-Type": "application/json"}, timeout, secrets)
        if r["ok"]:
            sent_channels.append("webhook_url")
        else:
            errors.append(f"webhook_url: {r.get('error')}")

    # 2. ntfy.sh instant push notification
    ntfy_topic = resolve_secret(cfg.get("ntfy_topic_env", ""), env)
    if ntfy_topic:
        secrets.append(ntfy_topic)
        ntfy_base = cfg.get("ntfy_base_url", "https://ntfy.sh").rstrip("/")
        ntfy_url = ntfy_topic if ntfy_topic.startswith(("http://", "https://")) else f"{ntfy_base}/{urllib.parse.quote(ntfy_topic, safe='')}"
        headers = {
            "Title": f"KEYFLOWOS {mtype} from {sender}",
            "Priority": "high" if mtype in ("HOLD", "DECISION_NEEDED", "CONFLICT") else "default",
            "Tags": "robot,incoming_envelope",
            "Content-Type": "text/plain; charset=utf-8",
        }
        r = _http_post_json(ntfy_url, None, headers, timeout, secrets, raw_bytes=short_line.encode("utf-8"))
        if r["ok"]:
            sent_channels.append("ntfy")
        else:
            errors.append(f"ntfy: {r.get('error')}")

    # 3. Telegram Bot API
    tg_token = resolve_secret(cfg.get("telegram_bot_token_env", ""), env)
    tg_chat = resolve_secret(cfg.get("telegram_chat_id_env", ""), env)
    if tg_token and tg_chat:
        secrets.extend([tg_token, tg_chat])
        tg_base = cfg.get("telegram_base_url", "https://api.telegram.org").rstrip("/")
        tg_url = f"{tg_base}/bot{tg_token}/sendMessage"
        r = _http_post_json(tg_url, {"chat_id": tg_chat, "text": short_line}, {"Content-Type": "application/json"}, timeout, secrets)
        if r["ok"]:
            sent_channels.append("telegram")
        else:
            errors.append(f"telegram: {r.get('error')}")

    if sent_channels and not errors:
        return AdapterResult(agent=agent, adapter="webhook", status="DISPATCHED", detail=f"sent={','.join(sent_channels)}")
    if sent_channels and errors:
        return AdapterResult(
            agent=agent,
            adapter="webhook",
            status="DISPATCHED",
            detail=f"partial sent={','.join(sent_channels)}",
            error="; ".join(errors),
        )
    return AdapterResult(agent=agent, adapter="webhook", status="FAILED", error="; ".join(errors) or "no channel sent")


def _dispatch_cli(
    agent: str, cfg: Dict[str, Any], sys_prompt: str, prompt: str, timeout: int, env: Dict[str, str]
) -> AdapterResult:
    cmd = list(cfg.get("command") or [])
    if not cmd:
        return AdapterResult(agent=agent, adapter="cli_subprocess", status="FAILED", error="empty command")
    run_timeout = int(cfg.get("timeout_seconds", timeout))
    api_key = resolve_secret(cfg.get("api_key_env", ""), env)
    full_input = f"{sys_prompt}\n\n{prompt}" if sys_prompt else prompt
    try:
        proc = subprocess.run(
            cmd,
            input=full_input,
            capture_output=True,
            text=True,
            timeout=run_timeout,
            env=env,
            shell=False,
            check=False,
        )
    except Exception as e:  # noqa: BLE001
        return AdapterResult(
            agent=agent,
            adapter="cli_subprocess",
            status="FAILED",
            error=redact_secrets(f"{type(e).__name__}: {e}", [api_key]),
        )
    stdout = (proc.stdout or "").strip()
    stderr = redact_secrets((proc.stderr or "").strip()[:500], [api_key])
    if proc.returncode != 0:
        return AdapterResult(
            agent=agent,
            adapter="cli_subprocess",
            status="FAILED",
            raw_text=stdout[:2000],
            error=f"exit={proc.returncode}: {stderr}",
        )
    return AdapterResult(
        agent=agent,
        adapter="cli_subprocess",
        status="DISPATCHED",
        raw_text=stdout,
        parsed_reply=extract_json_object(stdout),
        detail=f"cli={cmd[0]} exit=0",
    )
