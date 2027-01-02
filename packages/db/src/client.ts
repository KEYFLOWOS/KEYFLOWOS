import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient, Prisma } from "@prisma/client";
import { softDelete } from "./middleware/soft-delete";
import { tokenEncryptionExtension } from "./middleware/token-encryption";
import {
  createTenantRlsDriverAdapterFactory,
  getCurrentRlsUserId,
  runWithRlsBypass,
  runWithRlsTransactionBatch,
  runWithRlsUserContext,
  isRlsTransactionBatchActive,
  SET_LOCAL_STRICT_AND_TENANT_RLS_SQL,
} from "./rls-adapter";
import {
  getActiveSoftDeleteTx,
  isSoftDeleteReentry,
  runSoftDeleteReentry,
  wrapPrismaClientWithStrictRls,
} from "./rls-prisma-wrapper";
export {
  runWithRlsTransactionBatch,
  isRlsTransactionBatchActive,
  runWithRlsUserContext,
  SET_LOCAL_STRICT_AND_TENANT_RLS_SQL,
};
export {
  tokenEncryptionKeySource,
  isProductionTokenEncryptionEnv,
  assertProductionTokenEncryptionKey,
  decryptNestedRecord,
  ENCRYPTED_FIELDS,
  classifyStoredToken,
  isTokenEncrypted,
  inspectTokenKeyVersion,
  reencryptToken,
} from "./middleware/token-encryption";
export type {
  TokenEncryptionKeyVar,
  EncryptedModel,
  TokenEncryptionKeyLabel,
  TokenKeyVersionInfo,
} from "./middleware/token-encryption";

// Tenant isolation support via AsyncLocalStorage (injected at runtime by apps/server)
let _tenantContextProvider: { getCurrentBusinessId: () => string | undefined } | undefined;

export function setTenantContextProvider(provider: { getCurrentBusinessId: () => string | undefined }) {
  _tenantContextProvider = provider;
}

function getCurrentBusinessId(): string | undefined {
  return _tenantContextProvider?.getCurrentBusinessId();
}

// Create a connection pool using the DATABASE_URL
const connectionString = process.env.DATABASE_URL;

// Create pool and adapter - adapter must be null (not undefined) if no connection string
let adapter: PrismaPg | null = null;
let pool: InstanceType<typeof Pool> | null = null;

export interface PgPoolConfigSummary {
  connectionString: string;
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
  application_name: string;
  pgbouncerTransactionMode: boolean;
  statement_timeout?: number;
  idle_in_transaction_session_timeout?: number;
}

/**
 * Builds the `pg.Pool` configuration with bounded pool sizing and optional
 * PgBouncer transaction-pooling compatibility (`PG_PGBOUNCER_MODE=transaction`).
 *
 * When PgBouncer transaction pooling is active, startup session parameters such
 * as `statement_timeout` and `idle_in_transaction_session_timeout` are omitted
 * because PgBouncer rejects unsupported startup options in transaction mode;
 * our transaction-local `SET LOCAL` RLS bindings (`is_local = true`) remain
 * 100% transaction-pool safe.
 */
export function buildPgPoolConfig(
  connStr: string,
  env: Record<string, string | undefined> = process.env,
): PgPoolConfigSummary {
  const poolMax = Math.max(5, Math.min(100, Number(env.PG_POOL_MAX) || 20));
  const statementTimeoutMs = Math.max(1000, Number(env.PG_STATEMENT_TIMEOUT_MS) || 30_000);
  const idleInTxTimeoutMs = Math.max(1000, Number(env.PG_IDLE_IN_TX_TIMEOUT_MS) || 15_000);
  const pgbouncerTransactionMode =
    (env.PG_PGBOUNCER_MODE ?? "").trim().toLowerCase() === "transaction" ||
    /[?&]pgbouncer=true(?:&|$)/i.test(connStr);

  const base: PgPoolConfigSummary = {
    connectionString: connStr,
    max: poolMax,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    application_name: "keyflowos-api",
    pgbouncerTransactionMode,
  };

  if (!pgbouncerTransactionMode) {
    base.statement_timeout = statementTimeoutMs;
    base.idle_in_transaction_session_timeout = idleInTxTimeoutMs;
  }

  return base;
}

if (connectionString) {
  const poolCfg = buildPgPoolConfig(connectionString, process.env);
  const { pgbouncerTransactionMode: _omitMode, ...pgOptions } = poolCfg;

  pool = new Pool(pgOptions);

  // Handle pool errors gracefully — don't crash the process on transient DB hiccups
  pool.on("error", (err: Error) => {
    // eslint-disable-next-line no-console
    console.error("[PrismaPool] Unexpected pool error:", err.message);
  });

  // Audit Finding #1 (EG-011): Bind transaction-local `app.rls_strict = 'on'`
  // and `app.current_business_id = $1` on every query and transaction executed
  // under an active TenantContext so PostgreSQL FORCE ROW LEVEL SECURITY is
  // actively enforced at the database engine layer, not fail-open.
  adapter = createTenantRlsDriverAdapterFactory(new PrismaPg(pool as any), getCurrentBusinessId);
}

export const DEFAULT_FIND_MANY_CAP = 1000;

// Default pagination guard: prevents unbounded findMany queries and makes
// silent truncation loud when an unpaginated query exceeds 1,000 rows (Audit Finding 5).
const defaultTakeExtension = Prisma.defineExtension({
  query: {
    $allModels: {
      async findMany({ model, args, query }) {
        if (typeof args.take === "number") {
          const take = Math.min(args.take, DEFAULT_FIND_MANY_CAP);
          return query({ ...args, take });
        }
        const rows = (await query({ ...args, take: DEFAULT_FIND_MANY_CAP + 1 })) as unknown[];
        if (Array.isArray(rows) && rows.length > DEFAULT_FIND_MANY_CAP) {
          const msg =
            `[PrismaDefaultTakeCap] Silent truncation detected on ${model}.findMany(): ` +
            `returned >${DEFAULT_FIND_MANY_CAP} rows without an explicit take. ` +
            `Use cursor pagination (readAllPages) or DB groupBy/aggregate.`;
          if (process.env.PRISMA_THROW_ON_DEFAULT_TRUNCATION === "1") {
            throw new Error(msg);
          }
          // eslint-disable-next-line no-console
          console.warn(msg);
          return rows.slice(0, DEFAULT_FIND_MANY_CAP);
        }
        return rows;
      },
      async findFirst({ args, query }) {
        // findFirst is already implicitly limited to 1, but guard depth
        return query(args);
      },
    },
  },
});

