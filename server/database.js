require('dotenv').config();
const { Pool } = require('pg');

// Shared settings. The timeouts mean a down database gives an error after a few
// seconds instead of hanging, and idle connections are dropped before a hosting
// service can close them from its side.
const options = {
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
  keepAlive: true,
};

const pool = process.env.DATABASE_URL
  ? new Pool({
      ...options,
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DB_SSL === 'false' ? false : { rejectUnauthorized: false },
    })
  : new Pool({
      ...options,
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT) || 5432,
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME || 'mealdeal',
    });

// If the database closes an idle connection, pg reports it here. Without this
// handler Node would crash and the whole site would go down with the database.
pool.on('error', (err) => {
  console.error('Database connection error:', err.message);
});

// True when an error means the database could not be reached (as opposed to a
// bug in a query). Used to answer with "try again soon" instead of a crash.
function isConnectionError(err) {
  const codes = ['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN'];
  return (
    codes.includes(err && err.code) ||
    /^(08|57P|53)/.test((err && err.code) || '') ||
    /timeout exceeded when trying to connect|Connection terminated|Client has encountered a connection error/i.test(
      (err && err.message) || ''
    )
  );
}

module.exports = pool;
module.exports.isConnectionError = isConnectionError;
