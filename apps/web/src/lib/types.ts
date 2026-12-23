export type Role = 'ADMIN' | 'DELIVERY_OWNER' | 'ACCOUNT_OWNER' | 'FINANCE_OWNER';

export type EngagementHealth = 'ON_TRACK' | 'AT_RISK' | 'ESCALATED';

export type CandidateStatus = 'ACTIVE' | 'INACTIVE';

export type EmployeeCategory = 'BILLABLE' | 'NON_BILLABLE' | 'BENCH';

/** EMPLOYEE_TEAM lookup code (seeded: SUPPORT, LEADERSHIP, DELIVERY; extensible). */
export type EmployeeTeam = string;

export type BenchFeedbackKind = 'DELIVERY_MANAGER' | 'ACCOUNT_OWNER';

export type ApprovalStatus =
  | 'DRAFT'
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED';

export interface PaginationMeta {
  page?: number;
  pageSize?: number;
  total?: number;
  totalPages?: number;
  hasNext?: boolean;
  hasPrev?: boolean;
}

export interface ClientOwnerUser {
  id: string;
  fullName: string;
  email: string;
  role?: string;
}

export interface Client {
  id: string;
  name: string;
  code?: string | null;
  costCenter: string;
  isActive?: boolean;
  deliveryOwners?: ClientOwnerUser[];
  accountOwners?: ClientOwnerUser[];
}

export interface BenchFeedback {
  id: string;
  kind: BenchFeedbackKind | string;
  feedbackDate: string;
  body: string;
  createdAt?: string;
  authorUserId?: string;
  author?: {
    id: string;
    fullName: string;
    email?: string;
  } | null;
}

export interface Candidate {
  id: string;
  publicId: string;
  fullName: string;
  category?: EmployeeCategory | string;
  email?: string | null;
  mobile?: string | null;
  roleTitle?: string | null;
  joinedOn?: string | null;
  timesheetStartMonth?: string | null;
  contractEndDate?: string | null;
  projectAccount?: string | null;
  workLocation?: string | null;
  costCenter: string;
  clientReportingManager?: string | null;
  accountManagerUserId?: string | null;
  accountManager?: {
    id: string;
    fullName: string;
    email?: string;
  } | null;
  deliveryOwnerUserId?: string | null;
  deliveryOwner?: {
    id: string;
    fullName: string;
    email?: string;
  } | null;
  salesOwnerUserId?: string | null;
  salesOwner?: {
    id: string;
    fullName: string;
    email?: string;
  } | null;
  team?: EmployeeTeam | string | null;
  supportFunction?: string | null;
  benchStartDate?: string | null;
  interviewsScheduledCount?: number | null;
  interviewsClearedCount?: number | null;
  interviewRemark?: string | null;
  benchAging?: { days: number; months: number } | null;
  benchFeedback?: BenchFeedback[];
  hourlyRate?: number | null;
  hoursPerDay?: number | null;
  billingType?: 'HOURLY' | 'FIXED' | string;
  monthlyFixedAmount?: number | null;
  maxBillableHours?: number | null;
  currency?: string | null;
  status: CandidateStatus | string;
  clientId?: string | null;
  client?: Client | null;
  clientName?: string | null;
  sstReference?: string | null;
  endDate?: string | null;
  releasedOn?: string | null;
  releasedAt?: string | null;
  releaseReason?: string | null;
  missingTimesheetMonths?: string[];
  health?: EngagementHealth | string | null;
}

export interface Leave {
  id: string;
  publicId?: string;
  candidateId: string;
  candidate?: (Candidate & {
    client?: Client | null;
  }) | null;
  leaveTypeCode: string;
  startDate: string;
  endDate: string;
  days?: number;
  reason?: string | null;
  status: ApprovalStatus | string;
  approver?: {
    id: string;
    fullName: string;
    email?: string;
  } | null;
}

