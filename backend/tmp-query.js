const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('data/smoke_test.db');
console.log(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE '%reg%'").all());
console.log(db.prepare("SELECT id,user_id,status,specialization_status,specializations FROM partner_registrations WHERE specializations IS NOT NULL ORDER BY id DESC LIMIT 5").all());
