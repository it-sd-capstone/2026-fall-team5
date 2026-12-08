const express = require('express');
const path = require('path');
const pool = require('./database');
const { applySchema } = require('./schema');

const app = express();
const PORT = process.env.PORT || 3000;

// Allow the server to read JSON data.
app.use(express.json());
app.use((req, res, next) => {
  req.body = req.body || {};
  next();
});

// There is no landing page: the site opens on the login page (login.html sends
// people who are already logged in on to the dashboard).
app.get('/', (req, res) => res.redirect('/login.html'));

// Connect the frontend to the server.
app.use(express.static(path.join(__dirname, '../public')));

// Technology check: proves the Node server can talk to PostgreSQL.
app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW() AS time');
    res.json({ status: 'ok', database: 'connected', time: result.rows[0].time });
  } catch (err) {
    console.error('Health check failed:', err.message);
    res.status(503).json({ status: 'error', database: 'unreachable' });
  }
});

// Database-backed features
app.use('/api/auth', require('./routes/auth'));
app.use('/api/mealplan', require('./routes/mealplan'));
app.use('/api/grocery', require('./routes/grocery'));
app.use('/api/recipes', require('./routes/recipes'));
app.use('/api/favorites', require('./routes/favorites'));

// Unknown API paths and server errors return JSON instead of an HTML page.
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((err, req, res, next) => {
  console.error(err);
  // The database being unreachable is a temporary problem, not a bug, so say so.
  if (pool.isConnectionError(err)) {
    return res.status(503).json({
      error: 'MealDeal cannot reach its database right now. Please try again in a minute.',
    });
  }
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

// Creates or upgrades the tables. If the database is not ready yet (for example
// while a hosted database wakes up) the server keeps running and tries again.
async function prepareDatabase(attemptsLeft = 6) {
  try {
    await applySchema();
    console.log('Database is ready.');
  } catch (err) {
    console.error('Could not prepare the database:', err.message);
    if (attemptsLeft > 1) {
      setTimeout(() => prepareDatabase(attemptsLeft - 1), 10000).unref();
    }
  }
}

// Start the server only when this file is run directly.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`MealDeal is running at http://localhost:${PORT}`);
  });
  prepareDatabase();
}

module.exports = app;
