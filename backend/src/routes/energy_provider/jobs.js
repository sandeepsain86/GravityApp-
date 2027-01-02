const express = require('express');
const router = express.Router();
const { authenticate, requireApprovedPartner } = require('../../middleware/energy_provider/auth');
const { validate } = require('../../middleware/energy_provider/validate');
const schemas = require('../../validators/energy_provider/job.validator');
const {
  listOpenJobs,
  listMyJobs,
  getJob,
  acceptJob,
  declineJob,
  listWorkflowSteps,
  checkIn,
  checkArrival,
  requestCancellation,
  requestExpertAssistance,
  getCancellationCase,
  submitCancellationFeedback,
  recordLiveLocation,
  recordTripLocation,
  saveDiagnosis,
  saveParts,
  submitEstimate,
  savePhotos,
  requestCompletionOtp,
  requestStartOtp,
  verifyStartOtp,
  markCustomerUnreachable,
  customerPaymentStatus,
  completeDemoCustomerPayment,
  completeJob,
  advanceStage,
  completeWorkshopJob,
  maskedCall,
  listMessages,
  sendMessage,
  blockConversation,
  reportConversation,
  getJobSchedule,
  proposeJobSchedule,
  updateScheduleDayProgress,
  requestMilestonePayment,
} = require('../../controllers/energy_provider/jobController');
router.use(authenticate);
router.use(requireApprovedPartner);
// Reads
router.get('/open', listOpenJobs);
router.get('/mine', listMyJobs);
router.get('/workflow/steps', listWorkflowSteps);
router.get('/:id', getJob);
router.get('/:id/customer-payment', customerPaymentStatus);
router.post('/:id/customer-demo-payment', completeDemoCustomerPayment);
// Acceptance
router.post('/:id/accept', validate(schemas.emptyJob), acceptJob);
router.post('/:id/decline', validate(schemas.emptyJob), declineJob);
// Five step field workflow
router.post('/:id/workflow/check-in', validate(schemas.locationBody), checkIn);
router.post('/:id/workflow/arrival-check', validate(schemas.locationBody), checkArrival);
router.post('/:id/workflow/request-start-otp', validate(schemas.emptyJob), requestStartOtp);
router.post('/:id/workflow/verify-start-otp', validate(schemas.startOtpBody), verifyStartOtp);
router.post('/:id/workflow/customer-unreachable', validate(schemas.unreachableBody), markCustomerUnreachable);
router.get('/:id/cancellation', getCancellationCase);
router.post('/:id/cancellation', validate(schemas.reasonBody), requestCancellation);
router.post('/:id/cancellation/feedback', submitCancellationFeedback);
router.post('/:id/expert-assistance', requestExpertAssistance);
router.post('/:id/workflow/location', recordLiveLocation);
router.post('/:id/trip-location', recordTripLocation);
router.post('/:id/workflow/diagnosis', saveDiagnosis);
router.post('/:id/workflow/parts', saveParts);
router.post('/:id/workflow/estimate', submitEstimate);
router.post('/:id/workflow/photos', savePhotos);
router.post('/:id/workflow/request-signoff-otp', requestCompletionOtp);
router.post('/:id/workflow/complete', completeJob);
// Masked calling (GAP-01) - must come before generic /:id routes matter less for POST, keep grouped here
router.post('/:id/masked-call', maskedCall);
router.get('/:id/messages', listMessages);
router.post('/:id/messages', sendMessage);
router.post('/:id/messages/block', blockConversation);
router.post('/:id/messages/report', reportConversation);
router.get('/:id/schedule', getJobSchedule);
router.post('/:id/schedule/proposals', proposeJobSchedule);
router.post('/:id/schedule/days/:dayId/progress', updateScheduleDayProgress);
router.post('/:id/schedule/milestones/:milestoneId/payment-due', requestMilestonePayment);
// Workshop / panel stage machine
router.post('/:id/stage', advanceStage);
router.post('/:id/workshop/complete', completeWorkshopJob);
module.exports = router;
