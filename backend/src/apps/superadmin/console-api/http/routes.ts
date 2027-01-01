import express, { Router, type Response } from 'express5';
import { createRequire } from 'node:module';
import {
  isRole,
  PAGES,
  ROLES,
  validateRolePermissions,
  type PermissionMatrix,
  type Role,
} from '../domain/permissions.js';
import type {
  AuditEvent,
  CompanyProfile,
  PlatformRegistration,
  PlatformRegistrationDetails,
  StoredUser,
} from '../domain/models.js';
import { InvalidProfileImageError, JsonStore, StoreConflictError } from '../infrastructure/json-store.js';
import { AccessControlService, InputError, NotFoundError } from '../services/access-control.js';
import { buildJobsPdfReportHtml } from '../services/jobs-pdf-report.js';
import { AuthenticationService, PasswordChangeError } from '../services/authentication.js';
import { InvalidSessionError, SessionManager } from '../services/sessions.js';
import {
  readSessionCredential,
  requireAuth,
  requirePermission,
  requireSuperadmin,
} from './middleware.js';

interface ApiDependencies {
  store: JsonStore;
  access: AccessControlService;
  authentication: AuthenticationService;
  sessions: SessionManager;
  secureCookies: boolean;
  customerAppConfig?: {
    getCustomerAppConfig(): Promise<Array<Record<string, unknown>>>;
    updateCustomerAppModule(moduleKey: string, enabled: boolean, reason: string): Promise<Record<string, unknown>>;
  };
  platformDirectory?: {
    listRegistrations(options?: {
      page?: number | string;
      pageSize?: number | string;
      q?: string;
      app?: string;
      role?: string;
    }): Promise<PlatformRegistration[] | {
      registrations: PlatformRegistration[];
      total: number;
      page: number;
      pageSize: number;
      pageCount: number;
      energyHubCount?: number;
      serviceAdminCount?: number;
    }>;
    getRegistrationDetails(id: string): Promise<PlatformRegistrationDetails | null>;
    reviewRegistration?(id: string, decision: string, reason?: string): Promise<PlatformRegistrationDetails | null>;
  };
  operationsDirectory?: {
    getData(domain: string, options?: {
      role?: string;
      page?: number;
      pageSize?: number;
      status?: string;
    }): Promise<unknown>;
    getCompanyAccountDetail?(id: string): Promise<Record<string, unknown>>;
    updateCompanyCreditHold?(
      id: string,
      creditHold: boolean,
    ): Promise<{ id: string; name: string; creditHold: boolean }>;
    updateCompanyAssetSerial?(
      id: string,
      serialNumber: string,
    ): Promise<{ id: string; serialNumber: string }>;
    markCompanyInvoicePaid?(id: string): Promise<{ id: string; status: string }>;
    getVerificationDashboard?(options: { role: string }): Promise<unknown>;
    reviewPartnerApplication?(
      id: string,
      input: Record<string, unknown>,
      actor: StoredUser,
    ): Promise<{ id: string; status: string; reverificationRequired: boolean }>;
    reviewPartnerExpertise?(
      id: string,
      input: { decision: 'approved' | 'rejected'; reason: string },
      actor: StoredUser,
    ): Promise<{ id: string; specializationStatus: string }>;
    getVerificationDocumentContent?(id: string): Promise<{
      content: Buffer;
      mimeType: string;
      fileName: string;
    }>;
    createDisputeCase?(input: Record<string, unknown>, actor: StoredUser): Promise<Record<string, unknown>>;
    updateDisputeStatus?(
      reference: string,
      status: string,
      actor: StoredUser,
    ): Promise<Record<string, unknown>>;
    resolveDisputeCase?(
      reference: string,
      input: Record<string, unknown>,
      actor: StoredUser,
    ): Promise<Record<string, unknown>>;
    initiatePartnerPayout?(
      earningId: string,
      actor: StoredUser,
    ): Promise<Record<string, unknown>>;
    getFinancialPolicy?(): Promise<Record<string, unknown>>;
    updateFinancialPolicy?(
      input: Record<string, unknown>,
      actor: StoredUser,
    ): Promise<Record<string, unknown>>;
    listMilestonePaymentVerificationQueue?(): Promise<Record<string, unknown>[]>;
    verifyMilestonePayment?(
      milestoneId: string,
      actor: StoredUser,
    ): Promise<Record<string, unknown>>;
    proposeServiceJobReschedule?(
      reference: string,
      input: Record<string, unknown>,
      actor: StoredUser,
    ): Promise<Record<string, unknown>>;
    processRazorpayWebhook?(input: {
      rawBody: Buffer;
      signature: string | undefined;
      eventId: string | undefined;
    }): Promise<Record<string, unknown>>;
    getInventory?(options: { includeCosts?: boolean }): Promise<unknown>;
    createInventoryItem?(input: Record<string, unknown>, actor: StoredUser): Promise<Record<string, unknown>>;
    importInventoryItems?(
      input: Record<string, unknown>[],
      actor: StoredUser,
    ): Promise<Record<string, unknown>[]>;
    updateInventoryItem?(id: string, input: Record<string, unknown>): Promise<Record<string, unknown>>;
    deleteInventoryItem?(id: string): Promise<{ id: string }>;
    createInventorySupplier?(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    createInventoryLocation?(input: Record<string, unknown>): Promise<Record<string, unknown>>;
    recordInventoryMovement?(
      input: Record<string, unknown>,
      actor: StoredUser,
    ): Promise<{ movement: Record<string, unknown>; item: Record<string, unknown> }>;
    assignJob?(reference: string, partnerId: string | null, actor: StoredUser): Promise<{
      changed: boolean;
      jobId: string;
      reference: string;
      partnerId: string | null;
      partnerName?: string;
      assignedAt?: string;
    }>;
    transitionRepairStage?(
      reference: string,
      stage: string,
      remarks: string,
      details: Record<string, unknown>,
      actor: StoredUser,
    ): Promise<{
      id: string;
      ticketNumber: string;
      status: string;
      stage: string;
      fromStatus: string;
      updatedAt: string;
    }>;
    updateRepairWorkshop?(
      reference: string,
      changes: {
        benchPartnerId?: string | null;
        partRequest?: { sku: string; quantity: number };
      },
      actor: StoredUser,
    ): Promise<{
      id: string;
      ticketNumber: string;
      status: string;
      stage: string;
      fromStatus: string;
      updatedAt: string;
    }>;
    assignRepairPartnerToMany?(
      references: string[],
      partnerId: string,
      actor: StoredUser,
    ): Promise<{
      partnerId: string;
      partnerName: string;
      repairs: Array<{
        id: string;
        ticketNumber: string;
        status: string;
        stage: string;
        fromStatus: string;
        updatedAt: string;
      }>;
    }>;
    transitionProjectStatus?(
      reference: string,
      status: string,
      note: string,
      actor: StoredUser,
    ): Promise<{ id: string; request_number: string; status: string; updated_at: string }>;
    createProjectMilestone?(
      reference: string,
      input: Record<string, unknown>,
      actor: StoredUser,
    ): Promise<Record<string, unknown>>;
    updateProjectMilestone?(
      reference: string,
      milestoneId: string,
      input: Record<string, unknown>,
    ): Promise<Record<string, unknown>>;
  };
}

const OPERATION_PAGES: Record<string, string> = {
  jobs: 'jobs',
  livemonitor: 'livemonitor',
  verification: 'verification',
  disputes: 'disputes',
  companies: 'companies',
  amc: 'amc',
  finance: 'finance',
  invoices: 'invoices',
  inventory: 'inventory',
  repair: 'repair',
  projects: 'projects',
  analytics: 'analytics',
  'partner-app': 'partner-app',
};

const IMPERSONATION_AUDIT_REASON = 'Superadmin initiated user-panel access';

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function sendInventoryWorkflowError(response: Response, error: unknown, fallback: string): void {
  const statusCode = error && typeof error === 'object' && 'statusCode' in error
    ? error.statusCode
    : undefined;
  const code = error && typeof error === 'object' && 'code' in error
    ? error.code
    : undefined;
  if (typeof statusCode === 'number' && [400, 404, 409].includes(statusCode)) {
    response.status(statusCode).json({
      message: error instanceof Error ? error.message : fallback,
    });
    return;
  }

  function sendDisputeWorkflowError(response: Response, error: unknown, fallback: string): void {
    const statusCode = error && typeof error === 'object' && 'statusCode' in error
      ? error.statusCode
      : undefined;
    if (typeof statusCode === 'number' && [400, 403, 404, 409].includes(statusCode)) {
      response.status(statusCode).json({
        message: error instanceof Error ? error.message : fallback,
      });
      return;
    }
    throw error;
  }
  if (code === '23505') {
    response.status(409).json({ message: 'A record with the same unique value already exists.' });
    return;
  }
  if (code === '23503') {
    response.status(400).json({ message: 'The selected supplier, location, or inventory item does not exist.' });
    return;
  }
  throw error;
}

function sendPartnerVerificationError(response: Response, error: unknown, fallback: string): void {
  const statusCode = error && typeof error === 'object' && 'statusCode' in error
    ? error.statusCode
    : undefined;
  if (typeof statusCode === 'number' && [400, 404, 409, 413, 501].includes(statusCode)) {
    response.status(statusCode).json({
      message: error instanceof Error ? error.message : fallback,
    });
    return;
  }
  throw error;
}

function sendPayoutWorkflowError(response: Response, error: unknown, fallback: string): void {
  const statusCode = error && typeof error === 'object' && 'statusCode' in error
    ? error.statusCode
    : undefined;
  if (typeof statusCode === 'number' && [400, 401, 404, 409, 502, 503].includes(statusCode)) {
    response.status(statusCode).json({
      message: error instanceof Error ? error.message : fallback,
    });
    return;
  }
  throw error;
}

function publicUser(user: StoredUser) {
  if (!user.userCode) throw new Error('The user reference code is unavailable.');
  return {
    id: user.id,
    userCode: user.userCode,
    name: user.name,
    email: user.email,
    role: user.role,
    disabled: user.disabled,
    customAccess: !!user.permissions,
    createdAt: user.createdAt,
  };
}

function parseUserInput(body: unknown): { name: string; email: string; password: string; role: Role } | null {
  if (!isRecord(body) || typeof body.name !== 'string' || typeof body.email !== 'string' ||
      typeof body.password !== 'string' || !isRole(body.role)) return null;
  return { name: body.name, email: body.email, password: body.password, role: body.role };
}

function parseUserUpdate(body: unknown): { role: Role; disabled: boolean } | null {
  if (!isRecord(body) || !isRole(body.role) || typeof body.disabled !== 'boolean') return null;
  return { role: body.role, disabled: body.disabled };
}

function parseProfileInput(
  body: unknown,
): { name: string; phone: string | null; completeSetup?: boolean } | null {
  if (!isRecord(body) || typeof body.name !== 'string' ||
      Object.keys(body).some((key) => !['name', 'phone', 'completeSetup'].includes(key)) ||
      ('completeSetup' in body && typeof body.completeSetup !== 'boolean')) return null;
  const phone = body.phone;
  if (phone !== null && typeof phone !== 'string') return null;
  return {
    name: body.name,
    phone,
    ...(body.completeSetup === true ? { completeSetup: true } : {}),
  };
}

function parseCompanyProfileInput(body: unknown): CompanyProfile | null {
  if (!isRecord(body) ||
      typeof body.companyName !== 'string' ||
      typeof body.phone !== 'string' ||
      typeof body.email !== 'string' ||
      typeof body.gstin !== 'string' ||
      Object.keys(body).some((key) =>
        !['companyName', 'phone', 'email', 'gstin'].includes(key))) return null;

  const companyProfile: CompanyProfile = {
    companyName: body.companyName.trim(),
    phone: body.phone.trim(),
    email: body.email.trim().toLowerCase(),
    gstin: body.gstin.trim().toUpperCase(),
  };
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const gstinPattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
  const phonePattern = /^[+()\d.\-\s]+$/;
  if (companyProfile.companyName.length > 150 ||
      companyProfile.phone.length > 32 ||
      (companyProfile.phone.length > 0 &&
        (companyProfile.phone.length < 6 || !phonePattern.test(companyProfile.phone))) ||
      companyProfile.email.length > 254 ||
      (companyProfile.email.length > 0 && !emailPattern.test(companyProfile.email)) ||
      (companyProfile.gstin.length > 0 && !gstinPattern.test(companyProfile.gstin))) return null;
  return companyProfile;
}

function parsePasswordInput(body: unknown): { currentPassword: string; newPassword: string } | null {
  if (!isRecord(body) ||
      typeof body.currentPassword !== 'string' ||
      typeof body.newPassword !== 'string' ||
      Object.keys(body).some((key) => key !== 'currentPassword' && key !== 'newPassword')) return null;
  return { currentPassword: body.currentPassword, newPassword: body.newPassword };
}

function sendServiceError(response: Response, error: unknown): void {
  if (error instanceof InputError) {
    response.status(400).json({ message: error.message });
  } else if (error instanceof NotFoundError) {
    response.status(404).json({ message: error.message });
  } else if (error instanceof StoreConflictError) {
    response.status(409).json({ message: error.message });
  } else {
    throw error;
  }
}

export function createApiRouter(dependencies: ApiDependencies): Router {
  const require = createRequire(import.meta.url);
  const supportChat = require('../support-chat.cjs') as {
    list(req: any, res: any): Promise<void>;
    open(req: any, res: any): Promise<void>;
    messages(req: any, res: any): Promise<void>;
    send(req: any, res: any): Promise<void>;
  };
  const {
    store,
    access,
    authentication,
    sessions,
    secureCookies,
    platformDirectory,
    operationsDirectory,
    customerAppConfig,
  } = dependencies;
  const router = Router();
  const authenticate = requireAuth(store, sessions, access);
  router.get('/support-chats', authenticate, requireSuperadmin, supportChat.list);
  router.post('/support-chats/open', authenticate, requireSuperadmin, supportChat.open);
  router.get('/support-chats/:chatId', authenticate, requireSuperadmin, supportChat.messages);
  router.post('/support-chats/:chatId/messages', authenticate, requireSuperadmin, supportChat.send);

  router.post(
    '/webhooks/razorpayx',
    async (request, response): Promise<void> => {
      if (!operationsDirectory?.processRazorpayWebhook) {
        response.status(503).json({ message: 'RazorpayX webhook processing is unavailable.' });
        return;
      }
      if (!Buffer.isBuffer(request.body)) {
        response.status(400).json({ message: 'The raw RazorpayX webhook body is required.' });
        return;
      }
      try {
        response.json(await operationsDirectory.processRazorpayWebhook({
          rawBody: request.body,
          signature: request.header('x-razorpay-signature'),
          eventId: request.header('x-razorpay-event-id'),
        }));
      } catch (error) {
        sendPayoutWorkflowError(response, error, 'RazorpayX webhook processing failed.');
      }
    },
  );

  router.get(
    '/admin/operations/:domain',
    authenticate,
    async (request, response): Promise<void> => {
      const domain = request.params['domain'];
      const page = typeof domain === 'string' ? OPERATION_PAGES[domain] : undefined;
      if (!page) {
        response.status(404).json({ message: 'The operations data source was not found.' });
        return;
      }
      if (!(await access.can(request.authUser!, page, 'view'))) {
        response.status(403).json({ message: 'You do not have permission to view this operations data.' });
        return;
      }
      if (!operationsDirectory) {
        response.status(503).json({ message: 'The operations database is unavailable.' });
        return;
      }
      const query = request.query as Record<string, unknown>;
      const readPositiveInteger = (value: unknown, fallback: number, max: number) => {
        const parsed = typeof value === 'string' ? Number(value) : NaN;
        return Number.isSafeInteger(parsed) && parsed > 0 ? Math.min(max, parsed) : fallback;
      };
      const data = domain === 'inventory' && operationsDirectory.getInventory
        ? await operationsDirectory.getInventory({ includeCosts: request.authUser!.role !== 'viewer' })
        : domain === 'verification' && operationsDirectory.getVerificationDashboard
          ? await operationsDirectory.getVerificationDashboard({ role: request.authUser!.role })
          : await operationsDirectory.getData(domain, {
            role: request.authUser!.role,
            ...(domain === 'jobs' || domain === 'livemonitor' ? {
              page: readPositiveInteger(query.page, 1, Number.MAX_SAFE_INTEGER),
              pageSize: readPositiveInteger(query.pageSize, 50, 100),
              status: typeof query.status === 'string' ? query.status : '',
            } : {}),
          });
      if (!data) {
        response.status(404).json({ message: 'The operations data source was not found.' });
        return;
      }
      response.json(data);
    },
  );

  router.post(
    '/admin/operations/payouts/:earningId/transfer',
    authenticate,
    requireSuperadmin,
    requirePermission(access, 'finance', 'edit'),
    async (request, response): Promise<void> => {
      const earningId = request.params['earningId'];
      const body = request.body;
      if (typeof earningId !== 'string' || !/^[1-9]\d{0,9}$/.test(earningId) ||
          Number(earningId) > 2_147_483_647 ||
          !isRecord(body) || body.confirm !== true ||
          Object.keys(body).some((key) => key !== 'confirm')) {
        response.status(400).json({ message: 'A valid earning ID and explicit transfer confirmation are required.' });
        return;
      }
      if (!operationsDirectory?.initiatePartnerPayout) {
        response.status(503).json({ message: 'RazorpayX payouts are unavailable.' });
        return;
      }
      try {
        response.status(202).json({
          transfer: await operationsDirectory.initiatePartnerPayout(earningId, request.authUser!),
        });
      } catch (error) {
        sendPayoutWorkflowError(response, error, 'The payout could not be initiated.');
      }
    },
  );

  router.get(
    '/admin/operations/finance/milestone-policy',
    authenticate,
    requirePermission(access, 'finance', 'view'),
    async (_request, response): Promise<void> => {
      if (!operationsDirectory?.getFinancialPolicy) {
        response.status(503).json({ message: 'Financial policy settings are unavailable.' });
        return;
      }
      response.json({ policy: await operationsDirectory.getFinancialPolicy() });
    },
  );

  router.patch(
    '/admin/operations/finance/milestone-policy',
    authenticate,
    requirePermission(access, 'finance', 'edit'),
    async (request, response): Promise<void> => {
      const body = request.body;
      if (!isRecord(body) || Object.keys(body).some((key) =>
        !['platformFeeBps', 'partnerTaxBps', 'customerTaxBps'].includes(key)) ||
          !['platformFeeBps', 'partnerTaxBps', 'customerTaxBps'].every((key) =>
            Number.isInteger(body[key]))) {
        response.status(400).json({ message: 'Enter explicit whole-percentage rates for platform fee, partner tax, and customer tax.' });
        return;
      }
      if (!operationsDirectory?.updateFinancialPolicy) {
        response.status(503).json({ message: 'Financial policy settings are unavailable.' });
        return;
      }
      try {
        const policy = await operationsDirectory.updateFinancialPolicy(body, request.authUser!);
        await store.recordAudit(request.authUser!, 'finance.milestone_policy_updated',
          'service_financial_policy', '1', {
            platformFeeBps: Number(body.platformFeeBps),
            partnerTaxBps: Number(body.partnerTaxBps),
            customerTaxBps: Number(body.customerTaxBps),
          });
        response.json({ policy });
      } catch (error) {
        sendPayoutWorkflowError(response, error, 'Financial policy could not be saved.');
      }
    },
  );

  router.get(
    '/admin/operations/milestones/payment-verification',
    authenticate,
    requirePermission(access, 'finance', 'view'),
    async (_request, response): Promise<void> => {
      if (!operationsDirectory?.listMilestonePaymentVerificationQueue) {
        response.status(503).json({ message: 'Milestone payment verification is unavailable.' });
        return;
      }
      response.json({ payments: await operationsDirectory.listMilestonePaymentVerificationQueue() });
    },
  );

  router.post(
    '/admin/operations/milestones/:milestoneId/verify-payment',
    authenticate,
    requireSuperadmin,
    requirePermission(access, 'finance', 'edit'),
    async (request, response): Promise<void> => {
      const milestoneId = request.params['milestoneId'];
      if (typeof milestoneId !== 'string' || !/^[1-9]\d{0,9}$/.test(milestoneId) ||
          !isRecord(request.body) || Object.keys(request.body).length !== 0) {
        response.status(400).json({ message: 'Provide a valid milestone ID and an empty confirmation body.' });
        return;
      }
      if (!operationsDirectory?.verifyMilestonePayment) {
        response.status(503).json({ message: 'Milestone payment verification is unavailable.' });
        return;
      }
      try {
        const verification = await operationsDirectory.verifyMilestonePayment(milestoneId, request.authUser!);
        await store.recordAudit(request.authUser!, 'finance.milestone_payment_verified',
          'service_milestone', milestoneId, verification);
        response.json({ verification });
      } catch (error) {
        sendPayoutWorkflowError(response, error, 'Milestone payment could not be verified.');
      }
    },
  );

  router.get(
    '/admin/operations/companies/:accountId',
    authenticate,
    requirePermission(access, 'companies', 'view'),
    async (request, response): Promise<void> => {
      const accountId = request.params['accountId'];
      if (typeof accountId !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId)) {
        response.status(400).json({ message: 'A valid company account ID is required.' });
        return;
      }
      if (!operationsDirectory?.getCompanyAccountDetail) {
        response.status(503).json({ message: 'Company account details are unavailable.' });
        return;
      }
      try {
        response.json({ details: await operationsDirectory.getCompanyAccountDetail(accountId) });
      } catch (error) {
        const statusCode = error && typeof error === 'object' && 'statusCode' in error
          ? error.statusCode
          : undefined;
        if (statusCode === 404) {
          response.status(404).json({
            message: error instanceof Error ? error.message : 'Company account was not found.',
          });
          return;
        }
        throw error;
      }
    },
  );

