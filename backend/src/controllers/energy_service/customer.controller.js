const amc = require('../../services/energy_service/customer/amc.service');
const repair = require('../../services/energy_service/customer/repair.service');
const project = require('../../services/energy_service/customer/project.service');
const services = require('../../services/energy_service/customer/service.service');
const servicePayments = require('../../services/energy_service/customer/service-payment.service');
const JobMilestoneService = require('../../services/energy_provider/jobMilestoneService');
const attachments = require('../../services/energy_service/customer/attachment.service');
const disputes = require('../../services/energy_provider/disputesService');
const { sendSuccess } = require('../../utils/energy_service/response');

async function listAmcContracts(req, res) {
  sendSuccess(res, await amc.listContracts(req.user, req.query));
}

async function getAmcContract(req, res) {
  sendSuccess(res, await amc.getContract(req.user, req.params.id));
}

async function createAmcContract(req, res) {
  sendSuccess(res, await amc.createContract(req.user, req.body, req), 201, 'AMC contract created.');
}

async function updateAmcContract(req, res) {
  sendSuccess(res, await amc.updateContract(req.user, req.params.id, req.body, req));
}

async function setAmcContractStatus(req, res) {
  sendSuccess(res, await amc.changeContractStatus(req.user, req.params.id, req.body, req));
}

async function listAmcRequests(req, res) {
  sendSuccess(res, await amc.listRequests(req.user, req.query));
}

async function getAmcRequest(req, res) {
  sendSuccess(res, await amc.getRequest(req.user, req.params.id));
}

async function createAmcRequest(req, res) {
  const result = await amc.createRequest(req.user, req.body, req);
  sendSuccess(res, result, 201, result.confirmation ? 'AMC request submitted.' : 'AMC request saved.');
}

async function updateAmcRequest(req, res) {
  sendSuccess(res, await amc.updateRequest(req.user, req.params.id, req.body, req));
}

async function submitAmcRequest(req, res) {
  sendSuccess(res, await amc.submitRequest(req.user, req.params.id, req), 200, 'AMC request submitted.');
}

async function cancelAmcRequest(req, res) {
  sendSuccess(res, await amc.cancelRequest(req.user, req.params.id, req.body, req));
}

async function setAmcRequestStatus(req, res) {
  sendSuccess(res, await amc.changeRequestStatus(req.user, req.params.id, req.body, req));
}

async function amcRequestHistory(req, res) {
  sendSuccess(res, await amc.requestHistory(req.user, req.params.id));
}

async function listReschedules(req, res) {
  sendSuccess(res, await amc.listReschedules(req.user, req.query));
}

async function getReschedule(req, res) {
  sendSuccess(res, await amc.getReschedule(req.user, req.params.id));
}

async function createReschedule(req, res) {
  sendSuccess(res, await amc.createReschedule(req.user, req.body, req), 201, 'Reschedule requested.');
}

async function reviewReschedule(req, res) {
  sendSuccess(res, await amc.reviewReschedule(req.user, req.params.id, req.body, req));
}

async function cancelReschedule(req, res) {
  sendSuccess(res, await amc.cancelReschedule(req.user, req.params.id, req.body, req));
}

async function listDevices(req, res) {
  sendSuccess(res, await repair.listDevices(req.user, req.query));
}

async function getDevice(req, res) {
  sendSuccess(res, await repair.getDevice(req.user, req.params.id));
}

async function createDevice(req, res) {
  sendSuccess(res, await repair.createDevice(req.user, req.body, req), 201, 'Device registered.');
}

async function updateDevice(req, res) {
  sendSuccess(res, await repair.updateDevice(req.user, req.params.id, req.body, req));
}

async function listTickets(req, res) {
  sendSuccess(res, await repair.listTickets(req.user, req.query));
}

async function getTicket(req, res) {
  sendSuccess(res, await repair.getTicket(req.user, req.params.id));
}

async function createTicket(req, res) {
  const result = await repair.createTicket(req.user, req.body, req);
  sendSuccess(res, result, 201, result.confirmation ? 'Repair ticket submitted.' : 'Repair ticket saved.');
}

