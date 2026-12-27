import { apiGetSimple, type ApiResult, apiPost, apiDelete, apiPatch } from "./transport";

// ---
// COMMUNITY
// ---
export interface MatchedProviderEntry {
  businessId: string;
  name: string;
  logoUrl?: string | null;
  headline?: string | null;
  score: number;
  explanation: string;
}

export interface MatchedProvidersSnapshot {
  status?: "pending" | "complete";
  startedAt?: string;
  computedAt?: string;
  providers: MatchedProviderEntry[];
}

export interface CommunityPost {
  id: string;
  title?: string;
  content: string;
  type: string;
  tags: string[];
  likes: number;
  isPinned: boolean;
  businessId: string;
  business?: { id: string; name: string; logoUrl?: string; headline?: string; bio?: string; industry?: string };
  _count?: { comments: number };
  matchedProviders?: MatchedProvidersSnapshot | null;
  createdAt: string;
}

export interface CommunityComment {
  id: string;
  content: string;
  postId: string;
  businessId: string;
  business?: { id: string; name: string; logoUrl?: string; headline?: string };
  likes: number;
  createdAt: string;
}

export interface Cohort {
  id: string;
  name: string;
  description?: string;
  maxMembers: number;
  industry?: string;
  isActive: boolean;
  _count?: { members: number };
}

export interface TrustSignals {
  reputationScore: number;
  badges: { id: string; label: string; icon: string }[];
  endorsementCount: number;
  topEndorsedSkills: { skill: string; count: number }[];
  isVerified?: boolean;
  verifiedAt?: string;
  averageRating?: number;
  totalReviews?: number;
  totalCompleted?: number;
  completedQuotes?: number;
  completedCollabs?: number;
  completedReferrals?: number;
  onTimeRate?: number;
  responseTimeHours?: number;
  repeatClientRate?: number;
  referralsReceived?: number;
  referralsAccepted?: number;
  referralsConverted?: number;
  referralConversionRate?: number;
}

export interface EndorsementData {
  id: string;
  skill: string;
  message?: string;
  createdAt: string;
  fromBusiness: { id: string; name: string; logoUrl?: string; headline?: string };
}

export interface CommunityProfile {
  id: string;
  name: string;
  slug?: string;
  logoUrl?: string;
  headline?: string;
  bio?: string;
  industry?: string;
  skills: string[];
  businessStage?: string;
  city?: string;
  country?: string;
  interests: string[];
  profileCompleteness: number;
  tagline?: string;
  acceptingWork: boolean;
  currentCapacity?: string;
  leadTime?: string;
  preferredProjectTypes: string[];
  budgetFit?: string;
  positioningStatement?: string;
  products?: { id: string; name: string; price: number; currency: string; category: string; imageUrl?: string; description?: string }[];
  services?: { id: string; name: string; price: number; currency: string; durationMins?: number; description?: string }[];
  createdAt: string;
  _count?: { communityPosts: number; cohortMembers: number; networkConnectionsTo: number; endorsementsReceived?: number };
}

export interface DirectoryBusiness {
  id: string;
  name: string;
  slug?: string;
  logoUrl?: string;
  headline?: string;
  bio?: string;
  industry?: string;
  skills: string[];
  businessStage?: string;
  city?: string;
  country?: string;
  tagline?: string;
  acceptingWork: boolean;
  currentCapacity?: string;
  leadTime?: string;
  preferredProjectTypes: string[];
  budgetFit?: string;
  positioningStatement?: string;
  profileCompleteness: number;
  products?: { id: string; name: string; price: number; currency: string; category: string }[];
  services?: { id: string; name: string; price: number; currency: string }[];
  _count?: { communityPosts: number; cohortMembers: number; networkConnectionsTo: number; endorsementsReceived?: number };
  reputationScore?: number;
  badges?: { id: string; label: string; icon: string }[];
  averageRating?: number;
  totalReviews?: number;
  totalCompleted?: number;
  isVerified?: boolean;
  onTimeRate?: number;
  createdAt?: string;
}

export interface NetworkConnectionStatus {
  following: boolean;
  saved: boolean;
}

export interface DocumentRecommendation {
  category: 'Legal' | 'Financial' | 'Creative' | 'Constitutional';
  title: string;
  description: string;
  priority: 'high' | 'medium' | 'low';
}

export async function fetchCommunityPosts(params?: { type?: string }): Promise<ApiResult<CommunityPost[]>> {
  const q = params?.type ? `?type=${params.type}` : '';
  return apiGetSimple<CommunityPost[]>(`/community/posts${q}`);
}

