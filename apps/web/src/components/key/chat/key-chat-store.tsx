"use client";

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import type {
  CopilotModule,
  KeyChatAttachment,
  KeyChatMessage,
  KeyChatPageContext,
  KeyChatSession,
  KeyChatStatus,
  KeyChatMode,
  KeyModelPreference,
} from "./types";

const DEFAULT_MODEL_PREFERENCE: KeyModelPreference = {
  provider: "auto",
  label: "Auto (KEY Router)",
};

const DEFAULT_ENABLED_TOOLS = ["convergence", "google-drive", "whatsapp", "calendar", "mcp"];
const MODEL_STORAGE_KEY = "kf:key-hub:selected-model";

interface KeyChatContextValue {
  open: boolean;
  setOpen: (open: boolean | ((prev: boolean) => boolean)) => void;
  toggle: () => void;

  activeSessionId: string | null;
  setActiveSessionId: (id: string | null) => void;

  sessions: KeyChatSession[];
  setSessions: (sessions: KeyChatSession[]) => void;

  messages: KeyChatMessage[];
  setMessages: (messages: KeyChatMessage[] | ((prev: KeyChatMessage[]) => KeyChatMessage[])) => void;
  appendMessage: (message: KeyChatMessage) => void;
  updateMessage: (id: string, patch: Partial<KeyChatMessage>) => void;
  updateLastAssistantMessage: (patch: Partial<KeyChatMessage>) => void;

  input: string;
  setInput: (input: string | ((prev: string) => string)) => void;

  attachments: KeyChatAttachment[];
  addAttachment: (attachment: KeyChatAttachment) => void;
  removeAttachment: (id: string) => void;
  clearAttachments: () => void;

  status: KeyChatStatus;
  setStatus: (status: KeyChatStatus) => void;

  currentModule?: CopilotModule;
  setCurrentModule: (module?: CopilotModule) => void;

  pageContext?: KeyChatPageContext;
  setPageContext: (context?: KeyChatPageContext) => void;

  chatMode?: KeyChatMode;
  setChatMode: (mode?: KeyChatMode) => void;

  selectedModel: KeyModelPreference;
  setSelectedModel: (model: KeyModelPreference) => void;

  enabledTools: string[];
  toggleTool: (toolId: string) => void;

  error?: string;
  setError: (error?: string) => void;

  showHistory: boolean;
  setShowHistory: (value: boolean | ((prev: boolean) => boolean)) => void;

  resetForNewSession: () => void;

  /** P433: whether this store is still mounted (a read that answers later sets nothing once it is not). */
  isAlive: () => boolean;
}

const KeyChatContext = createContext<KeyChatContextValue | undefined>(undefined);

function readStoredModel(): KeyModelPreference {
  if (typeof window === "undefined") return DEFAULT_MODEL_PREFERENCE;
  try {
    const raw = window.sessionStorage.getItem(MODEL_STORAGE_KEY);
    if (!raw) return DEFAULT_MODEL_PREFERENCE;
    const parsed = JSON.parse(raw) as Partial<KeyModelPreference>;
    if (parsed && typeof parsed.provider === "string" && typeof parsed.label === "string") {
      return {
        provider: parsed.provider as KeyModelPreference["provider"],
        modelId: typeof parsed.modelId === "string" ? parsed.modelId : undefined,
        label: parsed.label,
      };
    }
  } catch (err) {
    if (err instanceof Error && process.env.NODE_ENV === "development") {
      console.warn("[KeyChatProvider] ignoring unreadable stored model preference:", err.message);
    }
  }
  return DEFAULT_MODEL_PREFERENCE;
}