  router.patch(
    '/admin/operations/companies/:accountId/credit-hold',
    authenticate,
    requirePermission(access, 'companies', 'edit'),
    async (request, response): Promise<void> => {
      const accountId = request.params['accountId'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof accountId !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(accountId) ||
          !body || Object.keys(body).some((key) => key !== 'creditHold') ||
          typeof body.creditHold !== 'boolean') {
        response.status(400).json({ message: 'Provide a valid company account ID and credit-hold state.' });
        return;
      }
      if (!operationsDirectory?.updateCompanyCreditHold) {
        response.status(503).json({ message: 'Company credit management is unavailable.' });
        return;
      }
      try {
        const account = await operationsDirectory.updateCompanyCreditHold(accountId, body.creditHold);
        await store.recordAudit(
          request.authUser!,
          'company.credit_hold_changed',
          'company_account',
          account.id,
          { name: account.name, creditHold: account.creditHold },
        );
        response.json({ account });
      } catch (error) {
        const statusCode = error && typeof error === 'object' && 'statusCode' in error
          ? error.statusCode
          : undefined;
        if (statusCode === 404) {
          response.status(404).json({
            message: error instanceof Error ? error.message : 'Company account was not found.',
          });
          return;
        }
        throw error;
      }
    },
  );

  router.patch(
    '/admin/operations/companies/assets/:assetId/serial',
    authenticate,
    requirePermission(access, 'companies', 'edit'),
    async (request, response): Promise<void> => {
      const assetId = request.params['assetId'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof assetId !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(assetId) ||
          !body || Object.keys(body).some((key) => key !== 'serialNumber') ||
          typeof body.serialNumber !== 'string' ||
          body.serialNumber.trim().length === 0 || body.serialNumber.trim().length > 120) {
        response.status(400).json({ message: 'Provide a valid asset ID and serial number.' });
        return;
      }
      if (!operationsDirectory?.updateCompanyAssetSerial) {
        response.status(503).json({ message: 'Company asset updates are unavailable.' });
        return;
      }
      try {
        const asset = await operationsDirectory.updateCompanyAssetSerial(
          assetId,
          body.serialNumber.trim(),
        );
        await store.recordAudit(
          request.authUser!,
          'company.asset_serial_changed',
          'device',
          asset.id,
          { serialNumber: asset.serialNumber },
        );
        response.json({ asset });
      } catch (error) {
        const statusCode = error && typeof error === 'object' && 'statusCode' in error
          ? error.statusCode
          : undefined;
        const code = error && typeof error === 'object' && 'code' in error
          ? error.code
          : undefined;
        if (statusCode === 404 || code === '23505') {
          response.status(code === '23505' ? 409 : 404).json({
            message: code === '23505'
              ? 'That serial number is already assigned to another asset in this company.'
              : error instanceof Error ? error.message : 'Company asset was not found.',
          });
          return;
        }
        throw error;
      }
    },
  );

