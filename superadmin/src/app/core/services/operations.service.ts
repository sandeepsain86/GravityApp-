import { inject, Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AdminApiService, type OperationAssignment } from './admin-api.service';
import { AuthService } from './auth.service';
import type { InventoryDashboardData, InventoryItem } from '../models/inventory.model';
import type {
  VerificationDashboard,
  ExpertiseReviewDecision,
  VerificationMetricSet,
  VerificationRequest,
  VerificationReviewInput,
} from '../models/verification.model';
import type { Dispute, DisputeStatus, DisputeVerdict, DisputesDashboard } from '../models/dispute.model';
import type { CompanyAccount, CompanyPortfolio } from '../models/company.model';
import type { PageKey } from '../models/user.model';

export type JobStatus = 'unassigned' | 'progress' | 'completed' | 'sla-risk';
export type JobPriority = 'low' | 'normal' | 'high' | 'critical';
export type JobStage = 'triage' | 'assigned' | 'scheduled' | 'on-site' | 'in-service' | 'quality-check';
export type InvoiceType = 'customer' | 'partner';
export type InvoiceStatus = 'paid' | 'unpaid' | 'overdue' | 'void';
export type ProjectStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'clarification_required'
  | 'approved'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export interface ProjectMilestone {
  id: string;
  title: string;
  sequence: number;
  status: 'pending' | 'in_progress' | 'completed' | 'blocked';
  plannedStart: string | null;
  dueDate: string;
  completedAt: string | null;
  clientSignoffStatus: 'not_required' | 'pending' | 'approved' | 'rejected';
  leadEngineerName: string | null;
  budgetAmount: number | null;
  materialCost: number | null;
  partnerPayout: number | null;
  billedAmount: number | null;
}

export interface ProjectStatusHistory {
  oldStatus: string | null;
  newStatus: string;
  note: string | null;
  changedAt: string;
}

export interface JobActivity {
  at: string;
  title: string;
  detail: string;
}

export interface JobStageHistory {
  at: string;
  fromStage: string | null;
  toStage: string | null;
  note: string | null;
}

export interface JobChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface Job {
  id: string;
  company: string;
  service: string;
  partner: string | null;
  status: JobStatus;
  slaMinsLeft: number | null;
  amount: number;
  site: string;
  companyAmc?: 'active' | 'expiring' | 'none';
  companyCreditHold?: boolean;
  companySiteCount?: number | null;
  jobType?: string;
  targetRole?: string;
  partnerId?: string | null;
  amountSource?: string | null;
  serviceQuote?: {
    revision: number | null;
    status: string;
    serviceCharge: number | null;
    partsTotal: number | null;
    totalAmount: number | null;
  } | null;
  tripEstimate?: {
    trackingStatus: string;
    trackingQuality: string;
    travelledKm: number;
    visitEstimateAmount: number | null;
    cancellationEstimateAmount: number;
    minimumVisitFee: number;
    perKmRate: number;
    currency: string;
    isEstimate: boolean;
  } | null;
  category?: string;
  priority?: JobPriority;
  requester?: string;
  contactPhone?: string;
  siteAddress?: string;
  asset?: string;
  issue?: string;
  workScope?: string;
  estimatedHours?: number;
  notes?: string;
  createdAt?: string;
  scheduledAt?: string;
  scheduleStatus?: string;
  scheduleRevision?: number;
  workPausedAt?: string | null;
  pauseReason?: string | null;
  scheduleProposals?: Array<{
    id: number;
    revision: number;
    status: string;
    createdByType: string;
    startDate: string;
    estimatedHours: number;
    dayPlan: Array<{ dayNumber: number; date: string; hours: number; plan: string }>;
    milestones: Array<{ sequence: number; title: string; amount: number; dueDate: string }>;
    decisionNote: string | null;
    createdAt: string;
    decidedAt: string | null;
  }>;
  scheduleDays?: Array<{
    id: number;
    proposalId: number;
    dayNumber: number;
    workDate: string;
    hours: number;
    plan: string;
    status: string;
    startedAt: string | null;
    completedAt: string | null;
  }>;
  milestones?: Array<{
    id: number;
    proposalId: number;
    sequence: number;
    title: string;
    amount: number;
    dueDate: string;
    status: string;
    completedAt: string | null;
    verifiedAt: string | null;
    verifiedBy: string | null;
  }>;
  scheduleEvents?: Array<{
    id: number;
    actorType: string;
    actorId: string;
    eventType: string;
    note: string;
    createdAt: string;
  }>;
  assignedAt?: string;
  slaDueAt?: string | null;
  completedAt?: string | null;
  rawStage?: string | null;
  totalBill?: number | null;
  payoutAmount?: number | null;
  partsTotal?: number | null;
  customerPaymentStatus?: string | null;
  customerPaymentAmount?: number | null;
  customerPaymentDemo?: boolean;
  travelFeePaymentStatus?: string | null;
  travelFeePaymentAmount?: number | null;
  travelFeePaymentDemo?: boolean;
  beforePhotoCount?: number;
  afterPhotoCount?: number;
  liveLocation?: { latitude: number; longitude: number; updatedAt: string | null } | null;
  lastLocationAt?: string | null;
  stageHistory?: JobStageHistory[];
  latitude?: number | null;
  longitude?: number | null;
  stage?: JobStage;
  checklist?: JobChecklistItem[];
  workNotes?: JobActivity[];
  activity?: JobActivity[];
}

