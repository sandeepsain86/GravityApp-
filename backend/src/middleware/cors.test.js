const assert = require('node:assert/strict');
const express = require('express');
const { once } = require('node:events');
const test = require('node:test');
const { createCorsMiddleware } = require('./cors');

test('production Superadmin origin receives credentialed login and auth preflights', async (t) => {
  const app = express();
  app.use(createCorsMiddleware('https://energy-service.example', [
    'https://provider.example',
  ]));
  app.post('/api/superadmin/console/auth/login', (_request, response) => response.sendStatus(200));
  app.get('/api/superadmin/console/auth/me', (_request, response) => response.sendStatus(200));

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const origin = 'https://gravityapp-1.onrender.com';

  for (const [url, method, headers] of [
    ['/api/superadmin/console/auth/login', 'POST', 'authorization,content-type'],
    ['/api/superadmin/console/auth/me', 'GET', 'authorization'],
  ]) {
    const response = await fetch(`${baseUrl}${url}`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': method,
        'Access-Control-Request-Headers': headers,
      },
    });

    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
    assert.match(response.headers.get('access-control-allow-methods') || '', new RegExp(`\\b${method}\\b`));
    assert.equal(response.headers.get('access-control-allow-headers'), headers);
  }
});

test('CORS retains configured clients and does not allow unlisted origins', async (t) => {
  const app = express();
  app.use(createCorsMiddleware('https://energy-service.example', [
    'https://provider.example',
  ]));
  app.get('/api/health', (_request, response) => response.sendStatus(200));

  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  for (const origin of ['https://energy-service.example', 'https://provider.example']) {
    const response = await fetch(`${baseUrl}/api/health`, { headers: { Origin: origin } });
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
  }

  const unlistedResponse = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://unlisted.example' },
  });
  assert.equal(unlistedResponse.headers.get('access-control-allow-origin'), null);

  const noOriginResponse = await fetch(`${baseUrl}/api/health`);
  assert.equal(noOriginResponse.headers.get('access-control-allow-origin'), null);
});