  router.patch(
    '/admin/operations/invoices/:invoiceId/paid',
    authenticate,
    requirePermission(access, 'invoices', 'edit'),
    async (request, response): Promise<void> => {
      const invoiceId = request.params['invoiceId'];
      if (typeof invoiceId !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(invoiceId)) {
        response.status(400).json({ message: 'A valid invoice ID is required.' });
        return;
      }
      if (!operationsDirectory?.markCompanyInvoicePaid) {
        response.status(503).json({ message: 'Customer invoice payment updates are unavailable.' });
        return;
      }
      try {
        const invoice = await operationsDirectory.markCompanyInvoicePaid(invoiceId);
        await store.recordAudit(
          request.authUser!,
          'invoice.marked_paid',
          'company_invoice',
          invoice.id,
          { status: invoice.status },
        );
        response.json({ invoice });
      } catch (error) {
        const statusCode = error && typeof error === 'object' && 'statusCode' in error
          ? error.statusCode
          : undefined;
        if (typeof statusCode === 'number' && [404, 409].includes(statusCode)) {
          response.status(statusCode).json({
            message: error instanceof Error ? error.message : 'Invoice payment could not be updated.',
          });
          return;
        }
        throw error;
      }
    },
  );

  router.post(
    '/admin/operations/disputes',
    authenticate,
    requirePermission(access, 'disputes', 'create'),
    async (request, response): Promise<void> => {
      const body = request.body as Record<string, unknown> | undefined;
      if (!isRecord(body) || !operationsDirectory?.createDisputeCase) {
        response.status(isRecord(body) ? 503 : 400).json({
          message: isRecord(body) ? 'Dispute case creation is unavailable.' : 'Provide valid dispute details.',
        });
        return;
      }
      try {
        const dispute = await operationsDirectory.createDisputeCase(body, request.authUser!);
        await store.recordAudit(request.authUser!, 'dispute.created', 'dispute_case', String(dispute.id), {
          job: dispute.job,
          status: dispute.status,
        });
        response.status(201).json({ dispute });
      } catch (error) {
        sendDisputeWorkflowError(response, error, 'The dispute case could not be created.');
      }
    },
  );

  router.patch(
    '/admin/operations/disputes/:caseId/status',
    authenticate,
    requirePermission(access, 'disputes', 'edit'),
    async (request, response): Promise<void> => {
      const caseId = request.params['caseId'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof caseId !== 'string' || !isRecord(body) ||
          Object.keys(body).some((key) => key !== 'status') ||
          typeof body.status !== 'string') {
        response.status(400).json({ message: 'Provide a dispute case and valid status.' });
        return;
      }
      if (!operationsDirectory?.updateDisputeStatus) {
        response.status(503).json({ message: 'Dispute case updates are unavailable.' });
        return;
      }
      try {
        const dispute = await operationsDirectory.updateDisputeStatus(caseId, body.status, request.authUser!);
        await store.recordAudit(request.authUser!, 'dispute.status_changed', 'dispute_case',
          typeof dispute.id === 'string' ? dispute.id : caseId, {
          status: dispute.status,
        });
        response.json({ dispute });
      } catch (error) {
        sendDisputeWorkflowError(response, error, 'The dispute status could not be updated.');
      }
    },
  );