export interface Partner {
  id: string;
  name: string;
  type: 'service' | 'repairing' | 'panelmaker' | 'supplier';
  rating: number;
  jobsDone: number;
  experienceYears?: string | null;
  online: boolean;
  busy?: boolean;
  verified: boolean;
  city: string;
  lastLocationAt?: string | null;
  specializations?: string[];
}

export function jobSkillMatchCount(job: Job, partner: Partner): number {
  const jobText = [job.category, job.service, job.issue, job.asset]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase();
  if (!jobText) return 0;
  return (partner.specializations ?? []).filter((specialization) => {
    const value = specialization.trim().toLocaleLowerCase();
    if (!value) return false;
    return jobText.includes(value) ||
      value.split(/[^a-z0-9]+/).some((term) => term.length >= 4 && jobText.includes(term));
  }).length;
}

export type Company = CompanyAccount;

export interface AmcContract {
  id: string;
  company: string;
  plan: string;
  coverage: string;
  startDate: string;
  expires: string;
  daysLeft: number;
  compliance: string;
  value: number | null;
  visitFrequency: string;
  visitsPerYear: number | null;
  nextVisitDate: string;
  assignedEngineer: string | null;
  assignedTeam: string | null;
  serviceContact: string | null;
  isDemo: boolean;
}

export interface Payout {
  id: string;
  partner: string;
  period: string;
  jobs: number;
  amount: number;
  status: 'pending' | 'paid';
  source?: string;
  milestoneId?: string | null;
  jobId?: string | null;
  disputeHold?: boolean;
  disputeRef?: string | null;
  role?: 'panel' | 'service' | 'repair' | 'demo';
  ageDays?: number;
  isDemo?: boolean;
}

export interface Invoice {
  id: string;
  number?: string;
  type: InvoiceType;
  party: string;
  amount: number;
  status: InvoiceStatus;
  due: string;
  paidAmount?: number;
  issued?: string;
  description?: string;
  isDemo?: boolean;
  daysOverdue?: number;
}

