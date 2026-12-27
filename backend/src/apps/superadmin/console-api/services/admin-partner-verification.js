const { pool: servicePool } = require('../../../../config/energy_service/db');

const SKILL_TIERS = new Set(['L1_DELIVERY', 'L2_PANEL_WIREMAN', 'L3_VFD_PLC']);
const REVIEW_DECISIONS = new Set([
  'approved',
  'needs_information',
  'rejected',
  'reverification_required',
]);
const DOCUMENT_TYPES = [
  'aadhar',
  'pan',
  'electrical license',
  'bank confirmation',
  'police clearance',
  'other',
];
const DOCUMENT_STATUSES = ['verified', 'pending', 'rejected', 'expired'];
const MAX_INLINE_DOCUMENT_BYTES = 10 * 1024 * 1024;

function workflowError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function readJson(value, fallback) {
  if (value && typeof value === 'object') return value;
  if (typeof value !== 'string' || !value.trim()) return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function documentCategory(type) {
  const value = String(type || '').toLowerCase().replace(/[_-]+/g, ' ');
  if (/aadhar|aadhaar|identity/.test(value)) return 'aadhar';
  if (/\bpan\b/.test(value)) return 'pan';
  if (/license|licence|wireman|electrical|certification/.test(value)) return 'electrical license';
  if (/bank|penny/.test(value)) return 'bank confirmation';
  if (/police|pcc/.test(value)) return 'police clearance';
  return 'other';
}

function mapDocument(document, asOfDate) {
  const expiryDate = document.expiryDate ? String(document.expiryDate).slice(0, 10) : null;
  const expired = !!expiryDate && expiryDate < asOfDate;
  return {
    id: String(document.id),
    type: String(document.type || 'other'),
    category: documentCategory(document.type),
    status: expired ? 'expired' : String(document.status || 'pending'),
    fileName: String(document.fileName || ''),
    mimeType: String(document.mimeType || ''),
    sizeBytes: Number(document.sizeBytes || 0),
    rejectionReason: document.rejectionReason ? String(document.rejectionReason) : null,
    documentNumberMasked: document.documentNumberMasked
      ? String(document.documentNumberMasked)
      : null,
    documentNumberUnmasked: document.documentNumberUnmasked
      ? String(document.documentNumberUnmasked)
      : null,
    ocrStatus: document.ocrStatus ? String(document.ocrStatus) : null,
    expiryDate,
    createdAt: document.createdAt ? new Date(document.createdAt).toISOString() : null,
    canPreview: !!document.hasContent,
  };
}

function mapApplication(row, asOfDate) {
  const documents = readJson(row.documents, []).map((document) => mapDocument(document, asOfDate));
  const profile = readJson(row.professional_details, {});
  const city = String(row.assigned_city || row.service_areas || '').split(',')[0].trim();
  return {
    id: String(row.id),
    userId: String(row.user_id),
    name: String(row.business_name || row.full_name || `Application ${row.id}`),
    contactName: String(row.full_name || ''),
    type: String(row.partner_role || row.role || 'Partner'),
    status: String(row.status || 'under_review'),
    appliedAt: row.submitted_at || row.created_at
      ? new Date(row.submitted_at || row.created_at).toISOString()
      : '',
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : '',
    verifiedAt: row.verified_at ? new Date(row.verified_at).toISOString() : null,
    city,
    serviceAreas: String(row.service_areas || ''),
    qualification: String(row.qualification_details || row.qualification || profile.qualification || ''),
    experience: String(row.years_experience || profile.yearsExperience || ''),
    skillTier: row.skill_tier ? String(row.skill_tier) : null,
    trustScore: row.trust_score === null || row.trust_score === undefined
      ? null
      : Number(row.trust_score),
    faceMatchPct: row.face_match_pct === null || row.face_match_pct === undefined
      ? null
      : Number(row.face_match_pct),
    pennyDropVerified: row.penny_drop_verified === true,
    reverificationRequired: row.reverification_required === true,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    rejectionReasonCode: row.rejection_reason_code ? String(row.rejection_reason_code) : null,
    documents,
  };
}

function monday(date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day;
}

function buildAnalytics(items) {
  const submitted = items.filter((item) => item.appliedAt);
  const countDocs = (categories) => submitted.filter((item) =>
    item.documents.some((document) => categories.includes(document.category)),
  ).length;
  const funnel = [
    { label: 'Applications', value: submitted.length },
    { label: 'Aadhaar / selfie reviewed', value: submitted.filter((item) =>
      item.faceMatchPct !== null && item.documents.some((document) => document.category === 'aadhar'),
    ).length },
    { label: 'PAN OCR done', value: submitted.filter((item) =>
      item.documents.some((document) => document.category === 'pan' && document.ocrStatus === 'complete'),
    ).length },
    { label: 'Electrical license checked', value: submitted.filter((item) =>
      item.documents.some((document) =>
        document.category === 'electrical license' && document.status === 'verified',
      ),
    ).length },
    { label: 'Bank penny-drop verified', value: submitted.filter((item) => item.pennyDropVerified).length },
    { label: 'Approved', value: submitted.filter((item) => item.status === 'approved' && !item.reverificationRequired).length },
  ];

  const documentHealth = DOCUMENT_TYPES.map((category) => {
    const documents = submitted.flatMap((item) =>
      item.documents.filter((document) => document.category === category),
    );
    return {
      label: category,
      verified: documents.filter((document) => document.status === 'verified').length,
      pending: documents.filter((document) => document.status === 'pending').length,
      rejected: documents.filter((document) => document.status === 'rejected').length,
      expired: documents.filter((document) => document.status === 'expired').length,
    };
  }).filter((entry) => entry.verified + entry.pending + entry.rejected + entry.expired > 0);

  const tierCounts = new Map([
    ['L1_DELIVERY', 0],
    ['L2_PANEL_WIREMAN', 0],
    ['L3_VFD_PLC', 0],
    ['Unassigned', 0],
  ]);
  const cityCounts = new Map();
  const rejectionCounts = new Map();
  const approvalSlaHours = [];
  const weekBuckets = Array.from({ length: 4 }, (_, index) => {
    const weekStart = monday(new Date());
    weekStart.setUTCDate(weekStart.getUTCDate() - (3 - index) * 7);
    return { start: weekStart, label: `W${index + 1}`, approved: 0, reuploads: 0 };
  });
  const weekStartTimestamp = weekBuckets[0].start.getTime();

  for (const item of submitted) {
    const tier = item.skillTier || 'Unassigned';
    tierCounts.set(tier, (tierCounts.get(tier) || 0) + 1);
    if (item.status === 'approved' && !item.reverificationRequired) {
      const city = item.city || 'Unassigned';
      cityCounts.set(city, (cityCounts.get(city) || 0) + 1);
    }
    if (item.status === 'rejected' || item.status === 'needs_information') {
      const reason = item.rejectionReasonCode || (item.status === 'needs_information' ? 'Re-upload requested' : 'Uncoded');
      rejectionCounts.set(reason, (rejectionCounts.get(reason) || 0) + 1);
    }
    if (item.status === 'approved' && item.verifiedAt && item.appliedAt) {
      const elapsed = new Date(item.verifiedAt).getTime() - new Date(item.appliedAt).getTime();
      if (Number.isFinite(elapsed) && elapsed >= 0) approvalSlaHours.push(elapsed / 3_600_000);
    }

    const eventTime = item.status === 'approved'
      ? item.verifiedAt
      : item.status === 'needs_information' ? item.updatedAt : null;
    if (!eventTime) continue;
    const timestamp = new Date(eventTime).getTime();
    if (timestamp < weekStartTimestamp) continue;
    const index = Math.floor((timestamp - weekStartTimestamp) / (7 * 86_400_000));
    if (index >= 0 && index < weekBuckets.length) {
      if (item.status === 'approved') weekBuckets[index].approved += 1;
      if (item.status === 'needs_information') weekBuckets[index].reuploads += 1;
    }
  }

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() + 30);
  const asOfDate = new Date().toISOString().slice(0, 10);
  const expiringDocuments = submitted.flatMap((item) => item.documents)
    .filter((document) => document.expiryDate && document.expiryDate >= asOfDate &&
      document.expiryDate <= cutoff.toISOString().slice(0, 10));

  const pending = submitted.filter((item) =>
    ['under_review', 'submitted', 'pending', 'needs_information'].includes(item.status) ||
    item.reverificationRequired,
  );
  const approved = submitted.filter((item) => item.status === 'approved' && !item.reverificationRequired);

  return {
    metrics: {
      pendingKyc: pending.length,
      urgentOver24Hours: pending.filter((item) =>
        Date.now() - new Date(item.appliedAt).getTime() > 24 * 3_600_000,
      ).length,
      verifiedActiveFleet: approved.length,
      averageApprovalSlaHours: approvalSlaHours.length
        ? Number((approvalSlaHours.reduce((sum, value) => sum + value, 0) / approvalSlaHours.length).toFixed(1))
        : null,
      expiringDocuments: expiringDocuments.length,
      complianceRate: submitted.length
        ? Number(((approved.length / submitted.length) * 100).toFixed(1))
        : null,
    },
    charts: {
      funnel,
      documentHealth,
      skillTiers: [...tierCounts].map(([label, value]) => ({ label, value })).filter((entry) => entry.value > 0),
      cityCoverage: [...cityCounts].map(([label, value]) => ({ label, value }))
        .sort((left, right) => right.value - left.value).slice(0, 8),
      weekly: weekBuckets.map(({ label, approved: approvedCount, reuploads }) => ({
        label,
        approved: approvedCount,
        reuploads,
      })),
      rejectionReasons: [...rejectionCounts].map(([label, value]) => ({ label, value }))
        .sort((left, right) => right.value - left.value).slice(0, 8),
    },
  };
}

