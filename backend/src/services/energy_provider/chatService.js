const { db, nowIso } = require('../../db/energy_provider');
const JobModel = require('../../models/energy_provider/JobModel');
const customerUser = require('../../models/energy_service/user.model');
const partnerUser = require('../../models/energy_provider/UserModel');
const { sendPush } = require('../../config/firebase');
const chatPresence = require('./chatPresence');
const { ApiError } = require('../../utils/energy_provider/apiError');

const MAX_BODY = 2000;

function actorRecord(actor) {
  if (!actor || !['customer', 'partner', 'admin'].includes(actor.type)) {
    throw ApiError.forbidden('A valid chat participant is required');
  }
  return { type: actor.type, id: String(actor.id || '').trim() };
}

function supportChatId(actor) {
  return `support:${actor.type}:${actor.id}`;
}

function jobChatId(jobId) {
  return `job:${jobId}`;
}

function createChatService(dependencies = {}) {
  const database = dependencies.db || db;
  const jobs = dependencies.JobModel || JobModel;
  const ErrorType = dependencies.ApiError || ApiError;
  const pushSender = dependencies.sendPush || sendPush;
  const customerUsers = dependencies.customerUserModel || customerUser;
  const partnerUsers = dependencies.partnerUserModel || partnerUser;

  async function assertJob(actor, jobId) {
    const job = await jobs.findById(jobId);
    if (!job) throw ErrorType.notFound('Job not found');
    if (actor.type === 'partner' && String(job.assigned_partner_id) !== actor.id) {
      throw ErrorType.forbidden('You are not assigned to this job');
    }
    if (actor.type === 'customer' && String(job.customer_user_id) !== actor.id) {
      throw ErrorType.forbidden('You are not the customer for this job');
    }
    if (!job.assigned_partner_id) throw ErrorType.conflict('The job chat is not ready');
    return job;
  }

  async function openJob(actorInput, jobId) {
    const actor = actorRecord(actorInput);
    const job = await assertJob(actor, jobId);
    const chatId = jobChatId(job.id);
    const userId = String(job.customer_user_id);
    const partnerId = String(job.assigned_partner_id);
    const closed = !['accepted', 'in_progress'].includes(job.status);
    const timestamp = nowIso();
    const sql = database.driver === 'mysql'
      ? `INSERT INTO chat_threads (chat_id,type,job_id,user_id,partner_id,status,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status),updated_at=VALUES(updated_at)`
      : `INSERT INTO chat_threads (chat_id,type,job_id,user_id,partner_id,status,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(chat_id) DO UPDATE SET status=excluded.status,updated_at=excluded.updated_at`;
    await database.run(sql, [chatId, 'job', job.id, userId, partnerId, closed ? 'closed' : 'open', timestamp, timestamp]);
    return { type: 'job', chatId, jobId: job.id, userId, partnerId, status: closed ? 'closed' : 'open' };
  }

  async function openSupport(actorInput) {
    const actor = actorRecord(actorInput);
    const chatId = supportChatId(actor);
    const userId = actor.type === 'customer' ? actor.id : null;
    const partnerId = actor.type === 'partner' ? actor.id : null;
    const timestamp = nowIso();
    const sql = database.driver === 'mysql'
      ? `INSERT INTO chat_threads (chat_id,type,user_id,partner_id,status,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE updated_at=VALUES(updated_at)`
      : `INSERT INTO chat_threads (chat_id,type,user_id,partner_id,status,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?) ON CONFLICT(chat_id) DO UPDATE SET updated_at=excluded.updated_at`;
    await database.run(sql, [chatId, 'support', userId, partnerId, 'open', timestamp, timestamp]);
    return { type: 'support', chatId, jobId: null, userId, partnerId, status: 'open' };
  }

  async function openSupportAdmin(kind, id) {
    const safeKind = kind === 'partner' ? 'partner' : 'customer';
    const safeId = String(id || '').trim();
    if (!safeId) throw ErrorType.badRequest('A support participant is required');
    const chatId = `support:${safeKind}:${safeId}`;
    const userId = safeKind === 'customer' ? safeId : null;
    const partnerId = safeKind === 'partner' ? safeId : null;
    const timestamp = nowIso();
    const sql = database.driver === 'mysql'
      ? `INSERT INTO chat_threads (chat_id,type,user_id,partner_id,status,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE updated_at=VALUES(updated_at)`
      : `INSERT INTO chat_threads (chat_id,type,user_id,partner_id,status,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?) ON CONFLICT(chat_id) DO UPDATE SET updated_at=excluded.updated_at`;
    await database.run(sql, [chatId, 'support', userId, partnerId, 'open', timestamp, timestamp]);
    return { type: 'support', chatId, jobId: null, userId, partnerId, status: 'open' };
  }

  async function assertAccess(actorInput, type, chatId) {
    const actor = actorRecord(actorInput);
    const thread = await database.get('SELECT * FROM chat_threads WHERE chat_id=?', [chatId]);
    if (!thread || thread.type !== type) throw ErrorType.forbidden('This chat does not belong to you');
    if (actor.type === 'admin') return thread;
    if (type === 'support') {
      const own = actor.type === 'customer'
        ? thread.user_id === actor.id
        : thread.partner_id === actor.id;
      if (!own) throw ErrorType.forbidden('This support chat does not belong to you');
    } else {
      const own = actor.type === 'customer'
        ? thread.user_id === actor.id
        : thread.partner_id === actor.id;
      if (!own) throw ErrorType.forbidden('This job chat does not belong to you');
    }
    return thread;
  }

  async function list(actorInput, type, chatId) {
    const actor = actorRecord(actorInput);
    const thread = await assertAccess(actor, type, chatId);
    await database.run(
      `UPDATE chat_messages SET read_at=?,status='read'
       WHERE chat_id=? AND sender_type<>? AND read_at IS NULL`,
      [nowIso(), chatId, actor.type],
    );
    const rows = await database.query(
      `SELECT id,chat_id,sender_type,sender_id,body,client_msg_id,status,delivered_at,read_at,created_at
       FROM chat_messages WHERE chat_id=? ORDER BY id DESC LIMIT 100`,
      [chatId],
    );
    return {
      chat: {
        type: thread.type,
        chatId: thread.chat_id,
        jobId: thread.job_id || null,
        userId: thread.user_id || null,
        partnerId: thread.partner_id || null,
        status: thread.status,
      },
      messages: rows.reverse().map((row) => ({
        id: row.id,
        chatId: row.chat_id,
        senderType: row.sender_type,
        senderId: row.sender_id,
        body: row.body,
        clientMsgId: row.client_msg_id,
        status: row.status,
        deliveredAt: row.delivered_at,
        readAt: row.read_at,
        createdAt: row.created_at,
        mine: row.sender_type === actor.type,
      })),
    };
  }

  async function send(actorInput, type, chatId, rawBody, clientMsgId) {
    const actor = actorRecord(actorInput);
    const body = String(rawBody || '').trim();
    const msgId = String(clientMsgId || '').trim();
    if (!body || body.length > MAX_BODY) throw ErrorType.badRequest('Message text is invalid');
    if (!msgId || msgId.length > 100) throw ErrorType.badRequest('clientMsgId is required');
    const thread = await assertAccess(actor, type, chatId);
    if (thread.status === 'closed') throw ErrorType.conflict('This chat is closed');
    const existing = await database.get(
      'SELECT id,chat_id,sender_type,sender_id,body,client_msg_id,status,delivered_at,read_at,created_at FROM chat_messages WHERE chat_id=? AND client_msg_id=?',
      [chatId, msgId],
    );
    if (existing) return present(existing, actor);
    const createdAt = nowIso();
    let inserted;
    try {
      inserted = await database.run(
        `INSERT INTO chat_messages (chat_id,sender_type,sender_id,body,client_msg_id,status,created_at)
         VALUES (?,?,?,?,?,?,?)`,
        [chatId, actor.type, actor.id, body, msgId, 'sent', createdAt],
      );
    } catch (error) {
      const duplicate = await database.get(
        'SELECT id,chat_id,sender_type,sender_id,body,client_msg_id,status,delivered_at,read_at,created_at FROM chat_messages WHERE chat_id=? AND client_msg_id=?',
        [chatId, msgId],
      );
      if (duplicate) return present(duplicate, actor);
      throw error;
    }
    const row = await database.get(
      'SELECT id,chat_id,sender_type,sender_id,body,client_msg_id,status,delivered_at,read_at,created_at FROM chat_messages WHERE id=?',
      [inserted.insertId],
    );
    const message = present(row, actor);
    const recipientActor = thread.user_id && actor.type !== 'customer'
      ? { type: 'customer', id: String(thread.user_id) }
      : thread.partner_id && actor.type !== 'partner'
        ? { type: 'partner', id: String(thread.partner_id) }
        : null;
    message.recipientActor = recipientActor;
    if (actor.type === 'admin' && type === 'support') {
      const recipient = thread.user_id
        ? { type: 'customer', id: String(thread.user_id), user: await customerUsers.findById(thread.user_id) }
        : { type: 'partner', id: String(thread.partner_id), user: await partnerUsers.findById(thread.partner_id) };
      if (chatPresence.shouldSendFcm(recipientActor)) void pushSender({
        token: recipient.user && recipient.user.push_token,
        title: 'New admin support reply',
        body: body.slice(0, 120),
        data: { type: 'support', chatId, jobId: '', route: 'ChatScreen' },
      }).catch((error) => console.error('Support push failed:', error));
    } else if (type === 'job' && recipientActor) {
      const recipient = recipientActor.type === 'customer'
        ? await customerUsers.findById(recipientActor.id)
        : await partnerUsers.findById(recipientActor.id);
      if (chatPresence.shouldSendFcm(recipientActor)) void pushSender({
        token: recipient && recipient.push_token,
        title: actor.type === 'customer' ? 'New customer message' : 'New partner message',
        body: body.slice(0, 120),
        data: { type: 'job', chatId, jobId: thread.job_id, route: 'ChatScreen' },
      }).catch((error) => console.error('Job chat push failed:', error));
    }
    return message;
  }

  function present(row, actor) {
    return {
      id: row.id,
      chatId: row.chat_id,
      senderType: row.sender_type,
      senderId: row.sender_id,
      body: row.body,
      clientMsgId: row.client_msg_id,
      status: row.status,
      deliveredAt: row.delivered_at,
      readAt: row.read_at,
      createdAt: row.created_at,
      mine: row.sender_type === actor.type,
    };
  }

  async function markDelivered(actorInput, type, chatId) {
    const actor = actorRecord(actorInput);
    await assertAccess(actor, type, chatId);
    await database.run(
      `UPDATE chat_messages SET delivered_at=?,status='delivered'
       WHERE chat_id=? AND sender_type<>? AND delivered_at IS NULL`,
      [nowIso(), chatId, actor.type],
    );
  }

  async function markRead(actorInput, type, chatId) {
    const actor = actorRecord(actorInput);
    await assertAccess(actor, type, chatId);
    await database.run(
      `UPDATE chat_messages SET read_at=?,status='read'
       WHERE chat_id=? AND sender_type<>? AND read_at IS NULL`,
      [nowIso(), chatId, actor.type],
    );
  }

  async function listThreads(actorInput) {
    const actor = actorRecord(actorInput);
    const participant = actor.type === 'customer' ? 'user_id' : 'partner_id';
    const rows = await database.query(
      `SELECT t.chat_id,t.type,t.job_id,t.user_id,t.partner_id,t.status,t.updated_at,
              COUNT(CASE WHEN m.read_at IS NULL AND m.sender_type<>? THEN 1 END) AS unread_count
       FROM chat_threads t
       LEFT JOIN chat_messages m ON m.chat_id=t.chat_id
       WHERE t.${participant}=?
       GROUP BY t.chat_id,t.type,t.job_id,t.user_id,t.partner_id,t.status,t.updated_at
       ORDER BY t.updated_at DESC`,
      [actor.type, actor.id],
    );
    return rows.map((row) => ({
      type: row.type,
      chatId: row.chat_id,
      jobId: row.job_id || null,
      userId: row.user_id || null,
      partnerId: row.partner_id || null,
      status: row.status,
      updatedAt: row.updated_at,
      unreadCount: Number(row.unread_count || 0),
    }));
  }

  async function listAdminSupport() {
    const rows = await database.query(
      `SELECT chat_id,type,job_id,user_id,partner_id,status,updated_at
       FROM chat_threads WHERE type='support' ORDER BY updated_at DESC`,
    );
    return rows.map((row) => ({
      type: 'support',
      chatId: row.chat_id,
      jobId: null,
      userId: row.user_id || null,
      partnerId: row.partner_id || null,
      status: row.status,
      updatedAt: row.updated_at,
    }));
  }

  return { openJob, openSupport, openSupportAdmin, assertAccess, list, send, markDelivered, markRead, listThreads, listAdminSupport };
}

module.exports = { createChatService, supportChatId, jobChatId };