export interface RepairTicket {
  id: string;
  ticketNumber: string;
  device: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  assetNumber: string;
  location: string;
  clientName: string;
  siteName: string;
  amcStatus: string;
  amcEndDate: string | null;
  partner: string | null;
  stage: 'draft' | 'received' | 'diagnosis' | 'quote_approval' | 'repairing' | 'qc_passed' | 'delivered' | 'cancelled';
  status: string;
  fault: string;
  symptoms: string;
  serviceType: string;
  repairScope: string;
  priority: string;
  requestedTurnaround: string;
  inAt: string;
  updatedAt: string | null;
  completedAt: string | null;
  cost: number | null;
  estimateRequired: boolean;
  quoteApproved: boolean;
  spareParts: Array<{ sku: string; name: string; quantity: number }>;
  partRequests: Array<{
    sku: string;
    name: string;
    quantity: number;
    status: 'requested' | 'issued';
    requestedAt: string;
  }>;
  benchPartnerId: string | null;
  benchPartnerName: string | null;
  diagnosisAt: string | null;
  testRecord: boolean;
  history: Array<{ status: string; remarks: string; at: string | null }>;
}

export interface ProjectRequest {
  id: string;
  requestId: string;
  company: string;
  title: string;
  panels: string;
  status: ProjectStatus;
  eta: string;
  value: number | null;
  currency: string;
  site: string;
  category: string;
  projectType: string;
  description: string;
  requirements: string;
  createdAt: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  details: Record<string, string | null>;
  milestones: ProjectMilestone[];
  statusHistory: ProjectStatusHistory[];
}

type SourceStatus = 'unknown' | 'loading' | 'connected' | 'not-connected' | 'error';

interface OperationsResponse<T> {
  items: T[];
  sourceStatus: 'connected' | 'not-connected';
  message?: string;
  insights?: AnalyticsInsights;
}

interface JobsResponse {
  jobs: Job[];
  partners: Partner[];
  sourceStatus: 'connected' | 'not-connected';
}

export interface AnalyticsEvent {
  id: string;
  at: string;
  activityAt: string;
  revenueAt: string | null;
  amount: number;
  grossRevenue: number;
  refundAmount: number;
  refundAt: string | null;
  payoutAmount: number;
  pendingPayout: number;
  paidPayout: number;
  payoutAt: string | null;
  category: 'SVC' | 'REP' | 'PANEL' | 'DEL' | 'AMC' | 'ORDERS' | 'OTHER';
  kind: string;
  status: string;
  completedAt: string | null;
  assignedAt?: string | null;
  slaDueAt: string | null;
  slaBreachAt: string | null;
  slaBreached: boolean | null;
  delayMinutes: number | null;
  mttrMinutes: number | null;
  dispatchMinutes: number | null;
  partnerId: string | null;
  partnerName: string | null;
  partnerRating: number | null;
  activeAmc: boolean | null;
  issue: string | null;
  oem: string | null;
  expiresAt?: string | null;
  estimatedBudget?: number | null;
}

export interface AnalyticsInsights {
  pendingPayouts: number;
  activeAmcContracts: number;
  expiringAmcContracts: number;
  openAmcRequests: number;
  recurringAmcValue: number | null;
  recurringAmcValueAvailable: boolean;
  invoiceDataAvailable: boolean;
  taxDataAvailable: boolean;
  lowStockItems: Array<{
    id: string;
    name: string;
    sku: string;
    quantity: number;
    reorderLevel: number;
    recentJobsUsing: number;
  }>;
}

const EMPTY_ANALYTICS_INSIGHTS: AnalyticsInsights = {
  pendingPayouts: 0,
  activeAmcContracts: 0,
  expiringAmcContracts: 0,
  openAmcRequests: 0,
  recurringAmcValue: null,
  recurringAmcValueAvailable: false,
  invoiceDataAvailable: false,
  taxDataAvailable: false,
  lowStockItems: [],
};

function istDateParts(value: string | Date): { year: number; month: number; day: number; hour: number } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(typeof value === 'string' ? new Date(value) : value);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: read('year'), month: read('month'), day: read('day'), hour: read('hour') };
}

interface PartnerRoleCount {
  type: Partner['type'];
  count: number;
}