async function updateTicket(req, res) {
  sendSuccess(res, await repair.updateTicket(req.user, req.params.id, req.body, req));
}

async function submitTicket(req, res) {
  sendSuccess(res, await repair.submitTicket(req.user, req.params.id, req), 200, 'Repair ticket submitted.');
}

async function cancelTicket(req, res) {
  sendSuccess(res, await repair.cancelTicket(req.user, req.params.id, req.body, req));
}

async function setTicketStatus(req, res) {
  sendSuccess(res, await repair.changeTicketStatus(req.user, req.params.id, req.body, req));
}

async function ticketHistory(req, res) {
  sendSuccess(res, await repair.ticketHistory(req.user, req.params.id));
}

async function getRepairRating(req, res) {
  sendSuccess(res, await repair.getRepairRating(req.user, req.params.id));
}

async function submitRepairRating(req, res) {
  const result = await repair.submitRepairRating(req.user, req.params.id, req.body, req);
  sendSuccess(res, result, result.alreadySubmitted ? 200 : 201);
}

async function listProjectCategories(req, res) {
  sendSuccess(res, await project.listCategories(req.user));
}

async function listProjectRequests(req, res) {
  sendSuccess(res, await project.listRequests(req.user, req.query));
}

async function getProjectRequest(req, res) {
  sendSuccess(res, await project.getRequest(req.user, req.params.id));
}

async function createProjectRequest(req, res) {
  const result = await project.createRequest(req.user, req.body, req);
  sendSuccess(res, result, 201, result.confirmation ? 'Project request submitted.' : 'Project request saved.');
}

async function updateProjectRequest(req, res) {
  sendSuccess(res, await project.updateRequest(req.user, req.params.id, req.body, req));
}

async function submitProjectRequest(req, res) {
  sendSuccess(res, await project.submitRequest(req.user, req.params.id, req), 200, 'Project request submitted.');
}

async function cancelProjectRequest(req, res) {
  sendSuccess(res, await project.cancelRequest(req.user, req.params.id, req.body, req));
}

async function setProjectStatus(req, res) {
  sendSuccess(res, await project.changeRequestStatus(req.user, req.params.id, req.body, req));
}

async function projectHistory(req, res) {
  sendSuccess(res, await project.requestHistory(req.user, req.params.id));
}

async function listServiceCategories(req, res) {
  sendSuccess(res, await services.listCategories(req.user));
}

async function listServiceAvailability(req, res) {
  sendSuccess(res, await services.listAvailability(req.user, req.query));
}

async function categoryServices(req, res) {
  sendSuccess(res, await services.categoryServices(req.user, req.params.categoryId));
}

async function listServiceRequests(req, res) {
  sendSuccess(res, await services.listRequests(req.user, req.query));
}

async function getServiceRequest(req, res) {
  sendSuccess(res, await services.getRequest(req.user, req.params.id));
}

async function getServiceCancellationEstimate(req, res) {
  sendSuccess(res, await services.getCancellationEstimate(req.user, req.params.id));
}

async function getCancellationRecoveryBalance(req, res) {
  sendSuccess(res, await services.getCancellationRecoveryBalance(req.user));
}

async function getServiceCancellationCase(req, res) {
  sendSuccess(res, await services.getCancellationCase(req.user, req.params.id));
}

async function createServiceCancellationCase(req, res) {
  sendSuccess(
    res,
    await services.createCancellationCase(req.user, req.params.id, req.body, req),
    201,
    'Cancellation request submitted.',
  );
}

async function estimateServiceCancellationCase(req, res) {
  sendSuccess(
    res,
    await services.estimateCancellationCase(req.user, req.params.id, req.params.caseId, req.body),
  );
}

async function decideServiceCancellationCase(req, res) {
  sendSuccess(
    res,
    await services.decideCancellationCase(req.user, req.params.id, req.params.caseId, req.body, req),
  );
}

async function completeDemoServiceCancellationPayment(req, res) {
  sendSuccess(
    res,
    await services.completeDemoCancellationPayment(
      req.user,
      req.params.id,
      req.params.caseId,
      req.body,
      req,
    ),
    200,
    'Cancellation demo payment processed.',
  );
}

