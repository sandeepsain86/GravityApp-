const test = require('node:test');
const assert = require('node:assert/strict');
const { pool } = require('../../../src/config/energy_service/db');
const { migrate } = require('../../../database/energy_service/migrate');

test('new job customer_user_id must match a real customer account', async () => {
  await migrate({ closeProviderDb: false });
  const jobId = 930000 + Math.floor(Math.random() * 1000);
  await assert.rejects(
    () => pool.query(
      `INSERT INTO energy_provider.jobs
        (id,reference_id,job_type,target_role,title,description,category,status,customer_user_id,created_at)
       VALUES ($1,$2,'service','service_partner','Integrity job','Integrity job','electrical','open',$3,NOW())`,
      [jobId, `QS-INT-${jobId}`, '11111111-1111-4111-8111-111111111111'],
    ),
    /customer_user_id does not match a customer account/,
  );
});
