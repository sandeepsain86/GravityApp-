const { db, nowIso } = require('../../db/energy_provider/index');
const JobModel = require('../../models/energy_provider/JobModel');
const { NotificationModel, AuditLogModel } = require('../../models/energy_provider/MarketplaceModels');
const { ApiError } = require('../../utils/energy_provider/apiError');
const auditModel = require('../../models/energy_service/audit.model');
const serviceModel = require('../../models/energy_service/customer/service.model');
const userModel = require('../../models/energy_service/user.model');
const UserModel = require('../../models/energy_provider/UserModel');
const { sendPush } = require('../../config/firebase');
const chatPresence = require('./chatPresence');

const MAX_MESSAGE_LENGTH = 2000;
const MAX_MESSAGES_PER_MINUTE = 20;
const PHONE_PATTERNS = [
  /(?:^|[^\w])\+\s?\d(?:[\s().-]*\d){7,14}(?:$|[^\w])/,
  /(?:^|[^\d])(?:\+?91[\s().-]*)?0?[6-9](?:[\s().-]*\d){9}(?:$|[^\d])/,
];

function isPhoneLike(value) {
  return PHONE_PATTERNS.some((pattern) => pattern.test(value));
}

function actorRecord(actor) {
  if (!actor || !['customer', 'partner'].includes(actor.type)) {
    throw ApiError.forbidden('A valid conversation participant is required');
  }
  if (actor.type === 'partner') {
    const partnerId = Number(actor.id);
    if (!Number.isSafeInteger(partnerId) || partnerId <= 0) {
      throw ApiError.forbidden('A valid partner participant is required');
    }
    return { type: actor.type, id: partnerId };
  }
  const customerId = String(actor.id || '').trim();
  if (!customerId) {
    throw ApiError.forbidden('A valid customer participant is required');
  }
  return { type: actor.type, id: customerId };
}

function counterpartFor(actor, job) {
  return actor.type === 'partner'
    ? { type: 'customer', id: String(job.customer_user_id || '') }
    : { type: 'partner', id: Number(job.assigned_partner_id) };
}

