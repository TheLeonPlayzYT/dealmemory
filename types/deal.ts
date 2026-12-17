export type AccountId = string;

export const SEEDED_ACCOUNT_IDS = [
  'finledger',
  'paypulse',
  'healthgrid',
] as const;

export type SeededAccountId = (typeof SEEDED_ACCOUNT_IDS)[number];

export type DealOrigin = 'example' | 'user';

export type SyncStatus = 'synced_live' | 'pending_live' | 'fallback_only';

export type ObjectionStatus = 'open' | 'mitigated' | 'closed';

export type MemoryMode = 'live' | 'fallback';

export type CopilotTelemetryMode = MemoryMode | 'bypassed';

export interface Stakeholder {
  id: string;
  name: string;
  role: string;
  stance: 'champion' | 'neutral' | 'skeptic' | 'blocker';
  priorities: string[];
  communicationPreference: string;
}

export interface ObjectionTransition {
  fromStatus: ObjectionStatus;
  toStatus: ObjectionStatus;
  callNumber?: number;
  tacticUsed?: string;
  updatedAt: string;
}

export interface DealObjection {
  id: string;
  category:
    | 'security_compliance'
    | 'pricing_budget'
    | 'integration'
    | 'procurement_legal'
    | 'timeline';
  title: string;
  detail: string;
  raisedBy: string;
  raisedInCallNumber: number;
  status: ObjectionStatus;
  resolutionTactic?: string;
  mitigatedInCallNumber?: number;
  closedInCallNumber?: number;
  updatedAt?: string;
  statusHistory?: ObjectionTransition[];
  syncStatus?: SyncStatus;
  lastSyncError?: string;
}

export interface CallNote {
  id: string;
  accountId: AccountId;
  callNumber: number;
  date: string;
  title: string;
  stakeholderName: string;
  stakeholderRole: string;
  summary: string;
  pricingDiscussed?: string;
  objectionRaised?: string;
  objectionCategory?: DealObjection['category'];
  tacticUsed?: string;
  outcome: string;
  nextStep: string;
  retainedToHindsight?: boolean;
  syncStatus?: SyncStatus;
  lastSyncError?: string;
  clientRequestId?: string;
  rawTranscript?: string;
}

export interface DealAccount {
  id: AccountId;
  name: string;
  industry: string;
  stage: string;
  dealValueArr: string;
  targetCloseQuarter: string;
  summary: string;
  origin: DealOrigin;
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
  stakeholders: Stakeholder[];
  objections: DealObjection[];
  calls: CallNote[];
}

export interface CrossDealPattern {
  id: string;
  industry: string;
  persona: string;
  objection: string;
  tactic: string;
  outcome: string;
  confidenceLabel?: string;
  sourceDealCount?: number;
  origin?: DealOrigin;
  sourceAccountOrigin?: DealOrigin;
  syncStatus?: SyncStatus;
  lastSyncError?: string;
}

export interface RecalledFact {
  id: string;
  text: string;
  bankId: string;
  score?: number;
  timestamp?: string;
  context?: string;
  metadata?: Record<string, unknown>;
}

export interface ExtractedCallDraft {
  title: string;
  stakeholderName: string;
  stakeholderRole: string;
  summary: string;
  pricingDiscussed?: string;
  objectionRaised?: string;
  objectionCategory?: DealObjection['category'];
  tacticUsed?: string;
  outcome: string;
  nextStep: string;
  resolvesObjectionId?: string;
  suggestedObjectionStatus?: ObjectionStatus;
  detectedSpeakers?: Array<{ name: string; role?: string }>;
}

export interface ExtractCallRequest {
  accountId: AccountId;
  rawText: string;
}

export interface ExtractCallResponse {
  draft: ExtractedCallDraft;
  extractionMode: MemoryMode;
  modelUsed: string;
  latencyMs: number;
  requestId: string;
  warnings: string[];
}

export interface SyncResponse {
  ok: boolean;
  syncedCount: number;
  remainingPending: number;
  hindsightMode: MemoryMode;
  warnings: string[];
}

export interface CopilotRequest {
  accountId: AccountId;
  taskType: 'call_brief' | 'follow_up_email';
  prompt?: string;
  memoryEnabled: boolean;
  stageCallLimit?: number;
  includePlaybook?: boolean;
}

export interface CopilotResponse {
  accountId: AccountId;
  taskType: 'call_brief' | 'follow_up_email';
  memoryEnabled: boolean;
  output: string;
  recalledAccountFacts: RecalledFact[];
  crossDealPatterns: CrossDealPattern[];
  reflectionSummary: string | null;
  telemetry: {
    hindsightMode: CopilotTelemetryMode;
    groqMode: MemoryMode;
    modelUsed: string;
    latencyMs: number;
    accountBankId: string;
    playbookBankId: string;
    requestId: string;
    pendingSyncCount: number;
    warnings: string[];
  };
}