function validateReviewInput(input) {
  const allowed = [
    'decision',
    'reason',
    'reasonCode',
    'skillTier',
    'city',
    'trustScore',
    'faceMatchPct',
    'pennyDropVerified',
    'documentIds',
  ];
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some((key) => !allowed.includes(key)) ||
      !REVIEW_DECISIONS.has(input.decision)) {
    throw workflowError('Provide a valid verification decision and review details.', 400);
  }
  const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
  if (['needs_information', 'rejected', 'reverification_required'].includes(input.decision) &&
      (!reason || reason.length > 500)) {
    throw workflowError('A reason of at most 500 characters is required for this decision.', 400);
  }
  if (input.reasonCode !== undefined &&
      (typeof input.reasonCode !== 'string' || input.reasonCode.trim().length > 80)) {
    throw workflowError('The rejection reason code must be 80 characters or fewer.', 400);
  }
  if (input.skillTier !== undefined && input.skillTier !== null &&
      !SKILL_TIERS.has(input.skillTier)) {
    throw workflowError('Choose a valid technical skill tier.', 400);
  }
  if (input.city !== undefined &&
      (typeof input.city !== 'string' || input.city.trim().length > 120)) {
    throw workflowError('The assigned city must be 120 characters or fewer.', 400);
  }
  for (const key of ['trustScore', 'faceMatchPct']) {
    if (input[key] !== undefined && input[key] !== null &&
        (typeof input[key] !== 'number' || !Number.isFinite(input[key]) ||
          input[key] < 0 || input[key] > 100)) {
      throw workflowError(`${key} must be a number from 0 to 100.`, 400);
    }
  }
  if (input.pennyDropVerified !== undefined && typeof input.pennyDropVerified !== 'boolean') {
    throw workflowError('Bank penny-drop status must be true or false.', 400);
  }
  if (input.documentIds !== undefined &&
      (!Array.isArray(input.documentIds) || input.documentIds.some((id) =>
        typeof id !== 'string' || !/^\d+$/.test(id)))) {
    throw workflowError('Select valid document records.', 400);
  }
  if (['needs_information', 'reverification_required'].includes(input.decision) &&
      !input.documentIds?.length) {
    throw workflowError('Select at least one document that needs re-upload.', 400);
  }
  return {
    ...input,
    reason: reason || null,
    reasonCode: typeof input.reasonCode === 'string' ? input.reasonCode.trim() || null : null,
    skillTier: input.skillTier || null,
    city: typeof input.city === 'string' ? input.city.trim() || null : null,
  };
}