  router.post(
    '/admin/operations/disputes/:caseId/verdict',
    authenticate,
    requirePermission(access, 'disputes', 'edit'),
    async (request, response): Promise<void> => {
      const caseId = request.params['caseId'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof caseId !== 'string' || !isRecord(body) ||
          Object.keys(body).some((key) => !['verdict', 'note'].includes(key))) {
        response.status(400).json({ message: 'Provide a dispute case, verdict, and decision note.' });
        return;
      }
      if (!operationsDirectory?.resolveDisputeCase) {
        response.status(503).json({ message: 'Dispute verdicts are unavailable.' });
        return;
      }
      try {
        const dispute = await operationsDirectory.resolveDisputeCase(caseId, body, request.authUser!);
        await store.recordAudit(request.authUser!, 'dispute.verdict_recorded', 'dispute_case',
          typeof dispute.id === 'string' ? dispute.id : caseId, {
          verdict: dispute.verdict,
          escrowStatus: dispute.escrowStatus,
          instructionOnly: dispute.instructionOnly,
          trustScore: dispute.trustScore,
          suspensionUntil: dispute.suspensionUntil,
        });
        response.json({ dispute });
      } catch (error) {
        sendDisputeWorkflowError(response, error, 'The dispute verdict could not be recorded.');
      }
    },
  );

  router.patch(
    '/admin/operations/verification/:applicationId/review',
    authenticate,
    requirePermission(access, 'verification', 'edit'),
    async (request, response): Promise<void> => {
      const applicationId = request.params['applicationId'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof applicationId !== 'string' || !isRecord(body)) {
        response.status(400).json({ message: 'Provide a partner application and review decision.' });
        return;
      }
      if (!operationsDirectory?.reviewPartnerApplication) {
        response.status(503).json({ message: 'Partner verification actions are unavailable.' });
        return;
      }
      try {
        const result = await operationsDirectory.reviewPartnerApplication(
          applicationId,
          body,
          request.authUser!,
        );
        const decision = typeof body.decision === 'string' ? body.decision : 'reviewed';
        await store.recordAudit(
          request.authUser!,
          `verification.${decision}`,
          'partner_application',
          result.id,
          { status: result.status, reverificationRequired: result.reverificationRequired },
        );
        response.json({ application: result });
      } catch (error) {
        sendPartnerVerificationError(response, error, 'The verification decision could not be saved.');
      }
    },
  );

  router.patch(
    '/admin/operations/verification/:applicationId/expertise-review',
    authenticate,
    requirePermission(access, 'verification', 'edit'),
    async (request, response): Promise<void> => {
      const applicationId = request.params['applicationId'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof applicationId !== 'string' || !/^\d+$/.test(applicationId) || !isRecord(body)) {
        response.status(400).json({ message: 'Provide a partner application and expertise decision.' });
        return;
      }
      if (body.decision !== 'approved' && body.decision !== 'rejected') {
        response.status(400).json({ message: 'Expertise decision must be approved or rejected.' });
        return;
      }
      if (body.reason !== undefined && (typeof body.reason !== 'string' || body.reason.trim().length > 500)) {
        response.status(400).json({ message: 'The expertise review reason must be 500 characters or fewer.' });
        return;
      }
      if (!operationsDirectory?.reviewPartnerExpertise) {
        response.status(503).json({ message: 'Expertise review actions are unavailable.' });
        return;
      }
      try {
        const result = await operationsDirectory.reviewPartnerExpertise(
          applicationId,
          {
            decision: body.decision,
            reason: typeof body.reason === 'string' ? body.reason.trim() : '',
          },
          request.authUser!,
        );
        await store.recordAudit(
          request.authUser!,
          `verification.expertise_${body.decision}`,
          'partner_application',
          result.id,
          { specializationStatus: result.specializationStatus },
        );
        response.json({ application: result });
      } catch (error) {
        sendPartnerVerificationError(response, error, 'The expertise decision could not be saved.');
      }
    },
  );

  router.get(
    '/admin/operations/verification/documents/:documentId/content',
    authenticate,
    requirePermission(access, 'verification', 'view'),
    async (request, response): Promise<void> => {
      if (request.authUser!.role === 'viewer') {
        response.status(403).json({ message: 'This role can view masked document details only.' });
        return;
      }
      const documentId = request.params['documentId'];
      if (typeof documentId !== 'string' || !operationsDirectory?.getVerificationDocumentContent) {
        response.status(operationsDirectory?.getVerificationDocumentContent ? 400 : 503)
          .json({ message: 'The partner document preview is unavailable.' });
        return;
      }
      try {
        const document = await operationsDirectory.getVerificationDocumentContent(documentId);
        const download = request.authUser!.role === 'superadmin' &&
          request.query['download'] === 'true';
        response.setHeader('Content-Type', document.mimeType);
        response.setHeader(
          'Content-Disposition',
          `${download ? 'attachment' : 'inline'}; filename="${document.fileName}"`,
        );
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Cache-Control', 'private, no-store');
        response.send(document.content);
      } catch (error) {
        sendPartnerVerificationError(response, error, 'The partner document could not be opened.');
      }
    },
  );

  router.post(
    '/admin/operations/inventory/items',
    authenticate,
    requirePermission(access, 'inventory', 'create'),
    async (request, response): Promise<void> => {
      const body = request.body as Record<string, unknown> | undefined;
      if (!isRecord(body) || !operationsDirectory?.createInventoryItem) {
        response.status(isRecord(body) ? 503 : 400).json({
          message: isRecord(body) ? 'Inventory management is unavailable.' : 'Provide valid inventory item details.',
        });
        return;
      }
      try {
        const item = await operationsDirectory.createInventoryItem(body, request.authUser!);
        await store.recordAudit(request.authUser!, 'inventory.item_created', 'inventory_item', String(item.id), {
          skuCode: String(item.skuCode ?? ''),
        });
        response.status(201).json({ item });
      } catch (error) {
        sendInventoryWorkflowError(response, error, 'The inventory item could not be created.');
      }
    },
  );

  router.post(
    '/admin/operations/inventory/items/import',
    authenticate,
    requirePermission(access, 'inventory', 'create'),
    async (request, response): Promise<void> => {
      const body = request.body as Record<string, unknown> | undefined;
      if (!isRecord(body) || !Array.isArray(body.items) ||
          body.items.some((item) => !isRecord(item)) ||
          Object.keys(body).some((key) => key !== 'items')) {
        response.status(400).json({ message: 'Provide a list of inventory rows to import.' });
        return;
      }
      if (!operationsDirectory?.importInventoryItems) {
        response.status(503).json({ message: 'Inventory CSV import is unavailable.' });
        return;
      }
      try {
        const items = await operationsDirectory.importInventoryItems(
          body.items as Record<string, unknown>[],
          request.authUser!,
        );
        await store.recordAudit(request.authUser!, 'inventory.items_imported', 'inventory_item', 'bulk', {
          itemCount: items.length,
        });
        response.status(201).json({ items });
      } catch (error) {
        sendInventoryWorkflowError(response, error, 'The inventory rows could not be imported.');
      }
    },
  );

  router.patch(
    '/admin/operations/inventory/items/:itemId',
    authenticate,
    requirePermission(access, 'inventory', 'edit'),
    async (request, response): Promise<void> => {
      const itemId = request.params['itemId'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof itemId !== 'string' || !isRecord(body) || !operationsDirectory?.updateInventoryItem) {
        response.status(operationsDirectory?.updateInventoryItem ? 400 : 503)
          .json({ message: 'Provide valid inventory item details.' });
        return;
      }
      try {
        const item = await operationsDirectory.updateInventoryItem(itemId, body);
        await store.recordAudit(request.authUser!, 'inventory.item_updated', 'inventory_item', itemId, {
          skuCode: String(item.skuCode ?? ''),
        });
        response.json({ item });
      } catch (error) {
        sendInventoryWorkflowError(response, error, 'The inventory item could not be updated.');
      }
    },
  );

  router.delete(
    '/admin/operations/inventory/items/:itemId',
    authenticate,
    requirePermission(access, 'inventory', 'delete'),
    async (request, response): Promise<void> => {
      const itemId = request.params['itemId'];
      if (typeof itemId !== 'string' || !operationsDirectory?.deleteInventoryItem) {
        response.status(operationsDirectory?.deleteInventoryItem ? 400 : 503)
          .json({ message: 'The inventory item could not be archived.' });
        return;
      }
      try {
        const item = await operationsDirectory.deleteInventoryItem(itemId);
        await store.recordAudit(request.authUser!, 'inventory.item_archived', 'inventory_item', itemId, {});
        response.json({ item });
      } catch (error) {
        sendInventoryWorkflowError(response, error, 'The inventory item could not be archived.');
      }
    },
  );

