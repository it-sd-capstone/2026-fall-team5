const pool = require('./database');
const { applySchema } = require('./schema');

// Runs database/schema.sql against the configured database.
async function main() {
  await applySchema();
  console.log('Database tables created.');
  await pool.end();
}

main().catch((err) => {
  console.error('Could not set up the database:', err.message);
  process.exit(1);
});
