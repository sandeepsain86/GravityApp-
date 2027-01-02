import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { CONSOLE_API_PREFIX } from '../http/api-url';
import {
  AdminUser,
  AuditEntry,
  PermissionMatrix,
  PlatformRegistration,
  PlatformRegistrationDetails,
  Role,
  RolePermissions,
} from '../models/user.model';
import type {
  InventoryItem,
  InventoryItemInput,
  InventoryLocation,
  InventoryMovement,
  InventoryMovementInput,
  InventorySupplier,
} from '../models/inventory.model';
import type { ExpertiseReviewDecision, VerificationReviewInput } from '../models/verification.model';
import type { DisputeStatus, DisputeVerdict } from '../models/dispute.model';
import type { CompanyAccountDetail, CompanyPortfolio } from '../models/company.model';

const API_PREFIX = CONSOLE_API_PREFIX;

export const ROLE_LABELS: Record<Role, string> = {
  superadmin: 'Superadmin',
  admin: 'Admin',
  viewer: 'Viewer',
};

export interface PageDefinition {
  key: keyof PermissionMatrix[Role];
  label: string;
  group: string;
}

export interface AccessRolesResponse {
  roles: Role[];
  pages: PageDefinition[];
  permissions: PermissionMatrix;
}

export interface OperationAssignment {
  changed: boolean;
  jobId: string;
  reference: string;
  partnerId: string | null;
  partnerName?: string;
  assignedAt?: string;
}

export interface OperationRepairTransition {
  id: string;
  ticketNumber: string;
  status: string;
  stage: string;
  fromStatus: string;
  updatedAt: string;
}

export interface ProjectMilestoneInput {
  title?: string;
  status?: string;
  plannedStart?: string | null;
  dueDate?: string;
  clientSignoffStatus?: string;
  leadEngineerName?: string | null;
  budgetAmount?: number | null;
  materialCost?: number | null;
  partnerPayout?: number | null;
  billedAmount?: number | null;
}

export interface ServiceFinancialPolicy {
  configured: boolean;
  platformFeeBps: number | null;
  partnerTaxBps: number | null;
  customerTaxBps: number | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface MilestonePaymentVerification {
  paymentId: string;
  requestId: string;
  jobId: string;
  reference: string;
  milestoneId: string;
  milestone: string;
  sequence: number;
  customer: string;
  partner: string;
  milestoneAmount: number;
  capturedAmount: number;
  currency: string;
  paymentReference: string | null;
  paidAt: string | null;
}

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private readonly http = inject(HttpClient);
  private registrationsCache: { at: number; value: PlatformRegistration[] } | null = null;

  getOperations<T>(
    domain: string,
    options?: { page?: number; pageSize?: number; status?: string },
  ): Promise<T> {
    const params = new URLSearchParams();
    if (options?.page) params.set('page', String(options.page));
    if (options?.pageSize) params.set('pageSize', String(options.pageSize));
    if (options?.status) params.set('status', options.status);
    const query = params.size ? `?${params.toString()}` : '';
    return firstValueFrom(
      this.http.get<T>(
        `${API_PREFIX}/admin/operations/${encodeURIComponent(domain)}${query}`,
        { withCredentials: true },
      ),
    );
  }

  getCompanyPortfolio(): Promise<CompanyPortfolio> {
    return this.getOperations<CompanyPortfolio>('companies');
  }

  async getCompanyAccountDetail(id: string): Promise<CompanyAccountDetail> {
    const response = await firstValueFrom(
      this.http.get<{ details: CompanyAccountDetail }>(
        `${API_PREFIX}/admin/operations/companies/${encodeURIComponent(id)}`,
        { withCredentials: true },
      ),
    );
    return response.details;
  }

  async updateCompanyCreditHold(id: string, creditHold: boolean): Promise<void> {
    await firstValueFrom(
      this.http.patch(
        `${API_PREFIX}/admin/operations/companies/${encodeURIComponent(id)}/credit-hold`,
        { creditHold },
        { withCredentials: true },
      ),
    );
  }

