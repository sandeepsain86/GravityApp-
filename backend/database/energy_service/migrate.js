const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const { getDatabaseConfig } = require('../../src/config/shared');
const { db: providerDb } = require('../../src/db/energy_provider');

const REQUIRED_CATALOG_GROUPS = [
  'account_role',
  'amc_contract_type',
  'amc_equipment',
  'amc_next_step',
  'amc_offer',
  'amc_plant_field',
  'amc_reschedule_reason',
  'amc_visit_time',
  'compliance_audit',
  'emergency_problem',
  'emergency_sla',
  'faq',
  'faq_category',
  'hardware_type',
  'industry',
  'manufacturer',
];

const REQUIRED_SERVICE_CATEGORIES = [
  'electrician',
  'panel_mcc',
  'cabling',
  'electrical_safety_audit',
  'vfd_servo',
  'plc',
  'hmi',
  'scada',
];

const SERVICE_OPTION_SEED_FILES = [
  '009_service_selection_cards.sql',
  '010_service_selection_flow_parity.sql',
  '011_service_selection_prototype_parity.sql',
  '017_quick_service_layer_selections.sql',
];
const RECONCILE_MIGRATIONS = new Set([
  '058_cross_schema_integrity_and_indexes.sql',
]);

async function restoreMissingDropdownSeeds(pool) {
  const client = await pool.connect();
  let restored = [];
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('gravityhub_dropdown_seed_repair'))");

    const countsResult = await client.query(`
      SELECT
        (SELECT COUNT(*)::int FROM app_catalog_items) AS catalog_items,
        (SELECT COUNT(*)::int FROM service_categories) AS service_categories,
        (SELECT COUNT(*)::int FROM service_steps) AS service_steps,
        (SELECT COUNT(*)::int FROM service_options) AS service_options,
        (SELECT COUNT(*)::int FROM service_form_fields) AS service_form_fields,
        (SELECT COUNT(*)::int FROM service_field_options) AS service_field_options
    `);
    const counts = countsResult.rows[0];
    const serviceRows = Number(counts.service_categories)
      + Number(counts.service_steps)
      + Number(counts.service_options)
      + Number(counts.service_form_fields)
      + Number(counts.service_field_options);
    const migrationsDir = path.join(__dirname, 'migrations');
    const readMigration = (name) => fs.readFileSync(path.join(migrationsDir, name), 'utf8');

    if (Number(counts.service_categories) === 0) {
      if (serviceRows !== 0) {
        throw new Error('Service dropdown seed tables are partially populated; refusing an unsafe automatic reseed.');
      }

      await client.query(`
        INSERT INTO service_request_statuses (code, name, sort_order) VALUES
          ('draft', 'Draft', 10),
          ('submitted', 'Submitted', 20),
          ('searching', 'Booking received', 30),
          ('assigned', 'Partner assigned', 40),
          ('scheduled', 'Scheduled', 50),
          ('in_progress', 'In progress', 60),
          ('completed', 'Completed', 70),
          ('cancelled', 'Cancelled', 80),
          ('failed', 'Could not assign', 90)
        ON CONFLICT (code) DO NOTHING
      `);

      const bookingSql = readMigration('008_service_booking.sql');
      const seedStart = bookingSql.indexOf('INSERT INTO service_categories');
      if (seedStart < 0) throw new Error('Canonical service-category seeds are missing from migration 008.');
      const bookingSeeds = bookingSql.slice(seedStart);
      if (/^\s*(CREATE|ALTER|DROP|TRUNCATE|DELETE)\b/im.test(bookingSeeds)) {
        throw new Error('Migration 008 seed section contains an unsafe schema or delete operation.');
      }
      await client.query(bookingSeeds);

      for (const file of SERVICE_OPTION_SEED_FILES) {
        const sql = readMigration(file);
        if (/^\s*(DROP|TRUNCATE|DELETE)\b/im.test(sql)) {
          throw new Error(`Refusing destructive SQL in dropdown seed migration ${file}.`);
        }
        await client.query(sql);
      }
      restored.push('Quick Service categories and options');
    }

    if (Number(counts.catalog_items) === 0) {
      await client.query(readMigration('019_app_catalog.sql'));
      restored.push('app catalog');
    }

    const manufacturerCount = await client.query(`
      SELECT COUNT(*)::int AS count
      FROM app_catalog_items
      WHERE group_code = 'manufacturer' AND status = 'active'
    `);
    if (Number(manufacturerCount.rows[0].count) === 0 || restored.length > 0) {
      await client.query(readMigration('025_shared_manufacturer_catalog.sql'));
      if (!restored.includes('app catalog')) restored.push('manufacturer options');
    }

    const missingGroups = await client.query(`
      SELECT required.group_code
      FROM unnest($1::text[]) AS required(group_code)
      WHERE NOT EXISTS (
        SELECT 1 FROM app_catalog_items item
        WHERE item.group_code = required.group_code AND item.status = 'active'
      )
      ORDER BY required.group_code
    `, [REQUIRED_CATALOG_GROUPS]);
    if (missingGroups.rowCount > 0) {
      throw new Error(`Dropdown catalog groups have no active seed data: ${missingGroups.rows.map((row) => row.group_code).join(', ')}`);
    }

    const missingCategories = await client.query(`
      SELECT required.code
      FROM unnest($1::text[]) AS required(code)
      WHERE NOT EXISTS (
        SELECT 1 FROM service_categories category
        WHERE category.code = required.code AND category.status = 'active'
      )
      ORDER BY required.code
    `, [REQUIRED_SERVICE_CATEGORIES]);
    if (missingCategories.rowCount > 0) {
      throw new Error(`Service categories have no active seed data: ${missingCategories.rows.map((row) => row.code).join(', ')}`);
    }

    const emptySelectFields = await client.query(`
      SELECT COUNT(*)::int AS count
      FROM (
        SELECT field.id
        FROM service_form_fields field
        LEFT JOIN service_field_options field_option
          ON field_option.field_id = field.id AND field_option.status = 'active'
        WHERE field.status = 'active' AND field.field_type IN ('select', 'multiselect')
        GROUP BY field.id
        HAVING COUNT(field_option.id) = 0
      ) empty_fields
    `);
    if (Number(emptySelectFields.rows[0].count) > 0) {
      throw new Error(`${emptySelectFields.rows[0].count} active service select/multiselect fields have no active options.`);
    }

    const emptyChoiceSteps = await client.query(`
      SELECT COUNT(*)::int AS count
      FROM (
        SELECT step.id
        FROM service_steps step
        LEFT JOIN service_options service_option
          ON service_option.step_id = step.id AND service_option.status = 'active'
        WHERE step.status = 'active' AND step.step_kind = 'choice'
        GROUP BY step.id
        HAVING COUNT(service_option.id) = 0
      ) empty_steps
    `);
    if (Number(emptyChoiceSteps.rows[0].count) > 0) {
      throw new Error(`${emptyChoiceSteps.rows[0].count} active service choice steps have no active options.`);
    }

    await client.query('COMMIT');
    if (restored.length) {
      console.log(`Restored missing dropdown reference data: ${restored.join(', ')}`);
    }
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (_rollbackError) {
      // Preserve the original seed or validation error.
    }
    throw error;
  } finally {
    client.release();
  }
}

