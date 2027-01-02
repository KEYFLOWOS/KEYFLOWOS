import { NextResponse } from "next/server";
import {
  isKeyEgressDisabled,
  resolveInternalApiBase,
  verifyAuthenticatedApiRequest,
  verifyTenantAccessForApiRequest,
} from "@/lib/auth/verify-api-request";
import {
  VOID_VERIFIED_ROUTES,
  type VoidDraftActionPayload,
  type VoidPortalLink,
} from "@/lib/key-void/void-command-engine";
import { stripStreamControlTags } from "@/lib/key-void/voice-tts-queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_HREFS = new Set(VOID_VERIFIED_ROUTES.map((r) => r.href));

// Compact ~135-token static system prompt kept FIRST so Ollama's KV prefix cache hits on turn 2+
const STREAM_SYSTEM_PROMPT = [
  "You are KEY, the voice-first sovereign business co-pilot inside KEYFLOWOS.",
  "Reply in 1-2 short, direct, conversational sentences ready to be spoken aloud.",
  "If LIVE WORKSPACE DATA is given, answer with those exact numbers first. Never guess or invent names/amounts not in the data.",
  "Optionally end with ONE link tag chosen strictly from: /app/brand-setup, /app/brand-setup?step=campaigns, /app/ceo-ops, /app/ceo-ops?tab=capture, /app/ceo-ops?tab=runway, /app/ceo-ops?tab=savings, /app/launch-os, /app/launch-os?tab=readiness, /app/launch-os?tab=retention, /app/launch-os?tab=field-ops, /app/business-ops, /app/business-ops?tab=legal, /app/business-ops?tab=inventory, /app/business-ops?tab=inbox, /app/command-center, /app/store, /app/commerce/invoices, /app/commerce, /app/communicate/campaigns, /app/seo, /app/presence, /app/crm/contacts, /app/money, /app/money/expenses, /app/money/books, /app/budgeting, /app/reports, /app/bookings, /app/genome, /app/settings.",
  "Tag format at the very end only: [[LINK:/app/crm/contacts|Open CRM]]",
].join("\n");

interface WorkspaceSnapshot {
  signedIn?: boolean;
  currency?: string;
  contactCount?: number;
  recentContacts?: string[];
  invoiceCount?: number;
  unpaidInvoiceCount?: number;
  unpaidTotal?: number;
  paidTotal?: number;
  expense30dTotal?: number;
  bookingCount?: number;
  productCount?: number;
}

interface RequestBody {
  message?: unknown;
  stream?: unknown;
  businessId?: unknown;
  activeDraft?: {
    kind?: string;
    title?: string;
    fields?: Array<{ key: string; value: string }>;
  } | null;
  recentTurns?: Array<{ role?: string; text?: string }>;
  workspaceSnapshot?: WorkspaceSnapshot | null;
}

async function tryNestJsChatFallback(
  req: Request,
  body: RequestBody,
  message: string,
): Promise<{ reply: string; engine: string } | null> {
  const requestedBusinessId = typeof body.businessId === "string" ? body.businessId.trim() : null;
  const tenant = await verifyTenantAccessForApiRequest(req, requestedBusinessId);
  if (!tenant.authorized) return null;

  const history = Array.isArray(body.recentTurns)
    ? body.recentTurns
        .slice(-4)
        .filter((t): t is { role?: string; text: string } => !!t && typeof t.text === "string" && t.text.trim().length > 0)
        .map((t) => ({
          role: t.role === "user" ? "user" : "assistant",
          content: t.text.trim().slice(0, 240),
        }))
    : undefined;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(
      `${resolveInternalApiBase()}/ai/businesses/${encodeURIComponent(tenant.businessId)}/chat`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: tenant.bearerHeader,
        },
        signal: controller.signal,
        body: JSON.stringify({ message, history }),
      },
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as { reply?: unknown } | null;
    const reply = typeof data?.reply === "string" ? data.reply.trim() : "";
    if (!reply) return null;
    return { reply, engine: "key-cortex" };
  } catch (err: unknown) {
    clearTimeout(timer);
    if (err instanceof Error && err.name !== "AbortError") {
      // NestJS advisor fallback unavailable; caller handles offline reply cleanly.
    }
    return null;
  }
}

let cachedFastModel: { name: string; checkedAt: number } | null = null;

async function resolveFastLocalModel(ollamaBase: string): Promise<string> {
  if (process.env.OLLAMA_VOID_MODEL) return process.env.OLLAMA_VOID_MODEL;
  if (cachedFastModel && Date.now() - cachedFastModel.checkedAt < 60_000) {
    return cachedFastModel.name;
  }
  try {
    const res = await fetch(`${ollamaBase}/api/tags`, { signal: AbortSignal.timeout(2000) });
    if (res.ok) {
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      const names = (data.models ?? []).map((m) => m.name ?? "");
      // Prefer fast 3B model for sub-second voice/Q&A when installed; fallback cleanly to 7B
      const preferred =
        names.find((n) => /^qwen2\.5:3b\b/i.test(n)) ||
        names.find((n) => /^llama3\.2:3b\b/i.test(n)) ||
        names.find((n) => /^qwen2\.5:1\.5b\b/i.test(n)) ||
        names.find((n) => /^qwen2\.5:7b\b/i.test(n)) ||
        names[0];
      if (preferred) {
        cachedFastModel = { name: preferred, checkedAt: Date.now() };
        return preferred;
      }
    }
  } catch {
    // Fallback below
  }
  return process.env.OLLAMA_MODEL || "qwen2.5:7b";
}

