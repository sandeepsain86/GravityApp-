const { db, nowIso } = require('../../db/energy_provider/index');
const { insertInto, updateTable, touch } = require('./helpers');

const TABLE = 'users';

const UserModel = {
  TABLE,

  findById: async (id, handle = db) =>
    handle.get(`SELECT * FROM \`${TABLE}\` WHERE \`id\` = ?`, [id]),

  findByMobile: async (mobile, handle = db) =>
    handle.get(
      `SELECT * FROM \`${TABLE}\` WHERE \`mobile\` = ? ORDER BY CASE WHEN \`status\` = 'approved' THEN 0 ELSE 1 END, \`id\` LIMIT 1`,
      [mobile]
    ),

  findByEmail: async (email, handle = db) =>
    handle.get(`SELECT * FROM \`${TABLE}\` WHERE \`email\` = ?`, [email]),

  findByRole: async (role, handle = db) =>
    handle.query(`SELECT * FROM \`${TABLE}\` WHERE \`role\` = ?`, [role]),

  nextAccountId: async (handle = db) => {
    const result = await handle.get(`SELECT COALESCE(MAX(\`id\`), 0) + 1 AS next_id FROM \`${TABLE}\``);
    return Number(result.next_id);
  },

  findRoleAccounts: async (mobile, handle = db) =>
    handle.query(
      `SELECT * FROM \`${TABLE}\` WHERE COALESCE(\`account_group_id\`, \`id\`) = (SELECT COALESCE(\`account_group_id\`, \`id\`) FROM \`${TABLE}\` WHERE \`mobile\` = ? ORDER BY \`id\` LIMIT 1) AND \`role\` <> 'admin' ORDER BY CASE WHEN \`status\` = 'approved' THEN 0 ELSE 1 END, \`id\``,
      [mobile]
    ),

  findAll: async (handle = db) => handle.query(`SELECT * FROM \`${TABLE}\` ORDER BY \`id\``),

  /** Partners that are approved, online and not busy - the only ones that can
   *  be offered a job. */
  findAvailable: async (role, handle = db) =>
    handle.query(
      `SELECT id, mobile, email, role, account_group_id, status,
              full_name, business_name, specialization_status, specialization_details,
              service_areas, travel_radius_km, is_online, is_busy,
              current_latitude, current_longitude, location_accuracy_m, location_updated_at,
              offer_penalty_points
         FROM \`${TABLE}\`
        WHERE \`role\` = ?
          AND \`status\` = 'approved'
          AND \`specialization_status\` = 'approved'
          AND \`is_online\` = 1
          AND \`is_busy\` = 0`,
      [role]
    ),

  findApprovedServicePartners: async (handle = db) =>
    handle.query(
      `SELECT id, mobile, email, role, account_group_id, status,
              full_name, business_name, specialization_status, specialization_details,
              service_areas, travel_radius_km, is_online, is_busy,
              current_latitude, current_longitude, location_accuracy_m, location_updated_at,
              offer_penalty_points
         FROM \`${TABLE}\`
        WHERE \`role\` = 'service_partner'
          AND \`status\` = 'approved'`,
    ),

  findAvailableWithFreshLocation: async (role, freshAfter, handle = db) =>
    handle.query(
      `SELECT id, mobile, email, role, account_group_id, status,
              full_name, business_name, specialization_status, specialization_details,
              service_areas, travel_radius_km, is_online, is_busy,
              current_latitude, current_longitude, location_accuracy_m, location_updated_at,
              offer_penalty_points
         FROM \`${TABLE}\`
        WHERE \`role\` = ?
          AND \`status\` = 'approved'
          AND \`specialization_status\` = 'approved'
          AND \`is_online\` = 1
          AND \`is_busy\` = 0
          AND \`current_latitude\` IS NOT NULL
          AND \`current_longitude\` IS NOT NULL
          AND (\`location_accuracy_m\` IS NULL OR \`location_accuracy_m\` <= 200)
          AND \`location_updated_at\` >= ?`,
      [role, freshAfter]
    ),

  updateMatchingLocation: async (id, location, handle = db) => {
    const timestamp = nowIso();
    const result = await handle.run(
      `UPDATE \`${TABLE}\`
          SET \`current_latitude\` = ?,
              \`current_longitude\` = ?,
              \`location_accuracy_m\` = ?,
              \`location_updated_at\` = ?,
              \`updated_at\` = ?
        WHERE \`id\` = ?
          AND \`role\` = 'service_partner'
          AND \`status\` = 'approved'
          AND \`is_online\` = 1
          AND \`is_busy\` = 0`,
      [
        location.latitude,
        location.longitude,
        location.accuracyM ?? null,
        timestamp,
        timestamp,
        id,
      ]
    );
    if (!result.affectedRows) return null;
    return UserModel.findById(id, handle);
  },

  clearStaleMatchingLocations: async (freshAfter, handle = db) =>
    handle.run(
      `UPDATE \`${TABLE}\`
          SET \`current_latitude\` = NULL,
              \`current_longitude\` = NULL,
              \`location_accuracy_m\` = NULL,
              \`location_updated_at\` = NULL
        WHERE \`location_updated_at\` < ?`,
      [freshAfter]
    ),

  create: async (userData, handle = db) => {
    const id = await insertInto(
      TABLE,
      {
        mobile: userData.mobile,
        email: userData.email || '',
        role: userData.role || null,
        account_group_id: userData.accountGroupId || null,
        status: userData.status || 'pending',
        specialization_status: userData.specializationStatus || 'unsubmitted',
        full_name: userData.fullName || userData.full_name || '',
        business_name: userData.businessName || userData.business_name || '',
        created_at: nowIso(),
        updated_at: nowIso(),
      },
      handle
    );
    return UserModel.findById(id, handle);
  },

  updateById: async (id, updates, handle = db) => {
    const payload = { ...updates };
    if ('fullName' in updates) {
      payload.full_name = updates.fullName;
      delete payload.fullName;
    }
    if ('businessName' in updates) {
      payload.business_name = updates.businessName;
      delete payload.businessName;
    }
    if ('specializationStatus' in updates) {
      payload.specialization_status = updates.specializationStatus;
      delete payload.specializationStatus;
    }
    if ('specializationDetails' in updates) {
      payload.specialization_details = updates.specializationDetails;
      delete payload.specializationDetails;
    }
    if ('qualificationDetails' in updates) {
      payload.qualification_details = updates.qualificationDetails;
      delete payload.qualificationDetails;
    }
    if ('serviceAreaDetails' in updates) {
      payload.service_area_details = updates.serviceAreaDetails;
      delete payload.serviceAreaDetails;
    }
    if ('pushToken' in updates) {
      payload.push_token = updates.pushToken;
      delete payload.pushToken;
    }
    Object.assign(payload, touch());
    await updateTable(TABLE, id, payload, handle);
    return UserModel.findById(id, handle);
  },

  /** Atomic "set busy only if currently not busy" guard. */
  setBusy: async (id, busy, handle = db) => {
    const result = await handle.run(
      `UPDATE \`${TABLE}\`
          SET \`is_busy\` = ?,
              \`current_latitude\` = CASE WHEN ? = 1 THEN NULL ELSE \`current_latitude\` END,
              \`current_longitude\` = CASE WHEN ? = 1 THEN NULL ELSE \`current_longitude\` END,
              \`location_accuracy_m\` = CASE WHEN ? = 1 THEN NULL ELSE \`location_accuracy_m\` END,
              \`location_updated_at\` = CASE WHEN ? = 1 THEN NULL ELSE \`location_updated_at\` END,
              \`updated_at\` = ?
        WHERE \`id\` = ? AND \`is_busy\` = ?`,
      [busy ? 1 : 0, busy ? 1 : 0, busy ? 1 : 0, busy ? 1 : 0, busy ? 1 : 0, nowIso(), id, busy ? 0 : 1]
    );
    return result.affectedRows > 0;
  },

  setOnline: async (id, online, handle = db) => {
    const result = await handle.run(
      `UPDATE \`${TABLE}\`
          SET \`is_online\` = ?,
              \`current_latitude\` = CASE WHEN ? = 0 THEN NULL ELSE \`current_latitude\` END,
              \`current_longitude\` = CASE WHEN ? = 0 THEN NULL ELSE \`current_longitude\` END,
              \`location_accuracy_m\` = CASE WHEN ? = 0 THEN NULL ELSE \`location_accuracy_m\` END,
              \`location_updated_at\` = CASE WHEN ? = 0 THEN NULL ELSE \`location_updated_at\` END,
              \`updated_at\` = ?
        WHERE \`id\` = ?
          AND (? = 1 OR \`is_busy\` = 0)
          AND (? = 0 OR (\`status\` = 'approved' AND \`specialization_status\` = 'approved'))`,
      [
        online ? 1 : 0,
        online ? 1 : 0,
        online ? 1 : 0,
        online ? 1 : 0,
        online ? 1 : 0,
        nowIso(),
        id,
        online ? 1 : 0,
        online ? 1 : 0,
      ]
    );
    if (online && !result.affectedRows) {
      const current = await UserModel.findById(id, handle);
      if (
        !current
        || current.status !== 'approved'
        || current.specialization_status !== 'approved'
        || Number(current.is_online) !== 1
      ) {
        return null;
      }
      return current;
    }
    return UserModel.findById(id, handle);
  },

  deleteById: async (id, handle = db) => {
    const result = await handle.run(`DELETE FROM \`${TABLE}\` WHERE \`id\` = ?`, [id]);
    return result.affectedRows > 0;
  },
};

module.exports = UserModel;