function createAdminPartnerVerification(pool = servicePool) {
  return {
    async getDashboard({ role = 'viewer' } = {}) {
      const result = await pool.query(
        `SELECT application.id, application.user_id, application.partner_role, application.status,
                application.submitted_at, application.updated_at, application.created_at,
                application.service_areas,
                application.qualification_details, application.professional_details,
                application.skill_tier, application.trust_score, application.face_match_pct,
                application.assigned_city, application.penny_drop_verified,
                application.reverification_required, application.rejection_reason,
                application.rejection_reason_code, application.verified_at,
                partner.full_name, partner.business_name, partner.role,
                partner.qualification, partner.years_experience,
                COALESCE(document_data.documents, '[]'::jsonb) AS documents
           FROM energy_provider.partner_applications application
           JOIN energy_provider.users partner ON partner.id = application.user_id
           LEFT JOIN LATERAL (
             SELECT jsonb_agg(jsonb_build_object(
               'id', document.id,
               'type', document.doc_type,
               'status', document.status,
               'fileName', document.file_name,
               'mimeType', document.mime_type,
               'sizeBytes', document.size_bytes,
               'rejectionReason', document.rejection_reason,
               'documentNumberMasked', document.doc_number_masked,
               'documentNumberUnmasked', CASE WHEN $1 = 'superadmin'
                 THEN document.ocr_extracted_json->>'documentNumber' ELSE NULL END,
               'ocrStatus', document.ocr_extracted_json->>'status',
               'expiryDate', document.expiry_date,
               'createdAt', document.created_at,
               'hasContent', COALESCE(document.file_ref, '') ~*
                 '^data:(application/pdf|image/(jpeg|png|webp));base64,'
             ) ORDER BY document.id) AS documents
               FROM energy_provider.partner_documents document
              WHERE document.application_id = application.id
           ) document_data ON TRUE
          WHERE application.status IN (
            'submitted', 'pending', 'under_review', 'needs_information',
            'approved', 'rejected', 'suspended'
          )
          ORDER BY application.submitted_at DESC NULLS LAST, application.id DESC`,
        [role],
      );
      const asOfDate = new Date().toISOString().slice(0, 10);
      const items = result.rows.map((row) => mapApplication(row, asOfDate));
      return {
        items,
        sourceStatus: 'connected',
        ...buildAnalytics(items),
      };
    },

    async reviewApplication(reference, rawInput, actor) {
      if (typeof reference !== 'string' || !/^\d+$/.test(reference)) {
        throw workflowError('The partner application reference is invalid.', 400);
      }
      const input = validateReviewInput(rawInput);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const selected = await client.query(
          `SELECT id, user_id, status, reverification_required
             FROM energy_provider.partner_applications
            WHERE id = $1
            FOR UPDATE`,
          [Number(reference)],
        );
        const application = selected.rows[0];
        if (!application) throw workflowError('The partner application was not found.', 404);
        const open = ['submitted', 'pending', 'under_review', 'needs_information'].includes(application.status) ||
          application.reverification_required;
        if (!open && input.decision !== 'reverification_required') {
          throw workflowError('This application is not awaiting verification review.', 409);
        }

        const documentResult = await client.query(
          `SELECT id, status, expiry_date
             FROM energy_provider.partner_documents
            WHERE application_id = $1
            FOR UPDATE`,
          [application.id],
        );
        const documents = documentResult.rows;
        if (input.decision === 'approved') {
          const expired = documents.some((document) =>
            document.expiry_date && new Date(document.expiry_date) < new Date(new Date().toISOString().slice(0, 10)),
          );
          if (expired) throw workflowError('Resolve expired documents before approving this application.', 409);
          await client.query(
            `UPDATE energy_provider.partner_documents
                SET status = 'verified', rejection_reason = NULL
              WHERE application_id = $1`,
            [application.id],
          );
        } else if (['needs_information', 'reverification_required'].includes(input.decision)) {
          const availableIds = new Set(documents.map((document) => String(document.id)));
          if (input.documentIds.some((id) => !availableIds.has(id))) {
            throw workflowError('A selected document does not belong to this application.', 400);
          }
          await client.query(
            `UPDATE energy_provider.partner_documents
                SET status = 'rejected', rejection_reason = $3
              WHERE application_id = $1 AND id = ANY($2::int[])`,
            [application.id, input.documentIds.map(Number), input.reason],
          );
        } else if (input.decision === 'rejected') {
          await client.query(
            `UPDATE energy_provider.partner_documents
                SET status = 'rejected', rejection_reason = $2
              WHERE application_id = $1`,
            [application.id, input.reason],
          );
        }

        const nextStatus = input.decision === 'reverification_required'
          ? 'needs_information'
          : input.decision;
        await client.query(
          `UPDATE energy_provider.partner_applications
              SET status = $2,
                  reviewed_by_admin_id = $3,
                  reviewed_at = NOW(),
                  rejection_reason = $4,
                  rejection_reason_code = $5,
                  skill_tier = COALESCE($6, skill_tier),
                  assigned_city = COALESCE($7, assigned_city),
                  trust_score = COALESCE($8, trust_score),
                  face_match_pct = COALESCE($9, face_match_pct),
                  penny_drop_verified = COALESCE($10, penny_drop_verified),
                  reverification_required = $11,
                  verified_at = CASE WHEN $2 = 'approved' THEN NOW()
                                     WHEN $11 THEN verified_at ELSE NULL END,
                  updated_at = NOW()
            WHERE id = $1`,
          [
            application.id,
            nextStatus,
            String(actor.id),
            input.decision === 'approved' ? null : input.reason,
            input.reasonCode,
            input.skillTier,
            input.city,
            input.trustScore ?? null,
            input.faceMatchPct ?? null,
            input.pennyDropVerified ?? null,
            input.decision === 'reverification_required',
          ],
        );

        const userStatus = input.decision === 'approved' ? 'approved'
          : input.decision === 'rejected' ? 'rejected'
            : ['needs_information', 'reverification_required'].includes(input.decision)
              ? 'needs_information'
              : 'under_review';
        await client.query(
          `UPDATE energy_provider.users
              SET status = $2,
                  partner_since = CASE WHEN $2 = 'approved' THEN COALESCE(partner_since, NOW())
                                       ELSE partner_since END,
                  updated_at = NOW()
            WHERE id = $1`,
          [application.user_id, userStatus],
        );
        await client.query('COMMIT');
        return {
          id: String(application.id),
          status: nextStatus,
          reverificationRequired: input.decision === 'reverification_required',
        };
      } catch (error) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Keep the original workflow error.
        }
        throw error;
      } finally {
        client.release();
      }
    },

    async getDocumentContent(reference) {
      if (typeof reference !== 'string' || !/^\d+$/.test(reference)) {
        throw workflowError('The document reference is invalid.', 400);
      }
      const result = await pool.query(
        `SELECT file_ref, mime_type, file_name
           FROM energy_provider.partner_documents document
           JOIN energy_provider.partner_applications application
             ON application.id = document.application_id
          WHERE document.id = $1
            AND application.status <> 'draft'`,
        [Number(reference)],
      );
      const document = result.rows[0];
      if (!document) throw workflowError('The partner document was not found.', 404);
      const match = /^data:(application\/pdf|image\/(?:jpeg|png|webp));base64,([a-z0-9+/=\r\n]+)$/i
        .exec(String(document.file_ref || ''));
      if (!match) {
        throw workflowError('This document uses external storage and cannot be previewed here.', 501);
      }
      const content = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
      if (!content.length || content.length > MAX_INLINE_DOCUMENT_BYTES) {
        throw workflowError('The document exceeds the supported preview size.', 413);
      }
      return {
        content,
        mimeType: match[1].toLowerCase(),
        fileName: String(document.file_name || 'partner-document').replace(/[^a-z0-9._-]/gi, '_').slice(0, 100),
      };
    },
  };
}

module.exports = {
  buildAnalytics,
  createAdminPartnerVerification,
  documentCategory,
  validateReviewInput,
};
