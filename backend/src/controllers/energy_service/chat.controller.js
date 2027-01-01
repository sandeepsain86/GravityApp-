const { createChatService } = require('../../services/energy_provider/chatService');
const { sendSuccess } = require('../../utils/energy_service/response');
const { asyncHandler } = require('../../utils/energy_service/asyncHandler');
const chatSocket = require('../../services/energy_provider/chatSocket');
const customerService = require('../../services/energy_service/customer/service.service');

const service = createChatService();
const actor = (req) => ({ type: 'customer', id: req.user.id });
const openSupport = asyncHandler(async (req, res) => sendSuccess(res, await service.openSupport(actor(req))));
const openJob = asyncHandler(async (req, res) => {
  const raw = String(req.params.jobId || '').replace(/^qs:/, '');
  const jobId = /^\d+$/.test(raw) ? raw : await customerService.customerConversationJob(req.user, raw);
  sendSuccess(res, await service.openJob(actor(req), jobId));
});
const list = asyncHandler(async (req, res) => sendSuccess(res, await service.list(actor(req), req.params.type, req.params.chatId)));
const send = asyncHandler(async (req, res) => {
  const message = await service.send(actor(req), req.params.type, req.params.chatId, req.body.body, req.body.clientMsgId);
  chatSocket.emitMessage(req.params.type, req.params.chatId, message, message.recipientActor);
  sendSuccess(res, message);
});
const read = asyncHandler(async (req, res) => {
  await service.markRead(actor(req), req.params.type, req.params.chatId);
  sendSuccess(res, { read: true });
});
const threads = asyncHandler(async (req, res) => sendSuccess(res, await service.listThreads(actor(req))));

module.exports = { openSupport, openJob, list, send, read, threads };
