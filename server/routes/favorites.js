const express = require('express');
const pool = require('../database');
const { requireAuth } = require('../auth');

const router = express.Router();

// Get the logged-in user's favorites.
router.get('/', requireAuth, async (req, res) => {
    const result = await pool.query(
        `SELECT id, recipe_key, recipe_data, created_at
         FROM favorites
         WHERE user_id = $1
         ORDER BY created_at DESC`,
        [req.user.id]
    );

    res.json({ favorites: result.rows });
});

// Save a recipe to favorites.
router.post('/', requireAuth, async (req, res) => {
    const recipe = req.body.recipe;

    if (!recipe || !recipe.id || !recipe.title) {
        return res.status(400).json({ error: 'Invalid recipe.' });
    }

    const recipeKey = String(recipe.id);

    const result = await pool.query(
        `INSERT INTO favorites (user_id, recipe_key, recipe_data)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, recipe_key)
         DO NOTHING
         RETURNING id, recipe_key, recipe_data`,
        [req.user.id, recipeKey, JSON.stringify(recipe)]
    );

    res.status(201).json({
        message: 'Recipe saved to favorites.',
        favorite: result.rows[0] || null
    });
});

// Remove a recipe from favorites.
router.delete('/:recipeKey', requireAuth, async (req, res) => {
    await pool.query(
        `DELETE FROM favorites
         WHERE user_id = $1 AND recipe_key = $2`,
        [req.user.id, req.params.recipeKey]
    );

    res.json({ message: 'Recipe removed from favorites.' });
});

module.exports = router;
