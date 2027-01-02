const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const assert = require('node:assert/strict');

const backendRoot = path.resolve(__dirname, '../../..');
const baseEnvironment = {
  ...process.env,
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  PORT: '3000',
  BASE_URL: 'https://api.example.test',
  CORS_ORIGIN: 'https://app.example.test',
  DB_HOST: '127.0.0.1',
  DB_PORT: '5432',
  DB_NAME: 'service_audit',
  DB_USER: 'audit',
  DB_PASSWORD: 'audit',
  DB_SSL: 'true',
  ENABLE_DEV_OTP: 'false',
};

function loadConfig(overrides = {}) {
  return spawnSync(
    process.execPath,
    ['-e', "const config = require('./src/config/energy_provider/env'); console.log(JSON.stringify({ nodeEnv: config.NODE_ENV, enabled: config.ENABLE_DEV_OTP }));"],
    {
      cwd: backendRoot,
      env: { ...baseEnvironment, ...overrides },
      encoding: 'utf8',
    },
  );
}

test('partner development OTP is disabled by default and production refuses to enable it', () => {
  const disabled = loadConfig();
  assert.equal(disabled.status, 0, disabled.stderr);
  assert.deepEqual(JSON.parse(disabled.stdout), { nodeEnv: 'production', enabled: false });

  const productionEnabled = loadConfig({ ENABLE_DEV_OTP: 'true' });
  assert.notEqual(productionEnabled.status, 0);
  assert.match(productionEnabled.stderr, /ENABLE_DEV_OTP requires NODE_ENV=development, NODE_ENV=test, or ALLOW_LIVE_DEV_OTP=true/);

  const environmentMissing = loadConfig({ NODE_ENV: '', ENABLE_DEV_OTP: 'true' });
  assert.notEqual(environmentMissing.status, 0);
  assert.match(environmentMissing.stderr, /ENABLE_DEV_OTP requires NODE_ENV=development, NODE_ENV=test, or ALLOW_LIVE_DEV_OTP=true/);

  const malformed = loadConfig({ ENABLE_DEV_OTP: 'yes' });
  assert.notEqual(malformed.status, 0);
  assert.match(malformed.stderr, /ENABLE_DEV_OTP must be true or false/);
});

test('partner development OTP can be explicitly enabled only in development', () => {
  const development = loadConfig({
    NODE_ENV: 'development',
    ENABLE_DEV_OTP: 'true',
    DB_SSL: 'false',
  });
  assert.equal(development.status, 0, development.stderr);
  assert.deepEqual(JSON.parse(development.stdout), { nodeEnv: 'development', enabled: true });

  const testMode = loadConfig({
    NODE_ENV: 'test',
    ENABLE_DEV_OTP: 'true',
    DB_SSL: 'false',
    DATABASE_URL: 'sqlite://./data/env_test.db',
  });
  assert.equal(testMode.status, 0, testMode.stderr);
  assert.deepEqual(JSON.parse(testMode.stdout), { nodeEnv: 'test', enabled: true });
});

test('partner live development OTP requires an explicit live flag', () => {
  const live = loadConfig({
    ENABLE_DEV_OTP: 'true',
    ALLOW_LIVE_DEV_OTP: 'true',
  });
  assert.equal(live.status, 0, live.stderr);
  assert.deepEqual(JSON.parse(live.stdout), { nodeEnv: 'production', enabled: true });
});