function extractVerifiedLinksFromText(rawText: string): VoidPortalLink[] {
  const links: VoidPortalLink[] = [];
  const re = /\[\[LINK:([^|\]]+)(?:\|([^\]]+))?\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawText)) !== null) {
    const href = (m[1] ?? "").trim();
    if (!ALLOWED_HREFS.has(href)) continue;
    if (links.some((l) => l.href === href)) continue;
    const defaultMatch = VOID_VERIFIED_ROUTES.find((r) => r.href === href);
    const label = (m[2] ?? "").trim().slice(0, 38) || defaultMatch?.label || "Open";
    links.push({ label, href, tone: defaultMatch?.tone ?? "teal" });
    if (links.length >= 2) break;
  }
  return links;
}

function buildMessages(body: RequestBody, message: string): Array<{ role: "system" | "user" | "assistant"; content: string }> {
  const history: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: STREAM_SYSTEM_PROMPT },
  ];

  if (Array.isArray(body.recentTurns)) {
    for (const t of body.recentTurns.slice(-4)) {
      if (!t || typeof t.text !== "string" || !t.text.trim()) continue;
      history.push({
        role: t.role === "user" ? "user" : "assistant",
        content: t.text.trim().slice(0, 240),
      });
    }
  }

  const contextParts: string[] = [];
  if (body.workspaceSnapshot && typeof body.workspaceSnapshot === "object") {
    const ws = body.workspaceSnapshot;
    if (ws.signedIn) {
      const ccy = typeof ws.currency === "string" && /^[A-Z]{3}$/.test(ws.currency.trim()) ? ws.currency.trim() : "USD";
      contextParts.push(
        [
          "LIVE WORKSPACE DATA:",
          `- Contacts: ${ws.contactCount ?? 0}${ws.recentContacts?.length ? ` (${ws.recentContacts.slice(0, 4).join(", ")})` : ""}`,
          `- Total invoices: ${ws.invoiceCount ?? 0}`,
          `- Unpaid invoices: ${ws.unpaidInvoiceCount ?? 0} totaling ${ccy} ${Math.round(ws.unpaidTotal ?? 0).toLocaleString("en-US")}`,
          `- Paid invoices total: ${ccy} ${Math.round(ws.paidTotal ?? 0).toLocaleString("en-US")}`,
          `- 30-day expenses: ${ccy} ${Math.round(ws.expense30dTotal ?? 0).toLocaleString("en-US")}`,
          `- Bookings: ${ws.bookingCount ?? 0}`,
          `- Products: ${ws.productCount ?? 0}`,
        ].join("\n"),
      );
    } else {
      contextParts.push("User is not signed in yet; if they ask for private workspace numbers, tell them to sign in first.");
    }
  }

  if (body.activeDraft && typeof body.activeDraft === "object") {
    const summary = Array.isArray(body.activeDraft.fields)
      ? body.activeDraft.fields.map((f) => `${f.key}=${f.value}`).join(", ")
      : "";
    contextParts.push(`Active draft: ${body.activeDraft.title ?? body.activeDraft.kind ?? "draft"} (${summary}).`);
  }

  const userPayload = contextParts.length > 0 ? `[${contextParts.join(" ")}]\nUser: ${message}` : message;
  history.push({ role: "user", content: userPayload });
  return history;
}

