/**
 * One API, one database, four modules.
 *   /api/v1            energy_provider  (Energy Hub app)
 *   /api               energy_service   (Service Admin app)
 *   /api/website       energy_website
 *   /api/superadmin    superadmin
 *   /api/superadmin/console  Superadmin console UI API
 */
const { getBaseUrl } = require('./config/shared');
const { ensureUnifiedDatabase } = require('./config/database');
const { createSuperadminConsole } = require('./apps/superadmin/console');
const { createUnifiedApp } = require('./apps/createUnifiedApp');

function safeStartMessage(err) {
  const message = err && err.message ? err.message : 'Failed to start server';
  if (message.includes('://') || /password authentication/i.test(message)) {
    return 'Failed to start server. Check the database settings in .env.';
  }
  return message;
}

async function start() {
  await ensureUnifiedDatabase();
  process.env.UNIFIED_SERVER = '1';

  const hub = require('./apps/energy_provider/index');
  const { LiveLocationModel } = require('./models/energy_provider/MarketplaceModels');
  const { env } = require('./config/energy_service/env');
  const { connectDatabase } = require('./config/energy_service/db');
  const passwordService = require('./services/energy_service/password.service');
  const { listMessages } = require('./services/energy_service/email.service');
  const smsService = require('./services/energy_service/sms.service');
  const { migrate } = require('../database/energy_service/migrate');

  await hub.prepareDatabase();
  await migrate({ closeProviderDb: false });

  const superadminConsole = createSuperadminConsole();
  await superadminConsole.initialize({
    email: process.env.SUPERADMIN_EMAIL?.trim() || '',
    name: process.env.SUPERADMIN_NAME?.trim() || 'Super Admin',
    password: process.env.SUPERADMIN_PASSWORD || '',
  });

  await connectDatabase();
  const initialLocationCleanup = await LiveLocationModel.deleteExpiredHistory();
  if (initialLocationCleanup.affectedRows) {
    console.info(`Removed ${initialLocationCleanup.affectedRows} expired job location history records.`);
  }
  const UserModel = require('./models/energy_provider/UserModel');
  const clearStaleMatchingLocations = async () => UserModel.clearStaleMatchingLocations(
    new Date(Date.now() - (2 * 60 * 1000)).toISOString(),
  );
  await clearStaleMatchingLocations();
  const matchingLocationCleanupTimer = setInterval(() => {
    clearStaleMatchingLocations().catch((error) => {
      console.error('Stale partner matching location cleanup failed:', error.message);
    });
  }, 60 * 1000);
  matchingLocationCleanupTimer.unref();
  const { db } = require('./db/energy_provider');
  const JobModel = require('./models/energy_provider/JobModel');
  const { PartnerResponseModel } = require('./models/energy_provider/MarketplaceModels');
  const JobCoreService = require('./services/energy_provider/jobCoreService');
  const { advanceSequentialServiceOffers } = require('./services/energy_provider/serviceOfferDispatch');
  const advanceServiceOffers = async () => {
    try {
      await advanceSequentialServiceOffers({
        db,
        jobModel: JobModel,
        userModel: UserModel,
        partnerResponseModel: PartnerResponseModel,
        listEligibleJobs: (partner) => JobCoreService.listEligibleOpenJobs(partner),
      });
    } catch (error) {
      console.error('Sequential service offer dispatch failed:', error.message);
    }
  };
  await advanceServiceOffers();
  const serviceOfferTimer = setInterval(advanceServiceOffers, 5000);
  serviceOfferTimer.unref();
  const locationCleanupTimer = setInterval(() => {
    LiveLocationModel.deleteExpiredHistory().catch((error) => {
      console.error('Expired job location history cleanup failed:', error.message);
    });
  }, 60 * 60 * 1000);
  locationCleanupTimer.unref();
  const serviceCancellations = require('./services/energy_service/customer/service-cancellation.service');
  const expireServiceCancellations = async () => {
    try {
      await serviceCancellations.expireOverdueCancellationCases();
    } catch (error) {
      console.error('Cancellation response timeout processing failed:', error.message);
    }
  };
  await expireServiceCancellations();
  const cancellationExpiryTimer = setInterval(expireServiceCancellations, 60 * 1000);
  cancellationExpiryTimer.unref();
  await passwordService.warmUp();

  const app = createUnifiedApp({
    env,
    superadminConsole,
    smsService,
    listMessages,
    connectDatabase,
  });

  const port = env.port;

  const listener = await new Promise((resolve, reject) => {
    const server = app.listen(port, env.host, () => {
      console.log(`Energy Hub API running at ${getBaseUrl()}`);
      console.log(`One database: ${env.database.database}`);
      console.log('  energy_provider  /api/v1');
      console.log('  energy_service   /api');
      console.log('  energy_website   /api/website');
      console.log('  superadmin       /api/superadmin');
      console.log('  superadmin UI   /api/superadmin/console');
      resolve(server);
    });
    require('./services/energy_provider/chatSocket').attach(server);
    server.on('error', reject);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error(JSON.stringify({
    type: 'unhandled_rejection',
    message: reason && reason.message ? reason.message : 'Unhandled rejection',
    code: reason && reason.code ? reason.code : undefined,
  }));
});

process.on('uncaughtException', (error) => {
  console.error(JSON.stringify({
    type: 'uncaught_exception',
    message: error && error.message ? error.message : 'Uncaught exception',
    code: error && error.code ? error.code : undefined,
  }));
});

start().catch((err) => {
  console.error(safeStartMessage(err));
  process.exit(1);
});