  router.post(
    '/admin/operations/inventory/movements',
    authenticate,
    requirePermission(access, 'inventory', 'create'),
    async (request, response): Promise<void> => {
      const body = request.body as Record<string, unknown> | undefined;
      if (!isRecord(body) || !operationsDirectory?.recordInventoryMovement) {
        response.status(isRecord(body) ? 503 : 400).json({
          message: isRecord(body) ? 'Inventory stock movements are unavailable.' : 'Provide valid stock movement details.',
        });
        return;
      }
      try {
        const result = await operationsDirectory.recordInventoryMovement(body, request.authUser!);
        await store.recordAudit(
          request.authUser!,
          'inventory.stock_moved',
          'inventory_item',
          String(result.item.id),
          {
            transactionType: String(result.movement.transactionType ?? ''),
            quantityDelta: Number(result.movement.quantityDelta ?? 0),
            referenceId: typeof result.movement.referenceId === 'string' ? result.movement.referenceId : null,
          },
        );
        response.status(201).json(result);
      } catch (error) {
        sendInventoryWorkflowError(response, error, 'The stock movement could not be recorded.');
      }
    },
  );

  router.post(
    '/admin/operations/inventory/suppliers',
    authenticate,
    requirePermission(access, 'inventory', 'create'),
    async (request, response): Promise<void> => {
      const body = request.body as Record<string, unknown> | undefined;
      if (!isRecord(body) || !operationsDirectory?.createInventorySupplier) {
        response.status(isRecord(body) ? 503 : 400).json({
          message: isRecord(body) ? 'Inventory supplier management is unavailable.' : 'Provide valid supplier details.',
        });
        return;
      }
      try {
        const supplier = await operationsDirectory.createInventorySupplier(body);
        await store.recordAudit(request.authUser!, 'inventory.supplier_created', 'inventory_supplier', String(supplier.id), {
          name: String(supplier.name ?? ''),
        });
        response.status(201).json({ supplier });
      } catch (error) {
        sendInventoryWorkflowError(response, error, 'The supplier could not be created.');
      }
    },
  );

  router.post(
    '/admin/operations/inventory/locations',
    authenticate,
    requirePermission(access, 'inventory', 'create'),
    async (request, response): Promise<void> => {
      const body = request.body as Record<string, unknown> | undefined;
      if (!isRecord(body) || !operationsDirectory?.createInventoryLocation) {
        response.status(isRecord(body) ? 503 : 400).json({
          message: isRecord(body) ? 'Warehouse location management is unavailable.' : 'Provide valid location details.',
        });
        return;
      }
      try {
        const location = await operationsDirectory.createInventoryLocation(body);
        await store.recordAudit(request.authUser!, 'inventory.location_created', 'inventory_location', String(location.id), {
          siteName: String(location.siteName ?? ''),
        });
        response.status(201).json({ location });
      } catch (error) {
        sendInventoryWorkflowError(response, error, 'The warehouse location could not be created.');
      }
    },
  );

  router.get(
    '/admin/operations/jobs/report.pdf',
    authenticate,
    requirePermission(access, 'jobs', 'view'),
    async (_request, response): Promise<void> => {
      if (!operationsDirectory) {
        response.status(503).json({ message: 'The operations database is unavailable.' });
        return;
      }
      const data = await operationsDirectory.getData('jobs');
      if (!data) {
        response.status(404).json({ message: 'The operations data source was not found.' });
        return;
      }
      const company = await store.getCompanyProfile();
      const html = buildJobsPdfReportHtml({
        company,
        jobs: data,
        generatedAt: new Date(),
      });
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.setHeader('Content-Disposition', 'inline; filename="jobs-report.html"');
      response.send(html);
    },
  );