@Injectable({ providedIn: 'root' })
export class OperationsService {
  private readonly api = inject(AdminApiService);
  private readonly auth = inject(AuthService);
  private started = false;
  private readonly _companies = signal<Company[]>([]);
  readonly companyPortfolio = signal<CompanyPortfolio | null>(null);
  private readonly _amcs = signal<AmcContract[]>([]);
  private readonly _inventory = signal<InventoryItem[]>([]);
  readonly inventoryDashboard = signal<InventoryDashboardData | null>(null);
  private readonly analyticsEvents = signal<AnalyticsEvent[]>([]);
  private readonly _analyticsInsights = signal<AnalyticsInsights>(EMPTY_ANALYTICS_INSIGHTS);
  private readonly sourceStatuses = signal<Record<string, SourceStatus>>({});
  readonly loadErrors = signal<Record<string, string>>({});
  readonly jobs = signal<Job[]>([]);
  readonly partners = signal<Partner[]>([]);
  readonly jobsLastSyncedAt = signal<string | null>(null);
  readonly partnerRoleCounts = signal<PartnerRoleCount[]>([]);
  readonly verifications = signal<VerificationRequest[]>([]);
  readonly verificationMetrics = signal<VerificationMetricSet | null>(null);
  readonly verificationDashboard = signal<VerificationDashboard | null>(null);
  readonly disputes = signal<Dispute[]>([]);
  readonly disputeDashboard = signal<DisputesDashboard | null>(null);
  readonly payouts = signal<Payout[]>([]);
  readonly invoices = signal<Invoice[]>([]);
  readonly repairs = signal<RepairTicket[]>([]);
  readonly projects = signal<ProjectRequest[]>([]);

  get operationErrors(): Array<[string, string]> {
    return Object.entries(this.loadErrors());
  }

  get companies(): Company[] {
    return this._companies();
  }

  get amcs(): AmcContract[] {
    return this._amcs();
  }

  get inventory(): InventoryItem[] {
    return this._inventory();
  }

  get revenueTrend(): Array<{ label: string; value: number }> {
    const now = istDateParts(new Date());
    const months = Array.from({ length: 6 }, (_, index) => {
      const month = new Date(Date.UTC(now.year, now.month - 1 - 5 + index, 1));
      const year = month.getUTCFullYear();
      const monthNumber = month.getUTCMonth() + 1;
      return {
        key: `${year}-${String(monthNumber).padStart(2, '0')}`,
        label: new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' }).format(month),
        value: 0,
      };
    });
    for (const event of this.analyticsEvents()) {
      if (!event.revenueAt) continue;
      const date = istDateParts(event.revenueAt);
      const point = months.find((month) =>
        month.key === `${date.year}-${String(date.month).padStart(2, '0')}`,
      );
      if (point && event.category === 'SVC') point.value += event.grossRevenue;
    }
    return months;
  }

  get peakHours(): Array<{ label: string; value: number }> {
    const ranges = [
      { label: '8-10', start: 8, end: 10 },
      { label: '10-12', start: 10, end: 12 },
      { label: '12-14', start: 12, end: 14 },
      { label: '14-16', start: 14, end: 16 },
      { label: '16-18', start: 16, end: 18 },
      { label: '18-20', start: 18, end: 20 },
    ];
    const events = this.analyticsEvents();
    return ranges.map((range) => ({
      label: range.label,
      value: events.filter((event) => event.kind !== 'earning').filter((event) => {
        const hour = istDateParts(event.activityAt).hour;
        return hour >= range.start && hour < range.end;
      }).length,
    }));
  }

