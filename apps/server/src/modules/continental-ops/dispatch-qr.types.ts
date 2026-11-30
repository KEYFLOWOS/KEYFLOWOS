export type CrewRole =
  | 'TECHNICIAN'
  | 'AUDIOLOGIST'
  | 'INSTALLER'
  | 'CLINICIAN'
  | 'SUPERVISOR';

export type QrSourceChannel =
  | 'QR_POSTER'
  | 'QR_BROCHURE'
  | 'QR_VEHICLE'
  | 'QR_CLINIC_DESK'
  | 'QR_EVENT';

export type DispatchJobSource = 'INTERNAL' | 'QR_BOOKING';

export type DispatchJobStatus =
  | 'SCHEDULED'
  | 'DISPATCHED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'INCOMPLETE_NEEDS_RESCHEDULE'
  | 'RESCHEDULED'
  | 'CANCELLED';

export interface DispatchLocation {
  id: string;
  name: string;
  address: string;
  timezone: string;
  dailyCapacityCap: number;
  slotDurationMinutes: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DispatchCrewMember {
  id: string;
  name: string;
  role: CrewRole;
  locationIds: string[];
  maxJobsPerDay: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QrCrmAttribution {
  sourceChannel: QrSourceChannel;
  utmSource: string;
  utmCampaign: string;
  referralPartner?: string | null;
}

export interface QrBookingCampaign {
  id: string;
  locationId: string;
  code: string;
  label: string;
  serviceType: string;
  dailyCapOverride: number | null;
  crmAttribution: QrCrmAttribution;
  active: boolean;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProofPhotoEvidence {
  id: string;
  url: string;
  caption: string;
  sha256Hex: string;
  capturedAt: string;
  capturedByUserId: string;
}

export interface DispatchJob {
  id: string;
  jobNumber: string;
  businessId: string;
  locationId: string;
  crewMemberId: string | null;
  serviceDate: string; // YYYY-MM-DD
  slotStart: string; // HH:MM (24h)
  slotEnd: string; // HH:MM (24h)
  customerName: string;
  contactId: string | null;
  serviceType: string;
  source: DispatchJobSource;
  qrCampaignId: string | null;
  crmAttribution: QrCrmAttribution | null;
  status: DispatchJobStatus;
  proofPhotos: ProofPhotoEvidence[];
  completionNotes: string | null;
  incompleteReason: string | null;
  rescheduledToJobId: string | null;
  rescheduledFromJobId: string | null;
  rescheduleCount: number;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface DispatchQrStore {
  version: 1;
  locations: DispatchLocation[];
  crew: DispatchCrewMember[];
  campaigns: QrBookingCampaign[];
  jobs: DispatchJob[];
  nextJobSequence: number;
}

export interface UpsertLocationInput {
  id?: string;
  name: string;
  address: string;
  timezone: string;
  dailyCapacityCap: number;
  slotDurationMinutes: number;
  active?: boolean;
}

export interface UpsertCrewMemberInput {
  id?: string;
  name: string;
  role: CrewRole;
  locationIds: string[];
  maxJobsPerDay: number;
  active?: boolean;
}

export interface CreateQrCampaignInput {
  locationId: string;
  code: string;
  label: string;
  serviceType: string;
  dailyCapOverride?: number | null;
  crmAttribution: QrCrmAttribution;
  active?: boolean;
  expiresAt?: string | null;
}

export interface CreateDispatchJobInput {
  locationId: string;
  crewMemberId?: string | null;
  serviceDate: string;
  slotStart: string;
  slotEnd: string;
  customerName: string;
  contactId?: string | null;
  serviceType: string;
}

export interface SubmitQrBookingInput {
  campaignCode: string;
  serviceDate: string;
  slotStart: string;
  slotEnd: string;
  customerName: string;
  contactId?: string | null;
  crewMemberId?: string | null;
}

export interface ProofPhotoInput {
  url: string;
  caption: string;
  sha256Hex: string;
}

export interface CompleteDispatchJobInput {
  completionNotes: string;
  proofPhotos: ProofPhotoInput[];
}

export interface RescheduleSlotInput {
  newServiceDate: string;
  newSlotStart: string;
  newSlotEnd: string;
  newCrewMemberId?: string | null;
}

export interface MarkIncompleteAndRescheduleInput {
  incompleteReason: string;
  rescheduleSlot?: RescheduleSlotInput | null;
}

export interface LocationBoardCapacity {
  locationId: string;
  locationName: string;
  dailyCapacityCap: number;
  bookedCount: number;
  remainingCapacity: number;
  utilizationPct: number;
}

export interface CrewBoardWorkload {
  crewMemberId: string;
  name: string;
  role: CrewRole;
  assignedCount: number;
  maxJobsPerDay: number;
  atCapacity: boolean;
}

export interface DispatchBoardSummary {
  businessId: string;
  serviceDate: string;
  locations: LocationBoardCapacity[];
  crewWorkload: CrewBoardWorkload[];
  jobs: DispatchJob[];
  incompleteQueue: DispatchJob[];
  qrAttributionSummary: {
    totalQrBookings: number;
    bySourceChannel: Record<QrSourceChannel, number>;
    byCampaignCode: Record<string, number>;
  };
}