// Models known to have a businessId column (auto-filtered when tenant context is active)
// NOTE: TaskAssignment intentionally excluded — it has no businessId column
// (polymorphic taskType+taskId). Injecting businessId here throws
// PrismaClientValidationError. Its tenancy is enforced at the service layer via
// TaskAssignmentService's task/assignable ownership checks.
export const BUSINESS_ID_MODELS = new Set([
  'BusinessEvent', 'Evidence', 'ContentRequest',
  'ContentDeliveryPackage', 'CallLog', 'ApprovalRequest', 
  'Asset', 'Contact', 'Account', 'Deal', 'Invoice', 'Quote', 'Product',
  'Service', 'Booking', 'BookingWaitlistEntry', 'StaffMember', 'Project', 'ProjectTask', 'Expense',
  'SocialPost', 'EmailCampaign', 'DocumentInstance', 'Site', 'CalendarEvent',
  'ConnectorStatus', 'Automation',
  'OutboundDelivery', 'CommandItem',
  'BusinessEntityLink', 'BusinessRisk', 'CashReserveBucket',
  'WorkflowTemplate', 'WorkflowRun', 'SopDocument',
  'MarketingCampaignPlan', 'BusinessInitiative',
  // Phase 3 Skeleton: KEY Cortex identity & audit tables
  'CortexSession', 'CortexActionLog', 'KeyCommand', 'AiExecutionLog',
  // KEY-GENESIS-001 (KG-02): Persistent Bitemporal Self-Model tables
  'KeySelfModelSnapshot', 'KeySelfModelEntity', 'KeySelfModelEdge', 'KeyEpistemicClaim',
  'KeyCortexMemory', 'AiApprovalItem', 'AiApprovalRequest',
  // Restored after a rename left the list naming models that no longer
  // exist. MessageThread/CommunicationEvent/NotificationEvent were removed
  // from this set because there are no such models; these four are what
  // they became, and every one has a businessId.
  'KeyInboxThread', 'Notification', 'CustomerNotificationLog',
  // ConversationThread was removed 2026-08-07: the model was dropped when the
  // two omnichannel inboxes were merged, so this set named a model that no
  // longer exists — the exact drift the note above describes, committed by the
  // same person who wrote the note.
  //
  // AiGoal/AiPlan added the same day. POST /cortex/goals/:goalId/plans resolved
  // a goal id from the URL with no tenant scoping at any layer, because these
  // were absent here AND the service used findUnique on the bare id. The
  // service is scoped now; this is the second layer, for the paths that do not
  // go through a controller.
  'AiGoal', 'AiPlan',

  // ── Finance / accounting / contracts cluster, added 2026-08-07 ──────────────
  // 30 models audited at every one of their 98 unscoped call sites (two rounds,
  // 40 agents, adversarially verified). Verdicts: every site is either
  // check-then-act on an HTTP path — where injection closes the window between
  // the ownership read and the bare-id write — or unreachable with a tenant
  // context at all, where it is inert. Three sites needed a fix first and got
  // one; see __skipTenantIsolation in posting.service.ts and the note below.
  //
  // What this does NOT protect, stated so nobody reads more into it:
  //   • cron / setInterval / BullMQ / WebSocket / provider-webhook paths. The
  //     interceptor is HTTP-only, so activeBusinessId() is undefined there and
  //     these entries do nothing. Several of those sweeps iterate every tenant
  //     BY DESIGN; the explicit `where: { businessId }` remains their only scope.
  //   • create / createMany / upsert / aggregate / groupBy — not hooked.
  //     A cross-tenant CREATE cannot be stopped here. It is stopped by binding
  //     businessId from the route param, never from the request body.
  'AccountingPeriod', 'BankConnection', 'BankRule', 'BankTransaction',
  'ChartOfAccount', 'Contract', 'ContractAlert', 'ContractParty',
  'ContractTerm', 'ContractVersion', 'CreditNote', 'DealStage',
  'ExpenseBudget', 'ExpenseCategory', 'FinancialAccount', 'FinancialTransaction',
  'FixedAsset', 'LedgerEntry', 'PaymentLink', 'PreOrder', 'PurchaseOrder',
  'RecurringExpense', 'RecurringInvoice', 'RecurringJournalEntry',
  'RevenueAction', 'RevenueAttribution', 'Subscription', 'TaxLiability',
  'TaxRate',

  // ── Batch 1 of the unscoped-ledger reduction, 2026-08-09 ─────────────────
  // Each verified individually, not by the scanner: seven have ZERO findUnique
  // call sites, and BusinessSetting's single one already keys on businessId, so
  // scoping injects the value it already had. None is reachable by a global
  // external key — the lookup that would otherwise become a silent null.
  'BusinessSetting', 'BusinessSnapshot', 'BusinessHealthSnapshot', 'AiUsageLog',
  'ActivityLog', 'AutonomyVerdict', 'AiQualitySignal', 'BusinessSignal',

  // ── Batch 2 of the unscoped-ledger reduction, 2026-08-09 ─────────────────
  // Criterion: ZERO findUnique call sites anywhere in apps/server/src, so no
  // unique lookup exists that an injected businessId could turn into a silent
  // null. Deferred from this batch, for individual review: anything resolved
  // BEFORE a tenant is known or by an external key — ApiKey, AuthorityGrant,
  // Channel*/Connection*/Account*, tokens, credentials, webhooks, sync state.
  // What remains is findFirst/findMany gaining the tenant filter, which is the
  // point, and update/delete failing across tenants, which is also the point.
  'Activity', 'AgentMessage', 'AiMemoryEmbedding', 'AiPlanResult',
  'AiSuggestionEvent', 'AiUsageAlert', 'AttributionResult', 'AutomationOutcome',
  'AutonomyRule', 'BusinessAsset', 'BusinessGoal', 'BusinessMatch',
  'BusinessPlan', 'BusinessProfileVersion', 'BusinessRule', 'BusinessTemplateUsage',
  'Campaign', 'CognitionMemory', 'CognitiveEvent', 'CohortMember',
  'CommercialDocumentTemplate', 'CommunityComment', 'CommunityNotification', 'CommunityPost',
  'Competitor', 'ConnectorActivityLog', 'ConnectorAuditLog', 'ConnectorHealthLog',
  'ConsentRecord', 'ContactAuditEntry', 'ContactDataIssue', 'ContactEvent',
  'ContactMedia', 'ContactMomentumSnapshot', 'ContactPlaybook', 'ContactRelationship',
  'ContactSavedView', 'ContactShare', 'ContentBrief', 'ContractTag',
  'CrmActivity', 'CrmSequence', 'CrmTask', 'CustomFieldDefinition',
  'CustomsDeclaration', 'DelegationLoop', 'DelegationLoopRun', 'DelegationRule',
  'DeliveryNote', 'Document', 'DocumentChangeLog', 'EmailCampaignContact',
  'Event', 'ExchangeRate', 'ExtractedEntity', 'FlowExecution',
  'FlowRoleSubscription', 'FlowSignal', 'FulfillmentRoute', 'GeneratedDocument',
  'GenomeChatMessage', 'GenomeContentStrategy', 'GenomeCrossDomainSnapshot', 'GenomeCustomerSalesSnapshot',
  'GenomeCustomerSegment', 'GenomeDeliveryCapability', 'GenomeEvidence', 'GenomeEvolutionProposal',
  'GenomeFinanceSnapshot', 'GenomeFinancialMetric', 'GenomeMarketingSnapshot', 'GenomeOperationalProcess',
  'GenomeOperationsSnapshot', 'GenomeOutcomeLearningWindow', 'GenomeSalesMotion', 'GoodsReceipt',
  'GrowthInsight', 'GuidanceAssessment', 'HelpdeskTicket', 'IntakeSubmission',
  'JobRole', 'JourneyInstance', 'JourneyTouchpoint', 'KeyAgentConfig',
  'KeyCortexTriggerRule', 'KeyDocument', 'KeyInboxInsight', 'KeyInteractionFeedback',
  'KeyTuningLog', 'KeyUserPreferences', 'KeyVoicePreference', 'KeyflowNote',
  'KeystoreServiceCategory', 'KeystoreServiceListing', 'KeystoreServiceOrder', 'KnowledgeSource',
  'LandingPage', 'Lead', 'LeadForm', 'LeadFormSubmission',
  'MarketplaceListing', 'MatchFeedback', 'MaturityScore', 'MediaAsset',
  'MergeOperation', 'MomentumRecommendation', 'NetworkEdge', 'NetworkNode',
  'OrgAssignment', 'OrgStandard', 'OrgUnit', 'OutboundCampaign',
  'OutputTemplate', 'PayRate', 'PayrollItem', 'PayrollRun',
  'PresenceDailyStat', 'ProcurementRequest', 'ProductEvent', 'ProductReview',
  'ProjectPlan', 'ProjectTemplate', 'Projection', 'PublicEvent',
  'PublicVisitorEvent', 'Receipt', 'Reconciliation', 'RelationshipInsightDismissal',
  'Reminder', 'Report', 'RetainerAgreement', 'ReviewTask',
  'SagaExecution', 'SandboxExecutionLog', 'ScheduledAgentJob', 'SeoIssue',
  'SequenceAttribution', 'Shipment', 'ShippingZone', 'SocialEngagement',
  'StaffPerformanceSnapshot', 'StockCount', 'StockMovement', 'StorefrontConversionDaily',
  'SubscriptionPayment', 'SupportTicket', 'SupportTicketMessage', 'Tag',
  'Task', 'TeamActivityLog', 'TemporalFlowEvent', 'TimeCostEntry',
  'TimeEntry', 'TriggerDefinition', 'UserFeedback', 'VisualIntake',
  'Warehouse', 'WhatsAppContact', 'WonLostReason', 'Workflow',

  // ── Batch 3 of the unscoped-ledger reduction, 2026-08-09 ─────────────────
  // Every findUnique on these keys on `id`, on `businessId`, or on a compound
  // unique whose name already carries the tenant (businessId_date_actionType,
  // courseId_businessId). Injecting businessId there is a no-op, so none can
  // become the silent null that Prisma 6.19 produces for an extra scalar in a
  // WhereUniqueInput.
  //
  // Still held back, and these are the real ones: lookups by an EXTERNAL key —
  // ContactExportJob(token), DriveIntakeFile(driveFileId), IngestionItem and
  // MessageIntake(externalId), PromoCode(code), PushSubscription(endpoint),
  // SitePageDraft(previewToken), WhatsAppMessage(wamid), Membership(userId).
  // Some of the remaining 21 will prove safe on reading — AiMemory's category
  // and key are nested inside businessId_category_key — but that needs eyes.
  'AgentTrigger', 'AutomationFlow', 'AutopilotTask', 'BusinessConstitutionVersion',
  'Cohort', 'ContactImport', 'ContactList', 'ContactMomentum',
  'ContactNote', 'ContactReadState', 'ContactTask', 'CourseEnrollment',
  'CrossModuleWorkflow', 'CustomerJourney', 'EventAttendee', 'FlowDefinition',
  'GenomeExperiment', 'GenomeFact', 'GenomeMemoryEvent', 'GenomeModuleReadiness',
  'GenomeRecommendation', 'GenomeRecommendationOutcome', 'GenomeSignal', 'GoogleFormMapping',
  'InteractionIntent', 'KeyActionProposal', 'KeyEvolutionLog', 'KeyInboxMessage',
  'Message', 'OutboundContent', 'PromptVariant', 'PublicVisitor',
  'QualificationJourney', 'ResponseDraft', 'SavedBusiness', 'SitePagePublished',
  'TemporalFlowMemory',

  // ── Batch 4, 2026-08-09 ───────────────────────────────────────────────────
  // Twenty models on a stronger test than batch 3 used.
  //
  // Batch 3 asked "does any findUnique key on a global unique". That question
  // is necessary and it is not sufficient, and Membership is the proof: every
  // one of its unique lookups keys on `id`, so a key-shape test clears it —
  // while `membership.findMany({ where: { userId } })` in
  // cross-business-intelligence.service.ts:62 means "every business this user
  // belongs to", and the extension injects businessId into findMany just as
  // readily as into findUnique. Scoped, that query returns exactly one row and
  // the multi-business feature quietly stops working.
  // identity.service.ts:769 is worse: `updateMany({ where: { userId: oldId } })`
  // re-points a merged account's memberships across EVERY business, and scoped
  // it silently merges one.
  //
  // So the test applied here is the whole intercepted surface — all fifteen
  // operations, not the five unique ones — and the bar is that EVERY call site
  // in apps/server already names businessId in its own `where`. Where that
  // holds, injection is provably a no-op: it re-states a predicate the caller
  // already wrote. Nothing can become a silent null because nothing changes.
  //
  // Six of the twenty have zero call sites today (BotAgent,
  // BotConversationState, ConnectorAccount, ExternalObjectMap,
  // WebhookDeliveryLog, and ChannelAccount's single one). Those are listed
  // precisely BECAUSE they have no callers: an unlisted model is unscoped by
  // default, so the first query anyone writes against them inherits no
  // protection at all. Listing them now costs nothing and closes that door.
  'AutonomyDailyActionCount', 'AutonomyDailySpend', 'AutopilotSettings',
  'BotAgent', 'BotConversationState', 'BusinessAutonomyProfile',
  'BusinessBlueprint', 'BusinessGenome', 'BusinessGuidanceProfile',
  'ChannelAccount', 'ConnectorAccount', 'ContactSyncAudit',
  'DriveSyncCursor', 'ExternalObjectMap', 'IdempotencyKey',
  'LLMProviderCost', 'MarketStrategy', 'ToolOutcomeScore',
  'Webhook', 'WebhookDeliveryLog',

  // ── Deliberately NOT added: Payment, MarketplaceOrder, WebhookEvent ────────
  // Their lookups live in handleStripeWebhook / handlePaypalWebhook /
  // handleWipayCallback and resolve rows by a GLOBAL provider key
  // (`payment.findUnique({ where: { providerPaymentId } })`), deriving the
  // business FROM the row because a webhook cannot know it beforehand.
  //
  // Adding them buys nothing — a webhook has no tenant context, so the
  // extension never fires. And it is not merely useless: Prisma 6.19 ACCEPTS an
  // extra scalar in a WhereUniqueInput rather than rejecting it (measured, with
  // a negative control), so if a context ever did appear on that path the
  // lookup would return null SILENTLY. No error, no log, no provider retry — a
  // payment taken and never recorded.
  //
  // If you are here to "finish the list", this is the reason it is not
  // finished. Scoping the money path needs the webhook to resolve its business
  // explicitly, not an entry in this set.
  //
  // WebhookEvent joined them 2026-08-09, for the same reason one layer out. Its
  // unique is `@@unique([provider, providerEventId])` — no businessId in it —
  // and that key exists to make a provider's redelivery idempotent. It has zero
  // call sites in apps/server today, which is exactly why it is easy to get
  // wrong: it looks like the six harmless empty ones added above, and it is the
  // opposite. The first handler written against it will be a webhook resolving
  // a row it cannot yet attribute to a business.
  // ── Batch of seven, 2026-08-30 ─────────────────────────────────────────────
  // Cleared by the protocol this file's gate spells out: does EVERY call site
  // already name businessId in its own `where`? Where it does, injection
  // re-states a predicate the caller already wrote and can change nothing.
  //
  // 133 production call sites across the seven, one by one. All but eight
  // already name businessId; those eight were read individually:
  //
  //   FlowSession            0 unscoped sites. Every one names businessId as of
  //                          the session-key fix — which is the same defect this
  //                          set exists to prevent, arriving because the model
  //                          was sitting in the debt ledger. A client-chosen
  //                          `sessionId` addressed one global row and every
  //                          user's onboarding chat wrote into a stranger's.
  //   AuthorityGrant         revokeAuthorityGrant: findFirst({id, businessId})
  //                          proves ownership, then update({where:{id}}).
  //   CognitionSession       updateSession: getSession(businessId, id) first.
  //   ValueConstraint        observeFeedback: the preceding findUnique keys on
  //                          businessId_valueKey_source, businessId included.
  //   ContactInsightSnapshot the contact is read scoped and throws when absent,
  //                          so contactId is already proven to be this tenant's.
  //
  // Check-then-act, all four: injection closes the window between the ownership
  // read and the bare-id write, and changes nothing else.
  //
  //   CampaignBriefing       NOT a no-op, and the reason it is here.
  //                          generateBriefing(businessId, campaignId) does
  //                          findUnique({ where: { campaignId } }) and RETURNS
  //                          the row — so passing another business's campaignId
  //                          returned their briefing. Scoping turns that into a
  //                          miss, which is the point.
  //   PresenceInsightSnapshot its one unscoped site is markAllStale(), which has
  //                          no callers at all. It means "every snapshot" on
  //                          purpose, so it now says so with
  //                          skipTenantIsolation rather than depending on
  //                          happening to run without a tenant context.
  //
  // SitePageDraft was held back in this pass because `getByPreviewToken`
  // keys on previewToken, a GLOBAL @unique with no businessId. KF-EXEC-TENANT-001
  // later moved it only after that public lookup was made explicitly
  // skipTenantIsolation(...), preserving token resolution while default-scoping
  // every tenant-context operation.
  'AuthorityGrant', 'CampaignBriefing', 'CognitionSession',
  'ContactInsightSnapshot', 'FlowSession', 'PresenceInsightSnapshot',
  'ValueConstraint',
  // ── Batch of five, 2026-08-30 (second pass) ───────────────────────────────
  // Same protocol: every call site read, not sampled. 61 production sites
  // across the five; the eleven that did not already name businessId were:
  //
  //   AiMemory              resolveConflicts reads findMany({ businessId })
  //                         and deletes from that set; loadStructuredMemory's
  //                         `whereBase` IS `{ businessId }` — a variable the
  //                         scanner cannot see into, not a missing filter.
  //   CalendarSyncConflict  resolveConflict does findFirst({ id, businessId })
  //                         and throws before the bare-id update. The
  //                         createMany takes businessId by injection.
  //   PromoCode             update and delete are both preceded by
  //                         findFirst({ id: promoId, businessId }) that throws.
  //   ConversationAIInsight the upsert keys on the compound unique
  //                         businessId_contactId_kind_messageRef. The one real
  //                         gap is contact-insight.service.ts:382, a findFirst
  //                         on `{ contactId }` alone while every sibling query
  //                         in the same Promise.all names businessId — so this
  //                         entry FIXES an inconsistency rather than restating
  //                         a predicate.
  //   IntegrationSyncRun    one site, in admin analytics, with no businessId
  //                         anywhere in its route. The interceptor needs one in
  //                         params/body/query, so no context exists there and
  //                         injection never fires — but it now says so with
  //                         skipTenantIsolation instead of relying on that.
  'AiMemory', 'CalendarSyncConflict', 'ConversationAIInsight',
  'IntegrationSyncRun', 'PromoCode',
  // ── Batch of five, 2026-08-30 (third pass) ────────────────────────────────
  // 60 production call sites. Five of the "unscoped" ones were the scanner
  // reading a variable it cannot see into — `const where = { businessId }`
  // built up with optional filters, in both genome services and both SEO
  // reads. That shape is now the most common false positive in this work.
  //
  //   GenomeDepartment      seedDepartments and upsert both key the preceding
  //                         findUnique on businessId_code.
  //   GenomeGrowthChannel   update and delete both do
  //                         findFirst({ id: channelId, businessId }) and throw.
  //   SeoKeyword            removeKeyword does the same with keywordId.
  //   SeoPage               ingestAnalyticsData keys on businessId_path.
  //   ContactChannelStat    NOT a no-op. upsertStat receives businessId and
  //                         then looks the row up by the contactId_channel
  //                         compound alone, as does the deleteMany. Injection
  //                         supplies a tenant the method already had and was
  //                         not using.
  'ContactChannelStat', 'GenomeDepartment', 'GenomeGrowthChannel',
  'SeoKeyword', 'SeoPage',
  // ── One scoped, 2026-08-30 (fourth pass) ──────────────────────────────────
  // SupplierConnection: 22 production call sites. Both "unscoped" reads are
  // `const where = { businessId, isActive: true }`, and both writes do
  // findFirst({ id: connectionId, businessId }) and throw first.
  'SupplierConnection',
  // ── Two scoped, 2026-08-30 (fifth pass) ───────────────────────────────────
  // ChannelConnection (19 sites) and ChannelDestination (12), all in
  // channel-connection.service.ts.
  //
  //   update / delete / runHealthCheck   each does
  //                                      findFirst({ id, businessId }) first.
  //   upsertDestination                  proves the CONNECTION belongs to the
  //                                      business, then looks the destination
  //                                      up within that connection — so
  //                                      connectionId is already attributed.
  //   toggleDestination                  findFirst({ id: destId, businessId }).
  //   listDestinations                   `const where = { businessId }`.
  //   syncFromSocial                     findFirst({ businessId, provider }).
  //
  // Two methods take no businessId at all — `getDestination(id)` and
  // `updateHealthState(id, ...)`. Both have ZERO callers. They are dead rather
  // than dangerous, and scoping them costs nothing; if one is ever wired up it
  // will now be scoped by default instead of unscoped by default, which is the
  // right way round for a mistake to lean.
  'ChannelConnection', 'ChannelDestination',
  // ── Two scoped, 2026-08-30 (sixth pass) ───────────────────────────────────
  //
  //   SocialConnection    26 sites. connectSocialAccount and the social service
  //                       both findFirst({ businessId, platform }) before the
  //                       bare-id update. The two remaining are
  //                       diagnostics.checkSocialPlatformConnections, which
  //                       counts CONNECTED and EXPIRED across every business
  //                       because that is what a platform health check is —
  //                       marked with skipTenantIsolation rather than left to
  //                       depend on `api/diagnostics` never gaining a
  //                       :businessId route param.
  //
  //   FinanceActionItem   14 sites. resolve and dismiss both do
  //                       findFirst({ id, businessId }) and throw; the
  //                       supersede pass iterates rows already read under
  //                       { businessId, status OPEN }; upsertOne keys on the
  //                       businessId_kind_entityType_entityId compound. The
  //                       three "unscoped" reads are all
  //                       `const where = { businessId }` — the same variable
  //                       the scanner cannot see into, now for the sixth time.
  'FinanceActionItem', 'SocialConnection',
  // Added with the model, 2026-08-30, rather than after it. ProjectDeliverable
  // carries businessId specifically so the extension can scope it — its
  // sibling ProjectMilestone does not, and is therefore unscoped debt. A new
  // model arriving on the ledger is a choice, and this one chose otherwise.
  'ProjectDeliverable',

  // ── KF-EXEC-TENANT-001, 2026-09-19 ────────────────────────────────────────
  // Final shrink-only debt pass. These thirteen were not bulk-added. Every
  // production call site was reviewed, and the cases that intentionally cross
  // businesses were made explicit with skipTenantIsolation before default
  // scoping was enabled. Course also received platform-vs-tenant visibility
  // semantics; FlowRun idempotency became unique per business rather than
  // globally unique. The accompanying tenant-model-list gate now has zero
  // acknowledged-unscoped debt.
  'ContactExternalMapping', 'Course', 'DriveIntakeFile', 'FlowRun',
  'IngestionItem', 'IntegrationConnection', 'InventoryStock', 'KeyCallSession',
  'Membership', 'MessageIntake', 'SitePageDraft', 'SyncJob', 'WhatsAppMessage',

  // ── MIGRATION-SET-A (D-167), 2026-11-24 ───────────────────────────────────
  // Added in the same commit as the ProductTierPrice model so the tenant
  // interceptor scopes every read and write by default from day one.
  'ProductTierPrice',

  // ── H1-E4-POLICY-SCHEMA / V1-E4-POLICY-STATES (D-383 A, D-414) ────────────
  // Immutable authority policy versions and append-only authority decision log.
  'AuthorityPolicyVersion', 'AuthorityDecision',

  // ── H1-E3-DISPATCH-SCHEMA (D-414 Rulings #4, #5, #6), 2026-12-21 ──────────
  'LocationProfile', 'DispatchCampaign', 'DispatchJob',
  'CrewAssignment', 'JobProofPhoto', 'WorkerDeviceSession',

  // ── RR-MIGRATION-UNDO-TABLE (D-336), 2026-12-27 ───────────────────────────
  // Added in the same commit as KeyUndoableAction so the tenant interceptor
  // never sees the table unscoped.
  'KeyUndoableAction',
]);