  router.patch(
    '/admin/operations/projects/:projectId/status',
    authenticate,
    requirePermission(access, 'projects', 'edit'),
    async (request, response): Promise<void> => {
      const projectId = request.params['projectId'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof projectId !== 'string' || !body ||
          Object.keys(body).some((key) => !['status', 'note'].includes(key)) ||
          typeof body.status !== 'string' ||
          (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 500))) {
        response.status(400).json({ message: 'Provide a valid project status and an optional note of at most 500 characters.' });
        return;
      }
      if (!operationsDirectory?.transitionProjectStatus) {
        response.status(503).json({ message: 'The project workflow is unavailable.' });
        return;
      }
      try {
        const project = await operationsDirectory.transitionProjectStatus(
          projectId,
          body.status,
          typeof body.note === 'string' ? body.note.trim() : '',
          request.authUser!,
        );
        await store.recordAudit(
          request.authUser!,
          'projects.status_changed',
          'project_request',
          project.request_number,
          { id: project.id, status: project.status },
        );
        response.json({ project });
      } catch (error) {
        const statusCode = error instanceof Error && 'statusCode' in error
          ? error.statusCode
          : undefined;
        if (typeof statusCode === 'number' && [400, 404, 409].includes(statusCode)) {
          response.status(statusCode).json({
            message: error instanceof Error ? error.message : 'Project status could not be changed.',
          });
          return;
        }
        throw error;
      }
    },
  );

  router.post(
    '/admin/operations/projects/:projectId/milestones',
    authenticate,
    requirePermission(access, 'projects', 'edit'),
    async (request, response): Promise<void> => {
      const projectId = request.params['projectId'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof projectId !== 'string' || !body) {
        response.status(400).json({ message: 'Provide valid project milestone details.' });
        return;
      }
      if (!operationsDirectory?.createProjectMilestone) {
        response.status(503).json({ message: 'Project milestone management is unavailable.' });
        return;
      }
      try {
        const milestone = await operationsDirectory.createProjectMilestone(
          projectId,
          body,
          request.authUser!,
        );
        await store.recordAudit(
          request.authUser!,
          'projects.milestone_created',
          'project_milestone',
          String(milestone.id),
          { projectId, title: milestone.title, dueDate: milestone.due_date },
        );
        response.status(201).json({ milestone });
      } catch (error) {
        const statusCode = error instanceof Error && 'statusCode' in error
          ? error.statusCode
          : undefined;
        if (typeof statusCode === 'number' && [400, 404, 409].includes(statusCode)) {
          response.status(statusCode).json({
            message: error instanceof Error ? error.message : 'Project milestone could not be created.',
          });
          return;
        }
        throw error;
      }
    },
  );

  router.patch(
    '/admin/operations/projects/:projectId/milestones/:milestoneId',
    authenticate,
    requirePermission(access, 'projects', 'edit'),
    async (request, response): Promise<void> => {
      const projectId = request.params['projectId'];
      const milestoneId = request.params['milestoneId'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof projectId !== 'string' || typeof milestoneId !== 'string' || !body) {
        response.status(400).json({ message: 'Provide valid project milestone details.' });
        return;
      }
      if (!operationsDirectory?.updateProjectMilestone) {
        response.status(503).json({ message: 'Project milestone management is unavailable.' });
        return;
      }
      try {
        const milestone = await operationsDirectory.updateProjectMilestone(projectId, milestoneId, body);
        await store.recordAudit(
          request.authUser!,
          'projects.milestone_updated',
          'project_milestone',
          String(milestone.id),
          { projectId, status: milestone.status, clientSignoffStatus: milestone.client_signoff_status },
        );
        response.json({ milestone });
      } catch (error) {
        const statusCode = error instanceof Error && 'statusCode' in error
          ? error.statusCode
          : undefined;
        if (typeof statusCode === 'number' && [400, 404, 409].includes(statusCode)) {
          response.status(statusCode).json({
            message: error instanceof Error ? error.message : 'Project milestone could not be updated.',
          });
          return;
        }
        throw error;
      }
    },
  );

  router.patch(
    '/admin/operations/jobs/:jobId/assignment',
    authenticate,
    requirePermission(access, 'jobs', 'edit'),
    async (request, response): Promise<void> => {
      const jobId = request.params['jobId'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof jobId !== 'string' || !body ||
          !('partnerId' in body) ||
          (body.partnerId !== null && typeof body.partnerId !== 'string')) {
        response.status(400).json({ message: 'A job reference and partner ID (or null to unassign) are required.' });
        return;
      }
      if (!operationsDirectory?.assignJob) {
        response.status(503).json({ message: 'The job dispatch service is unavailable.' });
        return;
      }
      try {
        const result = await operationsDirectory.assignJob(jobId, body.partnerId as string | null, request.authUser!);
        if (result.changed) {
          await store.recordAudit(
            request.authUser!,
            result.partnerId ? 'jobs.partner_assigned' : 'jobs.partner_unassigned',
            'job',
            result.reference,
            { partnerId: result.partnerId, providerJobId: result.jobId },
          );

          router.post(
            '/admin/operations/jobs/:jobId/reschedule',
            authenticate,
            requireSuperadmin,
            requirePermission(access, 'jobs', 'edit'),
            async (request, response): Promise<void> => {
              const reference = request.params['jobId'];
              const body = request.body;
              if (typeof reference !== 'string' || !isRecord(body) ||
                  Object.keys(body).some((key) => !['days', 'milestones', 'reason'].includes(key)) ||
                  !Array.isArray(body.days) || !Array.isArray(body.milestones) ||
                  typeof body.reason !== 'string' || body.reason.trim().length < 3) {
                response.status(400).json({ message: 'Provide a reason, work days, and milestone amounts for the reschedule proposal.' });
                return;
              }
              if (!operationsDirectory?.proposeServiceJobReschedule) {
                response.status(503).json({ message: 'Service job rescheduling is unavailable.' });
                return;
              }
              try {
                const proposal = await operationsDirectory.proposeServiceJobReschedule(reference, body, request.authUser!);
                await store.recordAudit(request.authUser!, 'jobs.multi_day_reschedule_proposed',
                  'service_job', reference, {
                    proposalId: String(proposal.id),
                    revision: Number(proposal.revision),
                    reason: body.reason.trim(),
                  });
                response.status(201).json({ proposal });
              } catch (error) {
                sendPayoutWorkflowError(response, error, 'The service schedule could not be rescheduled.');
              }
            },
          );
        }
        response.json({ assignment: result });
      } catch (error) {
        const statusCode = error instanceof Error && 'statusCode' in error
          ? error.statusCode
          : undefined;
        if (typeof statusCode === 'number' && [400, 404, 409].includes(statusCode)) {
          response.status(statusCode).json({
            message: error instanceof Error ? error.message : 'Job assignment could not be completed.',
          });
          return;
        }
        throw error;
      }
    },
  );

  router.patch(
    '/admin/operations/repairs/assignment',
    authenticate,
    requirePermission(access, 'repair', 'edit'),
    async (request, response): Promise<void> => {
      const body = request.body as Record<string, unknown> | undefined;
      const references = body?.references;
      if (!body ||
          Object.keys(body).some((key) => !['references', 'partnerId'].includes(key)) ||
          !Array.isArray(references) ||
          references.length < 1 ||
          references.length > 100 ||
          references.some((reference) =>
            typeof reference !== 'string' || reference.trim().length === 0 || reference.length > 120,
          ) ||
          typeof body.partnerId !== 'string' ||
          body.partnerId.trim().length === 0 ||
          body.partnerId.length > 120) {
        response.status(400).json({ message: 'Select between 1 and 100 repair tickets and a valid partner.' });
        return;
      }
      if (!operationsDirectory?.assignRepairPartnerToMany) {
        response.status(503).json({ message: 'Bulk repair assignment is unavailable.' });
        return;
      }
      try {
        const result = await operationsDirectory.assignRepairPartnerToMany(
          references.map((reference) => reference.trim()),
          body.partnerId.trim(),
          request.authUser!,
        );
        await store.recordAudit(
          request.authUser!,
          'repair.partner_bulk_assigned',
          'repair_ticket',
          result.partnerName,
          { partnerId: result.partnerId, ticketCount: result.repairs.length },
        );
        response.json({ assignment: result });
      } catch (error) {
        const statusCode = error instanceof Error && 'statusCode' in error
          ? error.statusCode
          : undefined;
        if (typeof statusCode === 'number' && [400, 404, 409].includes(statusCode)) {
          response.status(statusCode).json({
            message: error instanceof Error ? error.message : 'Bulk repair assignment failed.',
          });
          return;
        }
        throw error;
      }
    },
  );

  router.patch(
    '/admin/operations/repairs/:ticketId/workshop',
    authenticate,
    requirePermission(access, 'repair', 'edit'),
    async (request, response): Promise<void> => {
      const ticketId = request.params['ticketId'];
      const body = request.body as Record<string, unknown> | undefined;
      const partRequest = body?.partRequest;
      const validPartRequest = isRecord(partRequest) &&
        Object.keys(partRequest).every((key) => key === 'sku' || key === 'quantity') &&
        typeof partRequest.sku === 'string' &&
        partRequest.sku.trim().length > 0 &&
        partRequest.sku.length <= 120 &&
        typeof partRequest.quantity === 'number' &&
        Number.isInteger(partRequest.quantity) &&
        Number(partRequest.quantity) >= 1 &&
        Number(partRequest.quantity) <= 1000;
      if (typeof ticketId !== 'string' || !body ||
          Object.keys(body).some((key) => !['benchPartnerId', 'partRequest'].includes(key)) ||
          (!('benchPartnerId' in body) && !('partRequest' in body)) ||
          ('benchPartnerId' in body &&
            body.benchPartnerId !== null &&
            (typeof body.benchPartnerId !== 'string' ||
              body.benchPartnerId.trim().length === 0 ||
              body.benchPartnerId.length > 120)) ||
          ('partRequest' in body && !validPartRequest)) {
        response.status(400).json({ message: 'Provide a valid partner assignment or inventory part request.' });
        return;
      }
      if (!operationsDirectory?.updateRepairWorkshop) {
        response.status(503).json({ message: 'The repair workshop integration is unavailable.' });
        return;
      }
      try {
        const repair = await operationsDirectory.updateRepairWorkshop(
          ticketId,
          {
            ...('benchPartnerId' in body
              ? { benchPartnerId: body.benchPartnerId as string | null }
              : {}),
            ...(validPartRequest
              ? {
                  partRequest: {
                    sku: partRequest.sku.trim(),
                    quantity: Number(partRequest.quantity),
                  },
                }
              : {}),
          },
          request.authUser!,
        );
        await store.recordAudit(
          request.authUser!,
          'repair.workshop_updated',
          'repair_ticket',
          repair.ticketNumber,
          {
            id: repair.id,
            partnerId: 'benchPartnerId' in body ? body.benchPartnerId as string | null : null,
            partRequested: validPartRequest,
          },
        );
        response.json({ repair });
      } catch (error) {
        const statusCode = error instanceof Error && 'statusCode' in error
          ? error.statusCode
          : undefined;
        if (typeof statusCode === 'number' && [400, 404, 409].includes(statusCode)) {
          response.status(statusCode).json({
            message: error instanceof Error ? error.message : 'Workshop details could not be updated.',
          });
          return;
        }
        throw error;
      }
    },
  );

  router.patch(
    '/admin/operations/repairs/:ticketId/stage',
    authenticate,
    requirePermission(access, 'repair', 'edit'),
    async (request, response): Promise<void> => {
      const ticketId = request.params['ticketId'];
      const body = request.body as Record<string, unknown> | undefined;
      const validStages = ['received', 'diagnosis', 'quote_approval', 'repairing', 'qc_passed', 'delivered'];
      if (typeof ticketId !== 'string' || !body ||
          Object.keys(body).some((key) => !['stage', 'remarks', 'estimatedCost', 'quoteApproved', 'parts', 'benchPartnerId', 'benchPartnerName'].includes(key)) ||
          typeof body.stage !== 'string' || !validStages.includes(body.stage) ||
          (body.remarks !== undefined &&
            (typeof body.remarks !== 'string' || body.remarks.length > 500))) {
        response.status(400).json({ message: 'A valid repair stage and an optional note of at most 500 characters are required.' });
        return;
      }
      if (!operationsDirectory?.transitionRepairStage) {
        response.status(503).json({ message: 'The repair workflow service is unavailable.' });
        return;
      }
      try {
        const repair = await operationsDirectory.transitionRepairStage(
          ticketId,
          body.stage,
          typeof body.remarks === 'string' ? body.remarks.trim() : '',
          body,
          request.authUser!,
        );
        await store.recordAudit(
          request.authUser!,
          'repair.stage_changed',
          'repair_ticket',
          repair.ticketNumber,
          { id: repair.id, fromStatus: repair.fromStatus, stage: repair.stage, status: repair.status },
        );
        response.json({ repair });
      } catch (error) {
        const statusCode = error instanceof Error && 'statusCode' in error
          ? error.statusCode
          : undefined;
        if (typeof statusCode === 'number' && [400, 404, 409].includes(statusCode)) {
          response.status(statusCode).json({
            message: error instanceof Error ? error.message : 'The repair stage could not be changed.',
          });
          return;
        }
        throw error;
      }
    },
  );

  router.post('/auth/login', async (request, response): Promise<void> => {
    const body = request.body as Record<string, unknown> | undefined;
    if (!body || typeof body.email !== 'string' || typeof body.password !== 'string') {
      response.status(400).json({ message: 'Email and password are required.' });
      return;
    }
    if (body.email.trim().length === 0 || body.email.length > 254 ||
        body.password.length === 0 || body.password.length > 200) {
      response.status(400).json({ message: 'Email or password is invalid.' });
      return;
    }
    const user = await authentication.authenticate(body.email, body.password, request.ip ?? 'unknown');
    if (!user) {
      response.status(401).json({ message: 'Invalid email or password.' });
      return;
    }

    const session = await sessions.create(user.id, request.ip ?? 'unknown');
    response.json({
      user: await access.sessionUser(user),
      expiresAt: session.expiresAt,
      impersonation: null,
      sessionToken: session.id,
    });
  });

  router.get('/auth/me', async (request, response): Promise<void> => {
    const credential = readSessionCredential(request.headers.cookie, request.headers.authorization);
    const sessionId = credential.sessionId;
    const session = sessionId ? await sessions.get(sessionId) : undefined;
    const user = session ? await store.getUserById(session.userId) : undefined;
    if (!sessionId || !session || !user || user.disabled ||
        (session.impersonatedBy && user.role === 'superadmin')) {
      if (sessionId && session) await sessions.revoke(sessionId);
      response.json({ user: null, expiresAt: null });
      return;
    }
    let impersonation: { actorId: string; actorName: string; actorEmail: string } | null = null;
    if (session.impersonatedBy) {
      const actor = await store.getUserById(session.impersonatedBy.id);
      if (!actor || actor.disabled || actor.role !== 'superadmin' ||
          !(await access.can(actor, 'users', 'view')) ||
          !(await access.can(actor, 'users', 'edit'))) {
        await sessions.revoke(sessionId);
        response.json({ user: null, expiresAt: null });
        return;
      }
      impersonation = {
        actorId: session.impersonatedBy.id,
        actorName: session.impersonatedBy.name,
        actorEmail: session.impersonatedBy.email,
      };
    }
    response.json({
      user: await access.sessionUser(user),
      expiresAt: session.expiresAt,
      impersonation,
    });
  });

  router.post(
    '/auth/impersonation/exchange',
    async (request, response): Promise<void> => {
      const body = request.body as Record<string, unknown> | undefined;
      if (!body || typeof body.token !== 'string' || !/^[A-Za-z0-9_-]{40,60}$/.test(body.token)) {
        response.status(400).json({ message: 'A valid one-time launch token is required.' });
        return;
      }
      const launch = await sessions.consumeImpersonationLaunch(body.token);
      if (!launch) {
        response.status(401).json({ message: 'This user-panel link is invalid or has expired.' });
        return;
      }
      const actor = await store.getUserById(launch.actorId);
      const target = await store.getUserById(launch.targetId);
      if (!actor || actor.disabled || actor.role !== 'superadmin' ||
          !(await access.can(actor, 'users', 'view')) ||
          !(await access.can(actor, 'users', 'edit'))) {
        response.status(403).json({ message: 'The Superadmin no longer has permission to open user panels.' });
        return;
      }
      if (!target || target.disabled || target.role === 'superadmin' || target.id === actor.id) {
        response.status(403).json({ message: 'This account cannot be opened as a user panel.' });
        return;
      }
      let session;
      try {
        session = await sessions.createImpersonationSession(
          target.id,
          { id: actor.id, name: actor.name, email: actor.email },
          launch.actorSessionHash,
        );
      } catch (error) {
        if (!(error instanceof InvalidSessionError)) throw error;
        response.status(401).json({ message: 'The Superadmin session is no longer valid.' });
        return;
      }
      await store.recordAudit(actor, 'auth.impersonation_started', 'user', target.id, {
        impersonatedUserEmail: target.email,
        reason: launch.reason,
        actorSessionId: launch.actorSessionHash,
        sessionId: sessions.auditReference(session.id),
        sourceIp: request.ip ?? null,
        userAgent: request.get('user-agent') ?? null,
        expiresInMinutes: 30,
      });
      response.json({
        sessionToken: session.id,
        user: await access.sessionUser(target),
        expiresAt: session.expiresAt,
        impersonation: {
          actorId: actor.id,
          actorName: actor.name,
          actorEmail: actor.email,
        },
      });
    },
  );

  router.patch('/auth/profile', authenticate, async (request, response): Promise<void> => {
    const input = parseProfileInput(request.body);
    if (!input) {
      response.status(400).json({ message: 'A name and phone number are required.' });
      return;
    }
    if (input.completeSetup && request.authSession?.impersonatedBy) {
      response.status(403).json({ message: 'Admin profile setup must be completed from the assigned account.' });
      return;
    }
    try {
      const user = await access.updateProfile(request.authUser!, input);
      response.json({ user: await access.sessionUser(user) });
    } catch (error) {
      sendServiceError(response, error);
    }
  });

  router.get('/auth/profile/company', authenticate, async (_request, response): Promise<void> => {
    response.json({ companyProfile: await store.getCompanyProfile() });
  });

  router.patch(
    '/auth/profile/company',
    authenticate,
    requirePermission(access, 'settings', 'edit'),
    async (request, response): Promise<void> => {
      const input = parseCompanyProfileInput(request.body);
      if (!input) {
        response.status(400).json({ message: 'Enter a valid company name, phone, email, and GSTIN.' });
        return;
      }
      response.json({ companyProfile: await store.updateCompanyProfile(input, request.authUser!) });
    },
  );

  router.post('/auth/profile/password', authenticate, async (request, response): Promise<void> => {
    if (request.authSession?.impersonatedBy) {
      response.status(403).json({ message: 'Password changes are unavailable while viewing another account.' });
      return;
    }
    const input = parsePasswordInput(request.body);
    if (!input) {
      response.status(400).json({ message: 'Current and new passwords are required.' });
      return;
    }
    const currentSessionId = request.authSessionId;
    if (!currentSessionId) {
      response.status(401).json({ message: 'Authentication required.' });
      return;
    }
    try {
      await authentication.changePassword(
        request.authUser!,
        input.currentPassword,
        input.newPassword,
      );
    } catch (error) {
      if (error instanceof PasswordChangeError) {
        response.status(400).json({ message: error.message });
        return;
      }
      throw error;
    }
    await sessions.revokeOtherSessions(request.authUser!.id, currentSessionId);
    response.status(204).end();
  });

  router.put(
    '/auth/profile/avatar',
    authenticate,
    express.raw({
      type: ['image/jpeg', 'image/png', 'image/webp'],
      limit: '512kb',
    }),
    async (request, response): Promise<void> => {
      const contentType = request.get('content-type')?.split(';', 1)[0];
      if (!Buffer.isBuffer(request.body) ||
          (contentType !== 'image/jpeg' && contentType !== 'image/png' && contentType !== 'image/webp')) {
        response.status(400).json({ message: 'Upload a JPEG, PNG, or WebP profile photo.' });
        return;
      }
      try {
        const user = await store.updateAvatar(
          request.authUser!.id,
          { contentType, bytes: request.body },
          request.authUser!,
        );
        if (!user) {
          response.status(404).json({ message: 'User not found.' });
          return;
        }
        response.json({ user: await access.sessionUser(user) });
      } catch (error) {
        if (error instanceof InvalidProfileImageError) {
          response.status(400).json({ message: error.message });
          return;
        }
        throw error;
      }
    },
  );

  router.get('/auth/profile/avatar', authenticate, async (request, response): Promise<void> => {
    const avatar = await store.getAvatar(request.authUser!.id);
    if (!avatar) {
      response.status(404).json({ message: 'No profile photo is set.' });
      return;
    }
    response.setHeader('Content-Type', avatar.contentType);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.send(avatar.bytes);
  });

  router.delete('/auth/profile/avatar', authenticate, async (request, response): Promise<void> => {
    const user = await store.updateAvatar(request.authUser!.id, null, request.authUser!);
    if (!user) {
      response.status(404).json({ message: 'User not found.' });
      return;
    }
    response.json({ user: await access.sessionUser(user) });
  });

  router.post('/auth/logout', authenticate, async (request, response): Promise<void> => {
    const user = request.authUser!;
    const sessionId = request.authSessionId;
    if (sessionId) await sessions.revoke(sessionId);
    const actorId = request.authSession?.impersonatedBy?.id;
    if (actorId) {
      const actor = await store.getUserById(actorId);
      if (actor) {
        await store.recordAudit(actor, 'auth.impersonation_ended', 'user', user.id, {
          targetUserEmail: user.email,
          sessionId: sessionId ? sessions.auditReference(sessionId) : null,
          sourceIp: request.ip ?? null,
          userAgent: request.get('user-agent') ?? null,
        });
      }
    }
    await authentication.recordLogout(user);
    response.status(204).end();
  });

  router.get(
    '/access/roles',
    authenticate,
    requirePermission(access, 'users', 'view'),
    requireSuperadmin,
    async (_request, response): Promise<void> => {
      response.json({ roles: ROLES, pages: PAGES, permissions: await store.getPermissions() });
    },
  );

  router.put(
    '/access/roles/:role',
    authenticate,
    requirePermission(access, 'users', 'edit'),
    requireSuperadmin,
    async (request, response): Promise<void> => {
      const role = request.params['role'];
      const body = request.body as Record<string, unknown> | undefined;
      if (!isRole(role) || !body || !validateRolePermissions(body.permissions)) {
        response.status(400).json({ message: 'A complete role permission matrix is required.' });
        return;
      }

      try {
        await access.updatePermissions(
          role,
          body.permissions as PermissionMatrix[Role],
          request.authUser!,
        );
        response.json({ permissions: await store.getPermissions() });
      } catch (error) {
        sendServiceError(response, error);
      }
    },
  );

  router.get(
    '/admin/users',
    authenticate,
    requirePermission(access, 'users', 'view'),
    async (_request, response): Promise<void> => {
      response.json({ users: (await store.listUsers()).map(publicUser) });
    },
  );

  router.post(
    '/admin/users/:id/impersonation',
    authenticate,
    requirePermission(access, 'users', 'view'),
    requirePermission(access, 'users', 'edit'),
    requireSuperadmin,
    async (request, response): Promise<void> => {
      const id = request.params['id'];
      if (typeof id !== 'string') {
        response.status(400).json({ message: 'A valid user id is required.' });
        return;
      }
      const actor = request.authUser!;
      const target = await store.getUserById(id);
      if (!target || target.disabled || target.role === 'superadmin' || target.id === actor.id) {
        response.status(403).json({ message: 'This account cannot be opened as a user panel.' });
        return;
      }
      const actorSessionId = request.authSessionId;
      if (!actorSessionId) {
        response.status(401).json({ message: 'Authentication required.' });
        return;
      }
      let launch;
      try {
        launch = await sessions.createImpersonationLaunch(
          actor.id,
          target.id,
          actorSessionId,
          IMPERSONATION_AUDIT_REASON,
        );
      } catch (error) {
        if (!(error instanceof InvalidSessionError)) throw error;
        response.status(401).json({ message: 'The Superadmin session is no longer valid.' });
        return;
      }
      await store.recordAudit(actor, 'auth.impersonation_link_created', 'user', target.id, {
        expiresInSeconds: 60,
        reason: IMPERSONATION_AUDIT_REASON,
        actorSessionId: sessions.auditReference(actorSessionId),
        sourceIp: request.ip ?? null,
        userAgent: request.get('user-agent') ?? null,
      });
      response.json({ launchToken: launch.token, expiresAt: launch.expiresAt });
    },
  );

  router.get(
    '/admin/registrations/:id',
    authenticate,
    requirePermission(access, 'directory', 'view'),
    async (request, response): Promise<void> => {
      if (!platformDirectory) {
        response.status(503).json({ message: 'The platform registration directory is unavailable.' });
        return;
      }
      const details = await platformDirectory.getRegistrationDetails(request.params['id']);
      if (!details) {
        response.status(404).json({ message: 'The registered account was not found.' });
        return;
      }
      response.json({ details });
    },
  );

  router.post(
    '/admin/registrations/:id/review',
    authenticate,
    requirePermission(access, 'directory', 'edit'),
    async (request, response): Promise<void> => {
      if (!platformDirectory?.reviewRegistration) {
        response.status(503).json({ message: 'The platform registration review service is unavailable.' });
        return;
      }
      const body = request.body as Record<string, unknown>;
      const decision = body?.decision;
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
      if (!['approved', 'rejected', 'needs_information', 'suspended'].includes(String(decision))) {
        response.status(400).json({ message: 'A valid review decision is required.' });
        return;
      }
      if (['rejected', 'needs_information', 'suspended'].includes(String(decision)) && reason.length < 3) {
        response.status(400).json({ message: 'A review reason is required.' });
        return;
      }
      const details = await platformDirectory.reviewRegistration(
        request.params['id'],
        String(decision),
        reason,
      );
      if (!details) {
        response.status(404).json({ message: 'The registered account was not found or could not be reviewed.' });
        return;
      }
      await store.recordAudit(
        request.authUser!,
        `registration.${String(decision)}`,
        'registration',
        request.params['id'],
        { decision: String(decision), reason: reason || null },
      );
      response.json({ details });
    },
  );

  router.post(
    '/admin/registrations/:id/tracking-access',
    authenticate,
    requirePermission(access, 'directory', 'view'),
    async (request, response): Promise<void> => {
      if (!platformDirectory) {
        response.status(503).json({ message: 'The platform registration directory is unavailable.' });
        return;
      }
      const details = await platformDirectory.getRegistrationDetails(request.params['id']);
      if (!details || details.registration.app !== 'energy-hub') {
        response.status(404).json({ message: 'The partner account was not found.' });
        return;
      }
      await store.recordAudit(request.authUser!, 'livemonitor.tracking_profile_opened', 'registration',
        details.registration.id, {
          registrationId: details.registration.registrationId,
          currentJobReference: details.account.currentWork?.reference ?? null,
          liveLocationAvailable: Boolean(details.account.currentWork?.liveLocation),
        });
      response.json({ details });
    },
  );

  router.get(
    '/admin/registrations',
    authenticate,
    requirePermission(access, 'directory', 'view'),
    async (request, response): Promise<void> => {
      if (!platformDirectory) {
        response.status(503).json({ message: 'The platform registration directory is unavailable.' });
        return;
      }
      const query = request.query as Record<string, unknown>;
      const hasPagination = ['page', 'pageSize', 'q', 'app', 'role']
        .some((key) => Object.prototype.hasOwnProperty.call(query, key));
      if (!hasPagination) {
        response.json({ registrations: await platformDirectory.listRegistrations() });
        return;
      }
      const options = {
        page: typeof query.page === 'string' ? query.page : '1',
        pageSize: typeof query.pageSize === 'string' ? query.pageSize : '24',
        q: typeof query.q === 'string' ? query.q : '',
        app: typeof query.app === 'string' ? query.app : 'all',
        role: typeof query.role === 'string' ? query.role : 'all',
      };
      const result = await platformDirectory.listRegistrations(options);
      if (Array.isArray(result)) {
        response.json({ registrations: result });
        return;
      }
      response.json({
        registrations: result.registrations,
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
        pageCount: result.pageCount,
        energyHubCount: result.energyHubCount,
        serviceAdminCount: result.serviceAdminCount,
      });
    },
  );

  router.post(
    '/admin/users',
    authenticate,
    requirePermission(access, 'users', 'create'),
    async (request, response): Promise<void> => {
      const input = parseUserInput(request.body);
      if (!input) {
        response.status(400).json({ message: 'Name, email, password, and a valid role are required.' });
        return;
      }
      try {
        const user = await access.createUser(input, request.authUser!);
        response.status(201).json({ user: publicUser(user) });
      } catch (error) {
        sendServiceError(response, error);
      }
    },
  );

  router.get(
    '/admin/users/:id/permissions',
    authenticate,
    requirePermission(access, 'users', 'view'),
    requireSuperadmin,
    async (request, response): Promise<void> => {
      const id = request.params['id'];
      if (typeof id !== 'string') {
        response.status(400).json({ message: 'A valid user id is required.' });
        return;
      }
      const user = await store.getUserById(id);
      if (!user) {
        response.status(404).json({ message: 'User not found.' });
        return;
      }
      response.json({ permissions: user.permissions ?? null });
    },
  );

  router.put(
    '/admin/users/:id/permissions',
    authenticate,
    requirePermission(access, 'users', 'edit'),
    requireSuperadmin,
    async (request, response): Promise<void> => {
      const id = request.params['id'];
      const body = request.body as Record<string, unknown> | undefined;
      if (typeof id !== 'string' || !body ||
          (body.permissions !== null && !validateRolePermissions(body.permissions))) {
        response.status(400).json({
          message: 'Provide a complete permission matrix or null to inherit role access.',
        });
        return;
      }
      try {
        const permissions = body.permissions as PermissionMatrix[Role] | null;
        const user = await access.updateUserPermissions(id, permissions, request.authUser!);
        response.json({ user: publicUser(user), permissions: user.permissions ?? null });
      } catch (error) {
        sendServiceError(response, error);
      }
    },
  );

  router.patch(
    '/admin/users/:id',
    authenticate,
    requirePermission(access, 'users', 'edit'),
    async (request, response): Promise<void> => {
      const input = parseUserUpdate(request.body);
      if (!input) {
        response.status(400).json({ message: 'A valid role and disabled state are required.' });
        return;
      }
      const id = request.params['id'];
      if (typeof id !== 'string') {
        response.status(400).json({ message: 'A valid user id is required.' });
        return;
      }
      try {
        const user = await access.updateUser(id, input, request.authUser!);
        response.json({ user: publicUser(user) });
      } catch (error) {
        sendServiceError(response, error);
      }
    },
  );

  router.delete(
    '/admin/users/:id',
    authenticate,
    requirePermission(access, 'users', 'delete'),
    requireSuperadmin,
    async (request, response): Promise<void> => {
      const id = request.params['id'];
      if (typeof id !== 'string') {
        response.status(400).json({ message: 'A valid user id is required.' });
        return;
      }
      try {
        await access.deleteUser(id, request.authUser!);
        await sessions.revokeUserAccess(id);
        response.status(204).end();
      } catch (error) {
        sendServiceError(response, error);
      }
    },
  );

  router.get(
    '/admin/customer-app/config',
    authenticate,
    requirePermission(access, 'customer-panel', 'view'),
    async (_request, response): Promise<void> => {
      if (!customerAppConfig) {
        response.status(503).json({ message: 'Customer app configuration is unavailable.' });
        return;
      }
      response.json({ modules: await customerAppConfig.getCustomerAppConfig() });
    },
  );

  router.put(
    '/admin/customer-app/modules/:moduleKey',
    authenticate,
    requirePermission(access, 'customer-panel', 'edit'),
    async (request, response): Promise<void> => {
      if (!customerAppConfig) {
        response.status(503).json({ message: 'Customer app configuration is unavailable.' });
        return;
      }
      const moduleKey = String(request.params.moduleKey || '');
      const enabled = request.body?.enabled === true;
      const reason = String(request.body?.reason || '').trim();
      try {
        const result = await customerAppConfig.updateCustomerAppModule(moduleKey, enabled, reason);
        await store.recordAudit(
          request.authUser!,
          'customer_app.module_changed',
          'customer_app_module',
          moduleKey,
          { enabled, reason },
        );
        response.json(result);
      } catch (error) {
        const statusCode = typeof (error as { statusCode?: number }).statusCode === 'number'
          ? (error as { statusCode: number }).statusCode
          : 500;
        response.status(statusCode).json({ message: error instanceof Error ? error.message : 'Configuration update failed.' });
      }
    },
  );

  router.get(
    '/admin/audit',
    authenticate,
    requirePermission(access, 'activity', 'view'),
    async (_request, response): Promise<void> => {
      const events: AuditEvent[] = await store.listAuditEvents();
      response.json({ events });
    },
  );

  return router;
}
