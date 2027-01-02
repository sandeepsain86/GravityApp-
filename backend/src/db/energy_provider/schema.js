/**
 * Energy Hub - normalised schema.
 *
 * Design rules kept deliberately minimal but correct:
 *  - every table has a surrogate primary key `id`
 *  - foreign keys are declared so referential integrity is enforced by the engine
 *  - state columns are plain strings (kept readable) with the allowed values
 *    documented next to them
 *  - `created_at` / `updated_at` are maintained by the application layer
 *
 * The same declaration is rendered for PostgreSQL, MySQL, and isolated SQLite
 * smoke tests. Runtime PostgreSQL connection settings come from the shared DB_* environment.
 */

const tables = {
  // ------------------------------------------------------------------
  // Identity & onboarding
  // ------------------------------------------------------------------
  users: {
    columns: {
      id: { type: 'id' },
      mobile: { type: 'text' },
      email: { type: 'text' },
      // service_partner | repairing_partner | panel_maker | supplier | delivery_partner | admin
      role: { type: 'text' },
      account_group_id: { type: 'int' },
      // pending | under_review | needs_information | approved | rejected | suspended
      status: { type: 'text', default: 'pending' },
      full_name: { type: 'text' },
      date_of_birth: { type: 'text' },
      address: { type: 'text', long: true },
      emergency_contact_name: { type: 'text' },
      emergency_contact_phone: { type: 'text' },
      profile_photo: { type: 'text' },
      business_name: { type: 'text' },
      years_experience: { type: 'text' },
      qualification: { type: 'text' },
      qualification_details: { type: 'text' },
      specialization_details: { type: 'json' },
      service_area_details: { type: 'json' },
      specialization_status: { type: 'text', default: 'unsubmitted' },
      // comma separated list of service areas
      service_areas: { type: 'text' },
      // 5 | 10 | 15 | 25 | 0 (0 = no limit)
      travel_radius_km: { type: 'int', default: 0 },
      bank_account_holder: { type: 'text' },
      bank_account_number: { type: 'text' },
      bank_ifsc: { type: 'text' },
      bank_name: { type: 'text' },
      rating: { type: 'real', default: 0 },
      rating_count: { type: 'int', default: 0 },
      offer_penalty_points: { type: 'int', default: 0 },
      jobs_completed: { type: 'int', default: 0 },
      // 0 = offline, 1 = online (only online partners receive offers)
      is_online: { type: 'bool', default: 0 },
      // 0 = not busy, 1 = busy (blocks further offers until completion)
      is_busy: { type: 'bool', default: 0 },
      current_latitude: { type: 'real' },
      current_longitude: { type: 'real' },
      location_accuracy_m: { type: 'real' },
      location_updated_at: { type: 'datetime' },
      push_token: { type: 'text' },
      partner_since: { type: 'datetime' },
      reference_id: { type: 'text' },
      created_at: { type: 'datetime' },
      updated_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'mobile', columns: ['mobile'] },
      { name: 'mobile_role', columns: ['mobile', 'role'], unique: true },
      { name: 'role', columns: ['role'] },
      { name: 'status', columns: ['status'] },
      { name: 'availability', columns: ['role', 'status', 'is_online', 'is_busy'] },
      { name: 'availability_location', columns: ['role', 'status', 'is_online', 'is_busy', 'location_updated_at'] },
    ],
  },

  otp_codes: {
    columns: {
      id: { type: 'id' },
      mobile: { type: 'text' },
      code: { type: 'text' },
      purpose: { type: 'text', default: 'login' },
      email: { type: 'text' },
      attempts: { type: 'int', default: 0 },
      blocked_until: { type: 'datetime' },
      expires_at: { type: 'datetime' },
      consumed_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'mobile', columns: ['mobile'] },
      { name: 'expires', columns: ['expires_at'] },
    ],
  },

  otp_guards: {
    columns: {
      key: { type: 'text', primary: true },
      count: { type: 'int', default: 0 },
      reset_at: { type: 'datetime' },
      blocked_until: { type: 'datetime' },
      updated_at: { type: 'datetime' },
    },
    indexes: [{ name: 'otp_guard_blocked', columns: ['blocked_until'] }],
  },

  auth_sessions: {
    columns: {
      id: { type: 'text', primary: true },
      user_id: { type: 'text' },
      role: { type: 'text' },
      refresh_hash: { type: 'text' },
      expires_at: { type: 'datetime' },
      revoked_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'auth_session_hash', columns: ['refresh_hash'], unique: true },
      { name: 'auth_session_user', columns: ['user_id'] },
    ],
  },

  request_idempotency: {
    columns: {
      key: { type: 'text', primary: true },
      endpoint: { type: 'text' },
      user_id: { type: 'text' },
      status: { type: 'text', default: 'pending' },
      response_json: { type: 'text', long: true },
      created_at: { type: 'datetime' },
    },
    indexes: [{ name: 'request_idempotency_created', columns: ['created_at'] }],
  },

  partner_applications: {
    columns: {
      id: { type: 'id' },
      user_id: { type: 'int', references: { table: 'users', column: 'id' } },
      account_group_id: { type: 'int' },
      mobile: { type: 'text' },
      email: { type: 'text' },
      partner_role: { type: 'text' },
      // draft | under_review | needs_information | approved | rejected | suspended
      status: { type: 'text', default: 'draft' },
      current_step: { type: 'int', default: 0 },
      personal_details: { type: 'json' },
      professional_details: { type: 'json' },
      bank_details: { type: 'json' },
      service_areas: { type: 'text' },
      service_area_details: { type: 'json' },
      travel_radius_km: { type: 'int', default: 0 },
      qualification_details: { type: 'text' },
      specialization_details: { type: 'json' },
      categories: { type: 'json' },
      specializations: { type: 'json' },
      specialization_status: { type: 'text', default: 'unsubmitted' },
      consent: { type: 'bool', default: 0 },
      rejection_reason: { type: 'text' },
      reference_id: { type: 'text' },
      submitted_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
      updated_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'mobile', columns: ['mobile'] },
      { name: 'status', columns: ['status'] },
    ],
  },

  partner_documents: {
    columns: {
      id: { type: 'id' },
      application_id: { type: 'int', references: { table: 'partner_applications', column: 'id' } },
      user_id: { type: 'int', references: { table: 'users', column: 'id' } },
      // aadhar | pan | driving_license | address_proof | educational_certificate |
      // certification | business_registration | gst | workshop_address | owner_id |
      // oem_certificate | shop_license | driving_license_photo
      doc_type: { type: 'text' },
      file_name: { type: 'text' },
      file_ref: { type: 'text', long: true },
      mime_type: { type: 'text' },
      size_bytes: { type: 'int', default: 0 },
      // pending | verified | rejected
      status: { type: 'text', default: 'pending' },
      rejection_reason: { type: 'text' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'application', columns: ['application_id'] },
      { name: 'user', columns: ['user_id'] },
    ],
  },

  delivery_verifications: {
    columns: {
      id: { type: 'id' },
      user_id: { type: 'int', references: { table: 'users', column: 'id' } },
      // bike_scooter | car | van_tempo
      vehicle_type: { type: 'text' },
      vehicle_number: { type: 'text' },
      license_document_id: { type: 'int', references: { table: 'partner_documents', column: 'id' } },
      // pending | approved | rejected
      status: { type: 'text', default: 'pending' },
      rejection_reason: { type: 'text' },
      created_at: { type: 'datetime' },
      updated_at: { type: 'datetime' },
    },
    indexes: [{ name: 'user', columns: ['user_id'] }],
  },

  // ------------------------------------------------------------------
  // Marketplace
  // ------------------------------------------------------------------
  jobs: {
    columns: {
      id: { type: 'id' },
      // human readable reference e.g. EC-IND-0089
      reference_id: { type: 'text' },
      // service | repair | panel | delivery
      job_type: { type: 'text' },
      // which marketplace the job was published to
      target_role: { type: 'text' },
      title: { type: 'text' },
      description: { type: 'text', long: true },
      category: { type: 'text' },
      equipment: { type: 'text' },
      equipment_model: { type: 'text' },
      brand: { type: 'text' },
      issue_tags: { type: 'json' },
      // low | medium | high | urgent
      urgency: { type: 'text', default: 'medium' },
      customer_name: { type: 'text' },
      customer_company: { type: 'text' },
      customer_phone: { type: 'text' },
      customer_email: { type: 'text' },
      customer_user_id: { type: 'text' },
      site_address: { type: 'text', long: true },
      site_area: { type: 'text' },
      latitude: { type: 'real' },
      longitude: { type: 'real' },
      trip_start_latitude: { type: 'real' },
      trip_start_longitude: { type: 'real' },
      trip_last_latitude: { type: 'real' },
      trip_last_longitude: { type: 'real' },
      trip_distance_km: { type: 'real', default: 0 },
      trip_tracking_status: { type: 'text', default: 'not_started' },
      trip_tracking_quality: { type: 'text', default: 'unverified' },
      trip_tracking_accuracy_m: { type: 'real' },
      trip_tracking_gap_detected: { type: 'bool', default: 0 },
      trip_tracking_started_at: { type: 'datetime' },
      trip_tracking_updated_at: { type: 'datetime' },
      trip_tracking_stopped_at: { type: 'datetime' },
      trip_fee_amount: { type: 'real', default: 0 },
      trip_fee_status: { type: 'text', default: 'not_calculated' },
      checked_in_latitude: { type: 'real' },
      checked_in_longitude: { type: 'real' },
      checked_in_accuracy_m: { type: 'real' },
      checked_in_at: { type: 'datetime' },
      cancellation_previous_stage: { type: 'text' },
      start_otp_verified_at: { type: 'datetime' },
      start_otp_latitude: { type: 'real' },
      start_otp_longitude: { type: 'real' },
      start_otp_accuracy_m: { type: 'real' },
      customer_unreachable_at: { type: 'datetime' },
      customer_unreachable_latitude: { type: 'real' },
      customer_unreachable_longitude: { type: 'real' },
      customer_unreachable_accuracy_m: { type: 'real' },
      preferred_partner_id: {
        type: 'int',
        references: { table: 'users', column: 'id', onDelete: 'set null' },
      },
      parent_job_id: { type: 'int' },
      booking_kind: { type: 'text', default: 'standard' },
      warranty_until: { type: 'datetime' },
      distance_km: { type: 'real', default: 0 },
      estimated_drive_minutes: { type: 'int', default: 0 },
      base_pay: { type: 'real', default: 0 },
      service_charge: { type: 'real', default: 0 },
      priority_surcharge: { type: 'real', default: 0 },
      cancellation_recovery_amount: { type: 'real', default: 0 },
      service_gst_amount: { type: 'real', default: 0 },
      // open | accepted | in_progress | completed | cancelled | declined
      status: { type: 'text', default: 'open' },
      // service: accepted | checked_in | diagnosed | parts_used | photos_done | completed
      // repair:  received | diagnosing | repairing | ready | dispatched
      // panel:   received | design_quote | fabricating | qc | dispatched
      // delivery: pickup | to_workshop | delivered
      stage: { type: 'text' },
      // partner assigned to the job
      assigned_partner_id: { type: 'int', references: { table: 'users', column: 'id' } },
      assigned_at: { type: 'datetime' },
      scheduled_at: { type: 'text' },
      estimated_duration_hours: { type: 'real' },
      schedule_revision: { type: 'int', default: 0 },
      schedule_status: { type: 'text', default: 'unplanned' },
      work_paused_at: { type: 'datetime' },
      pause_reason: { type: 'text' },
      sla_due_at: { type: 'datetime' },
      sla_paused: { type: 'bool', default: 0 },
      // whether the customer asked for a repair-centre recommendation
      repair_center_recommended: { type: 'bool', default: 0 },
      // checklist + sign off
      customer_otp: { type: 'text' },
      checklist: { type: 'json' },
      total_bill: { type: 'real', default: 0 },
      parts_total: { type: 'real', default: 0 },
      payout_amount: { type: 'real', default: 0 },
      completed_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
      updated_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'reference', columns: ['reference_id'], unique: true },
      { name: 'status', columns: ['status'] },
      { name: 'target_role', columns: ['target_role'] },
      { name: 'marketplace_open', columns: ['target_role', 'status', 'id'] },
      { name: 'assigned', columns: ['assigned_partner_id'] },
      { name: 'status_created', columns: ['status', 'created_at'] },
      { name: 'assigned_status', columns: ['assigned_partner_id', 'status'] },
      { name: 'assigned_status_schedule', columns: ['assigned_partner_id', 'status', 'scheduled_at'] },
      { name: 'customer_user', columns: ['customer_user_id'] },
      { name: 'preferred_partner', columns: ['preferred_partner_id'] },
    ],
  },

  job_ratings: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', nullable: false, references: { table: 'jobs', column: 'id' } },
      partner_id: { type: 'int', nullable: false, references: { table: 'users', column: 'id' } },
      customer_user_id: { type: 'text', nullable: false },
      rating: { type: 'int', nullable: false, check: 'rating BETWEEN 1 AND 5' },
      feedback: { type: 'text', long: true },
      created_at: { type: 'datetime', nullable: false },
    },
    indexes: [
      { name: 'job', columns: ['job_id'], unique: true },
      { name: 'partner_created', columns: ['partner_id', 'created_at'] },
    ],
  },

  job_schedule_proposals: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      revision: { type: 'int' },
      partner_id: { type: 'int', references: { table: 'users', column: 'id' } },
      created_by_type: { type: 'text', default: 'partner' },
      start_date: { type: 'text' },
      estimated_hours: { type: 'real' },
      day_plan: { type: 'json' },
      milestones: { type: 'json' },
      // pending_customer | approved | rejected | superseded
      status: { type: 'text', default: 'pending_customer' },
      decision_note: { type: 'text' },
      decided_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'job_revision', columns: ['job_id', 'revision'], unique: true },
      { name: 'partner_status', columns: ['partner_id', 'status'] },
    ],
  },

  job_schedule_days: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      proposal_id: { type: 'int', references: { table: 'job_schedule_proposals', column: 'id' } },
      partner_id: { type: 'int', references: { table: 'users', column: 'id' } },
      day_number: { type: 'int' },
      work_date: { type: 'text' },
      expected_hours: { type: 'real' },
      plan: { type: 'text', long: true },
      // planned | in_progress | completed | blocked | superseded
      status: { type: 'text', default: 'planned' },
      started_at: { type: 'datetime' },
      completed_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'job_proposal_day', columns: ['job_id', 'proposal_id', 'day_number'], unique: true },
      { name: 'partner_work_date', columns: ['partner_id', 'work_date'] },
    ],
  },

  job_schedule_events: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      day_id: { type: 'int', references: { table: 'job_schedule_days', column: 'id' } },
      actor_type: { type: 'text' },
      actor_id: { type: 'text' },
      event_type: { type: 'text' },
      note: { type: 'text', long: true },
      created_at: { type: 'datetime' },
    },
    indexes: [{ name: 'job_created', columns: ['job_id', 'created_at'] }],
  },

  job_milestones: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      proposal_id: { type: 'int', references: { table: 'job_schedule_proposals', column: 'id' } },
      sequence: { type: 'int' },
      title: { type: 'text' },
      amount: { type: 'real' },
      due_date: { type: 'text' },
      // awaiting_work | payment_due | paid | verified | payout_pending | paid_out
      status: { type: 'text', default: 'awaiting_work' },
      completed_at: { type: 'datetime' },
      verified_at: { type: 'datetime' },
      verified_by: { type: 'text' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'job_proposal_sequence', columns: ['job_id', 'proposal_id', 'sequence'], unique: true },
      { name: 'proposal', columns: ['proposal_id'] },
    ],
  },

  job_stage_history: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      from_stage: { type: 'text' },
      to_stage: { type: 'text' },
      actor_id: { type: 'int', references: { table: 'users', column: 'id' } },
      note: { type: 'text' },
      created_at: { type: 'datetime' },
    },
    indexes: [{ name: 'job', columns: ['job_id'] }],
  },

  job_quotes: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      revision: { type: 'int' },
      service_charge: { type: 'real', default: 0 },
      diagnosis_charge: { type: 'real', default: 0 },
      additional_charges: { type: 'json', default: '[]' },
      parts_total: { type: 'real', default: 0 },
      priority_surcharge: { type: 'real', default: 0 },
      cancellation_recovery_amount: { type: 'real', default: 0 },
      total_amount: { type: 'real', default: 0 },
      gst_rate: { type: 'real', default: 0 },
      gst_amount: { type: 'real', default: 0 },
      parts: { type: 'json', default: '[]' },
      material_photo_ref: { type: 'text' },
      material_bill_ref: { type: 'text' },
      status: { type: 'text' },
      submitted_by: { type: 'int', references: { table: 'users', column: 'id' } },
      decision_note: { type: 'text' },
      decided_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
      updated_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'job', columns: ['job_id'] },
      { name: 'job_revision', columns: ['job_id', 'revision'], unique: true },
    ],
  },

  job_workflow_steps: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      // 1..5 for the field workflow
      step_number: { type: 'int' },
      // checkin | diagnosis | parts | photos | signoff
      step_key: { type: 'text' },
      status: { type: 'text', default: 'pending' },
      findings: { type: 'text', long: true },
      issue_tags: { type: 'json' },
      diagnosis: { type: 'text', long: true },
      recommend_service_center: { type: 'bool', default: 0 },
      checked_in_at: { type: 'datetime' },
      completed_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
      updated_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'job', columns: ['job_id'] },
      { name: 'job_step', columns: ['job_id', 'step_number'], unique: true },
    ],
  },

  job_live_locations: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      latitude: { type: 'real' },
      longitude: { type: 'real' },
      accuracy_m: { type: 'real' },
      heading_degrees: { type: 'real' },
      speed_mps: { type: 'real' },
      created_at: { type: 'datetime' },
      updated_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'job', columns: ['job_id'], unique: true },
      { name: 'updated_at', columns: ['updated_at'] },
    ],
  },

  job_live_location_history: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      latitude: { type: 'real' },
      longitude: { type: 'real' },
      accuracy_m: { type: 'real' },
      heading_degrees: { type: 'real' },
      speed_mps: { type: 'real' },
      recorded_at: { type: 'datetime' },
      expires_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'job_recorded_at', columns: ['job_id', 'recorded_at'] },
      { name: 'expires_at', columns: ['expires_at'] },
    ],
  },

  job_messages: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      sender_type: { type: 'text' },
      sender_id: { type: 'text' },
      body: { type: 'text', long: true },
      read_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'job_message_order', columns: ['job_id', 'id'] },
      { name: 'sender_rate', columns: ['job_id', 'sender_type', 'sender_id', 'created_at'] },
    ],
  },

  chat_threads: {
    columns: {
      chat_id: { type: 'text', primary: true },
      type: { type: 'text' },
      job_id: { type: 'int' },
      user_id: { type: 'text' },
      partner_id: { type: 'text' },
      status: { type: 'text', default: 'open' },
      created_at: { type: 'datetime' },
      updated_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'chat_thread_type_participant', columns: ['type', 'user_id', 'partner_id'] },
      { name: 'chat_thread_job', columns: ['job_id'] },
    ],
  },

  chat_messages: {
    columns: {
      id: { type: 'id' },
      chat_id: { type: 'text', references: { table: 'chat_threads', column: 'chat_id' } },
      sender_type: { type: 'text' },
      sender_id: { type: 'text' },
      body: { type: 'text', long: true },
      client_msg_id: { type: 'text' },
      status: { type: 'text', default: 'sent' },
      delivered_at: { type: 'datetime' },
      read_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'chat_message_order', columns: ['chat_id', 'id'] },
      { name: 'chat_message_client', columns: ['chat_id', 'client_msg_id'], unique: true },
    ],
  },

  job_message_blocks: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      blocker_type: { type: 'text' },
      blocker_id: { type: 'text' },
      blocked_type: { type: 'text' },
      blocked_id: { type: 'text' },
      is_active: { type: 'bool', default: 1 },
      updated_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'job_message_block_pair', columns: ['job_id', 'blocker_type', 'blocker_id', 'blocked_type', 'blocked_id'], unique: true },
    ],
  },

  job_message_reports: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      reporter_type: { type: 'text' },
      reporter_id: { type: 'text' },
      reason: { type: 'text' },
      created_at: { type: 'datetime' },
    },
    indexes: [{ name: 'job_message_reports_job', columns: ['job_id', 'created_at'] }],
  },

  job_parts: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      part_name: { type: 'text' },
      quantity: { type: 'int', default: 1 },
      unit_cost: { type: 'real', default: 0 },
      line_total: { type: 'real', default: 0 },
      created_at: { type: 'datetime' },
    },
    indexes: [{ name: 'job', columns: ['job_id'] }],
  },

  job_photos: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      // before | after | pickup | drop
      photo_type: { type: 'text' },
      file_name: { type: 'text' },
      file_ref: { type: 'text', long: true },
      created_at: { type: 'datetime' },
    },
    indexes: [{ name: 'job', columns: ['job_id'] }],
  },

  job_partner_responses: {
    columns: {
      id: { type: 'id' },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      partner_id: { type: 'int', references: { table: 'users', column: 'id' } },
      // offered | accepted | declined | expired
      response: { type: 'text' },
      decline_reason: { type: 'text' },
      offer_expires_at: { type: 'datetime' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'job', columns: ['job_id'] },
      { name: 'job_partner', columns: ['job_id', 'partner_id'], unique: true },
      { name: 'partner', columns: ['partner_id', 'id'] },
      { name: 'response_offer_expiry', columns: ['response', 'offer_expires_at'] },
    ],
  },

  // ------------------------------------------------------------------
  // Supplier commerce
  // ------------------------------------------------------------------
  products: {
    columns: {
      id: { type: 'id' },
      supplier_id: { type: 'int', references: { table: 'users', column: 'id' } },
      name: { type: 'text' },
      // Switchgear | Cables & Wires | VFD / Drives | PLC / Automation |
      // Panel Components | Tools & Safety
      category: { type: 'text' },
      brand: { type: 'text' },
      description: { type: 'text', long: true },
      price: { type: 'real', default: 0 },
      stock: { type: 'int', default: 0 },
      sku: { type: 'text' },
      image_ref: { type: 'text' },
      // active | out_of_stock | delisted
      status: { type: 'text', default: 'active' },
      created_at: { type: 'datetime' },
      updated_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'supplier', columns: ['supplier_id'] },
      { name: 'status', columns: ['status'] },
      { name: 'sku', columns: ['sku'] },
    ],
  },

  // ------------------------------------------------------------------
  // Earnings / inventory / notifications / audit
  // ------------------------------------------------------------------
  earnings: {
    columns: {
      id: { type: 'id' },
      partner_id: { type: 'int', references: { table: 'users', column: 'id' } },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      milestone_id: { type: 'int', references: { table: 'job_milestones', column: 'id' } },
      cancellation_case_id: { type: 'int' },
      // service | delivery
      source: { type: 'text' },
      gross_amount: { type: 'real', default: 0 },
      commission: { type: 'real', default: 0 },
      deductions: { type: 'real', default: 0 },
      net_amount: { type: 'real', default: 0 },
      // pending | paid | failed
      status: { type: 'text', default: 'pending' },
      payout_date: { type: 'datetime' },
      bank_reference: { type: 'text' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'partner', columns: ['partner_id'] },
      { name: 'source', columns: ['source'] },
      { name: 'status', columns: ['status'] },
      { name: 'milestone', columns: ['milestone_id'], unique: true },
      { name: 'cancellation_case', columns: ['cancellation_case_id'], unique: true },
    ],
  },

  inventory_items: {
    columns: {
      id: { type: 'id' },
      partner_id: { type: 'int', references: { table: 'users', column: 'id' } },
      name: { type: 'text' },
      sku: { type: 'text' },
      category: { type: 'text' },
      quantity: { type: 'int', default: 0 },
      reorder_level: { type: 'int', default: 0 },
      unit_cost: { type: 'real', default: 0 },
      created_at: { type: 'datetime' },
      updated_at: { type: 'datetime' },
    },
    indexes: [{ name: 'partner', columns: ['partner_id'] }],
  },

  notifications: {
    columns: {
      id: { type: 'id' },
      partner_id: { type: 'int', references: { table: 'users', column: 'id' } },
      job_id: { type: 'int', references: { table: 'jobs', column: 'id' } },
      idempotency_key: { type: 'text' },
      type: { type: 'text' },
      title: { type: 'text' },
      body: { type: 'text', long: true },
      is_read: { type: 'bool', default: 0 },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'partner', columns: ['partner_id', 'id'] },
      { name: 'idempotency_key', columns: ['idempotency_key'], unique: true },
    ],
  },

  audit_logs: {
    columns: {
      id: { type: 'id' },
      actor_id: { type: 'int', references: { table: 'users', column: 'id' } },
      entity: { type: 'text' },
      entity_id: { type: 'int' },
      action: { type: 'text' },
      before_state: { type: 'json' },
      after_state: { type: 'json' },
      ip_address: { type: 'text' },
      created_at: { type: 'datetime' },
    },
    indexes: [
      { name: 'entity', columns: ['entity', 'entity_id'] },
      { name: 'actor', columns: ['actor_id'] },
    ],
  },
};

module.exports = { tables };
