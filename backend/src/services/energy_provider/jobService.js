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
  jobModel: require('../../models/energy_provider/JobModel'),
  userModel: require('../../models/energy_provider/UserModel'),
  listEligibleJobs: (user) => JobCoreService.listEligibleOpenJobs(user),
});

const JobService = {
  // ---- reads -----------------------------------------------------------
  listOpenJobs: (...args) => JobCoreService.listOpenJobs(...args),
  listEligibleOpenJobs: (...args) => JobCoreService.listEligibleOpenJobs(...args),
  listNearbyServicePartners: (...args) => serviceOfferDispatch.listNearbyCandidatesForJob(...args),
  getJobDetail: (...args) => JobCoreService.getJobDetail(...args),
  canSeePii: (...args) => JobCoreService.canSeePii(...args),
  listMyJobs: (...args) => JobCoreService.listMyJobs(...args),
  requestMaskedCall: (...args) => JobCoreService.requestMaskedCall(...args),

  // ---- acceptance ------------------------------------------------------
  acceptJob: (...args) => JobAcceptService.acceptJob(...args),
  declineJob: (...args) => JobAcceptService.declineJob(...args),

  // ---- five step field workflow ----------------------------------------
  workflowSteps: (...args) => WorkflowService.steps(...args),
  checkArrival: (...args) => WorkflowService.arrivalEligibility(...args),
  requestCancellation: (...args) => WorkflowService.requestCancellation(...args),
  requestExpertAssistance: (...args) => WorkflowService.requestExpertAssistance(...args),
  cancellationCase: (...args) => WorkflowService.cancellationCase(...args),
  submitCancellationFeedback: (...args) => WorkflowService.submitCancellationFeedback(...args),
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
  requestStartOtp: (...args) => require('../energy_service/customer/service-trust.service').requestStartOtp(...args),
  verifyStartOtp: (...args) => require('../energy_service/customer/service-trust.service').verifyStartOtp(...args),
  markCustomerUnreachable: (...args) => require('../energy_service/customer/service-trust.service').markCustomerUnreachable(...args),
};

module.exports = JobService;