/**
 * Append-only immutable governance ledger models: updates and deletes are
 * rejected fail-closed at BOTH the Prisma client extension layer and the
 * PostgreSQL trigger layer (`keyflow_forbid_authority_ledger_mutation`).
 */
export const APPEND_ONLY_IMMUTABLE_MODELS: ReadonlySet<string> = new Set([
  'AuthorityPolicyVersion',
  'AuthorityDecision',
]);

export function assertAuthorityLedgerMutable(model: string, operation: string): void {
  if (APPEND_ONLY_IMMUTABLE_MODELS.has(model)) {
    throw new Error(
      `${model} is immutable and append-only; ${operation} is forbidden (H1-E4-POLICY-SCHEMA)`,
    );
  }
}

/**
 * Audit Finding 4: Authoritative registry of schema models carrying a
 * `businessId` column that are intentionally excluded from automatic Prisma
 * tenant injection. Every other model with `businessId` MUST be in
 * `BUSINESS_ID_MODELS` — enforced by `scripts/ci/tenant-model-coverage.spec.mjs`
 * and `apps/server/src/core/prisma/tenant-model-list.spec.ts`.
 */
export const EXPLICITLY_UNSCOPED_BUSINESS_ID_MODELS: Readonly<Record<string, string>> = Object.freeze({
  Payment: 'Resolved by global provider payment keys in unauthenticated webhooks (BAN-005); authenticated routes pass explicit where.businessId.',
  MarketplaceOrder: 'Resolved by global provider/order keys in unauthenticated webhooks (BAN-005); authenticated routes pass explicit where.businessId.',
  WebhookEvent: 'Deduplicated by global @@unique([provider, providerEventId]) in unauthenticated webhook ingestion (BAN-005).',
  ApiKey: 'Pre-tenant authentication lookup by { prefix, hashedKey } derives businessId as the output of auth; management queries pass explicit where.businessId.',
  BusinessReputation: 'Cross-tenant percentile ranking queries count across all businesses by design.',
  ContactExportJob: 'Public GDPR download links redeem unique token with no tenant session; tenant is read from the matched job.',
  VoiceSession: 'LiveKit webhooks match active sessions by room metadata with no tenant context; HTTP routes pass explicit where.businessId.',
  PortalAccess: 'Customer portal links redeem unique token with no tenant session; tenant write routes pass explicit where: { id, businessId }.',
  PushSubscription: 'Device endpoints are globally unique per browser and swept across businesses on expiry/logout.',
  ContactForgetRequest: 'Scheduled GDPR purge cycles process due erasure obligations across all tenants.',
});