export interface Timesheet {
  id: string;
  publicId?: string;
  candidateId: string;
  candidate?: (Candidate & {
    client?: Client | null;
  }) | null;
  yearMonth: string;
  periodStart?: string;
  periodEnd?: string;
  workingDays: number;
  daysWorked?: number;
  leaveDays?: number;
  lopDays?: number;
  approvedLeaveDays?: number;
  attendancePct?: number | null;
  utilizationPct?: number | null;
  remarks?: string | null;
  status?: ApprovalStatus | string;
  approvalStatus?: ApprovalStatus | string;
  approvedBy?: {
    id: string;
    fullName: string;
    email?: string;
  } | null;
}

export type DeliveryReviewNoteType = 'ESCALATION' | 'APPRECIATION';

export interface DeliveryReviewEmployeeNote {
  id?: string;
  candidateId: string;
  noteType: DeliveryReviewNoteType | string;
  notes: string;
  utilizationPct?: number | null;
  hasImage?: boolean;
  imageDataUrl?: string | null;
  imageFileName?: string | null;
  imageMime?: string | null;
  candidate?: {
    id: string;
    publicId?: string;
    fullName?: string;
    roleTitle?: string | null;
    clientId?: string | null;
  } | null;
}

export interface DeliveryReview {
  id: string;
  publicId?: string;
  clientId: string;
  client?: Client | null;
  yearMonth: string;
  periodStart?: string;
  periodEnd?: string;
  reviewDate?: string;
  utilizationPct?: number | null;
  timesheetMissing?: boolean;
  clientFeedback?: string | null;
  engagementHealth: EngagementHealth | string;
  escalationNotes?: string | null;
  newPosition?: string | null;
  areaToExplore?: string | null;
  rampdown?: string | null;
  closure?: string | null;
  employeeNotes?: DeliveryReviewEmployeeNote[];
  employeeNotesCount?: number;
  reviewer?: {
    id: string;
    fullName: string;
    email?: string;
  } | null;
}

export interface Invoice {
  id: string;
  publicId: string;
  candidateId: string;
  timesheetId: string;
  yearMonth: string;
  billingType?: 'HOURLY' | 'FIXED' | string;
  hourlyRate: number;
  hoursPerDay: number;
  monthlyFixedAmount?: number | null;
  maxBillableHours?: number | null;
  daysWorked: number;
  workingDays: number;
  lopDays?: number;
  billableDays?: number;
  rawHours?: number;
  billableHours?: number;
  amount: number;
  currency: string;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'SENT' | 'PAID' | 'REJECTED' | string;
  rejectionReason?: string | null;
  sentAt?: string | null;
  dueDate?: string | null;
  paidAt?: string | null;
  candidate?: (Candidate & { client?: Client | null }) | null;
  timesheet?: {
    id: string;
    publicId?: string;
    yearMonth: string;
    workingDays: number;
    daysWorked: number;
    lopDays?: number;
    approvalStatus?: string;
  } | null;
  generatedBy?: {
    id: string;
    fullName: string;
    email?: string;
  } | null;
  reviewedBy?: {
    id: string;
    fullName: string;
    email?: string;
  } | null;
  reviewedAt?: string | null;
  createdAt?: string;
}

export interface UserRow {
  id: string;
  email: string;
  fullName: string;
  role: Role | string;
  isActive?: boolean;
}

export interface EmployeeCostProfile {
  id: string;
  monthlySalary: number;
  /** Separate from salary; defaults to 0. */
  operatingCost: number;
  currency: string;
  effectiveFrom: string;
  notes: string | null;
  updatedAt: string;
  updatedById: string | null;
}

export interface ClientFinanceProfile {
  id: string;
  legalBillingName: string | null;
  taxes: number;
  otherExpenses: number;
  notes: string | null;
  updatedAt: string;
  updatedById: string | null;
}

export interface FinanceEmployeeRow {
  id: string;
  publicId: string;
  fullName: string;
  status: CandidateStatus | string;
  category: EmployeeCategory | string;
  costCenter: string;
  email?: string | null;
  roleTitle?: string | null;
  joinedOn?: string | null;
  clientId: string | null;
  clientName: string | null;
  costProfile: EmployeeCostProfile | null;
  hasCost: boolean;
}