export async function createCommunityPost(businessId: string, data: { title?: string; content: string; type?: string; tags?: string[] }): Promise<ApiResult<CommunityPost>> {
  return apiPost<CommunityPost>({ path: `/businesses/${encodeURIComponent(businessId)}/community/posts`, body: data });
}

export async function likeCommunityPost(postId: string): Promise<ApiResult<CommunityPost>> {
  return apiPost<CommunityPost>({ path: `/community/posts/${postId}/like`, body: {} });
}

export async function fetchCommunityPost(postId: string): Promise<ApiResult<CommunityPost & { comments: CommunityComment[] }>> {
  return apiGetSimple<CommunityPost & { comments: CommunityComment[] }>(`/community/posts/${postId}`);
}

export async function addCommunityComment(businessId: string, postId: string, content: string): Promise<ApiResult<CommunityComment>> {
  return apiPost<CommunityComment>({ path: `/businesses/${encodeURIComponent(businessId)}/community/posts/${postId}/comments`, body: { content } });
}

export async function fetchCohorts(): Promise<ApiResult<Cohort[]>> {
  return apiGetSimple<Cohort[]>(`/community/cohorts`);
}

export async function joinCohort(businessId: string, cohortId: string): Promise<ApiResult<void>> {
  return apiPost<void>({ path: `/businesses/${encodeURIComponent(businessId)}/community/cohorts/${cohortId}/join`, body: {} });
}

