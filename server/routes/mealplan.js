const express = require('express');
const pool = require('../database');
const { requireAuth } = require('../auth');

const router = express.Router();

const DAYS = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday'
];

const MEALS = ['breakfast', 'lunch', 'dinner'];

router.use(requireAuth);

// Get meal plan and macro goals
router.get('/', async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT day, meal, text, eaten
             FROM meal_plan_entries
             WHERE user_id = $1`,
            [req.user.id]
        );

        const goalResult = await pool.query(
            `SELECT calories, protein_g, carbs_g, fat_g
             FROM macro_goals
             WHERE user_id = $1`,
            [req.user.id]
        );

        const plan = {};

        for (const row of result.rows) {
            plan[row.day] = plan[row.day] || {};

            plan[row.day][row.meal] = {
                text: row.text,
                eaten: row.eaten
            };
        }

        const goals = goalResult.rows[0] || {
            calories: 2000,
            protein_g: 150,
            carbs_g: 200,
            fat_g: 65
        };

        res.json({ plan, goals });

    } catch (error) {
        if (pool.isConnectionError(error)) throw error;
        console.error(error);
        res.status(500).json({ error: 'Could not load meal plan.' });
    }
});

// Save a meal or mark it as eaten
router.put('/', async (req, res) => {
    try {
        const { day, meal } = req.body;
        const text = String(req.body.text || '').trim().slice(0, 200);
        const eaten = req.body.eaten === true;

        if (!DAYS.includes(day) || !MEALS.includes(meal)) {
            return res.status(400).json({
                error: 'Choose a valid day and meal.'
            });
        }

        if (!text) {
            await pool.query(
                `DELETE FROM meal_plan_entries
                 WHERE user_id = $1 AND day = $2 AND meal = $3`,
                [req.user.id, day, meal]
            );

            return res.json({ day, meal, text: '', eaten: false });
        }

        await pool.query(
            `INSERT INTO meal_plan_entries
             (user_id, day, meal, text, eaten)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (user_id, day, meal)
             DO UPDATE SET
                eaten = CASE
                    WHEN meal_plan_entries.text <> EXCLUDED.text
                    THEN FALSE
                    ELSE EXCLUDED.eaten
                END,
                text = EXCLUDED.text`,
            [req.user.id, day, meal, text, eaten]
        );

        res.json({ day, meal, text, eaten });

    } catch (error) {
        if (pool.isConnectionError(error)) throw error;
        console.error(error);
        res.status(500).json({ error: 'Could not save meal.' });
    }
});

// Save macro goals
router.put('/goals', async (req, res) => {
    try {
        const calories = Number(req.body.calories);
        const protein_g = Number(req.body.protein_g);
        const carbs_g = Number(req.body.carbs_g);
        const fat_g = Number(req.body.fat_g);

        const goals = [calories, protein_g, carbs_g, fat_g];

        if (goals.some(value =>
            !Number.isInteger(value) || value < 1 || value > 10000
        )) {
            return res.status(400).json({
                error: 'Enter valid macro goals.'
            });
        }

        await pool.query(
            `INSERT INTO macro_goals
             (user_id, calories, protein_g, carbs_g, fat_g)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (user_id)
             DO UPDATE SET
                calories = EXCLUDED.calories,
                protein_g = EXCLUDED.protein_g,
                carbs_g = EXCLUDED.carbs_g,
                fat_g = EXCLUDED.fat_g`,
            [req.user.id, calories, protein_g, carbs_g, fat_g]
        );

        res.json({
            calories,
            protein_g,
            carbs_g,
            fat_g
        });

    } catch (error) {
        if (pool.isConnectionError(error)) throw error;
        console.error(error);
        res.status(500).json({ error: 'Could not save macro goals.' });
    }
});

module.exports = router;