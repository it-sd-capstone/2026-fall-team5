const express = require('express');
const pool = require('../database');

const router = express.Router();

// Public: anyone can browse recipes.
// Title matches rank first, then description, then ingredients.
router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const pattern = `%${q.replace(/[\\%_]/g, '\\$&')}%`;

  const result = await pool.query(
    `SELECT id, title, description, ingredients, instructions, calories, protein_g, carbs_g
       FROM recipes
      WHERE $1 = ''
         OR title ILIKE $2 OR description ILIKE $2 OR ingredients ILIKE $2
      ORDER BY (CASE WHEN title ILIKE $2 THEN 0 WHEN description ILIKE $2 THEN 1 ELSE 2 END),
               title`,
    [q, pattern]
  );
  res.json({
    recipes: result.rows.map((r) => ({ ...r, ingredients: r.ingredients.split('\n') })),
  });
});

router.get('/:id', async (req, res) => {
  const result = await pool.query(
    `SELECT id, title, description, ingredients, instructions, calories, protein_g, carbs_g
       FROM recipes WHERE id = $1`,
    [Number(req.params.id) || 0]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: 'Recipe not found.' });
  const recipe = result.rows[0];
  res.json({ recipe: { ...recipe, ingredients: recipe.ingredients.split('\n') } });
});

module.exports = router;
