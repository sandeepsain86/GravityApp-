const presence = new Map();

function actorKey(actor) {
  return `${actor.type}:${actor.id}`;
}

function set(actor, state, chatId) {
  presence.set(actorKey(actor), { state, chatId: chatId || null });
}

function remove(actor) {
  presence.delete(actorKey(actor));
}

function shouldSendFcm(actor) {
  const state = presence.get(actorKey(actor));
  return !state || state.state !== 'active';
}

module.exports = { set, remove, shouldSendFcm };