export interface FinanceClientRow {
  id: string;
  name: string;
  code: string | null;
  costCenter: string;
  isActive: boolean;
  financeProfile: ClientFinanceProfile | null;
  hasFinanceProfile: boolean;
}

export interface FinanceDashboardCategoryRow {
  key: 'BILLABLE' | 'NON_BILLABLE' | 'BENCH' | string;
  label: string;
  headcount: number;
  operatingCost: number;
  monthlySalary: number;
}

export interface FinanceDashboard {
  headcount: number;
  withCost: number;
  missingSalary: number;
  totalOperatingCost: number;
  totalMonthlySalary: number;
  billableHeadcount: number;
  billableOperatingCost: number;
  billableMonthlySalary: number;
  nonBillableHeadcount: number;
  nonBillableOperatingCost: number;
  nonBillableMonthlySalary: number;
  benchHeadcount: number;
  benchOperatingCost: number;
  benchMonthlySalary: number;
  byCategory: FinanceDashboardCategoryRow[];
  byCostCenter: Array<{
    costCenter: string;
    headcount: number;
    operatingCost: number;
    monthlySalary: number;
  }>;
  totalTaxes: number;
  totalOtherExpenses: number;
  clientCount: number;
  clientsWithProfile: number;
  missingClientProfile: number;
  filters?: {
    costCenter: string;
    category: string;
    status: string;
  };
}

export interface LookupValue {
  id: string;
  code: string;
  label: string;
  sortOrder?: number;
  isActive?: boolean;
  type?: string;
  typeId?: string;
}

export interface LookupType {
  id: string;
  code: string;
  values?: LookupValue[];
}

export interface AuditLog {
  id: string;
  createdAt: string;
  actorUserId?: string | null;
  actorEmail?: string | null;
  actorName?: string | null;
  action?: string;
  entityType?: string;
  entityId?: string;
  summary?: string | null;
  changes?: unknown;
}

export interface DashboardHealthChartItem {
  key: string;
  label: string;
  count: number;
}

export interface DashboardTopClient {
  clientId?: string;
  name: string;
  activeHeadcount: number;
  avgUtilization?: number | null;
}

export interface DashboardHeadcountByClient {
  clientId: string;
  name: string;
  headcount: number;
}

export interface DashboardPaymentStatusItem {
  key: string;
  label: string;
  amount: number;
}

export interface DashboardRevenueTrendItem {
  month: string;
  label: string;
  revenue: number;
}

export interface DashboardClientRevenueItem {
  clientId: string;
  name: string;
  revenue: number;
}

export interface DashboardAtRiskClientItem {
  clientId: string;
  name: string;
  atRiskCount: number;
  escalatedCount: number;
}

export interface DashboardCharts {
  headcountByClient: DashboardHeadcountByClient[];
  paymentStatusByAmount: DashboardPaymentStatusItem[];
  invoiceStatusBars: DashboardPaymentStatusItem[];
  revenueTrendByMonth: DashboardRevenueTrendItem[];
  topClientsByRevenue: DashboardClientRevenueItem[];
  atRiskClients: DashboardAtRiskClientItem[];
}

export type DashboardKpiId =
  | 'total'
  | 'active'
  | 'billable'
  | 'non-billable'
  | 'bench'
  | 'on-track'
  | 'at-risk'
  | 'escalations'
  | 'inactive-total'
  | 'released-total'
  | 'total-invoiced'
  | 'draft-invoiced'
  | 'paid'
  | 'outstanding'
  | 'rejected-inv'
  | 'draft-inv'
  | 'overdue-inv'
  | 'pending-leave'
  | 'pending-ts'
  | 'missing-ts'
  | 'approved-ts'
  | 'on-leave'
  | 'avg-util'
  | 'avg-tat'
  | 'feedback'
  | 'team-headcount';

