const express = require('express');
const path = require('path');
const { require: tsxRequire } = require('tsx/cjs/api');

const apiModulePath = path.resolve(__dirname, '..', 'console-api', 'index.ts');

function createSuperadminConsole(options = {}) {
  const router = express.Router();
  let initializePromise;

  return {
    router,
    initialize(bootstrap) {
      if (!initializePromise) {
        initializePromise = (async () => {
          const { createSuperadminRouter } = tsxRequire(apiModulePath, __filename);
          router.use(await createSuperadminRouter({
            bootstrap,
            storage: options.storage ?? 'database',
            dataFile: options.dataFile,
            sessionRepository: options.sessionRepository,
          }));
        })().catch((error) => {
          initializePromise = undefined;
          throw error;
        });
      }

      return initializePromise;
    },
  };
}

module.exports = { createSuperadminConsole };