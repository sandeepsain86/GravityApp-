const { createChatService } = require('../../../services/energy_provider/chatService');
const chatSocket = require('../../../services/energy_provider/chatSocket');

const service = createChatService();
const admin = (req) => ({ type: 'admin', id: req.authUser.id });

async function list(req, res) {
  res.json(await service.listAdminSupport());
}

async function open(req, res) {
  res.json(await service.openSupportAdmin(req.body && req.body.kind, req.body && req.body.id));
}

async function messages(req, res) {
  res.json(await service.list(admin(req), 'support', req.params.chatId));
}

async function send(req, res) {
  const message = await service.send(admin(req), 'support', req.params.chatId, req.body.body, req.body.clientMsgId);
  chatSocket.emitMessage('support', req.params.chatId, message, message.recipientActor);
  res.json(message);
}

module.exports = { list, open, messages, send };