export async function POST(req: Request) {
  const auth = await verifyAuthenticatedApiRequest(req);
  if (!auth.authenticated) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status });
  }
  const disabledSwitch = isKeyEgressDisabled("llm");
  if (disabledSwitch) {
    return NextResponse.json(
      { ok: false, error: `Local AI disabled by kill-switch (${disabledSwitch}).` },
      { status: 503 },
    );
  }
  const startedAt = Date.now();
  let body: RequestBody;
  try {
    body = (await req.json()) as RequestBody;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 1200) {
    return NextResponse.json({ ok: false, error: "Message is required (1-1200 chars)" }, { status: 400 });
  }

  const wantStream = body.stream === true;
  const ollamaBase = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const model = await resolveFastLocalModel(ollamaBase);
  const messages = buildMessages(body, message);

  // Real Server-Sent Events (SSE) token-by-token streaming for <600ms perceived TTFT!
  if (wantStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (payload: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };

        const abortCtrl = new AbortController();
        const timer = setTimeout(() => abortCtrl.abort(), 45_000);
        let fullRaw = "";
        let ttftMs: number | null = null;

        try {
          send({ type: "meta", engine: `ollama:${model}`, costUsd: 0 });

          const upstream = await fetch(`${ollamaBase}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: abortCtrl.signal,
            body: JSON.stringify({
              model,
              stream: true,
              keep_alive: "10m",
              options: {
                temperature: 0.25,
                num_predict: 160,
                num_ctx: 2048,
              },
              messages,
            }),
          });

          if (!upstream.ok || !upstream.body) {
            throw new Error(`Ollama returned HTTP ${upstream.status}`);
          }

          const reader = upstream.body.getReader();
          const decoder = new TextDecoder();
          let ndjsonBuf = "";

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            ndjsonBuf += decoder.decode(value, { stream: true });
            const lines = ndjsonBuf.split("\n");
            ndjsonBuf = lines.pop() ?? "";

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed) continue;
              try {
                const chunk = JSON.parse(trimmed) as { message?: { content?: string }; done?: boolean };
                const token = chunk.message?.content ?? "";
                if (token) {
                  if (ttftMs === null) ttftMs = Date.now() - startedAt;
                  fullRaw += token;
                  send({ type: "token", text: token });
                }
              } catch {
                // Skip partial malformed NDJSON line
              }
            }
          }

          clearTimeout(timer);
          const cleanReply =
            stripStreamControlTags(fullRaw) ||
            "Got it — tell me what you'd like to check or run next in KEYFLOWOS.";
          const portalLinks = extractVerifiedLinksFromText(fullRaw);

          send({
            type: "done",
            ok: true,
            engine: `ollama:${model}`,
            costUsd: 0,
            ttftMs: ttftMs ?? Date.now() - startedAt,
            latencyMs: Date.now() - startedAt,
            reply: cleanReply,
            portalLinks,
            draftAction: null,
          });
        } catch (err) {
          clearTimeout(timer);
          if (!fullRaw) {
            const cortexFallback = await tryNestJsChatFallback(req, body, message);
            if (cortexFallback) {
              const cleanReply = stripStreamControlTags(cortexFallback.reply);
              const portalLinks = extractVerifiedLinksFromText(cortexFallback.reply);
              send({ type: "meta", engine: cortexFallback.engine });
              send({ type: "token", text: cleanReply });
              send({
                type: "done",
                ok: true,
                engine: cortexFallback.engine,
                ttftMs: Date.now() - startedAt,
                latencyMs: Date.now() - startedAt,
                reply: cleanReply,
                portalLinks,
                draftAction: null,
              });
              return;
            }
          }
          const reason = err instanceof Error ? err.message : "Local model unavailable";
          send({
            type: "done",
            ok: false,
            engine: "offline",
            costUsd: 0,
            ttftMs: Date.now() - startedAt,
            latencyMs: Date.now() - startedAt,
            error: reason,
            reply:
              "Local AI is warming up right now — try again in a moment, or use an instant command like 'how many contacts', 'how's my money?', or 'invoice Marcus $3,400'.",
            portalLinks: [
              { label: "Start Brand & Socials", href: "/app/brand-setup", tone: "amber" },
              { label: "CEO Runway & Receipts", href: "/app/ceo-ops", tone: "teal" },
            ],
            draftAction: null,
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  }

  // Non-streaming JSON fallback (kept clean for direct REST calls & health tests)
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  try {
    const res = await fetch(`${ollamaBase}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        keep_alive: "10m",
        options: {
          temperature: 0.25,
          num_predict: 160,
          num_ctx: 2048,
        },
        messages,
      }),
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Ollama returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as { message?: { content?: string } };
    const rawContent = data?.message?.content?.trim() ?? "";
    const reply =
      stripStreamControlTags(rawContent) || "Got it — tell me what you'd like to check or run next.";
    const portalLinks = extractVerifiedLinksFromText(rawContent);

    return NextResponse.json({
      ok: true,
      engine: `ollama:${model}`,
      costUsd: 0,
      latencyMs: Date.now() - startedAt,
      reply,
      portalLinks,
      draftAction: null as VoidDraftActionPayload | null,
    });
  } catch (err) {
    clearTimeout(timer);
    const cortexFallback = await tryNestJsChatFallback(req, body, message);
    if (cortexFallback) {
      const reply = stripStreamControlTags(cortexFallback.reply);
      const portalLinks = extractVerifiedLinksFromText(cortexFallback.reply);
      return NextResponse.json({
        ok: true,
        engine: cortexFallback.engine,
        latencyMs: Date.now() - startedAt,
        reply,
        portalLinks,
        draftAction: null as VoidDraftActionPayload | null,
      });
    }
    const reason = err instanceof Error ? err.message : "Local model unavailable";
    return NextResponse.json({
      ok: false,
      engine: "offline",
      costUsd: 0,
      latencyMs: Date.now() - startedAt,
      error: reason,
      reply:
        "Local AI is warming up right now — try a direct command like 'how many contacts', 'how's my money?', or 'invoice Marcus $3,400'.",
      portalLinks: [
        { label: "Open Today", href: "/app/command-center", tone: "amber" },
        { label: "Open Store & Website", href: "/app/store", tone: "teal" },
      ],
      draftAction: null,
    });
  }
}