export function KeyChatProvider({ children }: { children: ReactNode }) {
  const [open, setOpenState] = useState(false);
  const [activeSessionId, setActiveSessionIdState] = useState<string | null>(null);
  const [sessions, setSessionsState] = useState<KeyChatSession[]>([]);
  const [messages, setMessagesState] = useState<KeyChatMessage[]>([]);
  const [input, setInputState] = useState("");
  const [attachments, setAttachments] = useState<KeyChatAttachment[]>([]);
  const [status, setStatusState] = useState<KeyChatStatus>("idle");
  const [currentModule, setCurrentModule] = useState<CopilotModule | undefined>(undefined);
  const [pageContext, setPageContext] = useState<KeyChatPageContext | undefined>(undefined);
  const [chatMode, setChatMode] = useState<KeyChatMode | undefined>("general");
  const [selectedModel, setSelectedModelState] = useState<KeyModelPreference>(readStoredModel);
  const [enabledTools, setEnabledTools] = useState<string[]>(DEFAULT_ENABLED_TOOLS);
  const [error, setErrorState] = useState<string | undefined>(undefined);
  const [showHistory, setShowHistoryState] = useState(true);

  const setSelectedModel = useCallback((model: KeyModelPreference) => {
    setSelectedModelState(model);
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.setItem(MODEL_STORAGE_KEY, JSON.stringify(model));
      } catch (err) {
        if (err instanceof Error && process.env.NODE_ENV === "development") {
          console.warn("[KeyChatProvider] could not persist model preference:", err.message);
        }
      }
    }
  }, []);

  const toggleTool = useCallback((toolId: string) => {
    setEnabledTools((prev) =>
      prev.includes(toolId) ? prev.filter((id) => id !== toolId) : [...prev, toolId],
    );
  }, []);

  // P433: the store's own lifetime (it sits in the app layout and outlives the components that read through it).
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  const isAlive = useCallback(() => aliveRef.current, []);

  // Mobile: the history rail overlays the chat — start collapsed on small screens.
  useEffect(() => {
    const t = setTimeout(() => {
      if (window.matchMedia("(max-width: 1023px)").matches) setShowHistoryState(false);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const setOpen = useCallback((value: boolean | ((prev: boolean) => boolean)) => {
    if (typeof value === "function") {
      setOpenState((prev) => {
        const next = value(prev);
        if (!next) setErrorState(undefined);
        return next;
      });
    } else {
      setOpenState(value);
      if (!value) setErrorState(undefined);
    }
  }, []);

  const toggle = useCallback(() => {
    setOpen((prev) => !prev);
  }, [setOpen]);

  const setSessions = useCallback((value: KeyChatSession[]) => {
    setSessionsState(value);
  }, []);

  const setMessages = useCallback((value: KeyChatMessage[] | ((prev: KeyChatMessage[]) => KeyChatMessage[])) => {
    setMessagesState(value);
  }, []);

  const appendMessage = useCallback((message: KeyChatMessage) => {
    setMessagesState((prev) => [...prev, message]);
  }, []);

  const updateMessage = useCallback((id: string, patch: Partial<KeyChatMessage>) => {
    setMessagesState((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...patch } : m))
    );
  }, []);

  const updateLastAssistantMessage = useCallback((patch: Partial<KeyChatMessage>) => {
    setMessagesState((prev) => {
      for (let i = prev.length - 1; i >= 0; i--) {
        if (prev[i].role === "assistant") {
          const next = [...prev];
          next[i] = { ...next[i], ...patch };
          return next;
        }
      }
      return prev;
    });
  }, []);

  const setInput = useCallback((value: string | ((prev: string) => string)) => {
    if (typeof value === "function") {
      setInputState(value);
    } else {
      setInputState(value);
    }
  }, []);

  const addAttachment = useCallback((attachment: KeyChatAttachment) => {
    setAttachments((prev) => [...prev, attachment]);
  }, []);

  const removeAttachment = useCallback((id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const clearAttachments = useCallback(() => {
    setAttachments([]);
  }, []);

  const setStatus = useCallback((value: KeyChatStatus) => {
    setStatusState(value);
  }, []);

  const setError = useCallback((value?: string) => {
    setErrorState(value);
  }, []);

  const setShowHistory = useCallback((value: boolean | ((prev: boolean) => boolean)) => {
    setShowHistoryState(value);
  }, []);

  const resetForNewSession = useCallback(() => {
    setActiveSessionIdState(null);
    setMessagesState([]);
    setInputState("");
    setAttachments([]);
    setStatusState("idle");
    setErrorState(undefined);
    setShowHistoryState(false);
    setChatMode("general");
  }, []);

  return (
    <KeyChatContext.Provider
      value={{
        isAlive,
        open,
        setOpen,
        toggle,
        activeSessionId,
        setActiveSessionId: setActiveSessionIdState,
        sessions,
        setSessions,
        messages,
        setMessages,
        appendMessage,
        updateMessage,
        updateLastAssistantMessage,
        input,
        setInput,
        attachments,
        addAttachment,
        removeAttachment,
        clearAttachments,
        status,
        setStatus,
        currentModule,
        setCurrentModule,
        pageContext,
        setPageContext,
        chatMode,
        setChatMode,
        selectedModel,
        setSelectedModel,
        enabledTools,
        toggleTool,
        error,
        setError,
        showHistory,
        setShowHistory,
        resetForNewSession,
      }}
    >
      {children}
    </KeyChatContext.Provider>
  );
}

export function useOptionalKeyChat() {
  return useContext(KeyChatContext);
}

export function useKeyChat() {
  const ctx = useContext(KeyChatContext);
  if (!ctx) throw new Error("useKeyChat must be used within <KeyChatProvider>");
  return ctx;
}