async function ensureDatabase(database) {
  const dbName = database.database;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(dbName)) {
    throw new Error('DB_NAME contains unsupported characters.');
  }

  const adminPool = new Pool({
    ...database,
    database: 'postgres',
    connectionTimeoutMillis: 5000,
    max: 1,
  });

  try {
    const existing = await adminPool.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [dbName],
    );
    if (existing.rowCount === 0) {
      await adminPool.query(`CREATE DATABASE "${dbName}"`);
      console.log(`Created database ${dbName}`);
    }
  } finally {
    await adminPool.end();
  }
}

async function migrate({ closeProviderDb = true } = {}) {
  const database = getDatabaseConfig();
  await ensureDatabase(database);
  const schemaPool = new Pool({
    ...database,
    connectionTimeoutMillis: 5000,
    max: 1,
  });
  try {
    await schemaPool.query('CREATE SCHEMA IF NOT EXISTS energy_provider');
  } finally {
    await schemaPool.end();
  }
  await providerDb.init();
  const pool = new Pool({
    ...database,
    connectionTimeoutMillis: 5000,
    max: 1,
  });
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const migrationsDir = path.join(__dirname, 'migrations');
    const files = fs.readdirSync(migrationsDir)
      .filter((file) => /^\d{3}_.+\.sql$/.test(file))
      .sort();

    let appliedCount = 0;
    for (const file of files) {
      const already = await pool.query(
        'SELECT 1 FROM schema_migrations WHERE id = $1',
        [file],
      );
      if (already.rowCount > 0 && !RECONCILE_MIGRATIONS.has(file)) continue;

      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      try {
        await pool.query('BEGIN');
        await pool.query(sql);
        if (already.rowCount === 0) {
          await pool.query('INSERT INTO schema_migrations (id) VALUES ($1)', [file]);
        }
        await pool.query('COMMIT');
        if (already.rowCount > 0) {
          console.log(`Reconciled ${file}`);
        } else {
          appliedCount += 1;
          console.log(`Applied ${file}`);
        }
      } catch (err) {
        try {
          await pool.query('ROLLBACK');
        } catch (_rollbackError) {
          // Surface the original migration error.
        }
        throw err;
      }
    }

    if (appliedCount > 0) console.log('Database schema is ready');
    await restoreMissingDropdownSeeds(pool);
  } finally {
    if (closeProviderDb) await providerDb.close();
    await pool.end();
  }
}

function safeError(err) {
  const message = err && err.message ? err.message : 'Migration failed';
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, '[database-url]');
}

if (require.main === module) {
  migrate().catch((err) => {
    const code = err && err.code ? ` (${err.code})` : '';
    console.error(`Migration failed${code}: ${safeError(err)}`);
    process.exit(1);
  });
}

module.exports = { migrate, restoreMissingDropdownSeeds };
