#!/usr/bin/env python3
"""switchboard.py — Provider-agnostic instant multi-agent dispatcher for KEYFLOWOS.

Routes peopleworks.atlas.message.v1 messages (or direct --ping requests) to ANY configured
agent backend (Anthropic, OpenAI, Gemini, OpenAI-compatible, CLI subprocess, Webhook/ntfy/Telegram)
with hard governance & cost rails:
  1. Kill switch (`enabled: false` or `SWITCHBOARD_DISABLED=1`)
  2. Two-key self-review block (`from != recipient` on review/admission/reversal messages)
  3. Thread loop breaker (`max_hops_per_thread` via `inReplyTo` chain)
  4. Idempotent deduplication ledger (`state/switchboard-receipts.jsonl`)
  5. Per-run dispatch count, token, and estimated USD budget caps
  6. Schema-validated reply gate (`tools/check_message.py`) before writing any reply to `messages/`

Works with ZERO API keys installed: unconfigured agents record `DEFERRED_NO_KEY` cleanly (exit 0)
and activate automatically the moment their env secret is added.
"""

from __future__ import annotations

import argparse
import datetime
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from typing import Any, Dict, List, Optional, Set, Tuple

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS_DIR)
if TOOLS_DIR not in sys.path:
    sys.path.insert(0, TOOLS_DIR)

import check_message  # noqa: E402
from switchboard_adapters import (  # noqa: E402
    AdapterResult,
    check_agent_readiness,
    dispatch_to_agent,
)

TWO_KEY_TYPES = {"REVIEW_REQUEST", "REVIEW_RESULT", "ADMISSION", "REVERSAL"}


def utc_now() -> Tuple[str, str]:
    now = datetime.datetime.now(datetime.timezone.utc)
    return now.strftime("%Y%m%dT%H%M%SZ"), now.strftime("%Y-%m-%dT%H:%M:%SZ")


def load_config(config_path: str) -> Dict[str, Any]:
    cfg = json.load(open(config_path, encoding="utf-8"))
    if cfg.get("schema") != "keyflowos.switchboard.config.v1":
        raise ValueError(f"Unsupported switchboard schema: {cfg.get('schema')}")
    if not isinstance(cfg.get("agents"), dict) or not cfg["agents"]:
        raise ValueError("switchboard config must define at least one agent under 'agents'")
    return cfg


def load_all_messages(messages_dir: str) -> Dict[str, Dict[str, Any]]:
    by_id: Dict[str, Dict[str, Any]] = {}
    if not os.path.isdir(messages_dir):
        return by_id
    for fn in sorted(os.listdir(messages_dir)):
        if not fn.endswith(".json"):
            continue
        p = os.path.join(messages_dir, fn)
        try:
            obj = json.load(open(p, encoding="utf-8"))
            if isinstance(obj, dict) and obj.get("messageId"):
                by_id[obj["messageId"]] = obj
        except Exception:
            continue
    return by_id


def thread_hop_depth(msg: Dict[str, Any], all_msgs: Dict[str, Dict[str, Any]], max_walk: int = 50) -> int:
    """Count reply hops in the inReplyTo chain (0 = root message)."""
    depth = 0
    seen: Set[str] = {str(msg.get("messageId") or "")}
    cur = msg.get("inReplyTo")
    while cur and depth < max_walk:
        if cur in seen:
            return max_walk
        seen.add(cur)
        depth += 1
        parent = all_msgs.get(cur)
        if not parent:
            break
        cur = parent.get("inReplyTo")
    return depth


