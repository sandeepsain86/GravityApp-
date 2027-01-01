const admin = require('firebase-admin');

let app;

function firebaseApp() {
  if (app) return app;
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) return null;
  app = admin.apps.length
    ? admin.app()
    : admin.initializeApp({
      credential: admin.credential.applicationDefault(),
      projectId: process.env.FIREBASE_PROJECT_ID || 'gravity-hub-6686',
    });
  return app;
}

async function sendPush({ token, title, body, data = {} }) {
  if (!token) return { sent: false, reason: 'NO_DEVICE_TOKEN' };
  const firebase = firebaseApp();
  if (!firebase) return { sent: false, reason: 'FCM_NOT_CONFIGURED' };
  try {
    await Promise.race([
      admin.messaging(firebase).send({
      token,
      notification: { title, body },
      data: Object.fromEntries(Object.entries(data).map(([key, value]) => [key, String(value ?? '')])),
      android: {
        priority: 'high',
        notification: {
          channelId: 'gravityhub-chat',
          sound: 'default',
          tag: data.chatId ? `chat-${data.chatId}` : undefined,
        },
      },
      apns: data.chatId ? {
        headers: {
          'apns-collapse-id': `chat-${data.chatId}`,
        },
      } : undefined,
      }),
      new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('FCM timeout'), { code: 'FCM_TIMEOUT' })), 5000)),
    ]);
    return { sent: true };
  } catch (error) {
    console.error('FCM push failed:', error);
    return { sent: false, reason: error.code || 'FCM_SEND_FAILED' };
  }
}

module.exports = { sendPush };