function activeBusinessId(): string | undefined {
  return getCurrentBusinessId();
}

/**
 * `__skipTenantIsolation` is OUR marker, not Prisma's, and it must never reach
 * the query engine — Prisma rejects unknown top-level arguments with
 * `PrismaClientValidationError: Unknown argument __skipTenantIsolation`.
 *
 * It did reach it, on every path, from the day it was documented. Measured
 * 2026-08-07 against the real client: `withTenantWhere` returned `args`
 * untouched when it saw the flag, and the `!tenantOperationAllowed` branch
 * passed `args` straight through too, so the opt-out threw whether the model
 * was scoped or not. Nothing in the repo used it, which is the only reason
 * nobody found out; the first caller to try would have taken the exception.
 *
 * Stripping happens here, once, on every route through `scoped()`.
 */
function stripSkipFlag<T>(args: T): T {
  if (!args || typeof args !== 'object' || !(args as { __skipTenantIsolation?: boolean }).__skipTenantIsolation) {
    return args;
  }
  const { __skipTenantIsolation: _omit, ...rest } = args as Record<string, unknown>;
  return rest as T;
}

function skipRequested(args: unknown): boolean {
  return !!args && typeof args === 'object' && !!(args as { __skipTenantIsolation?: boolean }).__skipTenantIsolation;
}

