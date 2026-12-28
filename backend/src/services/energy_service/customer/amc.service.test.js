const assert = require('node:assert/strict');
const test = require('node:test');
const transaction = require('../../../utils/energy_service/transaction');

const originalWithTransaction = transaction.withTransaction;
transaction.withTransaction = async (callback) => callback({});
const amcService = require('./amc.service');
transaction.withTransaction = originalWithTransaction;

const amcModel = require('../../../models/energy_service/customer/amc.model');
const attachmentModel = require('../../../models/energy_service/customer/attachment.model');
const historyModel = require('../../../models/energy_service/customer/history.model');
const presenters = require('./presenters');
const support = require('./support');

test('new AMC submission stores the customer row ID required by the request foreign key', async () => {
  const record = {};
  const replacements = [
    [support, 'assertIdentity', () => {}],
    [support, 'companyIdOf', () => 'company-1'],
    [support, 'assertSite', async () => {}],
    [support, 'ensureCustomer', async () => ({ id: 'customer-row-1', user_id: 'user-1' })],
    [support, 'recordStatus', async () => {}],
    [support, 'linkAttachments', async () => {}],
    [support, 'audit', async () => {}],
    [amcModel, 'insertRequest', async (value) => {
      Object.assign(record, value);
      return {
        id: 'request-1',
        customer_id: value.customerId,
        company_id: value.companyId,
        site_id: value.siteId,
        request_type: value.requestType,
        service_requirement: value.requestedService,
        status: value.status,
        submitted_at: value.submittedAt,
      };
    }],
    [attachmentModel, 'listByEntity', async () => []],
    [historyModel, 'list', async () => []],
    [presenters, 'amcRequest', (row) => ({ id: row.id })],
  ];
  const originals = replacements.map(([target, key, replacement]) => {
    const original = target[key];
    target[key] = replacement;
    return [target, key, original];
  });

  try {
    const result = await amcService.createRequest(
      { id: 'user-1', company_id: 'company-1', role: 'CUSTOMER' },
      {
        siteId: 'site-1',
        requestType: 'new_amc',
        requestedService: 'Complete AMC — Comprehensive',
        submit: true,
      },
      {},
    );

    assert.equal(record.customerId, 'customer-row-1');
    assert.notEqual(record.customerId, 'user-1');
    assert.deepEqual(result.confirmation, {
      referenceId: 'request-1',
      status: 'submitted',
      submittedAt: record.submittedAt,
    });
  } finally {
    originals.forEach(([target, key, original]) => {
      target[key] = original;
    });
  }
});