export async function leaveCohort(businessId: string, cohortId: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/businesses/${encodeURIComponent(businessId)}/community/cohorts/${cohortId}/leave`);
}

export async function fetchMyCohorts(businessId: string): Promise<ApiResult<Cohort[]>> {
  return apiGetSimple<Cohort[]>(`/businesses/${encodeURIComponent(businessId)}/community/my-cohorts`);
}

export async function fetchCommunityProfile(businessId: string): Promise<ApiResult<CommunityProfile>> {
  return apiGetSimple<CommunityProfile>(`/identity/businesses/community-profile/${encodeURIComponent(businessId)}`);
}

export async function searchDirectory(params?: Record<string, string>): Promise<ApiResult<{ data: DirectoryBusiness[]; total: number; page: number; limit: number }>> {
  const q = params ? '?' + new URLSearchParams(params).toString() : '';
  return apiGetSimple<{ data: DirectoryBusiness[]; total: number; page: number; limit: number }>(`/community/directory${q}`);
}

export async function createNetworkConnection(businessId: string, toBusinessId: string, type: string = 'FOLLOW'): Promise<ApiResult<void>> {
  return apiPost<void>({ path: `/businesses/${encodeURIComponent(businessId)}/community/connections`, body: { toBusinessId, type } });
}

export async function removeNetworkConnection(businessId: string, toBusinessId: string, type: string = 'FOLLOW'): Promise<ApiResult<void>> {
  return apiDelete<void>(`/businesses/${encodeURIComponent(businessId)}/community/connections`, { toBusinessId, type });
}

export async function getConnectionStatus(businessId: string, targetId: string): Promise<ApiResult<NetworkConnectionStatus>> {
  return apiGetSimple<NetworkConnectionStatus>(`/businesses/${encodeURIComponent(businessId)}/community/connection-status/${encodeURIComponent(targetId)}`);
}

export interface BusinessRecommendation {
  businessId: string;
  score: number;
  reasons: string[];
  explanation: string;
  matchType: 'complementary_skills' | 'same_industry' | 'referral_partner' | 'collaboration' | 'general';
  business: DirectoryBusiness;
}

export async function fetchBusinessRecommendations(businessId: string, refresh = false): Promise<ApiResult<BusinessRecommendation[]>> {
  const q = refresh ? '?refresh=true' : '';
  return apiGetSimple<BusinessRecommendation[]>(`/businesses/${encodeURIComponent(businessId)}/community/recommendations${q}`);
}

export interface AiIntroDraft {
  draft: string;
  tone: string;
  suggestedFollowUp?: string;
}

export async function draftAiIntroMessage(
  businessId: string,
  toBusinessId: string,
  options?: { context?: string; goal?: 'introduce' | 'collaborate' | 'quote' | 'referral'; source?: string },
): Promise<ApiResult<AiIntroDraft>> {
  return apiPost<AiIntroDraft>({
    path: `/businesses/${encodeURIComponent(businessId)}/community/intro-draft`,
    body: { toBusinessId, ...(options || {}) },
  });
}

export interface NeedMatchProvider extends BusinessRecommendation {
  relevanceReason: string;
}

export async function fetchProvidersForNeed(
  businessId: string,
  need: { title?: string; description: string; budgetMin?: number; budgetMax?: number; timeline?: string; projectType?: string; categoryHint?: string; limit?: number },
): Promise<ApiResult<NeedMatchProvider[]>> {
  return apiPost<NeedMatchProvider[]>({
    path: `/businesses/${encodeURIComponent(businessId)}/community/need-matches`,
    body: need,
  });
}

export interface RelationshipInsightItem {
  businessId: string;
  name: string;
  logoUrl?: string | null;
  headline?: string | null;
  industry?: string | null;
  lastInteractionAt?: string | null;
  reason: string;
  suggestedAction: 'reconnect' | 'collaborate' | 'review' | 'follow_up';
}

export interface RelationshipInsights {
  underutilized: RelationshipInsightItem[];
  suggestions: string[];
}

export async function fetchRelationshipInsights(businessId: string): Promise<ApiResult<RelationshipInsights>> {
  return apiGetSimple<RelationshipInsights>(`/businesses/${encodeURIComponent(businessId)}/community/relationship-insights`);
}

export interface RelationshipInsightDismissalResult {
  businessId: string;
  targetBusinessId: string;
  dismissedAt: string;
  snoozedUntil: string | null;
}

export async function dismissRelationshipInsight(
  businessId: string,
  targetBusinessId: string,
  snoozeDays?: number,
): Promise<ApiResult<RelationshipInsightDismissalResult>> {
  return apiPost<RelationshipInsightDismissalResult>({
    path: `/businesses/${encodeURIComponent(businessId)}/community/relationship-insights/dismiss`,
    body: { targetBusinessId, snoozeDays },
  });
}

export async function restoreRelationshipInsight(
  businessId: string,
  targetBusinessId: string,
): Promise<ApiResult<{ removed: boolean }>> {
  return apiDelete<{ removed: boolean }>(`/businesses/${encodeURIComponent(businessId)}/community/relationship-insights/dismiss/${encodeURIComponent(targetBusinessId)}`);
}

export async function fetchTrustSignals(businessId: string): Promise<ApiResult<TrustSignals>> {
  return apiGetSimple<TrustSignals>(`/community/trust-signals/${encodeURIComponent(businessId)}`);
}

export async function fetchEndorsements(businessId: string): Promise<ApiResult<{ endorsements: EndorsementData[]; topSkills: { skill: string; count: number }[]; total: number }>> {
  return apiGetSimple<{ endorsements: EndorsementData[]; topSkills: { skill: string; count: number }[]; total: number }>(`/community/endorsements/${encodeURIComponent(businessId)}`);
}

export async function fetchMyEndorsementsGiven(businessId: string, targetId: string): Promise<ApiResult<{ skill: string; message?: string }[]>> {
  return apiGetSimple<{ skill: string }[]>(`/businesses/${encodeURIComponent(businessId)}/community/endorsements-given/${encodeURIComponent(targetId)}`);
}

export async function createEndorsement(businessId: string, toBusinessId: string, skill: string, message?: string): Promise<ApiResult<EndorsementData>> {
  return apiPost<EndorsementData>({ path: `/businesses/${encodeURIComponent(businessId)}/community/endorsements`, body: { toBusinessId, skill, message } });
}

export async function updateEndorsement(businessId: string, toBusinessId: string, skill: string, message: string): Promise<ApiResult<EndorsementData>> {
  return apiPatch<EndorsementData>(`/businesses/${encodeURIComponent(businessId)}/community/endorsements`, { toBusinessId, skill, message });
}

export async function removeEndorsement(businessId: string, toBusinessId: string, skill: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/businesses/${encodeURIComponent(businessId)}/community/endorsements`, { toBusinessId, skill });
}

export interface ConversationSummary {
  id: string;
  otherBusiness: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  lastMessage: { id: string; content: string; senderName: string; isMine: boolean; createdAt: string; readAt?: string | null } | null;
  lastMessageAt: string | null;
  createdAt: string;
}

export interface DirectMessageItem {
  id: string;
  conversationId: string;
  senderBusinessId: string;
  senderBusiness: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  content: string;
  readAt?: string | null;
  createdAt: string;
}

export interface ConversationDetail {
  messages: DirectMessageItem[];
  total: number;
  page: number;
  limit: number;
  otherBusiness: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  conversationId: string;
}

export interface CollabRequest {
  id: string;
  fromBusinessId: string;
  toBusinessId: string;
  fromBusiness: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  toBusiness: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  type: string;
  title: string;
  message?: string | null;
  status: string;
  respondedAt?: string | null;
  createdAt: string;
}