function withTenantWhere<T extends { where?: Record<string, unknown>; __skipTenantIsolation?: boolean }>(
  args: T | undefined,
  businessId: string,
): T {
  if (!args) return { where: { businessId } } as unknown as T;
  if (skipRequested(args)) return stripSkipFlag(args);
  return { ...args, where: { ...(args.where ?? {}), businessId } } as unknown as T;
}

function tenantOperationAllowed(model: string): boolean {
  const businessId = activeBusinessId();
  return !!businessId && BUSINESS_ID_MODELS.has(model);
}

/** Shape of a `$allModels` query hook, for the three Prisma does not type. */
type HookParams = {
  model: string;
  args: unknown;
  query: (a: never) => Promise<unknown>;
};

/** One shape for the where-injecting read/delete operations; strips the marker on every route. */
function scoped(model: string, args: unknown): unknown {
  if (!tenantOperationAllowed(model) || skipRequested(args)) return stripSkipFlag(args);
  return withTenantWhere(args as Record<string, unknown>, activeBusinessId()!);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ownKeys(obj: Record<string, unknown>): string[] {
  return Object.keys(obj);
}

/**
 * Normalize a nested `business` relation write on create/createMany/createManyAndReturn/upsert.create.
 *
 * Only `{ connect: { id: ... } }` is permitted (preserving the legitimate server
 * call sites that connect the parent business via relation syntax), and its `id`
 * is unconditionally forced to the active `businessId`. Every other relation
 * shape (`connect: { slug }`, `create`, `connectOrCreate`, `disconnect`, `set`,
 * extra keys, or non-objects) fails closed.
 */
function normalizeCreateBusinessRelation(relation: unknown, businessId: string): { connect: { id: string } } {
  if (!isPlainObject(relation)) {
    throw new Error('Tenant isolation violation: unsupported nested business relation write under active tenant context');
  }
  const relKeys = ownKeys(relation);
  if (relKeys.length !== 1 || relKeys[0] !== 'connect') {
    throw new Error('Tenant isolation violation: unsupported nested business relation write under active tenant context');
  }
  const connect = relation.connect;
  if (!isPlainObject(connect)) {
    throw new Error('Tenant isolation violation: business.connect must specify only { id } under active tenant context');
  }
  const connectKeys = ownKeys(connect);
  if (connectKeys.length !== 1 || connectKeys[0] !== 'id' || typeof connect.id !== 'string' || connect.id.trim() === '') {
    throw new Error('Tenant isolation violation: business.connect must specify only a non-empty { id } under active tenant context');
  }
  return { connect: { id: businessId } };
}

/**
 * Reject any `data.businessId` or `data.business` mutation on update/updateMany/
 * updateManyAndReturn/upsert.update that could reassign a row across tenants or
 * detach/mutate the Business relation. Same-tenant no-ops (`businessId: active`,
 * `businessId: { set: active }`, `business: { connect: { id: active } }`) remain valid.
 */
function assertUpdateDataTenantSafe(data: unknown, businessId: string): void {
  if (!isPlainObject(data)) return;

  if (Object.prototype.hasOwnProperty.call(data, 'businessId') && data.businessId !== undefined) {
    const val = data.businessId;
    const isSameScalar = typeof val === 'string' && val === businessId;
    const isSameSet =
      isPlainObject(val) &&
      ownKeys(val).length === 1 &&
      ownKeys(val)[0] === 'set' &&
      val.set === businessId;
    if (!isSameScalar && !isSameSet) {
      throw new Error('Tenant isolation violation: cannot reassign businessId under active tenant context');
    }
  }

  if (Object.prototype.hasOwnProperty.call(data, 'business') && data.business !== undefined) {
    const rel = data.business;
    const isSameConnect =
      isPlainObject(rel) &&
      ownKeys(rel).length === 1 &&
      ownKeys(rel)[0] === 'connect' &&
      isPlainObject(rel.connect) &&
      ownKeys(rel.connect).length === 1 &&
      ownKeys(rel.connect)[0] === 'id' &&
      rel.connect.id === businessId;
    if (!isSameConnect) {
      throw new Error('Tenant isolation violation: cannot reassign or mutate business relation under active tenant context');
    }
  }
}

/** update / updateMany / updateManyAndReturn: scope `where` AND block cross-tenant `data` reassignment. */
function scopedUpdate(model: string, args: unknown): unknown {
  if (isSoftDeleteReentry()) return args;
  if (!tenantOperationAllowed(model) || skipRequested(args)) return stripSkipFlag(args);
  const businessId = activeBusinessId()!;
  const a = (args ?? {}) as Record<string, unknown>;
  assertUpdateDataTenantSafe(a.data, businessId);
  return withTenantWhere(a, businessId);
}

/**
 * Force a row being written into the caller's tenant, overriding whatever
 * `businessId` or nested `business: { connect: { id } }` the caller supplied.
 *
 * MEASURED, NOT ASSUMED. Against a real database, with business A's context
 * active, `taxRate.create({ data: { businessId: BIZ_B, ... } })` created the row
 * inside B. A nested `business: { connect: { id: BIZ_B } }` and a scalar
 * `businessId` are mutually exclusive in Prisma; when `business` is present,
 * `normalizeCreateBusinessRelation` forces `{ connect: { id: businessId } }`
 * and fails closed on any other relation shape (`slug`, `create`, `connectOrCreate`).
 */
function withBusinessId(data: unknown, businessId: string): unknown {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) return data.map((row) => withBusinessId(row, businessId));
  const rec = data as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(rec, 'business') && rec.business !== undefined) {
    if (Object.prototype.hasOwnProperty.call(rec, 'businessId') && rec.businessId !== undefined) {
      throw new Error('Tenant isolation violation: cannot supply both business and businessId in create data');
    }
    return { ...rec, business: normalizeCreateBusinessRelation(rec.business, businessId) };
  }
  if (Object.prototype.hasOwnProperty.call(rec, 'business')) {
    const rest = { ...rec };
    delete rest.business;
    return { ...rest, businessId };
  }
  return { ...rec, businessId };
}