async function disputeServiceCancellation(req, res) {
  sendSuccess(
    res,
    await services.disputeCancellation(req.user, req.params.id, req.params.caseId, req.body, req),
    201,
    'Cancellation dispute submitted.',
  );
}

async function submitServiceCancellationFeedback(req, res) {
  sendSuccess(
    res,
    await services.submitCancellationFeedback(req.user, req.params.id, req.params.caseId, req.body),
  );
}

async function getPendingServiceRating(req, res) {
  sendSuccess(res, await services.getPendingServiceRating(req.user));
}

async function getServiceRating(req, res) {
  sendSuccess(res, await services.getServiceRating(req.user, req.params.id));
}

async function submitServiceRating(req, res) {
  const result = await services.submitServiceRating(req.user, req.params.id, req.body, req);
  sendSuccess(res, result, result.alreadySubmitted ? 200 : 201);
}

async function getServiceLiveLocation(req, res) {
  sendSuccess(res, await services.getLiveLocation(req.user, req.params.id));
}

async function getNearbyServicePartners(req, res) {
  sendSuccess(res, await services.getNearbyPartners(req.user, req.params.id));
}

async function listServiceMessages(req, res) {
  sendSuccess(res, await services.listJobMessages(req.user, req.params.id));
}

async function sendServiceMessage(req, res) {
  sendSuccess(res, await services.sendJobMessage(req.user, req.params.id, req.body.body), 201);
}

async function blockServiceConversation(req, res) {
  sendSuccess(res, await services.setJobConversationBlock(req.user, req.params.id, req.body.blocked));
}

async function reportServiceConversation(req, res) {
  sendSuccess(res, await services.reportJobConversation(req.user, req.params.id, req.body.reason), 201);
}

async function createServiceRequest(req, res) {
  const result = await services.createRequest(req.user, req.body, req);
  sendSuccess(res, result, 201, 'Service request submitted.');
}

async function decideServiceQuote(req, res) {
  sendSuccess(res, await services.decideQuote(req.user, req.params.id, req.body, req));
}

async function getServicePayment(req, res) {
  sendSuccess(res, await servicePayments.getPaymentState(req.user, req.params.id));
}

async function getServiceSignoffOtp(req, res) {
  sendSuccess(res, await services.getSignoffOtp(req.user, req.params.id));
}

async function getServiceStartOtp(req, res) {
  sendSuccess(res, await services.getStartOtp(req.user, req.params.id));
}

async function rebookServiceRequest(req, res) {
  const created = await services.rebookRequest(req.user, req.params.id, req.body, req);
  const presented = await services.getRequest(req.user, created.serviceRequest.id);
  sendSuccess(res, { ...presented, bookingKind: created.bookingKind, preferredPartnerId: created.preferredPartnerId }, 201, 'Follow-up booking created.');
}

async function createServicePaymentLink(req, res) {
  sendSuccess(res, await servicePayments.createPaymentLink(req.user, req.params.id), 201, 'Payment link is ready.');
}

async function completeDemoServicePayment(req, res) {
  sendSuccess(res, await servicePayments.completeDemoPayment(req.user, req.params.id), 200, 'Demo payment completed without a charge.');
}

async function completeDemoServiceTravelPayment(req, res) {
  sendSuccess(
    res,
    await services.completeTravelFeePayment(req.user, req.params.id, req),
    200,
    'Demo visit-fee payment completed without a charge.',
  );
}

async function getServiceSchedule(req, res) {
  sendSuccess(res, await JobMilestoneService.customerTimeline(req.user, req.params.id));
}

async function decideServiceSchedule(req, res) {
  sendSuccess(res, await JobMilestoneService.respondToProposal(
    req.user,
    req.params.id,
    req.params.proposalId,
    req.body.decision,
    req.body.reason,
  ));
}

async function getServiceMilestonePayment(req, res) {
  sendSuccess(res, await servicePayments.getMilestonePaymentState(
    req.user,
    req.params.id,
    req.params.milestoneId,
  ));
}

async function createServiceMilestonePaymentLink(req, res) {
  sendSuccess(res, await servicePayments.createMilestonePaymentLink(
    req.user,
    req.params.id,
    req.params.milestoneId,
  ), 201, 'Milestone payment link is ready.');
}

