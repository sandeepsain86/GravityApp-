const AppError = require('../../../utils/energy_service/AppError');
const { withTransaction } = require('../../../utils/energy_service/transaction');
const serviceModel = require('../../../models/energy_service/customer/service.model');
const customerModel = require('../../../models/energy_service/customer/customer.model');
const support = require('./support');
const { readPartnerSummary, refreshPartnerSummary } = require('../../../models/partner-rating-summary');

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

  partnerSummary: readPartnerSummary,
  refreshPartnerRating: refreshPartnerSummary,

  async findPending(companyId, customerId, client) {
    const { rows } = await client.query(
      `SELECT request.id, request.request_number AS reference, partner.full_name AS "partnerName"
         FROM public.service_requests request
         JOIN energy_provider.jobs job ON job.reference_id = request.request_number
         JOIN energy_provider.users partner ON partner.id = job.assigned_partner_id
        WHERE request.company_id = $1 AND request.customer_id = $2
          AND request.status = 'completed' AND job.status = 'completed'
          AND NOT EXISTS (SELECT 1 FROM energy_provider.job_ratings rating WHERE rating.job_id = job.id)
        ORDER BY job.completed_at DESC NULLS LAST, job.id DESC
        LIMIT 1`,
      [companyId, customerId],
    );
    return rows[0] || null;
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

  async function getPendingRating(user) {
    return transaction(async (client) => {
      const companyId = helpers.companyIdOf(user);
      const customer = await customers.findByUserAndCompany(user.id, companyId, client);
      return { pending: customer ? await ratings.findPending(companyId, customer.id, client) : null };
    });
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
      const unlocked = await findRequestAndAuthorize(user, id, client);
      const job = await requests.findMarketplaceJobForUpdate(unlocked.request_number, client);
      const request = await findRequestAndAuthorize(user, id, client, true);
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
        const partnerRating = await ratings.partnerSummary(job.assigned_partner_id, client);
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

  return { getPendingRating, getRating, submitRating };
}

const serviceRatingService = createServiceRatingService();
module.exports = { ...serviceRatingService, createServiceRatingService };
