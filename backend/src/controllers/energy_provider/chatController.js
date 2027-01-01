const { createChatService } = require('../../services/energy_provider/chatService');
const { asyncHandler, ok } = require('../../utils/energy_provider/apiError');
const chatSocket = require('../../services/energy_provider/chatSocket');

const service = createChatService();

const actor = (req) => ({ type: 'partner', id: req.user.id });
const openSupport = asyncHandler(async (req, res) => ok(res, 'Support chat opened', await service.openSupport(actor(req))));
const openJob = asyncHandler(async (req, res) => ok(res, 'Job chat opened', await service.openJob(actor(req), req.params.jobId)));
const list = asyncHandler(async (req, res) => ok(res, 'Chat fetched', await service.list(actor(req), req.params.type, req.params.chatId)));
const send = asyncHandler(async (req, res) => {
  const message = await service.send(actor(req), req.params.type, req.params.chatId, req.body.body, req.body.clientMsgId);
  chatSocket.emitMessage(req.params.type, req.params.chatId, message, message.recipientActor);
  ok(res, 'Message sent', message);
});
const read = asyncHandler(async (req, res) => { await service.markRead(actor(req), req.params.type, req.params.chatId); ok(res, 'Chat read', { read: true }); });
const threads = asyncHandler(async (req, res) => ok(res, 'Chats fetched', await service.listThreads(actor(req))));

module.exports = { openSupport, openJob, list, send, read, threads };
