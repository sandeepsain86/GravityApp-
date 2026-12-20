const assert = require('node:assert/strict');
const test = require('node:test');
const AppError = require('../../../utils/energy_service/AppError');
const { createServiceRatingService } = require('./service-rating.service');

function createServiceRatingRig(overrides = {}) {
  const state = {
    request: {
      id: 'request-1',
      company_id: 'company-1',
      customer_id: 'customer-1',
      request_number: 'QS-1',
      site_id: 'site-1',
      status: 'completed',
    },
    job: { id: 21, status: 'completed', job_status: 'completed', assigned_partner_id: 8 },
    rating: null,
    partnerRatingRefreshes: 0,
    partnerSummary: null,
    audits: 0,
  };
  const client = {};
  const service = createServiceRatingService({
    AppError,
    withTransaction: (callback) => callback(client),
    serviceModel: {
      async findRequest(id, companyId) {
        return id === state.request.id && companyId === state.request.company_id
          ? state.request
          : null;
      },
      async findMarketplaceJob() {
        return state.job && { ...state.job, job_status: state.job.status };
      },
      async findMarketplaceJobForUpdate() {
        return state.job;
      },
      ...overrides.serviceModel,
    },
    customerModel: {
      async findByUserAndCompany() {
        return { id: 'customer-1' };
      },
      ...overrides.customerModel,
    },
    support: {
      companyIdOf: () => 'company-1',
      actorKind: () => 'customer',
      notFound(label) {
        throw new AppError(`${label} was not found.`, 404, 'NOT_FOUND');
      },
      async audit() {
        state.audits += 1;
      },
      ...overrides.support,
    },
    ratingRepository: {
      async findByJobId() {
        return state.rating;
      },
      async partnerSummary() {
        return state.rating
          ? { rating: state.rating.rating, rating_count: 1 }
          : state.partnerSummary || { rating: 0, rating_count: 0 };
      },
      async syncPartnerSummary(_partnerId, summary) {
        state.partnerSummary = summary;
      },
      async create(input) {
        state.rating = {
          rating: input.rating,
          feedback: input.feedback,
          created_at: '2026-12-02T00:00:00.000Z',
        };
        return state.rating;
      },
      async refreshPartnerRating(_partnerId, client) {
        state.partnerRatingRefreshes += 1;
        const summary = await this.partnerSummary(_partnerId, client);
        await this.syncPartnerSummary(_partnerId, summary, client);
        return summary;
      },
      ...overrides.ratingRepository,
    },
  });
  return { service, state };
}

test('only the requesting customer can rate an assigned, completed service', async () => {
  const { service, state } = createServiceRatingRig();
  assert.deepEqual(await service.getRating({ id: 'customer-user' }, 'request-1'), {
    eligible: true,
    rating: null,
    partnerRating: { average: 0, count: 0 },
  });

  state.request.status = 'in_progress';
  assert.equal((await service.getRating({ id: 'customer-user' }, 'request-1')).eligible, false);
  await assert.rejects(
    service.submitRating({ id: 'customer-user' }, 'request-1', { rating: 5 }, {}),
    { code: 'SERVICE_RATING_NOT_AVAILABLE' },
  );
});

test('rating is validated, saved once, and refreshes the partner aggregate', async () => {
  const { service, state } = createServiceRatingRig();
  const first = await service.submitRating(
    { id: 'customer-user' },
    'request-1',
    { rating: 4, feedback: '  Clear communication  ' },
    {},
  );
  const retry = await service.submitRating(
    { id: 'customer-user' },
    'request-1',
    { rating: 1 },
    {},
  );

  assert.deepEqual(first, {
    eligible: true,
    rating: { stars: 4, feedback: 'Clear communication', createdAt: '2026-12-02T00:00:00.000Z' },
    partnerRating: { average: 4, count: 1 },
    alreadySubmitted: false,
  });
  assert.equal(retry.alreadySubmitted, true);
  assert.equal(retry.rating.stars, 4);
  assert.deepEqual(retry.partnerRating, { average: 4, count: 1 });
  assert.equal(state.partnerRatingRefreshes, 1);
  assert.equal(state.audits, 1);
});

test('a different company member cannot submit feedback for the requester', async () => {
  const { service } = createServiceRatingRig({
    customerModel: { findByUserAndCompany: async () => ({ id: 'another-customer' }) },
  });
  await assert.rejects(
    service.submitRating({ id: 'other-user' }, 'request-1', { rating: 5 }, {}),
    { code: 'FORBIDDEN' },
  );
});

test('a company manager can rate completed work without being the requester', async () => {
  const { service, state } = createServiceRatingRig({
    support: { actorKind: () => 'manage' },
    customerModel: { findByUserAndCompany: async () => null },
  });
  const result = await service.submitRating(
    { id: 'manager-user' },
    'request-1',
    { rating: 5 },
    {},
  );
  assert.equal(result.rating.stars, 5);
  assert.equal(state.audits, 1);
});

test('rating rejects values outside the five-star range', async () => {
  const { service } = createServiceRatingRig();
  await assert.rejects(
    service.submitRating({ id: 'customer-user' }, 'request-1', { rating: 6 }, {}),
    { code: 'VALIDATION_ERROR' },
  );
});

test('rating lookup returns current partner average and review count', async () => {
  const { service, state } = createServiceRatingRig();
  state.partnerSummary = { rating: 4.25, rating_count: 4 };
  const result = await service.getRating({ id: 'customer-user' }, 'request-1');
  assert.deepEqual(result.partnerRating, { average: 4.25, count: 4 });
});

test('rating lookup returns a stable zero summary before a partner has reviews', async () => {
  const { service } = createServiceRatingRig();
  const result = await service.getRating({ id: 'customer-user' }, 'request-1');
  assert.deepEqual(result.partnerRating, { average: 0, count: 0 });
});
