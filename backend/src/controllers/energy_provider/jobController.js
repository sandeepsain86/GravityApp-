/**
 * Job marketplace controller.
 *
 * All handlers are thin: they pull the authenticated partner from `req.user`
 * (already loaded from the database by the auth middleware) and hand off to
 * the service layer.
 */

const JobService = require('../../services/energy_provider/jobService');
const DeliveryService = require('../../services/energy_provider/deliveryService');
const WorkshopService = require('../../services/energy_provider/workshopService');
const JobCommunicationService = require('../../services/energy_provider/jobCommunicationService');
const JobMilestoneService = require('../../services/energy_provider/jobMilestoneService');
const { asyncHandler, ok } = require('../../utils/energy_provider/apiError');

/** GET /api/v1/jobs/open - open requests for this partner's marketplace. */
const listOpenJobs = asyncHandler(async (req, res) =>
  ok(res, 'Open jobs fetched', await JobService.listOpenJobs(req.user))
);

/** GET /api/v1/jobs/mine - jobs assigned to this partner. */
const listMyJobs = asyncHandler(async (req, res) =>
  ok(res, 'Assigned jobs fetched', await JobService.listMyJobs(req.user))
);

/** GET /api/v1/jobs/:id - full job detail including the workflow. */
const getJob = asyncHandler(async (req, res) =>
  ok(res, 'Job fetched', await JobService.getJobDetail(req.user, req.params.id))
);

/** POST /api/v1/jobs/:id/accept - claim the job. */
const acceptJob = asyncHandler(async (req, res) =>
  ok(res, 'Job accepted', await JobService.acceptJob(req.user, req.params.id))
);

/** POST /api/v1/jobs/:id/decline - decline the offer. */
const declineJob = asyncHandler(async (req, res) =>
  ok(res, 'Job declined', await JobService.declineJob(req.user, req.params.id, req.body || {}))
);

/** GET /api/v1/jobs/workflow/steps - the five step definitions. */
const listWorkflowSteps = asyncHandler(async (req, res) =>
  ok(res, 'Workflow steps fetched', JobService.workflowSteps())
);

/** POST /api/v1/jobs/:id/workflow/check-in */
const checkIn = asyncHandler(async (req, res) =>
  ok(res, 'Checked in at site', await JobService.checkIn(req.user, req.params.id, req.body || {}))
);

const checkArrival = asyncHandler(async (req, res) =>
  ok(res, 'Arrival eligibility checked', await JobService.checkArrival(req.user, req.params.id, req.body || {}))
);

const requestCancellation = asyncHandler(async (req, res) =>
  ok(res, 'Cancellation request processed', await JobService.requestCancellation(req.user, req.params.id, req.body || {}))
);

const requestExpertAssistance = asyncHandler(async (req, res) =>
  ok(res, 'Expert assistance requested', await JobService.requestExpertAssistance(req.user, req.params.id, req.body || {}))
);

const getCancellationCase = asyncHandler(async (req, res) =>
  ok(res, 'Cancellation status fetched', await JobService.cancellationCase(req.user, req.params.id))
);

const submitCancellationFeedback = asyncHandler(async (req, res) =>
  ok(res, 'Settlement feedback submitted', await JobService.submitCancellationFeedback(req.user, req.params.id, req.body || {}))
);

/** POST /api/v1/jobs/:id/workflow/location */
const recordLiveLocation = asyncHandler(async (req, res) =>
  ok(res, 'Live location updated', await JobService.recordLiveLocation(req.user, req.params.id, req.body || {}))
);

const recordTripLocation = asyncHandler(async (req, res) =>
  ok(res, 'Trip location updated', await JobService.recordTripLocation(req.user, req.params.id, req.body || {}))
);

/** POST /api/v1/jobs/:id/workflow/diagnosis */
const saveDiagnosis = asyncHandler(async (req, res) =>
  ok(res, 'Diagnosis saved', await JobService.saveDiagnosis(req.user, req.params.id, req.body || {}))
);

/** POST /api/v1/jobs/:id/workflow/parts */
const saveParts = asyncHandler(async (req, res) =>
  ok(res, 'Parts saved', await JobService.saveParts(req.user, req.params.id, req.body || {}))
);

/** POST /api/v1/jobs/:id/workflow/estimate */
const submitEstimate = asyncHandler(async (req, res) =>
  ok(res, 'Estimate submitted for customer approval', await JobService.submitEstimate(req.user, req.params.id, req.body || {}))
);

/** POST /api/v1/jobs/:id/workflow/photos */
const savePhotos = asyncHandler(async (req, res) =>
  ok(res, 'Photos saved', await JobService.savePhotos(req.user, req.params.id, req.body || {}))
);

/** POST /api/v1/jobs/:id/workflow/request-signoff-otp */
const requestCompletionOtp = asyncHandler(async (req, res) =>
  ok(res, 'Customer sign-off code requested', await JobService.requestCompletionOtp(req.user, req.params.id, req))
);

