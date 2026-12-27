import { apiGetSimple, type ApiResult, apiPost, apiPatch, apiDelete, apiGet } from "./transport";

// ---
// EMAIL MARKETING
// ---
export interface EmailCampaign {
  id: string;
  name: string;
  subject: string;
  body: string;
  status: string;
  scheduledAt?: string;
  sentAt?: string;
  totalRecipients: number;
  sentCount: number;
  openCount: number;
  clickCount: number;
  segmentFilter?: { tags?: string[]; status?: string };
  createdAt: string;
}

export async function fetchCampaigns(businessId: string): Promise<ApiResult<EmailCampaign[]>> {
  return apiGetSimple<EmailCampaign[]>(`/businesses/${encodeURIComponent(businessId)}/campaigns`);
}

export async function createCampaign(businessId: string, data: Partial<EmailCampaign>): Promise<ApiResult<EmailCampaign>> {
  return apiPost<EmailCampaign>({ path: `/businesses/${encodeURIComponent(businessId)}/campaigns`, body: data });
}

export async function updateCampaign(businessId: string, id: string, data: Partial<EmailCampaign>): Promise<ApiResult<EmailCampaign>> {
  return apiPatch<EmailCampaign>(`/businesses/${encodeURIComponent(businessId)}/campaigns/${id}`, data);
}

