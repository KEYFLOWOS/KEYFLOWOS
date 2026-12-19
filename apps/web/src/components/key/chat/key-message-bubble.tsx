"use client";

import { useCallback, useState } from "react";
import { motion } from "framer-motion";
import { User, Copy, Check, RotateCcw, Sparkles, Flag, Paperclip } from "lucide-react";
import { cn } from "@/lib/utils";
import { KeyMessageVoice } from "./use-key-voice-queue";
import type { KeyChatMessage } from "./types";

interface KeyMessageBubbleProps {
  message: KeyChatMessage;
  isStreaming?: boolean;
  isGrouped?: boolean;
  onCopy?: (text: string) => void;
  onRegenerate?: () => void;
  onFlagWrong?: () => void;
  children?: React.ReactNode;
}

function formatTime(timestamp: number) {
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch (__nfErr) { console.warn(`[key-message-bubble] non-fatal error:`, __nfErr instanceof Error ? __nfErr.message : String(__nfErr));
    return "";
  }
}

export function KeyMessageBubble({
  message,
  isStreaming,
  isGrouped,
  onCopy,
  onRegenerate,
  onFlagWrong,
  children,
}: KeyMessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";
  const isAssistant = message.role === "assistant";
  const attachmentChips =
    isUser && message.attachments && message.attachments.length > 0
      ? message.attachments.map((att, idx) => ({ key: att.id || `att-${idx}`, label: att.name || "Attachment" }))
      : isUser && message.hasAttachmentContext
        ? [{ key: "attachment-context", label: "Attachment" }]
        : [];

  const handleCopy = useCallback(() => {
    if (!message.content) return;
    void navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
    onCopy?.(message.content);
  }, [message.content, onCopy]);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn("flex w-full max-w-3xl", isUser ? "justify-end" : "justify-start")}
    >
      <div className={cn("flex gap-2.5 max-w-[90%] sm:max-w-[85%]", isUser ? "flex-row-reverse" : "flex-row")}>
        {/* Avatar */}
        {!isGrouped && (
          <div
            className={cn(
              "w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 mt-1",
              isUser ? "bg-primary/10" : "bg-gradient-to-br from-violet/20 to-primary/20",
            )}
          >
            {isUser ? (
              <User className="w-3.5 h-3.5 text-primary" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-violet" />
            )}
          </div>
        )}

        <div className={cn("flex flex-col min-w-0", isUser ? "items-end" : "items-start")}>
          {/* Bubble */}
          <div
            className={cn(
              "relative px-3.5 py-2.5 text-sm leading-relaxed rounded-2xl border",
              isUser
                ? "rounded-tr-sm bg-primary text-primary-foreground border-primary"
                : "rounded-tl-sm bg-card border-border shadow-sm",
            )}
          >
            {attachmentChips.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-1.5" data-testid="message-attachment-chips">
                {attachmentChips.map((chip) => (
                  <span
                    key={chip.key}
                    data-testid="message-attachment-chip"
                    className="inline-flex items-center gap-1 rounded-full bg-primary-foreground/15 px-2 py-0.5 text-xs font-medium"
                  >
                    <Paperclip className="w-3 h-3 shrink-0" />
                    <span className="truncate max-w-[180px]">{chip.label}</span>
                  </span>
                ))}
              </div>
            )}
            {children ?? message.content}
            {isStreaming && (
              <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-current opacity-60 animate-pulse" />
            )}
          </div>

          {/* Meta row */}
          <div className="flex items-center gap-2 mt-1 px-1">
            <span className="text-[10px] text-muted-foreground">{formatTime(message.timestamp)}</span>
            {isAssistant && !isStreaming && (
              <>
                <KeyMessageVoice messageId={message.id} text={message.content} />
                <button
                  onClick={handleCopy}
                  className="text-[10px] text-muted-foreground hover:text-foreground flex items-center gap-0.5 transition-colors"
                  aria-label="Copy message"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? "Copied" : "Copy"}
                </button>
                {onRegenerate && (
                  <button
                    onClick={onRegenerate}
                    className="text-[10px] text-muted-foreground hover:text-foreground flex items-center gap-0.5 transition-colors"
                    aria-label="Regenerate response"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Regenerate
                  </button>
                )}
                {onFlagWrong && (
                  <button
                    onClick={onFlagWrong}
                    className="text-[10px] text-muted-foreground hover:text-destructive flex items-center gap-0.5 transition-colors"
                    aria-label="Flag wrong response"
                  >
                    <Flag className="w-3 h-3" />
                    Flag
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