def load_dispatched_pairs(receipts_path: str) -> Set[Tuple[str, str]]:
    done: Set[Tuple[str, str]] = set()
    if not receipts_path or not os.path.exists(receipts_path):
        return done
    with open(receipts_path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                rec = json.loads(line)
                if rec.get("status") == "DISPATCHED" and rec.get("messageId") and rec.get("recipient"):
                    done.add((rec["messageId"], rec["recipient"]))
            except Exception:
                continue
    return done


def append_receipt(receipts_path: str, record: Dict[str, Any]) -> None:
    if not receipts_path:
        return
    os.makedirs(os.path.dirname(receipts_path), exist_ok=True)
    with open(receipts_path, "a", encoding="utf-8") as f:
        f.write(json.dumps(record, separators=(",", ":")) + "\n")


def build_agent_prompt(msg: Dict[str, Any], repo_root: str, max_ref_bytes: int) -> str:
    """Construct a bounded, context-rich prompt for the target agent."""
    lines = [
        "You have received a live coordination dispatch from the KEYFLOWOS Agent Switchboard.",
        "",
        "## Incoming Message (peopleworks.atlas.message.v1)",
        "```json",
        json.dumps(msg, indent=2),
        "```",
    ]
    refs = msg.get("refs") or []
    if refs:
        lines.append("\n## Referenced Files (bounded excerpts)")
        remaining = max_ref_bytes
        for r in refs:
            rel = r.get("file", "")
            if not rel or remaining <= 0:
                continue
            abs_p = os.path.abspath(os.path.join(repo_root, rel))
            # Prevent path traversal outside repo_root
            if not abs_p.startswith(os.path.abspath(repo_root) + os.sep):
                lines.append(f"- `{rel}`: [skipped: outside repository root]")
                continue
            if not os.path.isfile(abs_p):
                lines.append(f"- `{rel}`: [not present locally]")
                continue
            raw = open(abs_p, "rb").read()
            actual_sha = hashlib.sha256(raw).hexdigest()
            expected_sha = r.get("sha256", "")
            sha_ok = (actual_sha == expected_sha) if expected_sha else True
            excerpt = raw[:remaining].decode("utf-8", errors="replace")
            remaining -= len(excerpt.encode("utf-8"))
            trunc = " (truncated)" if len(raw) > len(excerpt.encode("utf-8")) else ""
            lines.append(
                f"### `{rel}` (sha256={actual_sha[:12]} match={sha_ok}, {len(raw)} bytes{trunc})\n```text\n{excerpt}\n```"
            )

    lines.extend(
        [
            "",
            "## Response Contract",
            "Return ONLY a single valid JSON object matching `schemas/message.schema.json` (`peopleworks.atlas.message.v1`) "
            "with `inReplyTo` set to the incoming `messageId`, accurate `refs` (file + sha256), and a concise `summary`.",
        ]
    )
    return "\n".join(lines)


def validate_and_write_reply(
    reply_obj: Dict[str, Any],
    recipient: str,
    incoming_msg: Dict[str, Any],
    messages_dir: str,
    repo_root: str,
) -> Tuple[bool, str, List[str]]:
    """Validate an agent's JSON reply using check_message.py before writing to messages/."""
    if not isinstance(reply_obj, dict):
        return False, "", ["REPLY_NOT_OBJECT"]
    # Fill safe defaults if omitted by model while preserving schema integrity
    reply = dict(reply_obj)
    ts_file, ts_iso = utc_now()
    reply.setdefault("schema", "peopleworks.atlas.message.v1")
    reply.setdefault("from", recipient)
    reply.setdefault("timestampUtc", ts_iso)
    reply.setdefault("inReplyTo", incoming_msg.get("messageId"))
    if not reply.get("messageId"):
        reply["messageId"] = f"MSG-{recipient}-{ts_file}-001"
    if reply.get("from") != recipient:
        return False, "", [f"REPLY_SPOOFED_SENDER: expected {recipient}, got {reply.get('from')}"]

    os.makedirs(messages_dir, exist_ok=True)
    target_path = os.path.join(messages_dir, f"{reply['messageId']}.json")
    if os.path.exists(target_path):
        # Avoid clobbering existing message
        for idx in range(2, 100):
            cand_id = f"MSG-{recipient}-{ts_file}-{idx:03d}"
            cand_path = os.path.join(messages_dir, f"{cand_id}.json")
            if not os.path.exists(cand_path):
                reply["messageId"] = cand_id
                target_path = cand_path
                break

    with tempfile.NamedTemporaryFile("w", suffix=".json", prefix=f"{reply['messageId']}_", delete=False, encoding="utf-8") as tf:
        json.dump(reply, tf, indent=2)
        tf.write("\n")
        tmp_path = tf.name

    try:
        # Validate with canonical check_message.check() using a correctly named temp path
        tmp_dir = tempfile.mkdtemp()
        named_tmp = os.path.join(tmp_dir, f"{reply['messageId']}.json")
        os.replace(tmp_path, named_tmp)
        errs = check_message.check(named_tmp, files_dir=repo_root)
        if errs:
            os.remove(named_tmp)
            os.rmdir(tmp_dir)
            return False, "", errs
        os.replace(named_tmp, target_path)
        os.rmdir(tmp_dir)
        return True, target_path, []
    except Exception as e:  # noqa: BLE001
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        return False, "", [f"WRITE_ERROR: {e}"]


def changed_messages_since(base_ref: str, repo_root: str) -> List[str]:
    """Return paths of messages/*.json added or modified since base_ref."""
    try:
        out = subprocess.check_output(
            ["git", "diff", "--name-only", "--diff-filter=AM", f"{base_ref}..HEAD", "--", "messages/"],
            cwd=repo_root,
            text=True,
        )
    except Exception:
        return []
    return [os.path.join(repo_root, line.strip()) for line in out.splitlines() if line.strip().endswith(".json")]


def route_messages(
    msg_paths: List[str],
    cfg: Dict[str, Any],
    repo_root: str,
    mode: str = "dispatch",
    dry_run: bool = False,
    write_reply: bool = False,
    target_filter: Optional[str] = None,
    force_dedupe: bool = False,
    env: Optional[Dict[str, str]] = None,
) -> List[Dict[str, Any]]:
    """Evaluate safety rails and dispatch each (message, recipient) pair."""
    env_map = env if env is not None else dict(os.environ)
    results: List[Dict[str, Any]] = []

    if not cfg.get("enabled", True) or env_map.get("SWITCHBOARD_DISABLED") == "1":
        return [{"status": "SKIPPED_KILL_SWITCH", "detail": "switchboard disabled via config or SWITCHBOARD_DISABLED=1"}]

    limits = cfg.get("limits") or {}
    max_hops = int(limits.get("max_hops_per_thread", 4))
    max_dispatches = int(limits.get("max_dispatches_per_run", 6))
    max_tokens_cap = int(limits.get("max_tokens_per_call", 4096))
    max_usd = float(limits.get("max_estimated_usd_per_run", 2.0))
    timeout = int(limits.get("http_timeout_seconds", 90))
    max_ref_bytes = int(limits.get("max_ref_bytes", 65536))
    trigger_types = set(cfg.get("trigger_types") or [])

    messages_dir = os.path.join(repo_root, "messages")
    all_msgs = load_all_messages(messages_dir)
    receipts_rel = cfg.get("receipts_path", "")
    receipts_abs = os.path.join(repo_root, receipts_rel) if receipts_rel else ""
    dispatched_pairs = set() if force_dedupe else load_dispatched_pairs(receipts_abs)

    agents_cfg = cfg.get("agents") or {}
    broadcast_agent = cfg.get("broadcast_notify_agent")

    dispatches_this_run = 0
    usd_this_run = 0.0

    for p in msg_paths:
        if not os.path.isfile(p):
            continue
        msg = json.load(open(p, encoding="utf-8"))
        mid = msg.get("messageId", os.path.basename(p))
        mtype = msg.get("type", "")
        sender = msg.get("from", "")
        if trigger_types and mtype not in trigger_types:
            results.append({"messageId": mid, "recipient": "*", "status": "SKIPPED_NON_TRIGGER_TYPE", "detail": f"type={mtype}"})
            continue

        # Build recipient list
        recipients: List[str] = list(msg.get("to") or [])
        if broadcast_agent and broadcast_agent in agents_cfg and broadcast_agent not in recipients and mode in ("notify", "dispatch"):
            # Only add broadcast notify channel if it is a webhook notifier
            if agents_cfg[broadcast_agent].get("adapter") == "webhook":
                recipients.append(broadcast_agent)

        hops = thread_hop_depth(msg, all_msgs)
        prompt = build_agent_prompt(msg, repo_root, max_ref_bytes)

        for recipient in recipients:
            if target_filter and recipient != target_filter:
                continue
            if recipient not in agents_cfg:
                results.append({"messageId": mid, "recipient": recipient, "status": "SKIPPED_UNKNOWN_AGENT", "detail": "not in config.agents"})
                continue

            acfg = agents_cfg[recipient]
            if mode == "notify" and acfg.get("adapter") != "webhook":
                results.append({"messageId": mid, "recipient": recipient, "status": "SKIPPED_NOTIFY_ONLY", "detail": "mode=notify"})
                continue

            # Rail 1: Two-key self-review guard
            if mtype in TWO_KEY_TYPES and sender == recipient:
                results.append({"messageId": mid, "recipient": recipient, "status": "SKIPPED_SELF_REVIEW", "detail": f"two-key block: from==to=={sender}"})
                continue

            # Rail 2: Loop breaker (exempt passive webhook notifications)
            if acfg.get("adapter") != "webhook" and hops >= max_hops:
                results.append(
                    {"messageId": mid, "recipient": recipient, "status": "SKIPPED_MAX_HOPS", "detail": f"hops={hops} >= max_hops={max_hops}"}
                )
                continue

            # Rail 3: Deduplication
            if (mid, recipient) in dispatched_pairs:
                results.append({"messageId": mid, "recipient": recipient, "status": "SKIPPED_ALREADY_DISPATCHED", "detail": "in receipts ledger"})
                continue

            # Rail 4: Per-run count & USD budget cap
            if dispatches_this_run >= max_dispatches:
                results.append(
                    {"messageId": mid, "recipient": recipient, "status": "SKIPPED_BUDGET_CAP", "detail": f"max_dispatches_per_run={max_dispatches}"}
                )
                continue
            if usd_this_run >= max_usd and acfg.get("adapter") != "webhook":
                results.append(
                    {"messageId": mid, "recipient": recipient, "status": "SKIPPED_BUDGET_CAP", "detail": f"usd={usd_this_run:.4f} >= {max_usd:.2f}"}
                )
                continue

            ares: AdapterResult = dispatch_to_agent(
                agent_name=recipient,
                cfg=acfg,
                prompt=prompt,
                message_obj=msg,
                timeout_seconds=timeout,
                max_tokens_cap=max_tokens_cap,
                dry_run=dry_run or (mode == "plan"),
                env=env_map,
            )

            reply_file = ""
            reply_errors: List[str] = []
            if ares.status == "DISPATCHED":
                dispatches_this_run += 1
                usd_this_run += ares.estimated_usd
                dispatched_pairs.add((mid, recipient))
                if (write_reply or cfg.get("write_replies")) and ares.parsed_reply and acfg.get("adapter") != "webhook":
                    ok_rep, rpath, rerrs = validate_and_write_reply(ares.parsed_reply, recipient, msg, messages_dir, repo_root)
                    if ok_rep:
                        reply_file = os.path.relpath(rpath, repo_root)
                    else:
                        reply_errors = rerrs

            _, ts_iso = utc_now()
            rec = {
                "timestampUtc": ts_iso,
                "messageId": mid,
                "messageType": mtype,
                "from": sender,
                "recipient": recipient,
                "adapter": ares.adapter,
                "model": ares.model,
                "status": ares.status,
                "latencyMs": ares.latency_ms,
                "inputTokens": ares.input_tokens,
                "outputTokens": ares.output_tokens,
                "estimatedUsd": ares.estimated_usd,
                "replyFile": reply_file,
                "replyErrors": reply_errors,
                "detail": ares.detail,
                "error": ares.error,
            }
            results.append(rec)
            if not dry_run and mode != "plan" and ares.status in ("DISPATCHED", "FAILED"):
                append_receipt(receipts_abs, rec)

    return results


def print_summary(results: List[Dict[str, Any]], markdown_summary_path: str = "") -> None:
    lines = [
        "| Message | Recipient | Adapter | Status | Tokens | Est. USD | Detail / Error |",
        "| --- | --- | --- | --- | --- | ---: | --- |",
    ]
    for r in results:
        tok = f"{r.get('inputTokens', 0)}/{r.get('outputTokens', 0)}"
        usd = f"${float(r.get('estimatedUsd', 0.0)):.4f}"
        note = r.get("error") or r.get("detail") or ""
        if r.get("replyFile"):
            note = f"{note} reply={r['replyFile']}".strip()
        if r.get("replyErrors"):
            note = f"{note} replyErrors={r['replyErrors']}".strip()
        lines.append(
            f"| `{r.get('messageId', '-')}` | `{r.get('recipient', '-')}` | `{r.get('adapter', '-')}` | **{r.get('status')}** | {tok} | {usd} | {note} |"
        )
    table = "\n".join(lines)
    print(table)
    if markdown_summary_path:
        with open(markdown_summary_path, "a", encoding="utf-8") as f:
            f.write("\n### KEYFLOWOS Agent Switchboard Dispatch\n\n" + table + "\n")


def main(argv: Optional[List[str]] = None) -> int:
    ap = argparse.ArgumentParser(description="KEYFLOWOS provider-agnostic instant multi-agent switchboard.")
    ap.add_argument("files", nargs="*", help="Explicit message JSON file paths to route")
    ap.add_argument("--config", default=os.path.join(ROOT, "config", "switchboard.json"))
    ap.add_argument("--check-config", action="store_true", help="Validate config and print agent readiness (zero secrets)")
    ap.add_argument("--since-commit", help="Route messages/*.json added/modified since this git ref")
    ap.add_argument("--message-id", help="Route a specific messageId from messages/")
    ap.add_argument("--ping", help="Send a direct synthetic ping to a configured agent name")
    ap.add_argument("--text", default="", help="Prompt/body text for --ping")
    ap.add_argument("--mode", choices=["plan", "notify", "dispatch"], default=None)
    ap.add_argument("--target", help="Only route to this specific agent name")
    ap.add_argument("--dry-run", action="store_true", help="Plan routing without network calls or receipt writes")
    ap.add_argument("--write-reply", action="store_true", help="Validate and write returned message JSON to messages/")
    ap.add_argument("--force", action="store_true", help="Ignore deduplication receipts")
    ap.add_argument("--fail-on-error", action="store_true", help="Exit 1 if any dispatch fails (DEFERRED_NO_KEY is never an error)")
    args = ap.parse_args(argv)

    cfg = load_config(args.config)

    if args.check_config:
        print(f"Switchboard config OK: {args.config} (enabled={cfg.get('enabled')}, default_mode={cfg.get('default_mode')})")
        for name, acfg in (cfg.get("agents") or {}).items():
            st = check_agent_readiness(name, acfg)
            print(f"  - {name:12s} | adapter={st['adapter']:17s} | state={st['state']:15s} | {st['reason']}")
        return 0

    mode = args.mode or cfg.get("default_mode", "dispatch")
    msg_paths: List[str] = [os.path.abspath(f) for f in args.files]

    if args.since_commit:
        msg_paths.extend(changed_messages_since(args.since_commit, ROOT))
    if args.message_id:
        p = os.path.join(ROOT, "messages", f"{args.message_id}.json")
        if not os.path.isfile(p):
            print(f"ERROR: message not found: {p}", file=sys.stderr)
            return 1
        msg_paths.append(p)

    tmp_ping_path = ""
    if args.ping:
        ts_file, ts_iso = utc_now()
        ping_obj = {
            "schema": "peopleworks.atlas.message.v1",
            "messageId": f"MSG-Owner-{ts_file}-PING",
            "type": "REVIEW_REQUEST",
            "from": "Owner",
            "to": [args.ping],
            "timestampUtc": ts_iso,
            "inReplyTo": None,
            "refs": [],
            "summary": args.text or f"Direct switchboard ping to {args.ping}.",
            "needsAck": True,
            "ids": ["SWITCHBOARD-PING"],
        }
        tf = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8")
        json.dump(ping_obj, tf, indent=2)
        tf.close()
        tmp_ping_path = tf.name
        msg_paths.append(tmp_ping_path)

    # Deduplicate file list while preserving order
    seen_p: Set[str] = set()
    uniq_paths = []
    for p in msg_paths:
        if p not in seen_p:
            seen_p.add(p)
            uniq_paths.append(p)

    try:
        if not uniq_paths:
            print("No target messages to route.")
            return 0
        results = route_messages(
            msg_paths=uniq_paths,
            cfg=cfg,
            repo_root=ROOT,
            mode=mode,
            dry_run=args.dry_run,
            write_reply=args.write_reply,
            target_filter=args.target,
            force_dedupe=args.force,
        )
        print_summary(results, os.environ.get("GITHUB_STEP_SUMMARY", ""))
        if args.fail_on_error and any(r.get("status") == "FAILED" for r in results):
            return 1
        return 0
    finally:
        if tmp_ping_path and os.path.exists(tmp_ping_path):
            os.remove(tmp_ping_path)


if __name__ == "__main__":
    sys.exit(main())