  get categoryRevenue(): Array<{ label: string; value: number }> {
    const labels: Record<AnalyticsEvent['category'], string> = {
      SVC: 'Service',
      REP: 'Repairs',
      PANEL: 'Panels & projects',
      DEL: 'Delivery',
      AMC: 'AMC',
      ORDERS: 'Orders',
      OTHER: 'Unmapped',
    };
    const totals = new Map<AnalyticsEvent['category'], number>();
    for (const event of this.analyticsEvents()) {
      totals.set(event.category, (totals.get(event.category) ?? 0) + event.grossRevenue);
    }
    return [...totals].map(([category, value]) => ({ label: labels[category], value }));
  }

  loadAuthorizedData(): void {
    if (this.started) return;
    this.started = true;
    const domains: Array<{ domain: string; page: PageKey }> = [
      { domain: 'jobs', page: 'jobs' },
      { domain: 'livemonitor', page: 'livemonitor' },
      { domain: 'partner-app', page: 'partner-app' },
      { domain: 'verification', page: 'verification' },
      { domain: 'disputes', page: 'disputes' },
      { domain: 'companies', page: 'companies' },
      { domain: 'amc', page: 'amc' },
      { domain: 'finance', page: 'finance' },
      { domain: 'invoices', page: 'invoices' },
      { domain: 'inventory', page: 'inventory' },
      { domain: 'repair', page: 'repair' },
      { domain: 'projects', page: 'projects' },
      { domain: 'analytics', page: 'analytics' },
    ];
    const permitted = domains.filter(({ page }) => this.auth.canAccess(page));
    const hasJobsAccess = permitted.some(({ domain }) => domain === 'jobs');
    void Promise.all(permitted
      .filter(({ domain }) => !(domain === 'livemonitor' && hasJobsAccess))
      .map(({ domain }) => this.loadDomain(domain)));
  }

  loadDomainForRoute(route: string): void {
    let domain: string | null = null;
    if (route.startsWith('/livemonitor')) domain = 'livemonitor';
    else if (route.startsWith('/jobs')) domain = 'jobs';
    else if (route.startsWith('/repair')) domain = 'repair';
    else if (route.startsWith('/projects')) domain = 'projects';
    else if (route.startsWith('/inventory')) domain = 'inventory';
    else if (route.startsWith('/verification')) domain = 'verification';
    else if (route.startsWith('/disputes')) domain = 'disputes';
    else if (route.startsWith('/companies')) domain = 'companies';
    else if (route.startsWith('/amc')) domain = 'amc';
    else if (route.startsWith('/finance')) domain = 'finance';
    else if (route.startsWith('/invoices')) domain = 'invoices';
    else if (route.startsWith('/analytics')) domain = 'analytics';
    else if (route.startsWith('/directory')) domain = 'partner-app';
    else if (route.startsWith('/dashboard') && this.auth.canAccess('jobs')) domain = 'jobs';

    if (!domain) return;
    const page = domain === 'livemonitor' ? 'livemonitor'
      : domain as PageKey;
    if (!this.auth.canAccess(page)) return;
    const status = this.sourceStatus(domain);
    if (status === 'loading' || (status !== 'unknown' && !this.loadErrors()[domain])) return;
    void this.loadDomain(domain);
  }

  sourceStatus(domain: string): SourceStatus {
    return this.sourceStatuses()[domain] ?? 'unknown';
  }

  analyticsRecords(): AnalyticsEvent[] {
    return this.analyticsEvents();
  }

  analyticsInsights(): AnalyticsInsights {
    return this._analyticsInsights();
  }

