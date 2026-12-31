export interface AgentCard {
  id: string;
  name: string;
  lane: string;
  role: string;
  authorityLevel: string;
  maxCoreMemoryBytes: number;
  pollCadenceMinutes: number;
}

export interface DecisionOption {
  id: string;
  label: string;
  detail?: string;
}

export interface FounderDecisionItem {
  id: string;
  origin?: "agent-room" | "work-ledger";
  eventId: string;
  threadId: string;
  hlc: string;
  timestamp: string;
  from: string;
  title: string;
  question: string;
  blastRadius: string;
  recommendedOptionId: string;
  notifyRoles: string[];
  options: DecisionOption[];
  status: "pending" | "resolved";
  resolution: {
    eventId: string;
    choiceId: string;
    choiceLabel: string;
    note: string;
    decidedAt: string;
    decidedBy: string;
  } | null;
}

export interface RoomMessageSummary {
  id: string;
  hlc: string;
  timestamp: string;
  traceparent: string;
  type: string;
  from: string;
  to: string[];
  threadId: string;
  state: string;
  visibility: string;
  trustCapability: string;
  quarantined: boolean;
  requiresFounder: boolean;
  summary: string;
}

export interface CoreMemoryInfo {
  bytes: number;
  budgetBytes: number;
}

export interface AgentRoomApiState {
  compiledAt: string;
  hlc: string;
  protocol: string;
  valid: boolean;
  counts: {
    agents: number;
    totalEvents: number;
    activeEvents: number;
    invalidatedEvents: number;
    quarantinedEvents: number;
    pendingDecisions: number;
    pendingRoomDecisions?: number;
    pendingWorkLedgerDecisions?: number;
    resolvedDecisions: number;
    deadLetters: number;
  };
  unifiedSources?: {
    workLedgerPresent: boolean;
    workLedgerOpenQuestions: number;
    workLedgerInFlight: number;
    workLedgerFollowUps: number;
    osCyclesStatus: string;
    publicControlRoomIssue: number;
  };
  agents: AgentCard[];
  roleInboxes: Record<string, Array<{ id: string; summary: string; slaBreached: boolean }>>;
  deadLetters: Array<{ id: string; recipient: string; summary: string; ageHours: number }>;
  decisions: FounderDecisionItem[];
  coreMemoryByRole: Record<string, CoreMemoryInfo>;
  recentMessages: RoomMessageSummary[];
}
