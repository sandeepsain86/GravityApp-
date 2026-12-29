const assert = require('node:assert/strict');
const test = require('node:test');
const { ApiError } = require('../../utils/energy_provider/apiError');
const {
  createJobCommunicationService,
  isPhoneLike,
} = require('./jobCommunicationService');

const CUSTOMER_ID = '7c4a4b67-1d2f-4cab-993b-239fef7f8821';

function createCommunicationRig(overrides = {}) {
  const state = {
    job: {
      id: 31,
      reference_id: 'QS-2026-000031',
      customer_user_id: CUSTOMER_ID,
      assigned_partner_id: 42,
      status: 'in_progress',
    },
    messages: [],
    blocks: [],
    reports: [],
    audits: [],
    blockQueryParams: [],
    nextId: 1,
  };

  const handle = {
    async query(sql, params) {
      if (sql.includes('FROM job_message_blocks')) {
        state.blockQueryParams.push(params);
        return state.blocks.filter((block) =>
          block.job_id === params[0] && block.is_active,
        ).map((block) => ({
          blocker_type: block.blocker_type,
          blocker_id: block.blocker_id,
        }));
      }
      if (sql.includes('FROM job_messages')) {
        return [...state.messages].sort((left, right) => right.id - left.id);
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
    async get(sql, params) {
      if (sql.startsWith('SELECT id FROM jobs')) return { id: state.job.id };
      if (sql.includes('COUNT(*) AS message_count')) {
        return {
          message_count: state.messages.filter((message) =>
            message.job_id === params[0] &&
            message.sender_type === params[1] &&
            message.sender_id === params[2],
          ).length,
        };
      }
      if (sql.includes('FROM job_messages WHERE id = ?')) {
        return state.messages.find((message) => message.id === params[0]) || null;
      }
      throw new Error(`Unexpected get: ${sql}`);
    },
    async run(sql, params) {
      if (sql.startsWith('INSERT INTO job_messages')) {
        const message = {
          id: state.nextId++,
          job_id: params[0],
          sender_type: params[1],
          sender_id: params[2],
          body: params[3],
          created_at: params[4],
          read_at: null,
        };
        state.messages.push(message);
        return { insertId: message.id, affectedRows: 1 };
      }
      if (sql.startsWith('INSERT INTO job_message_blocks')) {
        const [jobId, blockerType, blockerId, blockedType, blockedId, active] = params;
        const existing = state.blocks.find((block) =>
          block.job_id === jobId &&
          block.blocker_type === blockerType &&
          String(block.blocker_id) === String(blockerId) &&
          block.blocked_type === blockedType &&
          String(block.blocked_id) === String(blockedId),
        );
        if (existing) existing.is_active = Boolean(active);
        else state.blocks.push({
          job_id: jobId,
          blocker_type: blockerType,
          blocker_id: blockerId,
          blocked_type: blockedType,
          blocked_id: blockedId,
          is_active: Boolean(active),
        });
        return { affectedRows: 1 };
      }
      if (sql.startsWith('INSERT INTO job_message_reports')) {
        const id = state.nextId++;
        state.reports.push({
          id,
          job_id: params[0],
          reporter_type: params[1],
          reporter_id: params[2],
          reason: params[3],
        });
        return { insertId: id, affectedRows: 1 };
      }
      if (sql.startsWith('UPDATE job_messages')) {
        for (const message of state.messages) {
          if (message.job_id === params[1] && message.sender_type !== params[2] && !message.read_at) {
            message.read_at = params[0];
          }
        }
        return { affectedRows: 1 };
      }
      throw new Error(`Unexpected run: ${sql}`);
    },
  };
  const database = {
    driver: 'sqlite',
    query: handle.query,
    get: handle.get,
    run: handle.run,
    transaction: (callback) => callback(handle),
  };
  const service = createJobCommunicationService({
    db: database,
    JobModel: {
      findById: async () => state.job && { ...state.job },
    },
    NotificationModel: {
      async create() {},
    },
    AuditLogModel: {
      async create(record) {
        state.audits.push(record);
      },
    },
    auditModel: {
      async create(record) {
        state.customerNotifications = state.customerNotifications || [];
        state.customerNotifications.push(record);
      },
      async removeByActionEntity() {},
    },
    serviceModel: {
      async findMarketplaceJob() {
        return { request_id: 'request-31' };
      },
    },
    customerUserModel: {
      async findById() {
        return { push_token: null };
      },
    },
    partnerUserModel: {
      async findById() {
        return { push_token: null };
      },
    },
    sendPush: async () => ({ sent: false, reason: 'FCM_NOT_CONFIGURED' }),
    ApiError,
  });

  return { service, state };
}

test('assigned partner can send a message while the customer UUID stays a string', async () => {
  const { service, state } = createCommunicationRig();
  const message = await service.sendMessage({ type: 'partner', id: 42 }, 31, 'On my way');

  assert.equal(message.body, 'On my way');
  assert.equal(state.messages[0].sender_id, '42');
  assert.deepEqual(state.blockQueryParams[0], [
    31, 'partner', '42', 'customer', CUSTOMER_ID,
    'customer', CUSTOMER_ID, 'partner', '42',
  ]);
});

test('requesting customer UUID can send a message to the assigned partner', async () => {
  const { service, state } = createCommunicationRig();
  await service.sendMessage({ type: 'customer', id: CUSTOMER_ID }, 31, 'Please call when you arrive');

  assert.equal(state.messages[0].sender_id, CUSTOMER_ID);
});

test('a different customer cannot read or send messages for the job', async () => {
  const { service } = createCommunicationRig();
  await assert.rejects(
    service.listMessages({ type: 'customer', id: 'another-customer-uuid' }, 31),
    { status: 403 },
  );
  await assert.rejects(
    service.sendMessage({ type: 'customer', id: 'another-customer-uuid' }, 31, 'Hello'),
    { status: 403 },
  );
});

test('a customer cannot open a conversation before partner assignment', async () => {
  const { service, state } = createCommunicationRig();
  state.job.assigned_partner_id = null;
  await assert.rejects(
    service.listMessages({ type: 'customer', id: CUSTOMER_ID }, 31),
    { status: 409 },
  );
});

test('phone-like India and international numbers are rejected', async () => {
  const examples = [
    'Call +91 98765 43210',
    'Mobile: 098765-43210',
    'Contact (+1) 202-555-0198',
  ];
  assert.ok(examples.every(isPhoneLike));

  const { service } = createCommunicationRig();
  for (const example of examples) {
    await assert.rejects(
      service.sendMessage({ type: 'customer', id: CUSTOMER_ID }, 31, example),
      { status: 400 },
    );
  }
});

test('blocking keeps history readable but prevents new messages from either party', async () => {
  const { service } = createCommunicationRig();
  await service.sendMessage({ type: 'customer', id: CUSTOMER_ID }, 31, 'I am at the entrance');
  await service.setBlocked({ type: 'partner', id: 42 }, 31, true);

  const thread = await service.listMessages({ type: 'customer', id: CUSTOMER_ID }, 31);
  assert.equal(thread.messages.length, 1);
  assert.equal(thread.blockedByOther, true);
  assert.equal(thread.canSend, false);
  await assert.rejects(
    service.sendMessage({ type: 'customer', id: CUSTOMER_ID }, 31, 'A follow-up'),
    { status: 409 },
  );
});

test('a partner who is not assigned to the job cannot send messages', async () => {
  const { service } = createCommunicationRig();
  await assert.rejects(
    service.sendMessage({ type: 'partner', id: 99 }, 31, 'Hello'),
    { status: 403 },
  );
});

test('customer reports preserve UUID actor identity without storing it in numeric audit actor_id', async () => {
  const { service, state } = createCommunicationRig();
  const result = await service.reportMessage(
    { type: 'customer', id: CUSTOMER_ID },
    31,
    'The partner sent inappropriate content',
  );

  assert.deepEqual(result, { reportId: 1, status: 'submitted' });
  assert.equal(state.reports[0].reporter_id, CUSTOMER_ID);
  assert.equal(state.audits[0].actorId, null);
  assert.deepEqual(JSON.parse(state.audits[0].afterState), {
    reportId: 1,
    actorType: 'customer',
    actorId: CUSTOMER_ID,
  });
});