export interface CommunityNotificationItem {
  id: string;
  businessId: string;
  type: string;
  title: string;
  body?: string | null;
  referenceId?: string | null;
  referenceType?: string | null;
  data?: Record<string, unknown> | null;
  isRead: boolean;
  createdAt: string;
}

export async function sendDirectMessage(
  businessId: string,
  toBusinessId: string,
  content: string,
  options?: { aiDraftUsed?: boolean; aiSuggestionSource?: string },
): Promise<ApiResult<DirectMessageItem>> {
  return apiPost<DirectMessageItem>({
    path: `/businesses/${encodeURIComponent(businessId)}/community/messages`,
    body: { toBusinessId, content, ...(options || {}) },
  });
}

export async function fetchConversations(businessId: string): Promise<ApiResult<ConversationSummary[]>> {
  return apiGetSimple<ConversationSummary[]>(`/businesses/${encodeURIComponent(businessId)}/community/conversations`);
}

export async function fetchConversationMessages(businessId: string, conversationId: string, page?: number): Promise<ApiResult<ConversationDetail>> {
  const q = page ? `?page=${page}` : '';
  return apiGetSimple<ConversationDetail>(`/businesses/${encodeURIComponent(businessId)}/community/conversations/${encodeURIComponent(conversationId)}${q}`);
}

export async function fetchUnreadMessageCount(businessId: string): Promise<ApiResult<{ count: number }>> {
  return apiGetSimple<{ count: number }>(`/businesses/${encodeURIComponent(businessId)}/community/messages/unread-count`);
}

export async function createCollabRequest(businessId: string, data: { toBusinessId: string; type?: string; title: string; message?: string }): Promise<ApiResult<CollabRequest>> {
  return apiPost<CollabRequest>({ path: `/businesses/${encodeURIComponent(businessId)}/community/collab-requests`, body: data });
}

export async function respondToCollabRequest(businessId: string, requestId: string, status: 'ACCEPTED' | 'DECLINED'): Promise<ApiResult<CollabRequest>> {
  return apiPatch<CollabRequest>(`/businesses/${encodeURIComponent(businessId)}/community/collab-requests/${encodeURIComponent(requestId)}`, { status });
}

export async function fetchCollabRequests(businessId: string, direction: 'incoming' | 'outgoing' = 'incoming', status?: string): Promise<ApiResult<CollabRequest[]>> {
  const params = new URLSearchParams({ direction });
  if (status) params.set('status', status);
  return apiGetSimple<CollabRequest[]>(`/businesses/${encodeURIComponent(businessId)}/community/collab-requests?${params.toString()}`);
}

export async function fetchCommunityNotifications(businessId: string, page?: number): Promise<ApiResult<{ data: CommunityNotificationItem[]; total: number; unreadCount: number }>> {
  const q = page ? `?page=${page}` : '';
  return apiGetSimple<{ data: CommunityNotificationItem[]; total: number; unreadCount: number }>(`/businesses/${encodeURIComponent(businessId)}/community/notifications${q}`);
}

export async function markNotificationRead(businessId: string, notificationId: string): Promise<ApiResult<CommunityNotificationItem>> {
  return apiPatch<CommunityNotificationItem>(`/businesses/${encodeURIComponent(businessId)}/community/notifications/${encodeURIComponent(notificationId)}/read`, {});
}

export async function markAllNotificationsRead(businessId: string): Promise<ApiResult<void>> {
  return apiPost<void>({ path: `/businesses/${encodeURIComponent(businessId)}/community/notifications/read-all`, body: {} });
}

export async function fetchUnreadNotificationCount(businessId: string): Promise<ApiResult<{ count: number }>> {
  return apiGetSimple<{ count: number }>(`/businesses/${encodeURIComponent(businessId)}/community/notifications/unread-count`);
}

export interface MatchFeedbackPayload {
  targetBusinessId: string;
  feedback: 'HELPFUL' | 'DISMISSED';
  matchScore?: number;
  matchType?: string;
}

export async function submitMatchFeedback(businessId: string, payload: MatchFeedbackPayload): Promise<ApiResult<{ id: string }>> {
  return apiPost<{ id: string }>({ path: `/businesses/${encodeURIComponent(businessId)}/community/match-feedback`, body: payload });
}

export interface MatchAnalytics {
  total: number;
  helpful: number;
  dismissed: number;
  helpfulRate: number;
  avgScoreHelpful: number | null;
  avgScoreDismissed: number | null;
  byType: Record<string, { helpful: number; dismissed: number; total: number }>;
}

export async function fetchMatchAnalytics(businessId: string): Promise<ApiResult<MatchAnalytics>> {
  return apiGetSimple<MatchAnalytics>(`/businesses/${encodeURIComponent(businessId)}/community/match-analytics`);
}

