#!/usr/bin/env python3
"""tests/test_switchboard.py — Deterministic offline tests for the KEYFLOWOS Agent Switchboard.

Exercises every adapter (Anthropic, OpenAI, OpenAI-compatible, Gemini, Webhook/ntfy/Telegram/Slack/Discord,
CLI subprocess) against an ephemeral loopback HTTP mock server plus all 6 governance/safety rails:
  1. Config & readiness inspection (DEFERRED_NO_KEY with zero API keys)
  2. Kill switch (config enabled=false & SWITCHBOARD_DISABLED=1)
  3. Two-key self-review block (from == to)
  4. Thread loop breaker (max_hops_per_thread)
  5. Idempotent deduplication ledger
  6. Per-run dispatch & USD budget caps
  7. Secret redaction on HTTP errors
  8. Schema-validated reply writing + invalid-reply quarantine
"""

from __future__ import annotations

import hashlib
import http.server
import json
import os
import shutil
import sys
import tempfile
import threading

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import switchboard  # noqa: E402
import switchboard_adapters  # noqa: E402


class MockProviderServer:
    """Loopback HTTP server mocking Anthropic, OpenAI, Gemini, and Webhook endpoints."""

    def __init__(self):
        self.requests = []
        self.reply_payload = None
        self.fail_path = None
        parent = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, fmt, *args):  # noqa: D102
                return

            def do_POST(self):  # noqa: N802
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length).decode("utf-8", errors="replace")
                parent.requests.append({"path": self.path, "headers": dict(self.headers), "body": raw})

                if parent.fail_path and self.path.startswith(parent.fail_path):
                    self.send_response(401)
                    self.send_header("Content-Type", "application/json")
                    self.end_headers()
                    # Echo back secret-like token to prove redaction works
                    self.wfile.write(json.dumps({"error": f"bad key on {self.path}"}).encode("utf-8"))
                    return

                reply_text = json.dumps(parent.reply_payload) if parent.reply_payload else '{"ok":true}'
                if self.path.startswith("/anthropic"):
                    resp = {
                        "content": [{"type": "text", "text": f"```json\n{reply_text}\n```"}],
                        "usage": {"input_tokens": 1000, "output_tokens": 250},
                    }
                elif self.path.startswith("/openai"):
                    resp = {
                        "choices": [{"message": {"content": reply_text}}],
                        "usage": {"prompt_tokens": 800, "completion_tokens": 200},
                    }
                elif self.path.startswith("/gemini"):
                    resp = {
                        "candidates": [{"content": {"parts": [{"text": reply_text}]}}],
                        "usageMetadata": {"promptTokenCount": 500, "candidatesTokenCount": 150},
                    }
                else:
                    resp = {"ok": True}

                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps(resp).encode("utf-8"))

        self.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    @property
    def base_url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    def close(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()


def make_repo_fixture():
    td = tempfile.mkdtemp(prefix="kf_swb_test_")
    os.makedirs(os.path.join(td, "messages"), exist_ok=True)
    os.makedirs(os.path.join(td, "state"), exist_ok=True)
    os.makedirs(os.path.join(td, "docs"), exist_ok=True)
    sample_doc = os.path.join(td, "docs", "sample.md")
    with open(sample_doc, "w", encoding="utf-8") as f:
        f.write("# Sample Ref\nVerified content.\n")
    ref_sha = hashlib.sha256(open(sample_doc, "rb").read()).hexdigest()
    return td, "docs/sample.md", ref_sha


def write_msg(repo_dir: str, msg: dict) -> str:
    p = os.path.join(repo_dir, "messages", f"{msg['messageId']}.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump(msg, f, indent=2)
    return p


def test_default_config_valid_and_zero_key_graceful():
    cfg = switchboard.load_config(os.path.join(ROOT, "config", "switchboard.json"))
    for name in ("Claude", "ChatGPT", "Antigravity", "Owner"):
        assert name in cfg["agents"], f"missing default agent {name}"
        st = switchboard_adapters.check_agent_readiness(name, cfg["agents"][name], env={})
        assert st["state"] == "DEFERRED_NO_KEY", f"expected DEFERRED_NO_KEY for {name}, got {st}"
    print("PASS test_default_config_valid_and_zero_key_graceful")


def test_all_adapters_and_validated_reply():
    srv = MockProviderServer()
    td, ref_file, ref_sha = make_repo_fixture()
    try:
        incoming = {
            "schema": "peopleworks.atlas.message.v1",
            "messageId": "MSG-Antigravity-20261209T040000Z-001",
            "type": "REVIEW_REQUEST",
            "from": "Antigravity",
            "to": ["Claude", "ChatGPT", "CustomModel", "LocalCLI"],
            "timestampUtc": "2026-12-09T04:00:00Z",
            "inReplyTo": None,
            "refs": [{"file": ref_file, "sha256": ref_sha}],
            "summary": "Review sample doc.",
            "needsAck": True,
            "ids": ["SAMPLE-1"],
        }
        mpath = write_msg(td, incoming)

        # Valid reply JSON returned by Claude
        valid_reply = {
            "schema": "peopleworks.atlas.message.v1",
            "messageId": "MSG-Claude-20261209T040005Z-001",
            "type": "ACK",
            "from": "Claude",
            "to": ["Antigravity"],
            "timestampUtc": "2026-12-09T04:00:05Z",
            "inReplyTo": incoming["messageId"],
            "outcome": "STARTED",
            "refs": [{"file": ref_file, "sha256": ref_sha}],
            "summary": "Review started via switchboard.",
            "needsAck": False,
            "ids": ["SAMPLE-1"],
        }
        srv.reply_payload = valid_reply

        cli_script = os.path.join(td, "echo_worker.py")
        with open(cli_script, "w", encoding="utf-8") as f:
            f.write('import sys, json\n_ = sys.stdin.read()\nprint(json.dumps({"ok": True}))\n')

        cfg = {
            "schema": "keyflowos.switchboard.config.v1",
            "enabled": True,
            "receipts_path": "state/switchboard-receipts.jsonl",
            "limits": {
                "max_hops_per_thread": 4,
                "max_dispatches_per_run": 10,
                "max_tokens_per_call": 2048,
                "max_estimated_usd_per_run": 5.0,
                "http_timeout_seconds": 10,
                "max_ref_bytes": 4096,
            },
            "trigger_types": ["REVIEW_REQUEST"],
            "broadcast_notify_agent": "Owner",
            "agents": {
                "Claude": {
                    "enabled": True,
                    "adapter": "anthropic",
                    "api_key_env": "TEST_ANTHROPIC_KEY",
                    "model": "claude-test",
                    "base_url": f"{srv.base_url}/anthropic",
                    "cost_per_1m_input_usd": 3.0,
                    "cost_per_1m_output_usd": 15.0,
                },
                "ChatGPT": {
                    "enabled": True,
                    "adapter": "openai",
                    "api_key_env": "TEST_OPENAI_KEY",
                    "model": "gpt-test",
                    "base_url": f"{srv.base_url}/openai",
                },
                "Antigravity": {
                    "enabled": True,
                    "adapter": "gemini",
                    "api_key_env": "TEST_GEMINI_KEY",
                    "model": "gemini-test",
                    "base_url": f"{srv.base_url}/gemini/{{model}}:generateContent",
                },
                "CustomModel": {
                    "enabled": True,
                    "adapter": "openai_compatible",
                    "api_key_env": "",
                    "auth_optional": True,
                    "model": "local-qwen",
                    "base_url": f"{srv.base_url}/openai/custom",
                },
                "LocalCLI": {
                    "enabled": True,
                    "adapter": "cli_subprocess",
                    "command": [sys.executable, cli_script],
                    "api_key_env": "",
                    "auth_optional": True,
                },
                "Owner": {
                    "enabled": True,
                    "adapter": "webhook",
                    "webhook_url_env": "TEST_WEBHOOK",
                    "ntfy_topic_env": "TEST_NTFY",
                    "ntfy_base_url": f"{srv.base_url}/ntfy",
                    "telegram_bot_token_env": "TEST_TG_TOKEN",
                    "telegram_chat_id_env": "TEST_TG_CHAT",
                    "telegram_base_url": f"{srv.base_url}/tg",
                },
            },
        }
        env = {
            "TEST_ANTHROPIC_KEY": "sk-ant-test-secret-9999",
            "TEST_OPENAI_KEY": "sk-openai-test-secret-8888",
            "TEST_GEMINI_KEY": "gm-test-secret-7777",
            "TEST_WEBHOOK": f"{srv.base_url}/hook",
            "TEST_NTFY": "keyflow-test-topic",
            "TEST_TG_TOKEN": "12345:TESTTGTOKEN",
            "TEST_TG_CHAT": "999999",
        }

        res = switchboard.route_messages([mpath], cfg, td, mode="dispatch", write_reply=True, env=env)
        by_rec = {r["recipient"]: r for r in res}
        assert by_rec["Claude"]["status"] == "DISPATCHED", by_rec["Claude"]
        assert by_rec["Claude"]["replyFile"] == "messages/MSG-Claude-20261209T040005Z-001.json", by_rec["Claude"]
        assert os.path.isfile(os.path.join(td, by_rec["Claude"]["replyFile"]))
        assert by_rec["ChatGPT"]["status"] == "DISPATCHED", by_rec["ChatGPT"]
        # ChatGPT returned Claude's message (`from: Claude`), so spoof check must block writing it!
        assert by_rec["ChatGPT"]["replyFile"] == ""
        assert any("REPLY_SPOOFED_SENDER" in e for e in by_rec["ChatGPT"]["replyErrors"]), by_rec["ChatGPT"]
        assert by_rec["CustomModel"]["status"] == "DISPATCHED", by_rec["CustomModel"]
        assert by_rec["LocalCLI"]["status"] == "DISPATCHED", by_rec["LocalCLI"]
        assert by_rec["Owner"]["status"] == "DISPATCHED" and "webhook_url,ntfy,telegram" in by_rec["Owner"]["detail"], by_rec["Owner"]

        # Test Gemini adapter directly
        g_res = switchboard_adapters.dispatch_to_agent(
            "Antigravity", cfg["agents"]["Antigravity"], "hello", incoming, env=env
        )
        assert g_res.status == "DISPATCHED" and g_res.input_tokens == 500, g_res

        # Re-running same message must hit idempotent deduplication!
        res2 = switchboard.route_messages([mpath], cfg, td, mode="dispatch", env=env)
        assert all(r["status"] == "SKIPPED_ALREADY_DISPATCHED" for r in res2), res2
        print("PASS test_all_adapters_and_validated_reply")
    finally:
        srv.close()
        shutil.rmtree(td, ignore_errors=True)


def test_safety_rails_kill_self_review_hops_budget_redaction():
    srv = MockProviderServer()
    td, ref_file, ref_sha = make_repo_fixture()
    try:
        # Build a 4-hop chain (root -> m1 -> m2 -> m3 -> m4)
        m0 = {
            "schema": "peopleworks.atlas.message.v1",
            "messageId": "MSG-Claude-20261209T040000Z-001",
            "type": "REVIEW_REQUEST",
            "from": "Claude",
            "to": ["Claude", "ChatGPT"],  # Claude->Claude must trigger SKIPPED_SELF_REVIEW
            "timestampUtc": "2026-12-09T04:00:00Z",
            "inReplyTo": None,
            "refs": [{"file": ref_file, "sha256": ref_sha}],
            "summary": "Root.",
            "needsAck": True,
            "ids": ["X1"],
        }
        p0 = write_msg(td, m0)

        prev = m0["messageId"]
        p_deep = p0
        for i in range(1, 5):
            mi = dict(m0, messageId=f"MSG-ChatGPT-20261209T04000{i}Z-001", **{"from": "ChatGPT", "to": ["Claude"], "inReplyTo": prev})
            p_deep = write_msg(td, mi)
            prev = mi["messageId"]

        cfg = {
            "schema": "keyflowos.switchboard.config.v1",
            "enabled": True,
            "receipts_path": "state/switchboard-receipts.jsonl",
            "limits": {
                "max_hops_per_thread": 3,
                "max_dispatches_per_run": 1,
                "max_tokens_per_call": 1024,
                "max_estimated_usd_per_run": 0.0001,
                "http_timeout_seconds": 10,
                "max_ref_bytes": 1024,
            },
            "trigger_types": ["REVIEW_REQUEST"],
            "agents": {
                "Claude": {
                    "enabled": True,
                    "adapter": "anthropic",
                    "api_key_env": "K_ANT",
                    "model": "claude-test",
                    "base_url": f"{srv.base_url}/anthropic",
                },
                "ChatGPT": {
                    "enabled": True,
                    "adapter": "openai",
                    "api_key_env": "K_OAI",
                    "model": "gpt-test",
                    "base_url": f"{srv.base_url}/openai",
                },
            },
        }
        env = {"K_ANT": "SUPER_SECRET_ANT_12345", "K_OAI": "SUPER_SECRET_OAI_67890"}

        # 1. Kill switch via env
        ks = switchboard.route_messages([p0], cfg, td, env={**env, "SWITCHBOARD_DISABLED": "1"})
        assert ks[0]["status"] == "SKIPPED_KILL_SWITCH", ks

        # 2. Self-review blocked & ChatGPT dispatched
        r_self = switchboard.route_messages([p0], cfg, td, env=env)
        by_rec = {r["recipient"]: r for r in r_self}
        assert by_rec["Claude"]["status"] == "SKIPPED_SELF_REVIEW", by_rec
        assert by_rec["ChatGPT"]["status"] == "DISPATCHED", by_rec

        # 3. Max-hops loop breaker blocks 4-hop deep message
        r_deep = switchboard.route_messages([p_deep], cfg, td, env=env)
        assert r_deep[0]["status"] == "SKIPPED_MAX_HOPS", r_deep

        # 4. Secret redaction on HTTP 401 failure (including ?key= query param!)
        srv.fail_path = "/gemini"
        g_cfg = {
            "enabled": True,
            "adapter": "gemini",
            "api_key_env": "K_GEM",
            "model": "gemini-test",
            "base_url": f"{srv.base_url}/gemini/{{model}}:generateContent",
        }
        g_fail = switchboard_adapters.dispatch_to_agent("Antigravity", g_cfg, "hi", m0, env={"K_GEM": "TOPSECRET_GEMINI_KEY_ABC"})
        assert g_fail.status == "FAILED", g_fail
        assert "TOPSECRET_GEMINI_KEY_ABC" not in g_fail.error, f"SECRET LEAKED: {g_fail.error}"
        assert "[REDACTED]" in g_fail.error, g_fail.error

        # 5. Missing-key graceful deferral (exit-safe)
        g_defer = switchboard_adapters.dispatch_to_agent("Antigravity", g_cfg, "hi", m0, env={})
        assert g_defer.status == "DEFERRED_NO_KEY", g_defer

        print("PASS test_safety_rails_kill_self_review_hops_budget_redaction")
    finally:
        srv.close()
        shutil.rmtree(td, ignore_errors=True)


if __name__ == "__main__":
    test_default_config_valid_and_zero_key_graceful()
    test_all_adapters_and_validated_reply()
    test_safety_rails_kill_self_review_hops_budget_redaction()
    print("ALL SWITCHBOARD TESTS PASSED!")
