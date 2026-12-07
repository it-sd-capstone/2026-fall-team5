const express = require('express');
const pool = require('../database');
const { requireAuth } = require('../auth');

const router = express.Router();

router.use(requireAuth);

// Get the user's grocery list.
router.get('/', async (req, res) => {
    const result = await pool.query(
        'SELECT id, name, quantity, checked FROM grocery_items WHERE user_id = $1 ORDER BY id',
        [req.user.id]
    );

    res.json({ items: result.rows });
});

// Add one grocery item.
router.post('/', async (req, res) => {
    const name = String(req.body.name || '').trim().slice(0, 100);
    const quantity = String(req.body.quantity || '').trim().slice(0, 50);

    if (!name) {
        return res.status(400).json({ error: 'Please enter an item.' });
    }

    const result = await pool.query(
        `INSERT INTO grocery_items (user_id, name, quantity)
         VALUES ($1, $2, $3)
         RETURNING id, name, quantity, checked`,
        [req.user.id, name, quantity]
    );

    res.status(201).json({ item: result.rows[0] });
});

// Add all ingredients from a recipe to the grocery list.
router.post('/recipe', async (req, res) => {
    const ingredients = req.body.ingredients;

    if (!Array.isArray(ingredients) || ingredients.length === 0) {
        return res.status(400).json({
            error: 'No recipe ingredients were provided.'
        });
    }

    if (ingredients.length > 100) {
        return res.status(400).json({
            error: 'Too many ingredients.'
        });
    }

    const cleanIngredients = ingredients
        .map(ingredient => String(ingredient || '').trim().slice(0, 100))
        .filter(ingredient => ingredient.length > 0);

    if (cleanIngredients.length === 0) {
        return res.status(400).json({
            error: 'No valid ingredients were found.'
        });
    }

    const result = await pool.query(
        `INSERT INTO grocery_items (user_id, name, quantity)
         SELECT $1, ingredient, ''
         FROM unnest($2::text[]) AS ingredient
         RETURNING id, name, quantity, checked`,
        [req.user.id, cleanIngredients]
    );

    res.status(201).json({
        message: 'Recipe ingredients added to your grocery list!',
        items: result.rows
    });
});

// Check or uncheck a grocery item.
router.patch('/:id', async (req, res) => {
    if (typeof req.body.checked !== 'boolean') {
        return res.status(400).json({
            error: 'checked must be true or false.'
        });
    }

    const result = await pool.query(
        `UPDATE grocery_items SET checked = $1
         WHERE id = $2 AND user_id = $3
         RETURNING id, name, quantity, checked`,
        [req.body.checked, Number(req.params.id) || 0, req.user.id]
    );

    if (result.rowCount === 0) {
        return res.status(404).json({ error: 'Item not found.' });
    }

    res.json({ item: result.rows[0] });
});

// Delete a grocery item.
router.delete('/:id', async (req, res) => {
    const result = await pool.query(
        'DELETE FROM grocery_items WHERE id = $1 AND user_id = $2',
        [Number(req.params.id) || 0, req.user.id]
    );

    if (result.rowCount === 0) {
        return res.status(404).json({ error: 'Item not found.' });
    }

    res.json({ ok: true });
});

module.exports = router;