export type AiSuggestionEventType =
  | 'SUGGESTION_CLICKED'
  | 'INTRO_DRAFT_GENERATED'
  | 'INTRO_DRAFT_USED'
  | 'MESSAGE_SENT'
  | 'CONNECTION_MADE'
  | 'QUOTE_REQUESTED'
  | 'COLLAB_CREATED'
  | 'DEAL_WON';

export type AiSuggestionSource =
  | 'recommendations'
  | 'relationship_insights'
  | 'need_match'
  | 'quote_request_modal'
  | 'message_modal'
  | 'send_message_modal'
  | string;

export interface AiSuggestionEventInput {
  eventType: AiSuggestionEventType;
  source: AiSuggestionSource;
  targetBusinessId?: string;
  score?: number;
  matchType?: string;

  metadata?: Record<string, unknown>;
}

export async function logAiSuggestionEvent(
  businessId: string,
  input: AiSuggestionEventInput,
): Promise<ApiResult<{ id: string } | null>> {
  return apiPost<{ id: string } | null>({
    path: `/businesses/${encodeURIComponent(businessId)}/community/ai-suggestion-events`,
    body: input,
  });
}

export interface AiSuggestionFunnel {
  totals: {
    clicked: number;
    introDraftsGenerated: number;
    introDraftsUsed: number;
    messagesSent: number;
    connectionsMade: number;
    quotesRequested: number;
    collabsCreated: number;
    dealsWon: number;
  };
  bySource: Record<string, { clicked: number; messagesSent: number; quotesRequested: number; connectionsMade: number; dealsWon: number }>;
  conversionRates: {
    clickToMessage: number;
    clickToQuote: number;
    clickToConnection: number;
    clickToDeal: number;
    draftUsageRate: number;
  };
  convertedSuggestions: Array<{
    targetBusinessId: string;
    targetBusinessName: string;
    source: string;
    score: number | null;
    clickedAt: string;
    outcomeType: string;
    outcomeAt: string;
  }>;
  recent: Array<{
    id: string;
    eventType: string;
    source: string;
    score: number | null;
    matchType: string | null;
    targetBusinessId: string | null;
    targetBusinessName: string | null;
    createdAt: string;
  }>;
}

export async function fetchAiSuggestionFunnel(businessId: string): Promise<ApiResult<AiSuggestionFunnel>> {
  return apiGetSimple<AiSuggestionFunnel>(
    `/businesses/${encodeURIComponent(businessId)}/community/ai-suggestion-funnel`,
  );
}

export async function generateAiProfile(businessId: string, data: { name?: string; industry?: string; skills?: string[]; businessStage?: string; description?: string }): Promise<ApiResult<{ headline: string; bio: string }>> {
  return apiPost<{ headline: string; bio: string }>({ path: `/identity/businesses/${encodeURIComponent(businessId)}/generate-profile`, body: data });
}

export async function fetchDocumentGuidance(businessId: string): Promise<ApiResult<{ recommendations: DocumentRecommendation[] }>> {
  return apiGetSimple<{ recommendations: DocumentRecommendation[] }>(`/identity/businesses/${encodeURIComponent(businessId)}/document-guidance`);
}

// ---
// COMMUNITY RELATIONSHIPS & TRANSACTIONS
// ---
export interface CommunityQuoteRequest {
  id: string;
  fromBusinessId: string;
  toBusinessId: string;
  fromBusiness?: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  toBusiness?: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  title: string;
  description: string;
  budgetMin?: number;
  budgetMax?: number;
  currency: string;
  timeline?: string;
  attachments: string[];
  status: string;
  responseNote?: string;
  respondedAt?: string;
  createdAt: string;
}

export interface CommunityReferral {
  id: string;
  fromBusinessId: string;
  toBusinessId: string;
  fromBusiness?: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  toBusiness?: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  referredToName: string;
  referredToEmail?: string;
  referredToPhone?: string;
  opportunity: string;
  context?: string;
  status: string;
  statusNote?: string;
  createdAt: string;
}

export interface CommunityCollaboration {
  id: string;
  fromBusinessId: string;
  toBusinessId: string;
  fromBusiness?: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  toBusiness?: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  type: string;
  title: string;
  scope: string;
  proposedTerms?: string;
  timeline?: string;
  status: string;
  responseNote?: string;
  projectId?: string;
  respondedAt?: string;
  createdAt: string;
}

export interface BusinessMessageItem {
  id: string;
  fromBusinessId: string;
  toBusinessId: string;
  fromBusiness?: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  toBusiness?: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  threadId?: string;
  content: string;
  read: boolean;
  readAt?: string;
  createdAt: string;
}

