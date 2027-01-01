const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('../../config/energy_provider/env');
const tokenService = require('../energy_service/token.service');
const sessionModel = require('../../models/energy_service/session.model');
const customerUser = require('../../models/energy_service/user.model');
const partnerUser = require('../../models/energy_provider/UserModel');
const { createChatService } = require('./chatService');
const chatPresence = require('./chatPresence');

const chatService = createChatService();
let io;

function actorKey(actor) {
  return `${actor.type}:${actor.id}`;
}

async function socketActor(token) {
  try {
    const payload = jwt.verify(token, config.JWT_SECRET);
    if (!payload.userId) return null;
    const user = await partnerUser.findById(payload.userId);
    return user ? { type: 'partner', id: String(user.id) } : null;
  } catch (_error) {
    try {
      const payload = tokenService.verifyAccessToken(token);
      const session = await sessionModel.findById(payload.sid);
      if (!session || session.revoked_at || session.user_id !== payload.sub) return null;
      const user = await customerUser.findById(payload.sub);
      return user ? { type: 'customer', id: String(user.id) } : null;
    } catch (_serviceError) {
      return null;
    }
  }
}

function attach(listener) {
  if (io) return io;
  io = new Server(listener, {
    cors: { origin: true, credentials: true },
    transports: ['websocket', 'polling'],
  });
  io.use(async (socket, next) => {
    const actor = await socketActor(socket.handshake.auth?.token);
    if (!actor) return next(new Error('Unauthorized'));
    socket.data.actor = actor;
    return next();
  });
  io.on('connection', (socket) => {
    socket.join(`actor:${actorKey(socket.data.actor)}`);
    chatPresence.set(socket.data.actor, 'active', null);
    socket.on('chat:app-state', ({ state, chatId }) => {
      chatPresence.set(socket.data.actor, state === 'background' ? 'background' : 'active', chatId);
    });
    socket.on('chat:join', async ({ type, chatId }) => {
      try {
        await chatService.assertAccess(socket.data.actor, type, chatId);
        await chatService.markDelivered(socket.data.actor, type, chatId);
        socket.join(`chat:${chatId}`);
        io.to(`chat:${chatId}`).emit('chat:delivered', { type, chatId });
      } catch (_error) {
        socket.emit('chat:error', { code: 'CHAT_FORBIDDEN' });
      }
    });
    socket.on('chat:read', async ({ type, chatId }) => {
      try {
        await chatService.markRead(socket.data.actor, type, chatId);
        io.to(`chat:${chatId}`).emit('chat:read', { type, chatId });
      } catch (_error) {
        socket.emit('chat:error', { code: 'CHAT_FORBIDDEN' });
      }
    });
    socket.on('disconnect', () => chatPresence.remove(socket.data.actor));
  });
  return io;
}

function emitMessage(type, chatId, message, recipientActor) {
  if (io) {
    io.to(`chat:${chatId}`).emit('chat:message', { type, chatId, message });
    if (recipientActor) {
      io.to(`actor:${actorKey(recipientActor)}`).emit('chat:global-message', { type, chatId, message });
    }
  }
}

module.exports = { attach, emitMessage };