/** create / createMany / createManyAndReturn: the row lands in the caller's tenant, whatever it asked for. */
function scopedCreate(model: string, args: unknown): unknown {
  if (!tenantOperationAllowed(model) || skipRequested(args)) return stripSkipFlag(args);
  const a = (args ?? {}) as Record<string, unknown>;
  return { ...a, data: withBusinessId(a.data, activeBusinessId()!) };
}

/**
 * upsert: scope the lookup, guard `update` against cross-tenant reassignment,
 * AND force the created row into the caller's tenant.
 */
function scopedUpsert(model: string, args: unknown): unknown {
  if (!tenantOperationAllowed(model) || skipRequested(args)) return stripSkipFlag(args);
  const businessId = activeBusinessId()!;
  const a = (args ?? {}) as Record<string, unknown>;
  assertUpdateDataTenantSafe(a.update, businessId);
  return {
    ...a,
    where: { ...((a.where as Record<string, unknown>) ?? {}), businessId },
    create: withBusinessId(a.create, businessId),
  };
}

/**
 * Pure dispatcher for all 17 tenant-scoped Prisma query operations.
 * Exported so unit tests (`packages/db/src/tenant-isolation.spec.ts`) can exercise
 * the exact same scoping functions wired into the Prisma extensions below.
 */
