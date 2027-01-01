const QUEUE_KEY = 'gravityhub_chat_queue';

function clientMsgId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function createChatSystem({ storage, socketFactory, api }) {
  let socket;
  let connectPromise;
  let queue = [];
  let queueLoaded = false;
  let activeChatId = null;
  let globalHandlers = [];

  async function loadQueue() {
    if (queueLoaded) return;
    const raw = await storage.getItem(QUEUE_KEY);
    queue = raw ? JSON.parse(raw) : [];
    queueLoaded = true;
  }

  async function saveQueue() {
    await storage.setItem(QUEUE_KEY, JSON.stringify(queue));
  }

  function connect(token) {
    if (socket) return socket;
    if (connectPromise) return connectPromise;
    connectPromise = Promise.resolve().then(async () => {
      socket = socketFactory(token);
      socket.on('connect', () => {
        void flush();
        socket.emit('chat:app-state', { state: 'active', chatId: activeChatId });
      });
      socket.on('chat:global-message', (event) => {
        if (event?.chatId === activeChatId) return;
        globalHandlers.forEach((handler) => handler(event));
      });
      return socket;
    }).finally(() => { connectPromise = null; });
    return connectPromise;
  }

  async function flush() {
    await loadQueue();
    const pending = queue.slice();
    for (const item of pending) {
      try {
        await api.send(item.type, item.chatId, item.body, item.clientMsgId);
        queue = queue.filter((entry) => entry.clientMsgId !== item.clientMsgId);
        await saveQueue();
      } catch (_error) {
        return;
      }
    }
  }

  async function send({ type, chatId, body, clientMsgId: providedId, onUpdate }) {
    const msgId = providedId || clientMsgId();
    onUpdate?.({ clientMsgId: msgId, status: 'sending' });
    try {
      const message = await api.send(type, chatId, body, msgId);
      onUpdate?.({ ...message, status: 'sent' });
      return message;
    } catch (_error) {
      await loadQueue();
      if (!queue.some((item) => item.clientMsgId === msgId)) {
        queue.push({ type, chatId, body, clientMsgId: msgId });
        await saveQueue();
      }
      onUpdate?.({ clientMsgId: msgId, status: 'sending', queued: true });
      return null;
    }
  }

  function listen(type, chatId, handlers = {}) {
    if (!socket) return () => {};
    const message = (event) => {
      if (event?.type === type && event?.chatId === chatId) handlers.onMessage?.(event.message);
    };
    const delivered = (event) => {
      if (event?.type === type && event?.chatId === chatId) handlers.onDelivered?.();
    };
    const read = (event) => {
      if (event?.type === type && event?.chatId === chatId) handlers.onRead?.();
    };
    socket.on('chat:message', message);
    socket.on('chat:delivered', delivered);
    socket.on('chat:read', read);
    socket.emit('chat:join', { type, chatId });
    return () => {
      socket?.off('chat:message', message);
      socket?.off('chat:delivered', delivered);
      socket?.off('chat:read', read);
    };
  }

  function markRead(type, chatId) {
    socket?.emit('chat:read', { type, chatId });
  }

  function setActiveChat(chatId) {
    activeChatId = chatId;
    socket?.emit('chat:app-state', { state: 'active', chatId });
  }

  function setAppState(state) {
    socket?.emit('chat:app-state', { state, chatId: activeChatId });
  }

  function onGlobal(handler) {
    globalHandlers.push(handler);
    return () => { globalHandlers = globalHandlers.filter((item) => item !== handler); };
  }

  return { connect, send, listen, markRead, flush, clientMsgId, setActiveChat, setAppState, onGlobal };
}

module.exports = { createChatSystem, clientMsgId };
