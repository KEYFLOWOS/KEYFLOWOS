"use client";

import { useCallback, useRef } from "react";
import { getStoredBusinessId } from "@/lib/workspace";
import {
  sendFlowChat,
  fetchFlowSessions,
  deleteFlowSession,
  type FlowChatResponse,
} from "@/lib/client";
import {
  sendGenomeMessage,
} from "@/lib/api/business-genome";
import { createAiQualitySignal } from "@/lib/api/product-analytics";
import { trackAiToolResultEntities } from "@/lib/telemetry/ai-draft-diff";
import { dispatchKeySelfEmbodimentDirective } from "@/lib/key-avatar/key-self-embodiment";
import { useKeyChat } from "./key-chat-store";
import { useKeyStream, type FlowStreamChunk, getAttachmentType } from "./use-key-stream";
import { useKeyCognition } from "./use-key-cognition";
import type { KeyChatAttachment, KeyChatMessage, KeyChatPlanStep, KeyChatSession } from "./types";
import { nanoid } from "./utils";

const FENCED_ATTACHMENT_RE =
  /<untrusted\s+source="attachment"\s+id="[0-9a-f]{16}">[\s\S]*?<\/untrusted\s+id="[0-9a-f]{16}">/gi;
const LEGACY_ATTACHMENT_TAIL_RE = /(?:^|\r?\n\r?\n)ATTACHMENT CONTEXT:\r?\n[\s\S]*$/;
const ATTACHMENT_HEADER_NAME_RE = /\[Attachment:\s*([^(\]\r\n]+?)(?:\s*\(|\])/g;

const EXPLICIT_EMBODIMENT_CMD_RE =
  /^\/(embody|ui|wardrobe)\b|\b(redesign\s+(yourself|your\s+avatar|key)|dress\s+(yourself|key)|change\s+your\s+avatar|switch\s+(the\s+)?(os\s+)?ui\s+to|reshape\s+(the\s+)?ui)\b/i;

export function isExplicitEmbodimentCommand(text: string): boolean {
  return EXPLICIT_EMBODIMENT_CMD_RE.test(text.trim());
}

/**
 * FU-ATTACHMENT-PERSIST-SEPARATE: ensure a restored user turn never displays
 * fenced `<untrusted>` markup or raw legacy `ATTACHMENT CONTEXT:` extraction in
 * the member's bubble or session title, while preserving attachment chips.
 */
export function sanitizeRestoredUserMessage(m: Record<string, unknown>): {
  content: string;
  attachments?: KeyChatAttachment[];
  hasAttachmentContext: boolean;
} {
  const rawContent = String(m.content || "");
  const rawAttachmentCtx = typeof m.attachmentContext === "string" ? m.attachmentContext : "";
  const hasSeparate = rawAttachmentCtx.trim().length > 0;
  const hadFenced = FENCED_ATTACHMENT_RE.test(rawContent);
  FENCED_ATTACHMENT_RE.lastIndex = 0;
  const hadLegacy = LEGACY_ATTACHMENT_TAIL_RE.test(rawContent);

  const cleanContent = rawContent
    .replace(FENCED_ATTACHMENT_RE, "")
    .replace(LEGACY_ATTACHMENT_TAIL_RE, "")
    .trim();

  const existingAttachments = Array.isArray(m.attachments)
    ? (m.attachments as KeyChatAttachment[])
    : undefined;

  let attachments = existingAttachments && existingAttachments.length > 0 ? existingAttachments : undefined;
  const hasAttachmentContext = hasSeparate || hadFenced || hadLegacy;

  if (!attachments && hasAttachmentContext) {
    const sourceText = hasSeparate ? rawAttachmentCtx : rawContent;
    const extracted: KeyChatAttachment[] = [];
    for (const match of sourceText.matchAll(ATTACHMENT_HEADER_NAME_RE)) {
      const name = match[1]?.trim();
      if (name) {
        extracted.push({ id: `restored-${extracted.length}`, name, url: "", contentType: "application/octet-stream" });
      }
    }
    if (extracted.length > 0) attachments = extracted;
  }

  return { content: cleanContent, attachments, hasAttachmentContext };
}

export function useKeyChatActions() {
  const chat = useKeyChat();
  const { start: startStream, stop: stopStream } = useKeyStream();
  const { think, stop: stopThinking } = useKeyCognition();
  const { isAlive } = chat;
  const processingRef = useRef(false);

  const chatMode = (chat.chatMode ?? "general") as string;

  const buildHistory = useCallback((): KeyChatMessage[] => {
    return chat.messages.filter((m) => m.role !== "system");
  }, [chat.messages]);

  const _appendAssistantFromResponse = useCallback(
    (res: FlowChatResponse, id?: string) => {
      const messageId = id ?? nanoid();
      const assistantMsg: KeyChatMessage = {
        id: messageId,
        role: "assistant",
        content: res.reply || "",
        timestamp: Date.now(),
        pendingConfirmations: res.pendingConfirmations,
        requiresConfirmation: res.requiresConfirmation,
        toolResults: res.toolResults,
        card: res.card,
        usage: res.usage,
      };

      if (res.pendingConfirmations && res.pendingConfirmations.length > 0) {
        assistantMsg.plan = res.pendingConfirmations.map((pc) => ({
          toolCallId: pc.toolCallId,
          name: pc.name,
          description: pc.description,
          arguments: pc.arguments,
          riskLevel: pc.riskLevel,
          status: "pending",
        }));
      }

      chat.appendMessage(assistantMsg);
      return messageId;
    },
    [chat]
  );

  const processStreamChunk = useCallback(
    (chunk: FlowStreamChunk) => {
      if (chunk.type === "error") {
        chat.setStatus("error");
        chat.setError(chunk.error || "Stream error");
        return;
      }

      if (chunk.type === "content_delta" && chunk.content) {
        // Accumulate delta content rather than replacing
        const lastAssistant = [...chat.messages].reverse().find((m) => m.role === "assistant");
        if (lastAssistant) {
          const accumulated = (lastAssistant.content || "") + chunk.content;
          chat.updateMessage(lastAssistant.id, { content: accumulated });
        }
      }

      if (chunk.type === "confirmation_required" && chunk.pendingConfirmations) {
        chat.updateLastAssistantMessage({
          pendingConfirmations: chunk.pendingConfirmations,
          requiresConfirmation: true,
          plan: chunk.pendingConfirmations.map((pc) => ({
            toolCallId: pc.toolCallId,
            name: pc.name,
            description: pc.description,
            arguments: pc.arguments,
            riskLevel: pc.riskLevel,
            status: "pending",
          })),
        });
      }

      // Tools that need no confirmation never emit `confirmation_required`, so
      // without this branch they executed with no plan rendered at all — the
      // user saw a pause and then a result with nothing in between.
      if (chunk.type === "tool_calls" && chunk.toolCalls) {
        chat.updateLastAssistantMessage({
          plan: chunk.toolCalls.map((tc) => ({
            toolCallId: tc.id,
            name: tc.name,
            description: tc.description ?? tc.name.replace(/_/g, " "),
            arguments: tc.arguments,
            riskLevel: tc.riskLevel ?? "low",
            status: "executing" as const,
          })),
        });
      }

      if (chunk.variantKey) {
        chat.updateLastAssistantMessage({ variantKey: chunk.variantKey });
      }

      if (chunk.type === "tool_results" && chunk.toolResults) {
        const lastAssistant = [...chat.messages].reverse().find((m) => m.role === "assistant");
        const updatedPlan = lastAssistant?.plan?.map((step) => {
          const result = chunk.toolResults!.find((r) => r.toolCallId === step.toolCallId);
          if (!result) return step;
          if (result.success && result.result) {
            trackAiToolResultEntities(step.name, result.result, {
              sessionId: chat.activeSessionId ?? undefined,
              variantKey: lastAssistant?.variantKey,
            });
          }
          return {
            ...step,
            status: result.success ? "completed" : "failed",
            result: result.result,
            error: result.error,
          } as KeyChatPlanStep;
        });
        chat.updateLastAssistantMessage({
          toolResults: chunk.toolResults as KeyChatMessage["toolResults"],
          requiresConfirmation: false,
          plan: updatedPlan,
        });
      }

      if (chunk.type === "usage" && chunk.usage) {
        chat.updateLastAssistantMessage({ usage: chunk.usage });
      }

      if (chunk.type === "card" && chunk.card) {
        chat.updateLastAssistantMessage({ card: chunk.card });
      }
    },
    [chat]
  );

  // ─── Session Management (declared before sendMessage to avoid TDZ) ───

  // SWP-KEY-CHAT-WEB (BUG-042): loadSessions depends only on the store's stable setSessions and the chat mode, never
  // on the whole chat object (new on every provider render). Every caller loads sessions in an effect keyed on it (the
  // drawer's history, /app/key/chat and the other shells), and loading the sessions changes the chat, so a callback
  // rebuilt per render made each of them read GET flow/sessions in a loop.
  const { setSessions } = chat;
  const loadSessions = useCallback(async () => {
    const businessId = getStoredBusinessId();
    if (!businessId) return;

    // Genome mode doesn't use flow sessions
    if (chatMode === "genome_onboarding") {
      setSessions([]);
      return;
    }

    const res = await fetchFlowSessions(businessId);
    // P433: once the chat store itself has unmounted (it threw after jsdom teardown), a late answer sets nothing;
    // while the store lives, the answer lands even if the component that asked has gone.
    if (!isAlive()) return;
    if (!res.data || !Array.isArray(res.data)) return;

    const sessions: KeyChatSession[] = (res.data as Array<Record<string, unknown>>).map((s) => {
      const rawMessages = ((s.messages as Array<Record<string, unknown>>) ?? []);
      const firstUserRaw = rawMessages.find((m) => m.role === "user");
      const firstUser = firstUserRaw ? sanitizeRestoredUserMessage(firstUserRaw) : null;
      const baseTitle =
        firstUser?.content ||
        firstUser?.attachments?.[0]?.name ||
        (firstUser?.hasAttachmentContext ? "Attachment" : "New chat");
      const title = baseTitle.slice(0, 60);
      return {
        id: String(s.id),
        title: title + (baseTitle.length > 60 ? "…" : ""),
        updatedAt: String(s.updatedAt),
        createdAt: String(s.createdAt),
      };
    });
    // The pinned genome conversation always sorts first.
    sessions.sort((a, b) => (a.id === "onboarding" ? -1 : b.id === "onboarding" ? 1 : 0));
    setSessions(sessions);
  }, [setSessions, chatMode, isAlive]);

  const selectSession = useCallback(
    async (sessionId: string) => {
      const businessId = getStoredBusinessId();
      if (!businessId) return;
      chat.setActiveSessionId(sessionId);
      chat.setMessages([]);
      chat.setStatus("loading");

      const res = await fetchFlowSessions(businessId);
      // P433: once the chat store itself has unmounted (it threw after jsdom teardown), a late answer sets nothing;
      // while the store lives, the answer lands even if the component that asked has gone.
      if (!chat.isAlive()) return;
      const session = ((res.data as Array<Record<string, unknown>>) ?? []).find((s) => s.id === sessionId);
      if (session && Array.isArray(session.messages as unknown[])) {
        const restored: KeyChatMessage[] = (session.messages as Array<Record<string, unknown>>).map((m, idx: number) => {
          const role = String(m.role) as "user" | "assistant" | "system";
          if (role === "user") {
            const sanitized = sanitizeRestoredUserMessage(m);
            return {
              id: String(m.id ?? `${sessionId}-${idx}`),
              role,
              content: sanitized.content,
              timestamp: m.timestamp ? new Date(String(m.timestamp)).getTime() : Date.now(),
              attachments: sanitized.attachments,
              hasAttachmentContext: sanitized.hasAttachmentContext || undefined,
              pendingConfirmations: m.pendingConfirmations as KeyChatMessage["pendingConfirmations"],
              plan: m.plan as KeyChatMessage["plan"],
              toolResults: m.toolResults as KeyChatMessage["toolResults"],
              requiresConfirmation: Boolean(m.requiresConfirmation),
              usage: m.usage as KeyChatMessage["usage"],
            };
          }
          return {
            id: String(m.id ?? `${sessionId}-${idx}`),
            role,
            content: String(m.content || ""),
            timestamp: m.timestamp ? new Date(String(m.timestamp)).getTime() : Date.now(),
            attachments: m.attachments as KeyChatMessage["attachments"],
            pendingConfirmations: m.pendingConfirmations as KeyChatMessage["pendingConfirmations"],
            plan: m.plan as KeyChatMessage["plan"],
            toolResults: m.toolResults as KeyChatMessage["toolResults"],
            requiresConfirmation: Boolean(m.requiresConfirmation),
            usage: m.usage as KeyChatMessage["usage"],
          };
        });
        chat.setMessages(restored);
      }
      chat.setStatus("idle");
    },
    [chat]
  );

  const createNewSession = useCallback(() => {
    chat.resetForNewSession();
  }, [chat]);

  const deleteSession = useCallback(
    async (sessionId: string) => {
      const businessId = getStoredBusinessId();
      if (!businessId) return;
      await deleteFlowSession(businessId, sessionId);
      if (chat.activeSessionId === sessionId) {
        chat.resetForNewSession();
      }
      await loadSessions();
    },
    [chat, loadSessions]
  );

  // ─── Send Message ───

  const sendMessage = useCallback(
    async (
      text?: string,
      opts?: {
        pendingConfirmation?: { toolCallId: string; confirmed: boolean; toolName?: string; toolArgs?: Record<string, unknown>; confirmationId?: string };
        /**
         * Drive a turn without showing the prompt that caused it. The
         * onboarding view advances steps by asking KEY for the next card; that
         * instruction is machinery, not something the user said, so it must not
         * appear in the transcript.
         */
        silent?: boolean;
      },
    ) => {
      const businessId = getStoredBusinessId();
      if (!businessId) {
        chat.setError("No business selected");
        return;
      }

      // SWP-KEY-CHAT-WEB (BUG-040): only a string is a message; anything else (a click event a button handed over)
      // means "send what is in the box".
      const messageText = (typeof text === "string" ? text : chat.input).trim();
      const attachments: KeyChatAttachment[] = chat.attachments;

      if (!messageText && attachments.length === 0 && !opts?.pendingConfirmation) return;

      // Atomic check-and-set for processing state to prevent race conditions
      if (processingRef.current) return;
      processingRef.current = true;

      // BD-04: Explicit Avatar / OS UI self-embodiment commands execute deterministically live via KEY-MESH
      if (!opts?.silent && !opts?.pendingConfirmation && messageText && isExplicitEmbodimentCommand(messageText)) {
        const plan = dispatchKeySelfEmbodimentDirective(messageText, "key");
        const now = Date.now();
        chat.appendMessage({ id: nanoid(), role: "user", content: messageText, timestamp: now });
        chat.appendMessage({
          id: nanoid(),
          role: "assistant",
          content: plan.constitutional.valid
            ? `**KEY Self-Embodiment Applied Live** (\`${plan.constitutional.fingerprint}\`)\n\n${plan.rationale.map((r) => `- ${r}`).join("\n")}\n\n_Synced across connected KEY-MESH devices with an automatic rollback snapshot in \`/key-studio\`._`
            : `**Blocked by Living Constitution:** ${plan.constitutional.violations.join(" ")}`,
          timestamp: now + 1,
        });
        chat.setInput("");
        processingRef.current = false;
        return;
      }

      // Loop 1 implicit learning: detect conversational corrections immediately
      if (!opts?.silent && messageText) {
        const lastMsg = chat.messages[chat.messages.length - 1];
        if (
          lastMsg?.role === "assistant" &&
          /^(no|nope|nah|wrong|incorrect|actually|wait)\b[\s,.:!-]|\b(that'?s\s+(wrong|incorrect)|i\s+meant|change\s+(it|that)\s+to|switch\s+(it|that)\s+to|always\s+use|never\s+use)\b/i.test(
            messageText,
          )
        ) {
          void createAiQualitySignal(businessId, {
            commandId: lastMsg.id,
            module: "key",
            signalType: "conversational_correction",
            rating: 1,
            comment: messageText.slice(0, 500),
            context: {
              sessionId: chat.activeSessionId ?? undefined,
              variantKey: lastMsg.variantKey,
              actualResponse: lastMsg.content?.slice(0, 600),
              expectedCorrection: messageText.slice(0, 500),
            },
          });
        }
      }

      chat.setError(undefined);

      // For a confirmation turn (or a silent system-driven advance), do not
      // add a new user message to the visible transcript.
      if (!opts?.pendingConfirmation && !opts?.silent) {
        const userMsg: KeyChatMessage = {
          id: nanoid(),
          role: "user",
          content: messageText,
          timestamp: Date.now(),
          attachments: attachments.length > 0 ? attachments : undefined,
        };
        chat.appendMessage(userMsg);
        chat.setInput("");
        chat.clearAttachments();
      }

      chat.setStatus("streaming");
      window.dispatchEvent(new CustomEvent("kf:key-state", { detail: { state: "processing" } }));

      const assistantId = nanoid();
      chat.appendMessage({
        id: assistantId,
        role: "assistant",
        content: "",
        timestamp: Date.now(),
      });

      // Genome onboarding mode uses a different endpoint
      if (chatMode === "genome_onboarding") {
        try {
          const res = await sendGenomeMessage(businessId, messageText);
          if (res.data) {
            const genomeMsg = res.data.message;
            const proposed = res.data.proposedUpdates;

            // Build content with proposed updates as formatted cards
            let content = genomeMsg.content;
            if (proposed) {
              content += `\n\n**Proposed Update: ${proposed.section}**\n${proposed.summary}`;
            }

            chat.updateMessage(assistantId, {
              content,
              timestamp: new Date(genomeMsg.createdAt).getTime(),
              // Store proposed updates in card for renderer to display
              card: proposed
                ? {
                    type: "ownership-legal",
                    title: `Proposed: ${proposed.section}`,
                    step: proposed.section,
                    data: { ...proposed.data, _proposedSummary: proposed.summary },
                  }
                : undefined,
            });
          } else {
            chat.updateMessage(assistantId, {
              content: res.error || "Sorry, I encountered an error. Please try again.",
            });
            chat.setStatus("error");
            chat.setError(res.error ?? undefined);
          }
        } catch (_err) {
          chat.updateMessage(assistantId, {
            content: "Sorry, I encountered an error. Please try again.",
          });
          chat.setStatus("error");
          chat.setError((_err as Error).message);
        } finally {
          chat.setStatus("idle");
          processingRef.current = false;
          window.dispatchEvent(new CustomEvent("kf:key-state", { detail: { state: "idle" } }));
          void loadSessions();
        }
        return;
      }

      const history = buildHistory().slice(0, -1); // exclude the empty assistant placeholder

      const hubHints: string[] = [...(chat.pageContext?.hints ?? [])];
      if (chat.selectedModel.provider !== "auto") {
        hubHints.push(`llm:provider=${chat.selectedModel.provider}`);
        if (chat.selectedModel.modelId) {
          hubHints.push(`llm:model=${chat.selectedModel.modelId}`);
        }
      }
      if (chat.enabledTools.length > 0) {
        hubHints.push(`tools:enabled=${chat.enabledTools.join(",")}`);
      }
      const enrichedPageContext =
        hubHints.length > 0
          ? { ...(chat.pageContext ?? {}), hints: hubHints }
          : chat.pageContext;

      const fallbackToRest = async () => {
        try {
          const res = await sendFlowChat(
            businessId,
            messageText,
            history,
            opts?.pendingConfirmation,
            enrichedPageContext as Record<string, unknown>,
            chat.activeSessionId,
            attachments.map((a) => ({
              type: getAttachmentType(a.contentType),
              url: a.url,
              name: a.name,
              mimeType: a.contentType,
              objectPath: a.objectPath,
            }))
          );
          if (res.data) {
            if (res.data.sessionId) chat.setActiveSessionId(res.data.sessionId);
            // Update the placeholder in-place rather than appending a duplicate
            chat.updateMessage(assistantId, { content: res.data.reply });
            // Only append plan/confirmation/card metadata from the response
            if (res.data.pendingConfirmations?.length || res.data.toolResults?.length || res.data.card) {
              chat.updateMessage(assistantId, {
                pendingConfirmations: res.data.pendingConfirmations,
                requiresConfirmation: res.data.requiresConfirmation,
                toolResults: res.data.toolResults,
                card: res.data.card,
                usage: res.data.usage,
                plan: res.data.pendingConfirmations?.map((pc) => ({
                  toolCallId: pc.toolCallId,
                  name: pc.name,
                  description: pc.description,
                  arguments: pc.arguments,
                  riskLevel: pc.riskLevel,
                  status: "pending" as const,
                })),
              });
            }
          } else {
            chat.updateMessage(assistantId, {
              content: res.error || "Sorry, I encountered an error. Please try again.",
            });
            chat.setStatus("error");
            chat.setError(res.error ?? undefined);
          }
        } catch (_err) {
          chat.updateMessage(assistantId, {
            content: "Sorry, I encountered an error. Please try again.",
          });
        }
      };

      // A confirmation that carries a server-issued id goes to the REST route.
      // The stream route has no field for a confirmation, so sending one there
      // starts an ordinary turn with an empty message and the action the user
      // just confirmed is never executed.
      if (opts?.pendingConfirmation?.confirmationId) {
        await fallbackToRest();
        chat.setStatus("idle");
        processingRef.current = false;
        window.dispatchEvent(new CustomEvent("kf:key-state", { detail: { state: "idle" } }));
        void loadSessions();
        return;
      }

      await startStream(
        {
          businessId,
          message: messageText,
          history,
          sessionId: chat.activeSessionId,
          pageContext: enrichedPageContext,
          attachments,
          // Send a role ONLY when the user picked a specific one.
          //
          // This used to send `chatMode ?? "general"`, and "general" is truthy,
          // so the server's `role ?? inferRole(...)` always short-circuited —
          // detectRoleFromContext never ran in production. Route, focused
          // entity and conversation stickiness were all dead, and KEY was never
          // Sales Key or Finance Key for anyone. The docked chat bubble, which
          // is the chat most users touch, has no mode picker at all, so it was
          // permanently pinned to general.
          //
          // "General" now means what its label says — general assistance,
          // adapt to what I'm doing — rather than "force the generalist role".
          role:
            !chatMode || chatMode === "general" || chatMode === "genome_onboarding"
              ? undefined
              : (chatMode as string),
        },
        {
          onChunk: (chunk) => {
            processStreamChunk(chunk);
          },
          onDone: (sessionId) => {
            if (sessionId) chat.setActiveSessionId(sessionId);
            chat.setStatus("idle");
            processingRef.current = false;
            window.dispatchEvent(new CustomEvent("kf:key-state", { detail: { state: "idle" } }));
            void loadSessions();
          },
          onError: async (_error) => {
            // Fall back to the non-streaming endpoint before giving up.
            await fallbackToRest();
            chat.setStatus("idle");
            processingRef.current = false;
            window.dispatchEvent(new CustomEvent("kf:key-state", { detail: { state: "idle" } }));
          },
        }
      );
    },
    [chat, buildHistory, processStreamChunk, startStream, chatMode, loadSessions]
  );

  // ─── Deep Think ───

  /**
   * Route a question through the full consciousness pipeline instead of the
   * flow chat, streaming each cognitive layer into the message as it lands.
   *
   * This is a separate path on purpose. Flow chat is tool-calling and fast;
   * deep think runs ten cognitive steps and is slower, so the user chooses it
   * rather than paying for it on every message.
   */
  const deepThink = useCallback(
    async (text?: string) => {
      const businessId = getStoredBusinessId();
      if (!businessId) {
        chat.setError("No business selected");
        return;
      }

      const messageText = (typeof text === "string" ? text : chat.input).trim();
      if (!messageText) return;

      if (processingRef.current) return;
      processingRef.current = true;

      chat.setError(undefined);
      chat.appendMessage({
        id: nanoid(),
        role: "user",
        content: messageText,
        timestamp: Date.now(),
      });
      chat.setInput("");
      chat.setStatus("streaming");
      window.dispatchEvent(
        new CustomEvent("kf:key-state", { detail: { state: "processing" } })
      );

      const assistantId = nanoid();
      chat.appendMessage({
        id: assistantId,
        role: "assistant",
        content: "",
        timestamp: Date.now(),
        cognition: [],
        cognitionActive: true,
      });

      // Accumulate locally: reading phases back off the store would race with
      // React's batching and drop steps that land in the same tick.
      const collected: KeyChatMessage["cognition"] = [];
      let failed = false;

      await think(
        { businessId, text: messageText, sessionId: chat.activeSessionId },
        {
          onPhase: (phase) => {
            collected.push(phase);
            chat.updateMessage(assistantId, { cognition: [...collected] });
          },
          onAnswer: (answer) => {
            chat.updateMessage(assistantId, {
              content: answer.text,
              cognitionActive: false,
              cognitionSummary: {
                reasoningMode: answer.reasoningMode,
                confidence: answer.confidence,
                permitted: answer.permitted,
              },
            });
          },
          onError: (message) => {
            failed = true;
            chat.updateMessage(assistantId, {
              content:
                "I couldn't complete that line of thinking. Please try again.",
              cognitionActive: false,
            });
            chat.setStatus("error");
            chat.setError(message);
          },
          onDone: () => {
            chat.updateMessage(assistantId, { cognitionActive: false });
          },
        }
      );

      // Settle once, after the stream has fully finished. onDone does not fire
      // on the error path, so clearing the guard here covers both — and an
      // error status must survive rather than be overwritten with "idle".
      chat.updateMessage(assistantId, { cognitionActive: false });
      chat.setStatus(failed ? "error" : "idle");
      processingRef.current = false;
      window.dispatchEvent(
        new CustomEvent("kf:key-state", { detail: { state: "idle" } })
      );
    },
    [chat, think]
  );

  const confirmAction = useCallback(
    async (toolCallId: string, confirmed: boolean, toolName: string, toolArgs: Record<string, unknown>) => {
      // The server issues an id with a confirmation it will only execute by
      // that id. It arrives on the message's pendingConfirmations, so it is
      // looked up here by tool call and sent back with the answer.
      let confirmationId: string | undefined;
      for (const m of chat.messages) {
        const pending = m.pendingConfirmations?.find((pc) => pc.toolCallId === toolCallId);
        if (pending?.confirmationId) confirmationId = pending.confirmationId;
      }
      await sendMessage("", {
        pendingConfirmation: { toolCallId, confirmed, toolName, toolArgs, ...(confirmationId ? { confirmationId } : {}) },
      });
    },
    [sendMessage, chat.messages]
  );

  const stop = useCallback(() => {
    stopStream();
    stopThinking();
    chat.setStatus("idle");
    processingRef.current = false;
    window.dispatchEvent(new CustomEvent("kf:key-state", { detail: { state: "idle" } }));
  }, [stopStream, stopThinking, chat]);

  return {
    sendMessage,
    deepThink,
    confirmAction,
    stop,
    loadSessions,
    selectSession,
    createNewSession,
    deleteSession,
    isProcessing: () => processingRef.current,
  };
}