export function scopeTenantQueryArgs(model: string, operation: string, args: unknown): unknown {
  switch (operation) {
    case 'findUnique':
    case 'findUniqueOrThrow':
    case 'findFirst':
    case 'findFirstOrThrow':
    case 'findMany':
    case 'count':
    case 'delete':
    case 'deleteMany':
    case 'aggregate':
    case 'groupBy':
      return scoped(model, args);
    case 'update':
    case 'updateMany':
    case 'updateManyAndReturn':
      return scopedUpdate(model, args);
    case 'create':
    case 'createMany':
    case 'createManyAndReturn':
      return scopedCreate(model, args);
    case 'upsert':
      return scopedUpsert(model, args);
    default:
      throw new Error(`Tenant isolation: unsupported Prisma operation ${JSON.stringify(operation)}`);
  }
}

/**
 * Exempt ONE query from tenant scoping.
 *
 * The only legitimate use is a query that must read ACROSS businesses in order
 * to reject what it finds — a cross-tenant validation check. Scoping such a
 * query does not harden it; it deletes the control and leaves a misleading
 * "not found" in its place. If you are reaching for this to make a query
 * "work", you want a correct `where`, not this.
 *
 * Generic in T so the caller's `include`/`select` inference survives — writing
 * the marker into the object literal directly forces a cast, and the cast is
 * what erases the result type.
 *
 *   const row = await tx.financialTransaction.findUnique(
 *     skipTenantIsolation({ where: { id }, include: { entries: true } }),
 *   );
 */
export function skipTenantIsolation<T extends object>(args: T): T {
  return { ...args, __skipTenantIsolation: true } as T;
}

/**
 * Tenant isolation extension: auto-injects businessId into WHERE clauses for all
 * read/delete/update operations, blocks cross-tenant `data.businessId`/`data.business`
 * reassignment on updates, and forces tenant ownership on creates/upserts when a
 * tenant context is active. Models without a businessId field (or the tenant root
 * Business model) pass through unchanged.
 *
 * SEVENTEEN operations are intercepted across `tenantIsolationExtension` (all 13
 * `$allModels` operations: 5 finds, count, aggregate, groupBy, delete, deleteMany,
 * update, updateMany, updateManyAndReturn) and `tenantWriteIsolationExtension`
 * (4 per-model write operations on `BUSINESS_ID_MODELS`: create, createMany,
 * createManyAndReturn, upsert).
 *
 * `skipTenantIsolation(...)` opts one call out (monitored by the shrink-only AST
 * census in `apps/server/src/core/prisma/skip-tenant-isolation-census.spec.ts`).
 */
function execMaybeBypassingRls<T>(args: unknown, fn: () => T): T {
  return skipRequested(args) ? runWithRlsBypass(fn) : fn();
}