async function completeDemoServiceMilestonePayment(req, res) {
  sendSuccess(res, await servicePayments.completeDemoMilestonePayment(
    req.user,
    req.params.id,
    req.params.milestoneId,
  ), 200, 'Demo milestone payment completed without a charge.');
}

async function cancelServiceRequest(req, res) {
  sendSuccess(res, await services.cancelRequest(req.user, req.params.id, req.body, req));
}

async function setServiceStatus(req, res) {
  sendSuccess(res, await services.changeStatus(req.user, req.params.id, req.body, req));
}

async function serviceRequestHistory(req, res) {
  sendSuccess(res, await services.requestHistory(req.user, req.params.id));
}

async function listDisputeCases(req, res) {
  sendSuccess(res, await disputes.listCustomerCases(req.user));
}

async function raiseDisputeCase(req, res) {
  sendSuccess(res, await disputes.raiseCustomerCase(req.user, req.body), 201, 'Dispute case submitted.');
}

async function createAttachment(req, res) {
  const result = await attachments.register(req.user, req.body, req);
  sendSuccess(res, result, 201, result.attachment.contentUrl ? 'Attachment uploaded and saved.' : 'Attachment reference saved.');
}

async function listAttachments(req, res) {
  sendSuccess(res, await attachments.list(req.user, req.query));
}

async function getAttachmentContent(req, res) {
  const file = await attachments.openContent(req.user, req.params.id);
  res.set({
    'Cache-Control': 'private, no-store',
    'Content-Disposition': `attachment; filename="${file.downloadName}"`,
    'Content-Length': file.byteSize,
    'Content-Type': file.mimeType,
    'X-Content-Type-Options': 'nosniff',
  });
  file.stream.pipe(res);
}

module.exports = {
  listAmcContracts,
  getAmcContract,
  createAmcContract,
  updateAmcContract,
  setAmcContractStatus,
  listAmcRequests,
  getAmcRequest,
  createAmcRequest,
  updateAmcRequest,
  submitAmcRequest,
  cancelAmcRequest,
  setAmcRequestStatus,
  amcRequestHistory,
  listReschedules,
  getReschedule,
  createReschedule,
  reviewReschedule,
  cancelReschedule,
  listDevices,
  getDevice,
  createDevice,
  updateDevice,
  listTickets,
  getTicket,
  createTicket,
  updateTicket,
  submitTicket,
  cancelTicket,
  setTicketStatus,
  ticketHistory,
  getRepairRating,
  submitRepairRating,
  listProjectCategories,
  listProjectRequests,
  getProjectRequest,
  createProjectRequest,
  updateProjectRequest,
  submitProjectRequest,
  cancelProjectRequest,
  setProjectStatus,
  projectHistory,
  listServiceCategories,
  listServiceAvailability,
  categoryServices,
  listServiceRequests,
  getServiceRequest,
  getServiceCancellationEstimate,
  getCancellationRecoveryBalance,
  getServiceCancellationCase,
  createServiceCancellationCase,
  estimateServiceCancellationCase,
  decideServiceCancellationCase,
  completeDemoServiceCancellationPayment,
  disputeServiceCancellation,
  submitServiceCancellationFeedback,
  getPendingServiceRating,
  getServiceRating,
  submitServiceRating,
  getServiceLiveLocation,
  getNearbyServicePartners,
  listServiceMessages,
  sendServiceMessage,
  blockServiceConversation,
  reportServiceConversation,
  createServiceRequest,
  decideServiceQuote,
  getServicePayment,
  getServiceSignoffOtp,
  getServiceStartOtp,
  rebookServiceRequest,
  createServicePaymentLink,
  completeDemoServicePayment,
  completeDemoServiceTravelPayment,
  getServiceSchedule,
  decideServiceSchedule,
  getServiceMilestonePayment,
  createServiceMilestonePaymentLink,
  completeDemoServiceMilestonePayment,
  cancelServiceRequest,
  setServiceStatus,
  serviceRequestHistory,
  listDisputeCases,
  raiseDisputeCase,
  createAttachment,
  listAttachments,
  getAttachmentContent,
};
