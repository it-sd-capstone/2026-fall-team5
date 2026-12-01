const express = require('express');
const pool = require('../database');
const { requireAuth } = require('../auth');

const router = express.Router();
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const MEALS = ['breakfast', 'lunch', 'dinner'];

router.use(requireAuth);

// Returns the saved plan as { Monday: { breakfast: "...", ... }, ... }
router.get('/', async (req, res) => {
  const result = await pool.query(
    'SELECT day, meal, text FROM meal_plan_entries WHERE user_id = $1',
    [req.user.id]
  );
  const plan = {};
  for (const row of result.rows) {
    plan[row.day] = plan[row.day] || {};
    plan[row.day][row.meal] = row.text;
  }
  res.json({ plan });
});

// Saves one meal slot. An empty text clears the slot.
router.put('/', async (req, res) => {
  const { day, meal } = req.body;
  const text = String(req.body.text || '').trim().slice(0, 200);

  if (!DAYS.includes(day) || !MEALS.includes(meal)) {
    return res.status(400).json({ error: 'Choose a weekday and breakfast, lunch, or dinner.' });
  }

  if (text === '') {
    await pool.query(
      'DELETE FROM meal_plan_entries WHERE user_id = $1 AND day = $2 AND meal = $3',
      [req.user.id, day, meal]
    );
  } else {
    await pool.query(
      `INSERT INTO meal_plan_entries (user_id, day, meal, text)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, day, meal) DO UPDATE SET text = EXCLUDED.text`,
      [req.user.id, day, meal, text]
    );
  }
  res.json({ day, meal, text });
});

module.exports = router;