const tenantIsolationExtension = Prisma.defineExtension({
  query: {
    $allModels: {
      async findUnique({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scoped(model, args) as never));
      },
      async findUniqueOrThrow({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scoped(model, args) as never));
      },
      async findFirst({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scoped(model, args) as never));
      },
      async findFirstOrThrow({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scoped(model, args) as never));
      },
      async findMany({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scoped(model, args) as never));
      },
      async count({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scoped(model, args) as never));
      },
      async update({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scopedUpdate(model, args) as never));
      },
      async updateMany({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scopedUpdate(model, args) as never));
      },
      async updateManyAndReturn({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scopedUpdate(model, args) as never));
      },
      async delete({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scoped(model, args) as never));
      },
      async deleteMany({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scoped(model, args) as never));
      },
      async aggregate({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scoped(model, args) as never));
      },
      async groupBy({ model, args, query }) {
        return execMaybeBypassingRls(args, () => query(scoped(model, args) as never));
      },
    },
  },
});

/**
 * The four write operations (`create`, `createMany`, `createManyAndReturn`,
 * `upsert`), hooked PER MODEL across `BUSINESS_ID_MODELS`.
 *
 * WHY NOT $allModels: Prisma 6.19 types `query.$allModels` with only the 13
 * `where`-carrying operations above. WHY NOT `$allOperations`: chaining
 * `$allModels.$allOperations` wraps every operation on all 400+ models and stalls
 * server boot (`app-module-boots.integration.test.ts`). Per-model hooking on
 * `BUSINESS_ID_MODELS` covers every tenant-scoped model with minimal startup cost.
 */
function delegateName(model: string): string {
  return model[0].toLowerCase() + model.slice(1);
}

const tenantWriteIsolationExtension = Prisma.defineExtension({
  query: Object.fromEntries(
    [...BUSINESS_ID_MODELS].map((model) => [
      delegateName(model),
      {
        create: ({ args, query }: HookParams) =>
          execMaybeBypassingRls(args, () => query(scopedCreate(model, args) as never)),
        createMany: ({ args, query }: HookParams) =>
          execMaybeBypassingRls(args, () => query(scopedCreate(model, args) as never)),
        createManyAndReturn: ({ args, query }: HookParams) =>
          execMaybeBypassingRls(args, () => query(scopedCreate(model, args) as never)),
        upsert: ({ args, query }: HookParams) =>
          execMaybeBypassingRls(args, () => query(scopedUpsert(model, args) as never)),
      },
    ]),
  ),
} as never);

// Create and configure Prisma client with tenant isolation chained BEFORE soft-delete.
// In Prisma 6, `$extends(E1).$extends(E2)` executes E1 first on entry: chaining
// tenantIsolationExtension before softDelete ensures `delete` / `deleteMany` on
// the 13 soft-delete tenant models inject `where.businessId` (or intentionally
// strip `skipTenantIsolation`) before softDelete converts them to `update`/`updateMany`
// against `baseClient`.
// If adapter is null (no DATABASE_URL), the client still works for type-generation
// but will throw on actual queries — which is the correct fail-fast behavior.
const baseClient = new PrismaClient({ adapter });
const softDeleteExtension = softDelete([
  "Business",
  "Contact",
  "Product",
  "Quote",
  "Invoice",
  "StaffMember",
  "Service",
  "Booking",
  "SocialPost",
  "Automation",
  "Project",
  "ProjectTask",
  "Site",
  "CalendarEvent",
]).forClient(
  () => getActiveSoftDeleteTx<PrismaClient>() ?? baseClient,
  runSoftDeleteReentry,
);
const immutableAuthorityLedgerExtension = Prisma.defineExtension({
  query: Object.fromEntries(
    [...APPEND_ONLY_IMMUTABLE_MODELS].map((model) => [
      delegateName(model),
      {
        update: () => {
          assertAuthorityLedgerMutable(model, 'update');
        },
        updateMany: () => {
          assertAuthorityLedgerMutable(model, 'updateMany');
        },
        updateManyAndReturn: () => {
          assertAuthorityLedgerMutable(model, 'updateManyAndReturn');
        },
        upsert: () => {
          assertAuthorityLedgerMutable(model, 'upsert');
        },
        delete: () => {
          assertAuthorityLedgerMutable(model, 'delete');
        },
        deleteMany: () => {
          assertAuthorityLedgerMutable(model, 'deleteMany');
        },
      },
    ]),
  ),
} as never);

const extendedDb = baseClient
  .$extends(immutableAuthorityLedgerExtension)
  .$extends(tenantIsolationExtension)
  .$extends(tenantWriteIsolationExtension)
  .$extends(softDeleteExtension)
  .$extends(defaultTakeExtension)
  .$extends(tokenEncryptionExtension);

export const db = wrapPrismaClientWithStrictRls(extendedDb, {
  getTenantBusinessId: getCurrentBusinessId,
  getUserId: getCurrentRlsUserId,
  isBypassArgs: skipRequested,
});

/**
 * Health-check the database connection.
 * Returns { ok, latencyMs } without throwing.
 */
export async function dbHealth(): Promise<{ ok: boolean; latencyMs: number }> {
  if (!pool) {
    return { ok: false, latencyMs: 0 };
  }
  const start = Date.now();
  try {
    const client = await pool.connect();
    await client.query("SELECT 1");
    client.release();
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[PrismaPool] Health check failed:", err instanceof Error ? err.message : String(err));
    return { ok: false, latencyMs: Date.now() - start };
  }
}

// Re-export generated Prisma types for convenience
export * from "@prisma/client";
export {
  defaultCrmAccessForLevel,
  resolveCrmAccessFromRecords,
  resolveCrmModuleLevel,
  visibilityClause,
} from "./crm-access";
export type { CrmAccess, CrmAccessResolution, CrmVisibilityClause } from "./crm-access";
export {
  assertValidRlsBusinessId,
  BAN_005_EXCLUDED_RLS_TABLES,
  RLS_STRICT_SETTING_KEY,
  RLS_TENANT_SETTING_KEY,
  RLS_USER_SETTING_KEY,
  SAVE_AND_CLEAR_LOCAL_RLS_SQL,
  SET_LOCAL_STRICT_AND_USER_RLS_SQL,
  SET_LOCAL_STRICT_RLS_SQL,
  SET_LOCAL_TENANT_RLS_SQL,
  TENANT_RLS_TABLES,
  withStrictTenantRlsContext,
  withTenantRlsContext,
} from "./rls";
export type { RlsTransactionalClient, RlsTransactionExecutor } from "./rls";
