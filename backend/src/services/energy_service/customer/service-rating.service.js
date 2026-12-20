const AppError = require('../../../utils/energy_service/AppError');
const { withTransaction } = require('../../../utils/energy_service/transaction');
const serviceModel = require('../../../models/energy_service/customer/service.model');
const customerModel = require('../../../models/energy_service/customer/customer.model');
const support = require('./support');

const MANAGE = 'customer.services.manage';

const ratingRepository = {
  async findByJobId(jobId, client) {
    const result = await client.query(
      `SELECT rating, feedback, created_at
         FROM energy_provider.job_ratings
        WHERE job_id = $1`,
      [jobId],
    );
    return result.rows[0] || null;
  },

  async create({ jobId, partnerId, customerUserId, rating, feedback }, client) {
    const result = await client.query(
      `INSERT INTO energy_provider.job_ratings
         (job_id, partner_id, customer_user_id, rating, feedback, created_at)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (job_id) DO NOTHING
       RETURNING rating, feedback, created_at`,
      [jobId, partnerId, customerUserId, rating, feedback],
    );
    return result.rows[0] || null;
  },

  async partnerSummary(partnerId, client) {
    const result = await client.query(
      `SELECT COALESCE(AVG(rating), 0)::real AS rating,
              COUNT(*)::int AS rating_count
         FROM energy_provider.job_ratings
        WHERE partner_id = $1`,
      [partnerId],
    );
    return result.rows[0] || { rating: 0, rating_count: 0 };
  },

  async syncPartnerSummary(partnerId, summary, client) {
    await client.query(
      `UPDATE energy_provider.users
          SET rating = $2,
              rating_count = $3,
              updated_at = NOW()
        WHERE id = $1`,
      [partnerId, summary.rating, summary.rating_count],
    );
  },

  async refreshPartnerRating(partnerId, client) {
    const summary = await this.partnerSummary(partnerId, client);
    await this.syncPartnerSummary(partnerId, summary, client);
    return summary;
  },
};

function presentRating(row) {
  if (!row) return null;
  return {
    stars: Number(row.rating),
    feedback: row.feedback || '',
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
}

function createServiceRatingService(dependencies = {}) {
  const transaction = dependencies.withTransaction || withTransaction;
  const requests = dependencies.serviceModel || serviceModel;
  const customers = dependencies.customerModel || customerModel;
  const helpers = dependencies.support || support;
  const ratings = dependencies.ratingRepository || ratingRepository;
  const ErrorType = dependencies.AppError || AppError;

  async function findRequestAndAuthorize(user, id, client, forUpdate = false) {
    const companyId = helpers.companyIdOf(user);
    const request = await requests.findRequest(id, companyId, client, forUpdate);
    if (!request) helpers.notFound('Service request');

    if (helpers.actorKind(user, MANAGE) !== 'manage') {
      const customer = await customers.findByUserAndCompany(user.id, companyId, client);
      if (!customer || String(customer.id) !== String(request.customer_id)) {
        throw new ErrorType('Only the requester or a company manager can rate this service.', 403, 'FORBIDDEN');
      }
    }

    return request;
  }

  async function getRating(user, id) {
    return transaction(async (client) => {
      const request = await findRequestAndAuthorize(user, id, client);
      const job = await requests.findMarketplaceJob(request.request_number, client);
      const rating = job ? await ratings.findByJobId(job.id, client) : null;
      const partnerRating = job && job.assigned_partner_id
        ? await ratings.partnerSummary(job.assigned_partner_id, client)
        : { rating: 0, rating_count: 0 };
      return {
        eligible: Boolean(
          job &&
          request.status === 'completed' &&
          job.job_status === 'completed' &&
          job.assigned_partner_id,
        ),
        rating: presentRating(rating),
        partnerRating: {
          average: Number(partnerRating.rating || 0),
          count: Number(partnerRating.rating_count || 0),
        },
      };
    });
  }

  async function submitRating(user, id, input, req) {
    const stars = input && input.rating;
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      throw new ErrorType('Choose a rating from 1 to 5 stars.', 422, 'VALIDATION_ERROR');
    }
    const feedback = input.feedback === undefined ? null : String(input.feedback).trim();
    if (feedback && feedback.length > 1000) {
      throw new ErrorType('Feedback must be 1000 characters or fewer.', 422, 'VALIDATION_ERROR');
    }

    return transaction(async (client) => {
      const request = await findRequestAndAuthorize(user, id, client, true);
      const job = await requests.findMarketplaceJobForUpdate(request.request_number, client);
      if (
        request.status !== 'completed' ||
        !job ||
        job.status !== 'completed' ||
        !job.assigned_partner_id
      ) {
        throw new ErrorType('Feedback is available after the assigned partner completes the service.', 409, 'SERVICE_RATING_NOT_AVAILABLE');
      }

      const existing = await ratings.findByJobId(job.id, client);
      if (existing) {
        const partnerRating = await ratings.refreshPartnerRating(job.assigned_partner_id, client);
        return {
          eligible: true,
          rating: presentRating(existing),
          partnerRating: {
            average: Number(partnerRating.rating || 0),
            count: Number(partnerRating.rating_count || 0),
          },
          alreadySubmitted: true,
        };
      }

      const created = await ratings.create({
        jobId: job.id,
        partnerId: job.assigned_partner_id,
        customerUserId: user.id,
        rating: stars,
        feedback: feedback || null,
      }, client);
      if (!created) {
        const concurrentRating = await ratings.findByJobId(job.id, client);
        if (!concurrentRating) {
          throw new ErrorType('The rating could not be saved. Please try again.', 503, 'SERVICE_RATING_SAVE_FAILED');
        }
        const partnerRating = await ratings.refreshPartnerRating(job.assigned_partner_id, client);
        return {
          eligible: true,
          rating: presentRating(concurrentRating),
          partnerRating: {
            average: Number(partnerRating?.rating || 0),
            count: Number(partnerRating?.rating_count || 0),
          },
          alreadySubmitted: true,
        };
      }

      const partnerRating = await ratings.refreshPartnerRating(job.assigned_partner_id, client);
      await helpers.audit(
        req,
        user,
        'customer.service.rating.submitted',
        'service_request',
        request.id,
        request.site_id,
        'Customer submitted a partner rating.',
        client,
      );
      return {
        eligible: true,
        rating: presentRating(created),
        partnerRating: {
          average: Number(partnerRating?.rating || 0),
          count: Number(partnerRating?.rating_count || 0),
        },
        alreadySubmitted: false,
      };
    });
  }

  return { getRating, submitRating };
}

const serviceRatingService = createServiceRatingService();
module.exports = { ...serviceRatingService, createServiceRatingService };