  private async loadDomain(domain: string): Promise<boolean> {
    const syncedDomains = domain === 'jobs' || domain === 'livemonitor'
      ? ['jobs', 'livemonitor']
      : [domain];
    this.sourceStatuses.update((statuses) =>
      syncedDomains.reduce((next, key) => ({ ...next, [key]: 'loading' }), statuses),
    );
    try {
      if (domain === 'jobs' || domain === 'livemonitor') {
        const result = await this.api.getOperations<JobsResponse>(domain);
        this.jobs.set(result.jobs);
        this.partners.set(result.partners);
        this.jobsLastSyncedAt.set(new Date().toISOString());
        this.sourceStatuses.update((statuses) => ({
          ...statuses,
          jobs: result.sourceStatus,
          livemonitor: result.sourceStatus,
        }));
        this.loadErrors.update((errors) => {
          const next = { ...errors };
          for (const key of syncedDomains) delete next[key];
          return next;
        });
        return true;
      }
      if (domain === 'partner-app') {
        const result = await this.api.getOperations<OperationsResponse<PartnerRoleCount>>(domain);
        this.partnerRoleCounts.set(result.items);
        this.sourceStatuses.update((statuses) => ({ ...statuses, [domain]: result.sourceStatus }));
        this.loadErrors.update((errors) => {
          const next = { ...errors };
          delete next[domain];
          return next;
        });
        return true;
      }
      if (domain === 'analytics') {
        const result = await this.api.getOperations<OperationsResponse<AnalyticsEvent>>(domain);
        this.analyticsEvents.set(result.items);
        this._analyticsInsights.set(result.insights ?? EMPTY_ANALYTICS_INSIGHTS);
        this.sourceStatuses.update((statuses) => ({ ...statuses, analytics: result.sourceStatus }));
        this.loadErrors.update((errors) => {
          const next = { ...errors };
          delete next['analytics'];
          return next;
        });
        return true;
      }
      if (domain === 'inventory') {
        const result = await this.api.getOperations<InventoryDashboardData>(domain);
        this._inventory.set(result.items);
        this.inventoryDashboard.set(result);
        this.sourceStatuses.update((statuses) => ({ ...statuses, inventory: result.sourceStatus }));
        this.loadErrors.update((errors) => {
          const next = { ...errors };
          delete next['inventory'];
          return next;
        });
        return true;
      }
      if (domain === 'verification') {
        const result = await this.api.getOperations<VerificationDashboard>(domain);
        this.verifications.set(result.items);
        this.verificationMetrics.set(result.metrics);
        this.verificationDashboard.set(result);
        this.sourceStatuses.update((statuses) => ({ ...statuses, verification: result.sourceStatus }));
        this.loadErrors.update((errors) => {
          const next = { ...errors };
          delete next['verification'];
          return next;
        });
        return true;
      }
      if (domain === 'disputes') {
        const result = await this.api.getOperations<DisputesDashboard>(domain);
        this.disputes.set(result.items);
        this.disputeDashboard.set(result);
        this.sourceStatuses.update((statuses) => ({ ...statuses, disputes: result.sourceStatus }));
        this.loadErrors.update((errors) => {
          const next = { ...errors };
          delete next['disputes'];
          return next;
        });
        return true;
      }
      if (domain === 'companies') {
        const result = await this.api.getCompanyPortfolio();
        this._companies.set(result.items);
        this.companyPortfolio.set(result);
        this.sourceStatuses.update((statuses) => ({ ...statuses, companies: result.sourceStatus }));
        this.loadErrors.update((errors) => {
          const next = { ...errors };
          delete next['companies'];
          return next;
        });
        return true;
      }
      const result = await this.api.getOperations<OperationsResponse<
        Dispute | Company | AmcContract | Payout | Invoice |
        RepairTicket | ProjectRequest
      >>(domain);
      this.sourceStatuses.update((statuses) => ({ ...statuses, [domain]: result.sourceStatus }));
      if (domain === 'disputes') this.disputes.set(result.items as Dispute[]);
      if (domain === 'amc') this._amcs.set(result.items as AmcContract[]);
      if (domain === 'finance') this.payouts.set(result.items as Payout[]);
      if (domain === 'invoices') this.invoices.set(result.items as Invoice[]);
      if (domain === 'repair') this.repairs.set(result.items as RepairTicket[]);
      if (domain === 'projects') this.projects.set(result.items as ProjectRequest[]);
      this.loadErrors.update((errors) => {
        const next = { ...errors };
        delete next[domain];
        return next;
      });
      return true;
    } catch (error) {
      const message = error instanceof HttpErrorResponse && typeof error.error?.message === 'string'
        ? error.error.message
        : error instanceof Error ? error.message : 'Operations data could not be loaded.';
      this.sourceStatuses.update((statuses) =>
        syncedDomains.reduce((next, key) => ({ ...next, [key]: 'error' }), statuses),
      );
      this.loadErrors.update((errors) =>
        syncedDomains.reduce((next, key) => ({ ...next, [key]: message }), errors),
      );
      console.error(`Unable to load Superadmin operations data for ${domain}.`, error);
      return false;
    }
  }

