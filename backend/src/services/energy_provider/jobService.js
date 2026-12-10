/**
 * Job marketplace facade.
 *
 * Composes the read model, the acceptance logic and the five step field
 * workflow behind one service object so the controllers stay thin and the
 * routes keep a single entry point per concern.
 */

const JobCoreService = require('./jobCoreService');
const JobAcceptService = require('./jobAcceptService');
const WorkflowService = require('./workflowService');
const { createServiceOfferDispatch } = require('./serviceOfferDispatch');

const serviceOfferDispatch = createServiceOfferDispatch({
  database: require('../../db/energy_provider/index').db,
  jobModel: require('../../models/energy_provider/JobModel'),
  userModel: require('../../models/energy_provider/UserModel'),
  responseModel: require('../../models/energy_provider/MarketplaceModels').PartnerResponseModel,
  notificationModel: require('../../models/energy_provider/MarketplaceModels').NotificationModel,
  listEligibleJobs: (user) => JobCoreService.listEligibleOpenJobs(user),
});

const JobService = {
  // ---- reads -----------------------------------------------------------
  listOpenJobs: (...args) => JobCoreService.listOpenJobs(...args),
  listEligibleOpenJobs: (...args) => JobCoreService.listEligibleOpenJobs(...args),
  dispatchJobOffers: (...args) => serviceOfferDispatch.forJobReference(...args),
  dispatchOpenJobOffersForPartner: (...args) => serviceOfferDispatch.forAvailablePartner(...args),
  processExpiredServiceOffers: (...args) => serviceOfferDispatch.processExpiredOffers(...args),
  dispatchAfterPartnerUnavailable: (...args) => serviceOfferDispatch.partnerUnavailable(...args),
  listNearbyServicePartners: (...args) => serviceOfferDispatch.listNearbyCandidatesForJob(...args),
  getJobDetail: (...args) => JobCoreService.getJobDetail(...args),
  canSeePii: (...args) => JobCoreService.canSeePii(...args),
  listMyJobs: (...args) => JobCoreService.listMyJobs(...args),
  requestMaskedCall: (...args) => JobCoreService.requestMaskedCall(...args),

  // ---- acceptance ------------------------------------------------------
  async acceptJob(...args) {
    const result = await JobAcceptService.acceptJob(...args);
    try {
      await serviceOfferDispatch.partnerUnavailable(args[0].id);
    } catch (error) {
      console.error("Could not reassign the partner's remaining service offers after acceptance:", error.message);
    }
    return result;
  },
  async declineJob(...args) {
    const result = await JobAcceptService.declineJob(...args);
    await serviceOfferDispatch.forJobReference(result.referenceId);
    return result;
  },

  // ---- five step field workflow ----------------------------------------
  workflowSteps: (...args) => WorkflowService.steps(...args),
  checkIn: (...args) => WorkflowService.checkIn(...args),
  recordLiveLocation: (...args) => WorkflowService.recordLiveLocation(...args),
  recordTripLocation: (...args) => WorkflowService.recordTripLocation(...args),
  saveDiagnosis: (...args) => WorkflowService.saveDiagnosis(...args),
  saveParts: (...args) => WorkflowService.saveParts(...args),
  submitEstimate: (...args) => WorkflowService.submitEstimate(...args),
  savePhotos: (...args) => WorkflowService.savePhotos(...args),
  requestCompletionOtp: (...args) => WorkflowService.requestCompletionOtp(...args),
  customerPaymentStatus: (...args) => WorkflowService.customerPaymentStatus(...args),
  completeDemoCustomerPayment: (...args) => WorkflowService.completeDemoCustomerPayment(...args),
  completeJob: (...args) => WorkflowService.completeJob(...args),
};

module.exports = JobService;