export async function deleteCampaign(businessId: string, id: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/businesses/${encodeURIComponent(businessId)}/campaigns/${id}`);
}

export interface SendCampaignResult {
  sent: number;
  suppressed: number;
}

export async function sendCampaign(businessId: string, id: string): Promise<ApiResult<SendCampaignResult>> {
  return apiPost<SendCampaignResult>({ path: `/businesses/${encodeURIComponent(businessId)}/campaigns/${id}/send`, body: {} });
}

export async function scheduleCampaign(businessId: string, id: string, scheduledAt: string): Promise<ApiResult<EmailCampaign>> {
  return apiPost<EmailCampaign>({ path: `/businesses/${encodeURIComponent(businessId)}/campaigns/${id}/schedule`, body: { scheduledAt } });
}

export async function cancelScheduleCampaign(businessId: string, id: string): Promise<ApiResult<EmailCampaign>> {
  return apiPost<EmailCampaign>({ path: `/businesses/${encodeURIComponent(businessId)}/campaigns/${id}/cancel-schedule`, body: {} });
}

export async function fetchSuppressionCount(businessId: string): Promise<ApiResult<number>> {
  return apiGetSimple<number>(`/businesses/${encodeURIComponent(businessId)}/suppression-count`);
}

export interface CampaignRecipient {
  id: string;
  contactId: string;
  email: string;
  status: string;
  sentAt?: string | null;
  openedAt?: string | null;
  clickedAt?: string | null;
  bouncedAt?: string | null;
}

export interface CampaignRecipientsResponse {
  recipients: CampaignRecipient[];
  summary: { total: number; sent: number; opened: number; clicked: number; bounced: number };
}

export async function fetchCampaignRecipients(
  businessId: string,
  campaignId: string,
): Promise<ApiResult<CampaignRecipientsResponse>> {
  return apiGetSimple<CampaignRecipientsResponse>(
    `/businesses/${encodeURIComponent(businessId)}/campaigns/${encodeURIComponent(campaignId)}/recipients`,
  );
}

export interface MarketingStats {
  totalCampaigns: number;
  sentCount: number;
  avgOpenRate: number;
  avgClickRate: number;
  totalLeads: number;
  formConversionRate: number;
  activeFormsCount: number;
}

export async function fetchMarketingStats(businessId: string): Promise<ApiResult<MarketingStats>> {
  return apiGetSimple<MarketingStats>(`/businesses/${encodeURIComponent(businessId)}/marketing/stats`);
}

// ---
// CAMPAIGN INTELLIGENCE
// ---
export interface CampaignBriefing {
  id: string;
  businessId: string;
  campaignId: string;
  deliveryRate: number | null;
  openRate: number | null;
  clickRate: number | null;
  bounceRate: number | null;
  historicalAvgOpenRate: number | null;
  historicalAvgClickRate: number | null;
  performanceVsAvg: string | null;
  insights: string[] | null;
  recommendations: string[] | null;

  audienceHealth: Record<string, unknown> | null;

  sendTimeAnalysis: Record<string, unknown> | null;
  aiBriefing: string | null;
  createdAt: string;
  campaign?: {
    id: string;
    name: string;
    subject: string;
    sentAt: string | null;
    status: string;
    totalRecipients: number;
  };
}

export interface PreSendWarning {
  severity: 'error' | 'warning' | 'info';
  category: string;
  message: string;
  detail?: string;
  count?: number;
}

export interface PreSendValidationResult {
  valid: boolean;
  warnings: PreSendWarning[];
  audienceSummary: {
    totalTargeted: number;
    withEmail: number;
    withoutEmail: number;
    suppressed: number;
    inactive: number;
    healthy: number;
  };
}

export interface ContactHealthScore {
  contactId: string;
  contactName: string;
  email: string | null;
  category: 'healthy' | 'at-risk' | 'disengaged';
  campaignsSent: number;
  lastSentAt: string | null;
  engagementScore: number;
  recommendedAction: string;
}

export interface AudienceHealthSummary {
  totalContacts: number;
  healthy: number;
  atRisk: number;
  disengaged: number;
  healthPercentage: number;
  recommendations: string[];
  contacts: ContactHealthScore[];
}

export interface SendTimeRecommendation {
  dayOfWeek: string;
  dayIndex: number;
  timeSlot: string;
  score: number;
  campaignCount: number;
  avgOpenRate: number;
  recommendation: string;
  segment?: string;
}

export interface SegmentSendTimeResult {
  overall: SendTimeRecommendation[];
  bySegment: Record<string, SendTimeRecommendation[]>;
}

export async function fetchCampaignBriefings(businessId: string): Promise<ApiResult<CampaignBriefing[]>> {
  return apiGetSimple<CampaignBriefing[]>(`/businesses/${encodeURIComponent(businessId)}/campaign-intelligence/briefings`);
}

export async function fetchCampaignBriefing(businessId: string, campaignId: string): Promise<ApiResult<CampaignBriefing>> {
  return apiGetSimple<CampaignBriefing>(`/businesses/${encodeURIComponent(businessId)}/campaign-intelligence/briefing/${encodeURIComponent(campaignId)}`);
}

export async function runPreSendValidation(businessId: string, campaignId: string): Promise<ApiResult<PreSendValidationResult>> {
  return apiPost<PreSendValidationResult>({ path: `/businesses/${encodeURIComponent(businessId)}/campaign-intelligence/pre-send-validation/${encodeURIComponent(campaignId)}`, body: {} });
}

export async function fetchAudienceHealth(businessId: string): Promise<ApiResult<AudienceHealthSummary>> {
  return apiGetSimple<AudienceHealthSummary>(`/businesses/${encodeURIComponent(businessId)}/campaign-intelligence/audience-health`);
}

export async function fetchSendTimeRecommendations(businessId: string): Promise<ApiResult<SegmentSendTimeResult>> {
  return apiGetSimple<SegmentSendTimeResult>(`/businesses/${encodeURIComponent(businessId)}/campaign-intelligence/send-time-recommendations`);
}

// ---
// LEAD FORMS
// ---
export interface LeadForm {
  id: string;
  name: string;
  description?: string;
  fields: { name: string; type: string; label: string; required: boolean }[];
  settings?: { thankYouMessage?: string; redirectUrl?: string };
  isActive: boolean;
  _count?: { submissions: number };
  createdAt: string;
}

export interface LeadFormSubmission {
  id: string;
  formId: string;
  data: Record<string, string>;
  contactId?: string;
  source?: string;
  createdAt: string;
}

export async function fetchLeadForms(businessId: string): Promise<ApiResult<LeadForm[]>> {
  return apiGetSimple<LeadForm[]>(`/businesses/${encodeURIComponent(businessId)}/lead-forms`);
}

export async function createLeadForm(businessId: string, data: Partial<LeadForm>): Promise<ApiResult<LeadForm>> {
  return apiPost<LeadForm>({ path: `/businesses/${encodeURIComponent(businessId)}/lead-forms`, body: data });
}

export async function updateLeadForm(businessId: string, id: string, data: Partial<LeadForm>): Promise<ApiResult<LeadForm>> {
  return apiPatch<LeadForm>(`/businesses/${encodeURIComponent(businessId)}/lead-forms/${id}`, data);
}

export async function deleteLeadForm(businessId: string, id: string): Promise<ApiResult<void>> {
  return apiDelete<void>(`/businesses/${encodeURIComponent(businessId)}/lead-forms/${id}`);
}

export async function fetchLeadFormSubmissions(businessId: string, formId: string): Promise<ApiResult<LeadFormSubmission[]>> {
  return apiGetSimple<LeadFormSubmission[]>(`/businesses/${encodeURIComponent(businessId)}/lead-forms/${formId}/submissions`);
}

export interface MarketingAiSearchResult {
  type: string;
  interpretation: string;
  confidence: number;

  filters: Record<string, unknown>;

  results: Record<string, unknown>[];
}

export interface MarketingAiContentResult {
  subjectLines: { text: string; predictedOpenRate?: number }[];
  bodyContent: string;
  ctas: { text: string; style: string }[];
  summary: string;
}

export interface MarketingAiPerformanceResult {
  summary: string;
  openRate: number;
  clickRate: number;
  trends: { label: string; direction: string; detail: string }[];
  recommendations: { title: string; description: string; priority: string; expectedImpact?: string }[];
}

export interface MarketingAiAudienceResult {
  summary: string;
  segments: { name: string; description: string; size: number; predictedEngagement: number }[];
  recommendations: { title: string; description: string; priority: string }[];
}

export interface MarketingAiSubjectLineResult {
  original?: string;
  variations: { text: string; predictedOpenRate: number; style: string }[];
  bestPick: string;
  tips: string[];
}

export interface MarketingAiFormOptimizerResult {
  summary: string;
  conversionRate: number;
  fieldAnalysis: { field: string; issue?: string; suggestion: string; impact: string }[];
  recommendations: { title: string; description: string; priority: string; expectedImpact?: string }[];
}

export async function marketingAiSearch(query: string, businessId: string): Promise<ApiResult<MarketingAiSearchResult>> {
  return apiPost<MarketingAiSearchResult>({
    path: `/marketing/businesses/${encodeURIComponent(businessId)}/marketing/ai-search`,
    body: { query },
  });
}

export async function marketingAiCampaignContent(query: string, businessId: string): Promise<ApiResult<MarketingAiContentResult>> {
  return apiPost<MarketingAiContentResult>({
    path: `/marketing/businesses/${encodeURIComponent(businessId)}/marketing/ai-campaign-content`,
    body: { query },
  });
}

export async function marketingAiPerformance(query: string, businessId: string): Promise<ApiResult<MarketingAiPerformanceResult>> {
  return apiPost<MarketingAiPerformanceResult>({
    path: `/marketing/businesses/${encodeURIComponent(businessId)}/marketing/ai-performance`,
    body: { query },
  });
}

export async function marketingAiAudience(query: string, businessId: string): Promise<ApiResult<MarketingAiAudienceResult>> {
  return apiPost<MarketingAiAudienceResult>({
    path: `/marketing/businesses/${encodeURIComponent(businessId)}/marketing/ai-audience`,
    body: { query },
  });
}

export async function marketingAiSubjectLines(query: string, businessId: string): Promise<ApiResult<MarketingAiSubjectLineResult>> {
  return apiPost<MarketingAiSubjectLineResult>({
    path: `/marketing/businesses/${encodeURIComponent(businessId)}/marketing/ai-subject-lines`,
    body: { query },
  });
}

export async function marketingAiFormOptimizer(query: string, businessId: string): Promise<ApiResult<MarketingAiFormOptimizerResult>> {
  return apiPost<MarketingAiFormOptimizerResult>({
    path: `/marketing/businesses/${encodeURIComponent(businessId)}/marketing/ai-form-optimizer`,
    body: { query },
  });
}

export async function generateMarketingStrategy(businessId: string, metrics: Record<string, unknown>): Promise<ApiResult<Record<string, unknown>>> {

  return apiPost<Record<string, unknown>>({
    path: `/marketing/businesses/${encodeURIComponent(businessId)}/marketing/ai-strategy`,
    body: metrics,
  });
}

export async function fetchBusinessSnapshot(businessId: string): Promise<ApiResult<Record<string, unknown>>> {

  return apiGet<Record<string, unknown>>(`/marketing/businesses/${encodeURIComponent(businessId)}/marketing/business-snapshot`);
}

export async function submitMarketingBrief(businessId: string, brief: Record<string, unknown>): Promise<ApiResult<Record<string, unknown>>> {

  return apiPost<Record<string, unknown>>({
    path: `/marketing/businesses/${encodeURIComponent(businessId)}/marketing/submit-brief`,
    body: brief,
  });
}

// ---
// BUSINESS TEMPLATES
// ---
export interface BusinessTemplate {
  id: string;
  name: string;
  displayName: string;
  description: string;
  icon?: string;
  industry: string;
  archetype: string;

  config: Record<string, unknown>;
}

export async function fetchTemplates(): Promise<ApiResult<BusinessTemplate[]>> {
  return apiGetSimple<BusinessTemplate[]>(`/templates`);
}

export async function applyTemplate(businessId: string, templateId: string): Promise<ApiResult<{ message: string }>> {
  return apiPost<{ message: string }>({ path: `/businesses/${encodeURIComponent(businessId)}/templates/${templateId}/apply`, body: {} });
}

// ---
// EDUCATION / MASTERCLASS
// ---
export interface Course {
  id: string;
  title: string;
  description?: string;
  thumbnail?: string;
  category: string;
  difficulty: string;
  duration?: number;
  lessons: { id: string; title: string; content: string; order: number }[];
  isPublished: boolean;
  isFree: boolean;
  price?: number;
  _count?: { enrollments: number };
}

export interface CourseEnrollment {
  id: string;
  courseId: string;
  course?: Course;
  progress?: Record<string, boolean>;
  completedAt?: string;
  certificateId?: string;
}

export async function fetchCourses(): Promise<ApiResult<Course[]>> {
  return apiGetSimple<Course[]>(`/education/courses`);
}

export async function fetchCourse(id: string): Promise<ApiResult<Course>> {
  return apiGetSimple<Course>(`/education/courses/${id}`);
}

export async function enrollInCourse(businessId: string, courseId: string): Promise<ApiResult<CourseEnrollment>> {
  return apiPost<CourseEnrollment>({ path: `/businesses/${encodeURIComponent(businessId)}/education/enroll/${courseId}`, body: {} });
}

export async function updateCourseProgress(businessId: string, courseId: string, lessonId: string, completed: boolean): Promise<ApiResult<CourseEnrollment>> {
  return apiPatch<CourseEnrollment>(`/businesses/${encodeURIComponent(businessId)}/education/progress/${courseId}`, { lessonId, completed });
}

export async function fetchMyEnrollments(businessId: string): Promise<ApiResult<CourseEnrollment[]>> {
  return apiGetSimple<CourseEnrollment[]>(`/businesses/${encodeURIComponent(businessId)}/education/enrollments`);
}