  refreshInventory(): Promise<boolean> {
    return this.loadDomain('inventory');
  }

  refreshCompanies(): Promise<boolean> {
    return this.loadDomain('companies');
  }

  refreshFinance(): Promise<boolean> {
    return this.loadDomain('finance');
  }

  async updateCompanyCreditHold(id: string, creditHold: boolean): Promise<boolean> {
    await this.api.updateCompanyCreditHold(id, creditHold);
    return this.loadDomain('companies');
  }

  /* -------- dashboard aggregates -------- */
  readonly liveJobs = () => this.jobs().filter((job) => job.status !== 'completed');
  readonly unassignedJobs = () => this.liveJobs().filter((job) => job.status === 'unassigned');
  readonly inProgressJobs = () => this.liveJobs().filter((job) => job.status === 'progress');
  readonly atRiskJobs = () => this.liveJobs().filter((job) =>
    job.slaMinsLeft !== null && job.slaMinsLeft > 0 && job.slaMinsLeft <= 60,
  );
  readonly slaRiskJobs = () => this.jobs().filter((j) => j.status === 'sla-risk');
  readonly partnersOnline = () => this.partners().filter((p) => p.online);
  readonly pendingApprovals = () => this.verificationMetrics()?.pendingKyc ??
    this.verifications().filter((item) =>
      ['submitted', 'pending', 'under_review', 'needs_information'].includes(item.status) ||
      item.reverificationRequired,
    ).length;
  readonly openDisputes = () => this.disputes().filter((d) => d.status !== 'resolved');
  readonly pendingPayouts = () => this.payouts().filter((p) => p.status === 'pending');
  readonly heldPayouts = () => this.pendingPayouts().filter((p) => p.disputeHold);
  readonly pendingPayoutTotal = () => this.pendingPayouts().reduce((n, p) => n + p.amount, 0);
  readonly monthRevenue = () => this.revenueTrend.at(-1)?.value ?? 0;
  readonly todayServiceEarnings = () => {
    const currentDay = istDateParts(new Date());
    const today = `${currentDay.year}-${String(currentDay.month).padStart(2, '0')}-${String(currentDay.day).padStart(2, '0')}`;
    return this.analyticsEvents()
      .filter((event) => {
        if (event.category !== 'SVC' || !event.revenueAt) return false;
        const parts = istDateParts(event.revenueAt);
        return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}` === today;
      })
      .reduce((total, event) => total + event.grossRevenue, 0);
  };
  readonly lowStockItems = () => this.inventory.filter((i) => i.stock <= i.low);
  readonly inventorySuppliers = () =>
    new Set(this.inventory.map((item) => item.supplier).filter((supplier) => supplier && supplier !== '—')).size;
  readonly activeRepairs = () =>
    this.repairs().filter((ticket) => !['delivered', 'cancelled', 'draft'].includes(ticket.stage));
  readonly expiringAmcs = () => this.amcs.filter((a) => a.daysLeft <= 30);

  /* -------- actions (superadmin workflows) -------- */

  async refreshOperations(domain?: 'jobs' | 'livemonitor' | 'repair'): Promise<boolean> {
    return this.loadDomain(domain ?? (this.auth.canAccess('jobs') ? 'jobs' : 'livemonitor'));
  }

  async assignJob(jobId: string, partnerId: string | null): Promise<{ assignment: OperationAssignment; refreshed: boolean }> {
    const assignment = await this.api.assignOperationJob(jobId, partnerId);
    const at = new Date().toISOString();
    const partner = partnerId ? this.partners().find((item) => item.id === partnerId) ?? null : null;
    this.jobs.update((list) =>
      list.map((job) => {
        if (job.id !== jobId || job.status === 'completed' || !assignment.changed) return job;
        const partnerName = partner?.name ?? assignment.partnerName ?? null;
        const title = partnerId ? (job.partner ? 'Partner reassigned' : 'Partner assigned') : 'Partner unassigned';
        const detail = partnerId
          ? `${partnerName ?? 'Selected partner'} is assigned to this job.`
          : `${job.partner ?? 'The assigned partner'} was removed from this job.`;
        return {
          ...job,
          partner: partnerName,
          partnerId,
          stage: partnerId ? 'assigned' : 'triage',
          status: job.slaMinsLeft !== null && job.slaMinsLeft <= 0
            ? 'sla-risk'
            : partnerId ? 'progress' : 'unassigned',
          assignedAt: assignment.assignedAt ?? (partnerId ? at : undefined),
          activity: [...(job.activity ?? []), { at, title, detail }],
        };
      }),
    );
    if (partnerId) {
      this.partners.update((list) => list.map((item) =>
        item.id === partnerId ? { ...item, busy: true } : item,
      ));
    }
    return { assignment, refreshed: await this.refreshOperations() };
  }

  async transitionRepairStage(
    id: string,
    stage: RepairTicket['stage'],
    remarks: string,
    details?: {
      estimatedCost?: number;
      quoteApproved?: boolean;
      parts?: Array<{ sku: string; name: string; quantity: number }>;
      benchPartnerId?: string;
      benchPartnerName?: string;
    },
  ): Promise<boolean> {
    await this.api.transitionRepairStage(id, stage, remarks, details);
    return this.loadDomain('repair');
  }

  async loadProjects(): Promise<boolean> {
    return this.loadDomain('projects');
  }

  refreshVerification(): Promise<boolean> {
    return this.loadDomain('verification');
  }

  async reviewPartnerApplication(id: string, input: VerificationReviewInput): Promise<boolean> {
    await this.api.reviewPartnerApplication(id, input);
    return this.loadDomain('verification');
  }

  async reviewPartnerExpertise(
    id: string,
    decision: ExpertiseReviewDecision,
    reason = '',
  ): Promise<boolean> {
    await this.api.reviewPartnerExpertise(id, decision, reason);
    return this.loadDomain('verification');
  }

  async approvePartner(id: string): Promise<boolean> {
    return this.reviewPartnerApplication(id, { decision: 'approved' });
  }

  async requestPartnerInformation(id: string, reason: string): Promise<boolean> {
    return this.reviewPartnerApplication(id, { decision: 'needs_information', reason });
  }

  async rejectPartner(id: string, reason: string): Promise<boolean> {
    return this.reviewPartnerApplication(id, { decision: 'rejected', reason });
  }

  async updateDisputeStatus(id: string, status: DisputeStatus): Promise<boolean> {
    await this.api.updateDisputeStatus(id, status);
    return this.loadDomain('disputes');
  }

  async resolveDispute(id: string, verdict: DisputeVerdict, note: string): Promise<boolean> {
    await this.api.resolveDispute(id, verdict, note);
    return this.loadDomain('disputes');
  }

  async markInvoicePaid(id: string): Promise<boolean> {
    const invoice = this.invoices().find((item) => item.id === id);
    if (!invoice) throw new Error('Invoice is not available in the current list.');
    if (invoice.type !== 'customer') {
      throw new Error('Partner invoice payment updates are not connected.');
    }
    await this.api.markCompanyInvoicePaid(id);
    return this.loadDomain('invoices');
  }
}