export interface MessageThread {
  threadId: string;
  otherBusiness: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  lastMessage: BusinessMessageItem;
  unreadCount: number;
}

export interface SavedBusinessItem {
  id: string;
  businessId: string;
  savedBusinessId: string;
  savedBusiness: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string; bio?: string; city?: string; country?: string; skills?: string[] };
  note?: string;
  createdAt: string;
}

export interface InteractionHistory {
  quoteRequests: CommunityQuoteRequest[];
  referrals: CommunityReferral[];
  collaborations: CommunityCollaboration[];
  recentMessages: BusinessMessageItem[];
}

export interface CommunityReview {
  id: string;
  reviewerBusinessId: string;
  revieweeBusinessId: string;
  reviewerBusiness?: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  revieweeBusiness?: { id: string; name: string; logoUrl?: string; headline?: string; industry?: string };
  transactionType: 'QUOTE_REQUEST' | 'COLLABORATION' | 'REFERRAL';
  transactionId: string;
  rating: number;
  qualityRating?: number;
  communicationRating?: number;
  timelinessRating?: number;
  title?: string;
  body?: string;
  isPublic: boolean;
  isHidden: boolean;
  createdAt: string;
}

export interface BusinessReputation {
  businessId: string;
  averageRating: number;
  totalReviews: number;
  averageQuality: number;
  averageCommunication: number;
  averageTimeliness: number;
  totalQuotesReceived: number;
  totalQuotesResponded: number;
  totalQuotesAccepted: number;
  totalCollaborations: number;
  totalCollaborationsCompleted: number;
  totalReferralsReceived: number;
  totalReferralsAccepted: number;
  totalReferralsConverted: number;
  totalCompleted: number;
  responseTimeHours: number;
  onTimeRate: number;
  repeatClientRate: number;
  referralConversionRate: number;
  reputationScore: number;
  isVerified: boolean;
  verifiedAt?: string;
  lastCalculatedAt: string;
}

export interface ReviewableTransaction {
  type: 'QUOTE_REQUEST' | 'COLLABORATION' | 'REFERRAL';
  id: string;
  title: string;
  status: string;
  createdAt: string;
  alreadyReviewed?: boolean;
}

export async function createCommunityQuoteRequest(
  businessId: string,
  data: {
    toBusinessId: string;
    title: string;
    description: string;
    budgetMin?: number;
    budgetMax?: number;
    currency?: string;
    timeline?: string;
    aiSuggestionSource?: string;
    aiSuggestionScore?: number;
  },
): Promise<ApiResult<CommunityQuoteRequest>> {
  return apiPost<CommunityQuoteRequest>({ path: `/businesses/${encodeURIComponent(businessId)}/community/quote-requests`, body: data });
}

export async function fetchCommunityQuoteRequests(businessId: string, direction: 'sent' | 'received' = 'received'): Promise<ApiResult<CommunityQuoteRequest[]>> {
  return apiGetSimple<CommunityQuoteRequest[]>(`/businesses/${encodeURIComponent(businessId)}/community/quote-requests?direction=${direction}`);
}

export async function respondToCommunityQuoteRequest(businessId: string, requestId: string, data: { status: string; responseNote?: string }): Promise<ApiResult<CommunityQuoteRequest>> {
  return apiPatch<CommunityQuoteRequest>(`/businesses/${encodeURIComponent(businessId)}/community/quote-requests/${requestId}/respond`, data);
}

export async function createCommunityReferral(businessId: string, data: { toBusinessId: string; referredToName: string; referredToEmail?: string; referredToPhone?: string; opportunity: string; context?: string }): Promise<ApiResult<CommunityReferral>> {
  return apiPost<CommunityReferral>({ path: `/businesses/${encodeURIComponent(businessId)}/community/referrals`, body: data });
}

export async function fetchCommunityReferrals(businessId: string, direction: 'sent' | 'received' = 'received'): Promise<ApiResult<CommunityReferral[]>> {
  return apiGetSimple<CommunityReferral[]>(`/businesses/${encodeURIComponent(businessId)}/community/referrals?direction=${direction}`);
}

export async function updateCommunityReferralStatus(businessId: string, referralId: string, data: { status: string; statusNote?: string }): Promise<ApiResult<CommunityReferral>> {
  return apiPatch<CommunityReferral>(`/businesses/${encodeURIComponent(businessId)}/community/referrals/${referralId}/status`, data);
}

