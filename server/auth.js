const crypto = require('crypto');
const pool = require('./database');

const SESSION_DAYS = 7;

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Passwords are stored as "salt:hash" using scrypt.
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === candidate.length && crypto.timingSafeEqual(candidate, expected);
}

// Creates a session and returns the plain token.
async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await pool.query('INSERT INTO sessions (token_hash, user_id) VALUES ($1, $2)', [
    hashToken(token),
    userId,
  ]);
  return token;
}

// Express middleware: requires "Authorization: Bearer <token>" and sets req.user.
async function requireAuth(req, res, next) {
  const header = req.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Please log in.' });

  const result = await pool.query(
    `SELECT u.id, u.email, u.name
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1
        AND s.created_at > NOW() - ($2 || ' days')::interval`,
    [hashToken(token), String(SESSION_DAYS)]
  );
  if (result.rowCount === 0) return res.status(401).json({ error: 'Please log in.' });

  req.user = result.rows[0];
  req.tokenHash = hashToken(token);
  next();
}

module.exports = { hashPassword, verifyPassword, createSession, requireAuth };