function createJobCommunicationService(dependencies = {}) {
  const database = dependencies.db || db;
  const jobs = dependencies.JobModel || JobModel;
  const notifications = dependencies.NotificationModel || NotificationModel;
  const auditLogs = dependencies.AuditLogModel || AuditLogModel;
  const customerAudit = dependencies.auditModel || auditModel;
  const customerService = dependencies.serviceModel || serviceModel;
  const customerUsers = dependencies.customerUserModel || userModel;
  const partnerUsers = dependencies.partnerUserModel || UserModel;
  const pushSender = dependencies.sendPush || sendPush;
  const ErrorType = dependencies.ApiError || ApiError;

  async function assertJobAccess(jobId, actor) {
    const job = await jobs.findById(jobId);
    if (!job) throw ErrorType.notFound('Job not found');
    if (actor.type === 'partner' && String(job.assigned_partner_id) !== String(actor.id)) {
      throw ErrorType.forbidden('You are not assigned to this job');
    }
    if (actor.type === 'customer') {
      if (String(job.customer_user_id) !== String(actor.id)) {
        throw ErrorType.forbidden('You are not the customer who requested this job');
      }
      if (!job.assigned_partner_id) {
        throw ErrorType.conflict('The conversation opens after a partner is assigned');
      }
    }
    return job;
  }

  async function readBlockState(jobId, actor, counterpart, handle = database) {
    const blocks = await handle.query(
      `SELECT blocker_type, blocker_id
       FROM job_message_blocks
      WHERE job_id = ? AND is_active = 1
        AND ((blocker_type = ? AND blocker_id = ? AND blocked_type = ? AND blocked_id = ?)
          OR (blocker_type = ? AND blocker_id = ? AND blocked_type = ? AND blocked_id = ?))`,
    [
      jobId,
      actor.type, String(actor.id), counterpart.type, String(counterpart.id),
      counterpart.type, String(counterpart.id), actor.type, String(actor.id),
    ],
    );
    return {
      blockedByMe: blocks.some((row) => row.blocker_type === actor.type && String(row.blocker_id) === String(actor.id)),
      blockedByOther: blocks.some((row) => row.blocker_type === counterpart.type && String(row.blocker_id) === String(counterpart.id)),
    };
  }

  async function listMessages(actorInput, jobId) {
    const actor = actorRecord(actorInput);
    const job = await assertJobAccess(jobId, actor);
    const counterpart = counterpartFor(actor, job);
    const blocks = await readBlockState(job.id, actor, counterpart);

    await database.run(
      `UPDATE job_messages SET read_at = ?
      WHERE job_id = ? AND sender_type <> ? AND read_at IS NULL`,
      [nowIso(), job.id, actor.type],
    );
    const rows = await database.query(
      `SELECT id, sender_type, body, read_at, created_at
       FROM job_messages WHERE job_id = ?
       ORDER BY id DESC LIMIT 100`,
      [job.id],
    );
    const active = ['accepted', 'in_progress'].includes(job.status);
    return {
      messages: rows.reverse().map((row) => ({
        id: row.id,
        senderType: row.sender_type,
        body: row.body,
        readAt: row.read_at,
        createdAt: row.created_at,
        mine: row.sender_type === actor.type,
      })),
      blockedByMe: blocks.blockedByMe,
      blockedByOther: blocks.blockedByOther,
      canSend: active && !blocks.blockedByMe && !blocks.blockedByOther,
    };
  }

  async function sendMessage(actorInput, jobId, rawBody) {
    const actor = actorRecord(actorInput);
    const body = String(rawBody || '').trim();
    if (!body || body.length > MAX_MESSAGE_LENGTH) {
      throw ErrorType.badRequest(`Messages must contain 1 to ${MAX_MESSAGE_LENGTH} characters`);
    }
    if (isPhoneLike(body)) {
      throw ErrorType.badRequest('Personal phone numbers cannot be shared in job messages');
    }
    const job = await assertJobAccess(jobId, actor);
    if (!['accepted', 'in_progress'].includes(job.status)) {
      throw ErrorType.conflict('Messages can only be sent while the job is active');
    }

    let customerNotificationCreated = false;
    let customerNotificationEntityId = null;
    let customerNotificationUserId = null;
    if (actor.type === 'partner') {
      const request = await customerService.findMarketplaceJob(job.reference_id);
      customerNotificationEntityId = request ? String(request.request_id) : null;
      customerNotificationUserId = job.customer_user_id ? String(job.customer_user_id) : null;
      if (customerNotificationEntityId && customerNotificationUserId) {
        await customerAudit.create({
          userId: customerNotificationUserId,
          action: 'customer.job_message.new',
          entityType: 'service_request',
          entityId: customerNotificationEntityId,
          description: `New partner message for job ${job.reference_id}.`,
          metadata: {
            jobId: String(job.id),
            referenceId: job.reference_id,
            requestId: customerNotificationEntityId,
            messagePreview: body.slice(0, 120),
          },
        });
        customerNotificationCreated = true;
      }
    }

    let result;
    let pushJob;
    try {
      result = await database.transaction(async (handle) => {
      if (database.driver !== 'sqlite') {
        await handle.query('SELECT id FROM jobs WHERE id = ? FOR UPDATE', [job.id]);
      } else {
        await handle.get('SELECT id FROM jobs WHERE id = ?', [job.id]);
      }
      const currentJob = await jobs.findById(job.id, handle);
      pushJob = currentJob;
      if (!currentJob || String(currentJob.assigned_partner_id) !== String(job.assigned_partner_id) ||
          !['accepted', 'in_progress'].includes(currentJob.status)) {
        throw ErrorType.conflict('Messages can only be sent while the assigned job is active');
      }
      const counterpart = counterpartFor(actor, currentJob);
      const blocks = await readBlockState(currentJob.id, actor, counterpart, handle);
      if (blocks.blockedByMe || blocks.blockedByOther) {
        throw ErrorType.conflict('Messaging is blocked for this conversation');
      }
      const rate = await handle.get(
        `SELECT COUNT(*) AS message_count FROM job_messages
        WHERE job_id = ? AND sender_type = ? AND sender_id = ? AND created_at >= ?`,
        [currentJob.id, actor.type, String(actor.id), new Date(Date.now() - 60000).toISOString()],
      );
      if (Number(rate.message_count) >= MAX_MESSAGES_PER_MINUTE) {
        throw ErrorType.conflict('Message rate limit reached. Try again in a minute');
      }
      const createdAt = nowIso();
      const inserted = await handle.run(
        `INSERT INTO job_messages (job_id, sender_type, sender_id, body, created_at)
       VALUES (?, ?, ?, ?, ?)`,
        [currentJob.id, actor.type, String(actor.id), body, createdAt],
      );
      const message = await handle.get(
        'SELECT id, sender_type, body, created_at FROM job_messages WHERE id = ?',
        [inserted.insertId],
      );
      if (actor.type === 'customer') {
        await notifications.create({
          partnerId: currentJob.assigned_partner_id,
          jobId: currentJob.id,
          type: 'job_message',
          title: 'New customer message',
          body: `A new message was sent for job ${currentJob.reference_id}.`,
        }, handle);
      }
        return message;
      });
    } catch (error) {
      if (customerNotificationCreated) {
        try {
          await customerAudit.removeByActionEntity(
            customerNotificationUserId,
            'customer.job_message.new',
            'service_request',
            customerNotificationEntityId,
          );
        } catch (cleanupError) {
          console.error('Customer chat notification cleanup failed:', cleanupError);
        }
      }
      throw error;
    }

    if (actor.type === 'customer') {
      void partnerUsers.findById(pushJob.assigned_partner_id).then(async (partner) => {
        if (chatPresence.shouldSendFcm({ type: 'partner', id: String(pushJob.assigned_partner_id) })) await pushSender({
          token: partner && partner.push_token,
          title: 'New customer message',
          body: `A new message arrived for job ${pushJob.reference_id}.`,
          data: { type: 'job', chatId: `job:${pushJob.id}`, jobId: pushJob.id, requestId: pushJob.reference_id, route: 'ChatScreen' },
        });
      }).catch((error) => console.error('Customer push lookup failed:', error));
    } else {
      void customerUsers.findById(job.customer_user_id).then(async (customer) => {
        if (chatPresence.shouldSendFcm({ type: 'customer', id: String(job.customer_user_id) })) await pushSender({
          token: customer && customer.push_token,
          title: 'New partner message',
          body: `A new message arrived for job ${job.reference_id}.`,
          data: { type: 'job', chatId: `job:${job.id}`, jobId: job.id, requestId: customerNotificationEntityId, route: 'ChatScreen' },
        });
      }).catch((error) => console.error('Partner push lookup failed:', error));
    }

    return {
      id: result.id,
      senderType: result.sender_type,
      body: result.body,
      createdAt: result.created_at,
      customerNotificationCreated,
    };
  }

  async function setBlocked(actorInput, jobId, blocked) {
    const actor = actorRecord(actorInput);
    if (typeof blocked !== 'boolean') throw ErrorType.badRequest('blocked must be true or false');
    const job = await assertJobAccess(jobId, actor);
    const counterpart = counterpartFor(actor, job);
    const timestamp = nowIso();
    const sql = database.driver === 'mysql'
      ? `INSERT INTO job_message_blocks
         (job_id, blocker_type, blocker_id, blocked_type, blocked_id, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE is_active = VALUES(is_active), updated_at = VALUES(updated_at)`
      : `INSERT INTO job_message_blocks
         (job_id, blocker_type, blocker_id, blocked_type, blocked_id, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (job_id, blocker_type, blocker_id, blocked_type, blocked_id)
       DO UPDATE SET is_active = excluded.is_active, updated_at = excluded.updated_at`;
    await database.transaction(async (handle) => {
      await handle.run(sql, [
        job.id, actor.type, String(actor.id), counterpart.type, counterpart.id, blocked ? 1 : 0, timestamp, timestamp,
      ]);
      await auditLogs.create({
        actorId: actor.type === 'partner' ? actor.id : null,
        action: blocked ? 'job_conversation_blocked' : 'job_conversation_unblocked',
        entity: 'job',
        entityId: String(job.id),
        afterState: JSON.stringify({
          actorType: actor.type,
          actorId: String(actor.id),
          counterpartType: counterpart.type,
          counterpartId: String(counterpart.id),
        }),
      }, handle);
    });
    return { blocked };
  }

  async function reportMessage(actorInput, jobId, rawReason) {
    const actor = actorRecord(actorInput);
    const reason = String(rawReason || '').trim();
    if (!reason || reason.length > 300 || isPhoneLike(reason)) {
      throw ErrorType.badRequest('Provide a short report reason without personal contact details');
    }
    const job = await assertJobAccess(jobId, actor);
    const reportId = await database.transaction(async (handle) => {
      const inserted = await handle.run(
        `INSERT INTO job_message_reports (job_id, reporter_type, reporter_id, reason, created_at)
       VALUES (?, ?, ?, ?, ?)`,
        [job.id, actor.type, String(actor.id), reason, nowIso()],
      );
      await auditLogs.create({
        actorId: actor.type === 'partner' ? actor.id : null,
        action: 'job_conversation_reported',
        entity: 'job',
        entityId: String(job.id),
        afterState: JSON.stringify({
          reportId: inserted.insertId,
          actorType: actor.type,
          actorId: String(actor.id),
        }),
      }, handle);
      return inserted.insertId;
    });
    return { reportId, status: 'submitted' };
  }

  return { listMessages, sendMessage, setBlocked, reportMessage };
}

const jobCommunicationService = createJobCommunicationService();
module.exports = Object.assign(jobCommunicationService, {
  createJobCommunicationService,
  isPhoneLike,
  actorRecord,
});
