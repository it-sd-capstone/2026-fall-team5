const express = require('express');
const path = require('path');
const pool = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Allow the server to read JSON data.
app.use(express.json());
app.use((req, res, next) => {
  req.body = req.body || {};
  next();
});

// Connect the frontend to the server.
app.use(express.static(path.join(__dirname, '../public')));

// Technology check: proves the Node server can talk to PostgreSQL.
app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW() AS time');
    res.json({ status: 'ok', database: 'connected', time: result.rows[0].time });
  } catch (err) {
    res.status(500).json({ status: 'error', database: 'unreachable' });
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
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

// Start the server only when this file is run directly.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`MealDeal is running at http://localhost:${PORT}`);
  });
}

module.exports = app;