export async function createCommunityCollaboration(businessId: string, data: { toBusinessId: string; type?: string; title: string; scope: string; proposedTerms?: string; timeline?: string }): Promise<ApiResult<CommunityCollaboration>> {
  return apiPost<CommunityCollaboration>({ path: `/businesses/${encodeURIComponent(businessId)}/community/collaborations`, body: data });
}

export async function fetchCommunityCollaborations(businessId: string, direction: 'sent' | 'received' = 'received'): Promise<ApiResult<CommunityCollaboration[]>> {
  return apiGetSimple<CommunityCollaboration[]>(`/businesses/${encodeURIComponent(businessId)}/community/collaborations?direction=${direction}`);
}

export async function respondToCommunityCollaboration(businessId: string, collabId: string, data: { status: string; responseNote?: string }): Promise<ApiResult<CommunityCollaboration>> {
  return apiPatch<CommunityCollaboration>(`/businesses/${encodeURIComponent(businessId)}/community/collaborations/${collabId}/respond`, data);
}

export async function sendBusinessMessage(
  businessId: string,
  data: { toBusinessId: string; content: string; aiDraftUsed?: boolean; aiSuggestionSource?: string },
): Promise<ApiResult<BusinessMessageItem>> {
  return apiPost<BusinessMessageItem>({ path: `/businesses/${encodeURIComponent(businessId)}/community/messages`, body: data });
}

export async function fetchMessageThreads(businessId: string): Promise<ApiResult<MessageThread[]>> {
  return apiGetSimple<MessageThread[]>(`/businesses/${encodeURIComponent(businessId)}/community/messages/threads`);
}

export async function fetchMessageThread(businessId: string, otherBusinessId: string): Promise<ApiResult<{ messages: BusinessMessageItem[]; otherBusiness: unknown }>> {
  return apiGetSimple<{ messages: BusinessMessageItem[]; otherBusiness: unknown }>(`/businesses/${encodeURIComponent(businessId)}/community/messages/thread/${encodeURIComponent(otherBusinessId)}`);
}

export async function saveBusinessToShortlist(businessId: string, savedBusinessId: string, note?: string): Promise<ApiResult<SavedBusinessItem>> {
  return apiPost<SavedBusinessItem>({ path: `/businesses/${encodeURIComponent(businessId)}/community/saved`, body: { savedBusinessId, note } });
}

export async function unsaveBusinessFromShortlist(businessId: string, savedBusinessId: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/businesses/${encodeURIComponent(businessId)}/community/saved/${encodeURIComponent(savedBusinessId)}`);
}

export async function fetchSavedBusinesses(businessId: string): Promise<ApiResult<SavedBusinessItem[]>> {
  return apiGetSimple<SavedBusinessItem[]>(`/businesses/${encodeURIComponent(businessId)}/community/saved`);
}

export async function checkBusinessSaved(businessId: string, targetBusinessId: string): Promise<ApiResult<{ saved: boolean }>> {
  return apiGetSimple<{ saved: boolean }>(`/businesses/${encodeURIComponent(businessId)}/community/saved/check/${encodeURIComponent(targetBusinessId)}`);
}

export async function fetchInteractionHistory(businessId: string, otherBusinessId: string): Promise<ApiResult<InteractionHistory>> {
  return apiGetSimple<InteractionHistory>(`/businesses/${encodeURIComponent(businessId)}/community/history/${encodeURIComponent(otherBusinessId)}`);
}

export async function fetchBusinessReputation(businessId: string): Promise<ApiResult<BusinessReputation>> {
  return apiGetSimple<BusinessReputation>(`/community/reputation/${encodeURIComponent(businessId)}`);
}

export async function fetchBusinessReviews(businessId: string, limit?: number): Promise<ApiResult<{ reviews: CommunityReview[]; total: number }>> {
  const q = limit ? `?limit=${limit}` : '';
  return apiGetSimple<{ reviews: CommunityReview[]; total: number }>(`/community/reviews/${encodeURIComponent(businessId)}${q}`);
}

export async function fetchReviewsGivenByBusiness(businessId: string, limit?: number): Promise<ApiResult<{ reviews: CommunityReview[]; total: number }>> {
  const q = limit ? `?limit=${limit}` : '';
  return apiGetSimple<{ reviews: CommunityReview[]; total: number }>(`/businesses/${encodeURIComponent(businessId)}/community/reviews/given${q}`);
}

export async function fetchReviewableTransactions(businessId: string, otherBusinessId: string): Promise<ApiResult<ReviewableTransaction[]>> {
  return apiGetSimple<ReviewableTransaction[]>(`/businesses/${encodeURIComponent(businessId)}/community/reviewable/${encodeURIComponent(otherBusinessId)}`);
}

export async function createCommunityReview(businessId: string, data: { revieweeBusinessId: string; transactionType: 'QUOTE_REQUEST' | 'COLLABORATION' | 'REFERRAL'; transactionId: string; rating: number; title?: string; body?: string; qualityRating?: number; communicationRating?: number; timelinessRating?: number; isPublic?: boolean }): Promise<ApiResult<CommunityReview>> {
  return apiPost<CommunityReview>({ path: `/businesses/${encodeURIComponent(businessId)}/community/reviews`, body: data });
}

export async function deleteCommunityReview(businessId: string, reviewId: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/businesses/${encodeURIComponent(businessId)}/community/reviews/${encodeURIComponent(reviewId)}`);
}

