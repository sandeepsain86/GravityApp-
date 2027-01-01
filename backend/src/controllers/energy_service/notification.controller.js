const notificationService = require('../../services/energy_service/notification.service');
const { sendSuccess } = require('../../utils/energy_service/response');
const userModel = require('../../models/energy_service/user.model');
const AppError = require('../../utils/energy_service/AppError');

async function list(req, res) {
  sendSuccess(res, await notificationService.list(req.user));
}

async function markRead(req, res) {
  sendSuccess(res, await notificationService.markRead(req.user, req.params.id));
}

async function registerPushToken(req, res) {
  const token = String(req.body && req.body.token || '').trim();
  if (!token) throw new AppError('Push token is required', 400, 'VALIDATION_ERROR');
  await userModel.updatePushToken(req.user.id, token);
  sendSuccess(res, { registered: true });
}

async function deletePushToken(req, res) {
  await userModel.updatePushToken(req.user.id, null);
  sendSuccess(res, { deleted: true });
}

module.exports = { list, markRead, registerPushToken, deletePushToken };