export interface DashboardTeamHeadcount {
  code: string;
  label: string;
  activeCount: number;
  nonBillableCount: number;
  benchCount: number;
}

export interface DashboardKpiDetailColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

export interface DashboardKpiDetailRow {
  id: string;
  entityType?: 'candidate' | 'invoice' | 'leave' | 'timesheet' | 'review';
  entityId?: string;
  [key: string]: string | number | null | undefined;
}

export interface DashboardKpiDetail {
  kpi: DashboardKpiId;
  title: string;
  columns: DashboardKpiDetailColumn[];
  rows: DashboardKpiDetailRow[];
  view?: 'months' | 'candidates';
  detailMonth?: string | null;
  candidatesByMonth?: Record<string, DashboardKpiDetailRow[]>;
}

export interface DashboardSummaryRaw {
  month?: string | null;
  activeCandidates?: number;
  benchHeadcount?: number;
  billableHeadcount?: number;
  nonBillableHeadcount?: number;
  totalCandidates?: number;
  onTrackEngagements?: number;
  atRiskEngagements?: number;
  escalations?: number;
  totalInactiveCandidates?: number;
  totalReleasedCandidates?: number;
  totalInvoiced?: number;
  draftInvoiced?: number;
  paidAmount?: number;
  outstandingAmount?: number;
  rejectedInvoices?: number;
  draftInvoices?: number;
  overdueInvoices?: number;
  onLeaveToday?: number;
  pendingLeaveApprovals?: number;
  pendingTimesheetApprovals?: number;
  approvedTimesheetsCount?: number;
  avgUtilizationPct?: number | null;
  avgPaymentTatDays?: number | null;
  inactiveInMonth?: number;
  releasedInMonth?: number;
  goodClientFeedback?: number;
  missingTimesheetsCount?: number;
  healthBreakdown?: {
    onTrack?: number;
    atRisk?: number;
    escalated?: number;
  };
  healthChart?: DashboardHealthChartItem[];
  categoryChart?: DashboardHealthChartItem[];
  topClients?: DashboardTopClient[];
  charts?: DashboardCharts;
  teamHeadcounts?: DashboardTeamHeadcount[];
}

export interface DashboardSummary {
  month: string | null;
  activeCandidates: number;
  benchHeadcount: number;
  billableHeadcount: number;
  nonBillableHeadcount: number;
  totalCandidates: number;
  onTrackEngagements: number;
  atRiskEngagements: number;
  escalations: number;
  totalInactiveCandidates: number;
  totalReleasedCandidates?: number;
  totalInvoiced: number;
  draftInvoiced: number;
  paidAmount: number;
  outstandingAmount: number;
  rejectedInvoices: number;
  draftInvoices: number;
  overdueInvoices: number;
  onLeaveToday: number;
  pendingLeaveApprovals: number;
  pendingTimesheetApprovals: number;
  approvedTimesheetsCount: number;
  avgUtilizationPct: number | null;
  avgPaymentTatDays: number | null;
  inactiveInMonth: number;
  releasedInMonth?: number;
  goodClientFeedback: number;
  missingTimesheetsCount: number;
  healthBreakdown: {
    onTrack: number;
    atRisk: number;
    escalated: number;
  };
  healthChart: DashboardHealthChartItem[];
  categoryChart: DashboardHealthChartItem[];
  topClients: DashboardTopClient[];
  charts: DashboardCharts;
  teamHeadcounts: DashboardTeamHeadcount[];
}

export interface OverdueReviewsResult {
  month: string;
  previousMonth: string;
  count: number;
  items: Array<{
    id: string;
    publicId?: string;
    fullName: string;
    clientId?: string;
    client?: { id: string; name: string };
  }>;
}

export interface SearchHit {
  type?: string;
  id: string;
  publicId?: string;
  label: string;
  subtitle?: string | null;
  href?: string;
}

export interface TimelineEvent {
  id?: string;
  type?: string;
  at?: string;
  date?: string;
  title?: string;
  summary?: string;
  publicId?: string;
}