  async updateCompanyAssetSerial(id: string, serialNumber: string): Promise<void> {
    await firstValueFrom(
      this.http.patch(
        `${API_PREFIX}/admin/operations/companies/assets/${encodeURIComponent(id)}/serial`,
        { serialNumber },
        { withCredentials: true },
      ),
    );
  }

  async markCompanyInvoicePaid(id: string): Promise<void> {
    await firstValueFrom(
      this.http.patch(
        `${API_PREFIX}/admin/operations/invoices/${encodeURIComponent(id)}/paid`,
        {},
        { withCredentials: true },
      ),
    );
  }

  async reviewPartnerApplication(id: string, input: VerificationReviewInput): Promise<void> {
    await firstValueFrom(
      this.http.patch(
        `${API_PREFIX}/admin/operations/verification/${encodeURIComponent(id)}/review`,
        input,
        { withCredentials: true },
      ),
    );
  }

  async updateDisputeStatus(id: string, status: DisputeStatus): Promise<void> {
    await firstValueFrom(
      this.http.patch(
        `${API_PREFIX}/admin/operations/disputes/${encodeURIComponent(id)}/status`,
        { status },
        { withCredentials: true },
      ),
    );
  }

  async resolveDispute(
    id: string,
    verdict: DisputeVerdict,
    note: string,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post(
        `${API_PREFIX}/admin/operations/disputes/${encodeURIComponent(id)}/verdict`,
        { verdict, note },
        { withCredentials: true },
      ),
    );
  }

  async reviewPartnerExpertise(
    id: string,
    decision: ExpertiseReviewDecision,
    reason = '',
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch(
        `${API_PREFIX}/admin/operations/verification/${encodeURIComponent(id)}/expertise-review`,
        { decision, reason },
        { withCredentials: true },
      ),
    );
  }

  getVerificationDocumentContent(id: string, download = false): Promise<Blob> {
    const query = download ? '?download=true' : '';
    return firstValueFrom(
      this.http.get(
        `${API_PREFIX}/admin/operations/verification/documents/${encodeURIComponent(id)}/content${query}`,
        { withCredentials: true, responseType: 'blob' },
      ),
    );
  }

  async createInventoryItem(input: InventoryItemInput): Promise<InventoryItem> {
    const response = await firstValueFrom(
      this.http.post<{ item: InventoryItem }>(
        `${API_PREFIX}/admin/operations/inventory/items`,
        input,
        { withCredentials: true },
      ),
    );
    return response.item;
  }

  async importInventoryItems(inputs: InventoryItemInput[]): Promise<InventoryItem[]> {
    const response = await firstValueFrom(
      this.http.post<{ items: InventoryItem[] }>(
        `${API_PREFIX}/admin/operations/inventory/items/import`,
        { items: inputs },
        { withCredentials: true },
      ),
    );
    return response.items;
  }

  async updateInventoryItem(id: string, input: Partial<InventoryItemInput>): Promise<InventoryItem> {
    const response = await firstValueFrom(
      this.http.patch<{ item: InventoryItem }>(
        `${API_PREFIX}/admin/operations/inventory/items/${encodeURIComponent(id)}`,
        input,
        { withCredentials: true },
      ),
    );
    return response.item;
  }

  async archiveInventoryItem(id: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<{ item: { id: string } }>(
        `${API_PREFIX}/admin/operations/inventory/items/${encodeURIComponent(id)}`,
        { withCredentials: true },
      ),
    );
  }

  async createInventoryMovement(
    input: InventoryMovementInput,
  ): Promise<{ movement: InventoryMovement; item: InventoryItem }> {
    return firstValueFrom(
      this.http.post<{ movement: InventoryMovement; item: InventoryItem }>(
        `${API_PREFIX}/admin/operations/inventory/movements`,
        input,
        { withCredentials: true },
      ),
    );
  }

  async createInventorySupplier(input: {
    name: string;
    gstin?: string;
    city?: string;
    contactPhone?: string;
    contactEmail?: string;
    leadTimeDays?: number;
    creditDays?: number;
  }): Promise<InventorySupplier> {
    const response = await firstValueFrom(
      this.http.post<{ supplier: InventorySupplier }>(
        `${API_PREFIX}/admin/operations/inventory/suppliers`,
        input,
        { withCredentials: true },
      ),
    );
    return response.supplier;
  }

  async createInventoryLocation(input: {
    type: InventoryLocation['type'];
    siteName: string;
    custodianUserId?: string;
  }): Promise<InventoryLocation> {
    const response = await firstValueFrom(
      this.http.post<{ location: InventoryLocation }>(
        `${API_PREFIX}/admin/operations/inventory/locations`,
        input,
        { withCredentials: true },
      ),
    );
    return response.location;
  }

  async assignOperationJob(reference: string, partnerId: string | null): Promise<OperationAssignment> {
    const response = await firstValueFrom(
      this.http.patch<{ assignment: OperationAssignment }>(
        `${API_PREFIX}/admin/operations/jobs/${encodeURIComponent(reference)}/assignment`,
        { partnerId },
        { withCredentials: true },
      ),
    );
    return response.assignment;
  }

  async proposeServiceJobReschedule(
    reference: string,
    input: {
      reason: string;
      days: Array<{ date: string; hours: number; plan: string }>;
      milestones: Array<{ title: string; amount: number; dueDate: string }>;
    },
  ): Promise<{ id: string; revision: number; status: string }> {
    const response = await firstValueFrom(
      this.http.post<{ proposal: { id: string; revision: number; status: string } }>(
        `${API_PREFIX}/admin/operations/jobs/${encodeURIComponent(reference)}/reschedule`,
        input,
        { withCredentials: true },
      ),
    );
    return response.proposal;
  }

  async transitionRepairStage(
    reference: string,
    stage: string,
    remarks: string,
    details?: {
      estimatedCost?: number;
      quoteApproved?: boolean;
      parts?: Array<{ sku: string; name: string; quantity: number }>;
      benchPartnerId?: string;
      benchPartnerName?: string;
    },
  ): Promise<OperationRepairTransition> {
    const response = await firstValueFrom(
      this.http.patch<{ repair: OperationRepairTransition }>(
        `${API_PREFIX}/admin/operations/repairs/${encodeURIComponent(reference)}/stage`,
        { stage, remarks, ...details },
        { withCredentials: true },
      ),
    );
    return response.repair;
  }

  async transitionProjectStatus(
    reference: string,
    status: string,
    note = '',
  ): Promise<{ id: string; request_number: string; status: string }> {
    const response = await firstValueFrom(
      this.http.patch<{ project: { id: string; request_number: string; status: string } }>(
        `${API_PREFIX}/admin/operations/projects/${encodeURIComponent(reference)}/status`,
        { status, note },
        { withCredentials: true },
      ),
    );
    return response.project;
  }

  async createProjectMilestone(
    reference: string,
    milestone: ProjectMilestoneInput,
  ): Promise<void> {
    await firstValueFrom(
      this.http.post<{ milestone: unknown }>(
        `${API_PREFIX}/admin/operations/projects/${encodeURIComponent(reference)}/milestones`,
        milestone,
        { withCredentials: true },
      ),
    );
  }

  async updateProjectMilestone(
    reference: string,
    milestoneId: string,
    changes: ProjectMilestoneInput,
  ): Promise<void> {
    await firstValueFrom(
      this.http.patch<{ milestone: unknown }>(
        `${API_PREFIX}/admin/operations/projects/${encodeURIComponent(reference)}/milestones/${encodeURIComponent(milestoneId)}`,
        changes,
        { withCredentials: true },
      ),
    );
  }

  async getServiceFinancialPolicy(): Promise<ServiceFinancialPolicy> {
    const response = await firstValueFrom(
      this.http.get<{ policy: ServiceFinancialPolicy }>(
        `${API_PREFIX}/admin/operations/finance/milestone-policy`,
        { withCredentials: true },
      ),
    );
    return response.policy;
  }

  async updateServiceFinancialPolicy(input: {
    platformFeeBps: number;
    partnerTaxBps: number;
    customerTaxBps: number;
  }): Promise<ServiceFinancialPolicy> {
    const response = await firstValueFrom(
      this.http.patch<{ policy: ServiceFinancialPolicy }>(
        `${API_PREFIX}/admin/operations/finance/milestone-policy`,
        input,
        { withCredentials: true },
      ),
    );
    return response.policy;
  }

  async getMilestonePaymentVerificationQueue(): Promise<MilestonePaymentVerification[]> {
    const response = await firstValueFrom(
      this.http.get<{ payments: MilestonePaymentVerification[] }>(
        `${API_PREFIX}/admin/operations/milestones/payment-verification`,
        { withCredentials: true },
      ),
    );
    return response.payments;
  }

  async verifyMilestonePayment(milestoneId: string): Promise<{ milestoneId: string; earningId: string; amount: number; alreadyVerified: boolean }> {
    const response = await firstValueFrom(
      this.http.post<{ verification: { milestoneId: string; earningId: string; amount: number; alreadyVerified: boolean } }>(
        `${API_PREFIX}/admin/operations/milestones/${encodeURIComponent(milestoneId)}/verify-payment`,
        {},
        { withCredentials: true },
      ),
    );
    return response.verification;
  }

  async initiatePartnerPayout(earningId: string): Promise<{ transferId: string; earningId: string; status: string; amount: number }> {
    const response = await firstValueFrom(
      this.http.post<{ transfer: { transferId: string; earningId: string; status: string; amount: number } }>(
        `${API_PREFIX}/admin/operations/payouts/${encodeURIComponent(earningId)}/transfer`,
        { confirm: true },
        { withCredentials: true },
      ),
    );
    return response.transfer;
  }

  async getUsers(): Promise<AdminUser[]> {
    const response = await firstValueFrom(
      this.http.get<{ users: AdminUser[] }>(`${API_PREFIX}/admin/users`, { withCredentials: true }),
    );
    return response.users;
  }

  async createImpersonationLaunch(userId: string): Promise<{ launchToken: string }> {
    return firstValueFrom(
      this.http.post<{ launchToken: string }>(
        `${API_PREFIX}/admin/users/${encodeURIComponent(userId)}/impersonation`,
        {},
        { withCredentials: true },
      ),
    );
  }

  async getRegistrations(): Promise<PlatformRegistration[]> {
    if (this.registrationsCache && Date.now() - this.registrationsCache.at < 30000) {
      return this.registrationsCache.value;
    }
    const response = await firstValueFrom(
      this.http.get<{ registrations: PlatformRegistration[] }>(
        `${API_PREFIX}/admin/registrations`,
        { withCredentials: true },
      ),
    );
    this.registrationsCache = { at: Date.now(), value: response.registrations };
    return response.registrations;
  }

  async getRegistrationsPage(options: {
    page: number;
    pageSize: number;
    q?: string;
    app?: 'all' | 'energy-hub' | 'service-admin';
    role?: 'all' | 'service' | 'repairing' | 'panelmaker' | 'supplier';
  }): Promise<{
    registrations: PlatformRegistration[];
    total: number;
    page: number;
    pageSize: number;
    pageCount: number;
    energyHubCount?: number;
    serviceAdminCount?: number;
  }> {
    const params = new URLSearchParams({
      page: String(options.page),
      pageSize: String(options.pageSize),
      app: options.app || 'all',
      role: options.role || 'all',
    });
    if (options.q) params.set('q', options.q);
    const response = await firstValueFrom(
      this.http.get<{
        registrations: PlatformRegistration[];
        total: number;
        page: number;
        pageSize: number;
        pageCount: number;
      }>(`${API_PREFIX}/admin/registrations?${params.toString()}`, { withCredentials: true }),
    );
    return response;
  }

  async getRegistrationDetails(id: string): Promise<PlatformRegistrationDetails> {
    const response = await firstValueFrom(
      this.http.get<{ details: PlatformRegistrationDetails }>(
        `${API_PREFIX}/admin/registrations/${encodeURIComponent(id)}`,
        { withCredentials: true },
      ),
    );
    return response.details;
  }

  async reviewRegistration(
    id: string,
    decision: 'approved' | 'rejected' | 'needs_information' | 'suspended',
    reason = '',
  ): Promise<PlatformRegistrationDetails> {
    const response = await firstValueFrom(
      this.http.post<{ details: PlatformRegistrationDetails }>(
        `${API_PREFIX}/admin/registrations/${encodeURIComponent(id)}/review`,
        { decision, reason },
        { withCredentials: true },
      ),
    );
    return response.details;
  }

  async openTrackingProfile(id: string): Promise<PlatformRegistrationDetails> {
    const response = await firstValueFrom(
      this.http.post<{ details: PlatformRegistrationDetails }>(
        `${API_PREFIX}/admin/registrations/${encodeURIComponent(id)}/tracking-access`,
        {},
        { withCredentials: true },
      ),
    );
    return response.details;
  }

  async createUser(input: {
    name: string;
    email: string;
    password: string;
    role: Role;
  }): Promise<AdminUser> {
    const response = await firstValueFrom(
      this.http.post<{ user: AdminUser }>(`${API_PREFIX}/admin/users`, input, { withCredentials: true }),
    );
    return response.user;
  }

  async updateUser(
    id: string,
    changes: { role: Role; disabled: boolean },
  ): Promise<AdminUser> {
    const response = await firstValueFrom(
      this.http.patch<{ user: AdminUser }>(
        `${API_PREFIX}/admin/users/${encodeURIComponent(id)}`,
        changes,
        { withCredentials: true },
      ),
    );
    return response.user;
  }

  async deleteUser(id: string): Promise<void> {
    await firstValueFrom(
      this.http.delete<void>(
        `${API_PREFIX}/admin/users/${encodeURIComponent(id)}`,
        { withCredentials: true },
      ),
    );
  }

  async getUserPermissions(id: string): Promise<RolePermissions | null> {
    const response = await firstValueFrom(
      this.http.get<{ permissions: RolePermissions | null }>(
        `${API_PREFIX}/admin/users/${encodeURIComponent(id)}/permissions`,
        { withCredentials: true },
      ),
    );
    return response.permissions;
  }

  async updateUserPermissions(
    id: string,
    permissions: RolePermissions | null,
  ): Promise<RolePermissions | null> {
    const response = await firstValueFrom(
      this.http.put<{ permissions: RolePermissions | null }>(
        `${API_PREFIX}/admin/users/${encodeURIComponent(id)}/permissions`,
        { permissions },
        { withCredentials: true },
      ),
    );
    return response.permissions;
  }

  async getAccessRoles(): Promise<AccessRolesResponse> {
    return firstValueFrom(
      this.http.get<AccessRolesResponse>(`${API_PREFIX}/access/roles`, { withCredentials: true }),
    );
  }

  async updateRolePermissions(role: Role, permissions: RolePermissions): Promise<PermissionMatrix> {
    const response = await firstValueFrom(
      this.http.put<{ permissions: PermissionMatrix }>(
        `${API_PREFIX}/access/roles/${role}`,
        { permissions },
        { withCredentials: true },
      ),
    );
    return response.permissions;
  }

  async getAuditEvents(): Promise<AuditEntry[]> {
    const response = await firstValueFrom(
      this.http.get<{ events: AuditEntry[] }>(`${API_PREFIX}/admin/audit`, { withCredentials: true }),
    );
    return response.events;
  }

  async getCustomerAppConfig(): Promise<Array<{ moduleKey: string; enabled: boolean; maintenanceMode: boolean; config: Record<string, unknown>; updatedAt: string | null }>> {
    const response = await firstValueFrom(
      this.http.get<{ modules: Array<{ moduleKey: string; enabled: boolean; maintenanceMode: boolean; config: Record<string, unknown>; updatedAt: string | null }> }>(
        `${API_PREFIX}/admin/customer-app/config`,
        { withCredentials: true },
      ),
    );
    return response.modules;
  }

  async updateCustomerAppModule(moduleKey: string, enabled: boolean, reason: string): Promise<Record<string, unknown>> {
    return firstValueFrom(
      this.http.put<Record<string, unknown>>(
        `${API_PREFIX}/admin/customer-app/modules/${encodeURIComponent(moduleKey)}`,
        { enabled, reason },
        { withCredentials: true },
      ),
    );
  }

  errorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      const message = error.error && typeof error.error === 'object'
        ? (error.error as { message?: unknown }).message
        : undefined;
      if (typeof message === 'string') return message;
    }
    return fallback;
  }
}
