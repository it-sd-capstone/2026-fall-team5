const fs = require('fs');
const path = require('path');
const pool = require('./database');

// Runs database/schema.sql. It is safe to run many times, so the server runs it
// every time it starts. That keeps a hosted database (for example on Render) in
// step with the code, so a missing table or column cannot break the site.
async function applySchema() {
  const sql = fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8');
  const client = await pool.connect();
  try {
    // Only one copy of the server may change the tables at a time.
    await client.query('SELECT pg_advisory_lock(5150)');
    await client.query(sql);
  } finally {
    try { await client.query('SELECT pg_advisory_unlock(5150)'); } catch (e) { /* connection already gone */ }
    client.release();
  }
}

module.exports = { applySchema };
