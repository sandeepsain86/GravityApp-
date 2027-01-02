const express = require('express');
const { createCorsMiddleware } = require('../middleware/cors');
const { apiEnvelope } = require('../middleware/apiEnvelope.middleware');
const { requestTiming } = require('../middleware/requestTiming.middleware');
const { apiLimiter } = require('../middleware/energy_service/rateLimit.middleware');
const { requestId } = require('../middleware/energy_service/requestId.middleware');
const { errorHandler: serviceErrorHandler } = require('../middleware/energy_service/error.middleware');
const { errorHandler: providerErrorHandler } = require('../middleware/energy_provider/errorHandler');

function isServiceApi(req) {
  return req.path.startsWith('/api/')
    && !req.path.startsWith('/api/v1')
    && !req.path.startsWith('/api/website')
    && !req.path.startsWith('/api/superadmin')
    && req.path !== '/api/health';
}

function isAttachmentUpload(req) {
  return req.method === 'POST' && /^\/api\/customer\/attachments\/?(?:\?|$)/.test(req.originalUrl || '');
}

function envelopeError(req, res, status, code, message) {
  return res.status(status).json({
    success: false,
    error: {
      code,
      message,
      requestId: req.requestId,
    },
  });
}

function createUnifiedApp({
  env,
  superadminConsole,
  smsService,
  listMessages,
  connectDatabase,
} = {}) {
  const serviceEnv = env || require('../config/energy_service/env').env;
  const sms = smsService || require('../services/energy_service/sms.service');
  const mailbox = listMessages || require('../services/energy_service/email.service').listMessages;
  const connect = connectDatabase || require('../config/energy_service/db').connectDatabase;
  const serviceRoutes = require('../routes/energy_service');

  const app = express();
  app.disable('x-powered-by');
  app.use(apiEnvelope);
  app.use(createCorsMiddleware(serviceEnv.corsOrigin, serviceEnv.corsOrigins));
  if (serviceEnv.trustProxy) app.set('trust proxy', 1);
  app.use(requestId);
  app.use(requestTiming);
  app.use('/uploads', express.static(serviceEnv.uploadsDir));

  app.use((req, res, next) => {
    if (req.method === 'POST' && req.path === '/api/superadmin/console/webhooks/razorpayx') {
      return express.raw({ type: 'application/json', limit: '64kb' })(req, res, next);
    }
    if (req.method === 'POST' && req.path === '/api/webhooks/razorpay') {
      return express.raw({ type: 'application/json', limit: '64kb' })(req, res, next);
    }
    if (req.path.startsWith('/api/v1')) {
      const authRequest = req.path.startsWith('/api/v1/auth');
      const limit = authRequest ? '16kb' : '10mb';
      return express.urlencoded({ extended: true, limit: authRequest ? '16kb' : '10mb' })(req, res, () => {
        express.json({ limit })(req, res, next);
      });
    }
    if (isAttachmentUpload(req)) return next();
    if (req.path.startsWith('/api/profile/avatar')) {
      return express.json({ limit: '1mb' })(req, res, next);
    }
    if (req.path === '/api/profile' || req.path.startsWith('/api/profile/')) {
      return express.json({ limit: '4mb' })(req, res, next);
    }
    if (req.path.startsWith('/api/website') || req.path.startsWith('/api/superadmin')) {
      return express.json({ limit: '1mb' })(req, res, next);
    }
    if (req.path.startsWith('/api')) {
      return express.json({ limit: '16kb' })(req, res, next);
    }
    return express.json({ limit: '1mb' })(req, res, next);
  });

  app.use((req, res, next) => {
    if (!isServiceApi(req) && !req.path.startsWith('/api/v1')) return next();
    return apiLimiter(req, res, next);
  });

  if (superadminConsole && superadminConsole.router) {
    app.use('/api/superadmin/console', superadminConsole.router);
  }

  app.get('/', async (_req, res) => {
    res.json({
      success: true,
      message: 'Energy Hub API is running',
      data: {
        database: serviceEnv.database.database,
        modules: {
          energy_provider: '/api/v1',
          energy_service: '/api',
          energy_website: '/api/website',
          superadmin: '/api/superadmin',
          superadmin_console: '/api/superadmin/console',
        },
        sms: sms.smsStatus(),
      },
    });
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await connect();
      return res.json({
        status: 'ok',
        service: 'energy_hub_backend',
        database: serviceEnv.database.database,
        modules: ['energy_provider', 'energy_service', 'energy_website', 'superadmin', 'superadmin_console'],
        time: new Date().toISOString(),
      });
    } catch (error) {
      console.error('Shared API health check failed:', error.code || error.name || 'unknown');
      return res.status(503).json({
        status: 'unavailable',
        service: 'energy_hub_backend',
        error: 'database_unavailable',
        time: new Date().toISOString(),
      });
    }
  });

  app.get('/api/customer-app/config', async (_req, res) => {
    try {
      const { getCustomerAppConfig } = require('./superadmin/console-api/services/admin-customer-config');
      res.set('Cache-Control', 'no-store');
      res.json({ modules: await getCustomerAppConfig() });
    } catch (error) {
      res.status(503).json({
        success: false,
        error: {
          code: 'CONFIG_UNAVAILABLE',
          message: 'Customer app configuration is unavailable.',
        },
      });
    }
  });

  app.use('/api/v1/auth', require('../routes/energy_provider/auth'));
  app.use('/api/v1/registration', require('../routes/energy_provider/registration'));
  app.use('/api/v1/dashboard', require('../routes/energy_provider/dashboard'));
  app.use('/api/v1/jobs', require('../routes/energy_provider/jobs'));
  app.use('/api/v1/delivery', require('../routes/energy_provider/delivery'));
  app.use('/api/v1/marketplace', require('../routes/energy_provider/marketplace'));
  app.use('/api/v1/partner', require('../routes/energy_provider/partner'));
  app.use('/api/v1/admin', require('../routes/energy_provider/admin'));
  app.use('/api/v1/chats', require('../routes/energy_provider/chat.routes'));

  app.use('/api/website/contact', require('../routes/energy_website/contact.routes'));
  app.use('/api/website', require('../routes/energy_website/health.routes'));
  app.use('/api/webhooks/razorpay', require('../routes/energy_service/razorpayWebhook.routes'));
  app.use('/api/superadmin/auth', require('../routes/superadmin/auth.routes'));
  app.use('/api/superadmin', require('../routes/superadmin/userManage.routes'));
  app.use('/api', serviceRoutes);

  if (serviceEnv.devMailbox) {
    app.get('/api/dev/mailbox', (_req, res) => {
      res.set('Cache-Control', 'no-store');
      res.json({ success: true, data: { messages: mailbox(), sms: sms.listMessages() } });
    });
  }

  app.use((req, res) => {
    if (req.path.startsWith('/api/v1')) {
      return envelopeError(req, res, 404, 'NOT_FOUND', 'The requested resource was not found.');
    }
    return envelopeError(req, res, 404, 'NOT_FOUND', 'The requested resource was not found.');
  });

  app.use((err, req, res, next) => {
    if (req.path.startsWith('/api/v1')) return providerErrorHandler(err, req, res, next);
    if (req.path.startsWith('/api/website') || req.path.startsWith('/api/superadmin')) {
      const status = err.statusCode || err.status || 500;
      return envelopeError(
        req,
        res,
        status,
        status >= 500 ? 'INTERNAL_ERROR' : (err.code || 'ERROR'),
        status >= 500 ? 'Something went wrong. Please try again.' : (err.message || 'Request failed.'),
      );
    }
    return serviceErrorHandler(err, req, res, next);
  });

  return app;
}

module.exports = { createUnifiedApp, isServiceApi, isAttachmentUpload };