export async function markReferralOutcome(businessId: string, referralId: string, outcome: 'CONVERTED' | 'NOT_CONVERTED', note?: string): Promise<ApiResult<CommunityReferral>> {
  return apiPatch<CommunityReferral>(`/businesses/${encodeURIComponent(businessId)}/community/referrals/${encodeURIComponent(referralId)}/outcome`, { outcome, note });
}

export async function fetchCommunityDirectory(params?: { search?: string; industry?: string; stage?: string; skill?: string; page?: number; limit?: number }): Promise<ApiResult<{ data: DirectoryBusiness[]; total: number }>> {
  const sp = new URLSearchParams();
  if (params?.search) sp.set('search', params.search);
  if (params?.industry) sp.set('industry', params.industry);
  if (params?.stage) sp.set('stage', params.stage);
  if (params?.skill) sp.set('skill', params.skill);
  if (params?.page) sp.set('page', String(params.page));
  if (params?.limit) sp.set('limit', String(params.limit));
  const q = sp.toString() ? `?${sp.toString()}` : '';
  return apiGetSimple<{ data: DirectoryBusiness[]; total: number }>(`/community/directory${q}`);
}

// ---
// BUSINESS SIMULATION
// ---
export interface SimulationResult {
  simulation: string;
}

// ---
// SEO SCORING
// ---
export interface SeoScore {
  score: number;
  grade: string;
  issues: string[];
  suggestions: string[];
}

// ---
// WEBHOOKS / INTEGRATIONS
// ---
export interface WebhookConfig {
  id: string;
  name: string;
  url: string;
  events: string[];
  /**
   * SWEEP-P0-SCOPES (BUG-001, review repair CR-5): the signing secret is answered by the create
   * route and, in the list, only to a member with settings admin.
   */
  secret?: string;
  /** SWEEP-P0-SCOPES review repair (SEC-3): true when `url` is the receiver's origin only (settings read). */
  urlMasked?: boolean;
  isActive: boolean;
  createdAt: string;
}

export async function fetchWebhooks(businessId: string): Promise<ApiResult<WebhookConfig[]>> {
  return apiGetSimple<WebhookConfig[]>(`/webhooks/businesses/${encodeURIComponent(businessId)}/webhooks`);
}

export async function createWebhook(businessId: string, data: { url: string; events: string[]; name?: string }): Promise<ApiResult<WebhookConfig>> {
  return apiPost<WebhookConfig>({ path: `/webhooks/businesses/${encodeURIComponent(businessId)}/webhooks`, body: data });
}

export async function deleteWebhook(businessId: string, webhookId: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/webhooks/businesses/${encodeURIComponent(businessId)}/webhooks/${webhookId}`);
}

export interface WebhookDeliveryLog {
  id: string;
  webhookId: string;
  businessId: string;
  event: string;
  url: string;
  status: 'success' | 'failed';
  statusCode: number | null;
  attempts: number;
  duration: number;
  error: string | null;
  timestamp: string;
}

export async function testWebhook(businessId: string, webhookId: string): Promise<ApiResult<WebhookDeliveryLog>> {
  return apiPost<WebhookDeliveryLog>({ path: `/webhooks/businesses/${encodeURIComponent(businessId)}/webhooks/${webhookId}/test`, body: {} });
}

export async function fetchWebhookDeliveries(businessId: string, webhookId: string, limit = 20): Promise<ApiResult<WebhookDeliveryLog[]>> {
  return apiGetSimple<WebhookDeliveryLog[]>(`/webhooks/businesses/${encodeURIComponent(businessId)}/webhooks/${webhookId}/deliveries?limit=${limit}`);
}

export async function toggleWebhook(businessId: string, webhookId: string, isActive: boolean): Promise<ApiResult<{ success: boolean; isActive: boolean }>> {
  return apiPost<{ success: boolean; isActive: boolean }>({ path: `/webhooks/businesses/${encodeURIComponent(businessId)}/webhooks/${webhookId}/toggle`, body: { isActive } });
}