const requestStartOtp = asyncHandler(async (req, res) =>
  ok(res, 'Customer start code requested', await JobService.requestStartOtp(req.user, req.params.id, req))
);

const verifyStartOtp = asyncHandler(async (req, res) =>
  ok(res, 'Start OTP verified', await JobService.verifyStartOtp(req.user, req.params.id, req.body || {}, req))
);

const markCustomerUnreachable = asyncHandler(async (req, res) =>
  ok(res, 'Customer unreachable proof saved', await JobService.markCustomerUnreachable(req.user, req.params.id, req.body || {}))
);

const customerPaymentStatus = asyncHandler(async (req, res) =>
  ok(res, 'Customer payment status fetched', await JobService.customerPaymentStatus(req.user, req.params.id))
);

const completeDemoCustomerPayment = asyncHandler(async (req, res) =>
  ok(res, 'Demo customer payment completed without a charge', await JobService.completeDemoCustomerPayment(req.user, req.params.id))
);

/** POST /api/v1/jobs/:id/workflow/complete - sign off and close the job. */
const completeJob = asyncHandler(async (req, res) =>
  ok(res, 'Job completed', await JobService.completeJob(req.user, req.params.id, req.body || {}, req))
);

/** POST /api/v1/jobs/:id/masked-call - open a protected call session (GAP-01). */
const maskedCall = asyncHandler(async (req, res) =>
  ok(res, 'Masked call session opened', await JobService.requestMaskedCall(req.user, req.params.id))
);

const listMessages = asyncHandler(async (req, res) =>
  ok(res, 'Job messages fetched', await JobCommunicationService.listMessages(
    { type: 'partner', id: req.user.id },
    req.params.id,
  ))
);

const sendMessage = asyncHandler(async (req, res) =>
  ok(res, 'Job message sent', await JobCommunicationService.sendMessage(
    { type: 'partner', id: req.user.id },
    req.params.id,
    req.body.body,
  ))
);

const blockConversation = asyncHandler(async (req, res) =>
  ok(res, 'Conversation block updated', await JobCommunicationService.setBlocked(
    { type: 'partner', id: req.user.id },
    req.params.id,
    req.body.blocked,
  ))
);

const reportConversation = asyncHandler(async (req, res) =>
  ok(res, 'Conversation report submitted', await JobCommunicationService.reportMessage(
    { type: 'partner', id: req.user.id },
    req.params.id,
    req.body.reason,
  ))
);

const getJobSchedule = asyncHandler(async (req, res) =>
  ok(res, 'Job schedule fetched', await JobMilestoneService.partnerTimeline(req.user, req.params.id))
);

const proposeJobSchedule = asyncHandler(async (req, res) =>
  ok(res, 'Schedule proposal submitted for customer approval', await JobMilestoneService.proposeSchedule(
    req.user,
    req.params.id,
    req.body || {},
  ))
);

const updateScheduleDayProgress = asyncHandler(async (req, res) =>
  ok(res, 'Work day progress updated', await JobMilestoneService.recordDailyProgress(
    req.user,
    req.params.id,
    req.params.dayId,
    req.body || {},
  ))
);

const requestMilestonePayment = asyncHandler(async (req, res) =>
  ok(res, 'Milestone payment requested', await JobMilestoneService.markMilestoneDue(
    req.user,
    req.params.id,
    req.params.milestoneId,
    req.body && req.body.note,
  ))
);
// ---- delivery -----------------------------------------------------------

/** GET /api/v1/delivery/open */
const listOpenDeliveryJobs = asyncHandler(async (req, res) =>
  ok(res, 'Open delivery jobs fetched', await DeliveryService.listOpenJobs(req.user))
);

/** POST /api/v1/delivery/:id/accept */
const acceptDelivery = asyncHandler(async (req, res) =>
  ok(res, 'Delivery job accepted', await DeliveryService.acceptJob(req.user, req.params.id))
);

/** POST /api/v1/delivery/:id/arrival - confirm pickup or drop. */
const confirmArrival = asyncHandler(async (req, res) =>
  ok(res, 'Arrival confirmed', await DeliveryService.confirmArrival(req.user, req.params.id, req.body || {}))
);

/** POST /api/v1/delivery/:id/complete */
const completeDelivery = asyncHandler(async (req, res) =>
  ok(res, 'Delivery completed', await DeliveryService.completeDelivery(req.user, req.params.id))
);

// ---- workshop -----------------------------------------------------------

/** POST /api/v1/jobs/:id/stage - advance a workshop / panel job. */
const advanceStage = asyncHandler(async (req, res) =>
  ok(res, 'Stage advanced', await WorkshopService.advanceStage(req.user, req.params.id, req.body || {}))
);

/** POST /api/v1/jobs/:id/workshop/complete */
const completeWorkshopJob = asyncHandler(async (req, res) =>
  ok(res, 'Workshop job completed', await WorkshopService.completeJob(req.user, req.params.id, req.body || {}))
);

module.exports = {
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
  listOpenDeliveryJobs,
  acceptDelivery,
  confirmArrival,
  completeDelivery,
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
};
