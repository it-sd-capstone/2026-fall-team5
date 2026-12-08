const express = require('express');
const pool = require('../database');
const { requireAuth } = require('../auth');

const router = express.Router();
const MAX_QUANTITY = 10000;
const NUMBER_PATTERN = /^\s*[-+]?(\d+\.?\d*|\.\d+)\s*$/;

router.use(requireAuth);

// Checks a quantity. Returns { value } for a good number or { error } with a
// message the person can act on. Only plain numbers above zero are accepted,
// so "-3", "0", "abc", and "1 gal" are all rejected.
function parseQuantity(input) {
  if (input === undefined || input === null || String(input).trim() === '') {
    return { error: 'Please enter a quantity.' };
  }

  let number;
  if (typeof input === 'number') {
    number = input;
  } else if (typeof input === 'string' && NUMBER_PATTERN.test(input)) {
    number = Number(input);
  } else {
    return { error: 'Quantity must be a number, like 2 or 1.5. Put units such as "gal" in the unit box.' };
  }

  if (!Number.isFinite(number)) return { error: 'Quantity must be a number.' };
  if (number < 0) return { error: 'Quantity cannot be negative.' };

  number = Math.round(number * 100) / 100;
  if (number <= 0) return { error: 'Quantity must be greater than zero.' };
  if (number > MAX_QUANTITY) return { error: `Quantity must be ${MAX_QUANTITY.toLocaleString('en-US')} or less.` };
  return { value: number };
}

// Recipe ingredients are text like "2 eggs", "1/2 cup milk", or "Pinch of salt".
// This splits off a leading amount (and a unit such as cup or tbsp) so the item
// gets a numeric quantity. Anything without an amount gets quantity 1.
const UNITS = [
  'tablespoons', 'tablespoon', 'tbsp', 'teaspoons', 'teaspoon', 'tsp', 'cups', 'cup',
  'pounds', 'pound', 'lbs', 'lb', 'ounces', 'ounce', 'oz', 'grams', 'gram', 'kg', 'g',
  'ml', 'liters', 'liter', 'l', 'cloves', 'clove', 'cans', 'can', 'slices', 'slice',
];
const AMOUNT = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)\s*(.*)$/;

function parseIngredient(text) {
  const match = AMOUNT.exec(text);
  if (!match) return { name: text, quantity: 1, unit: '' };

  const [, amount, rest] = match;
  let quantity;
  if (amount.includes('/')) {
    const [whole, fraction] = amount.includes(' ') ? amount.split(/\s+/) : ['0', amount];
    const [top, bottom] = fraction.split('/').map(Number);
    quantity = Number(whole) + top / bottom;
  } else {
    quantity = Number(amount);
  }
  quantity = Math.round(quantity * 100) / 100;
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > MAX_QUANTITY) {
    return { name: text, quantity: 1, unit: '' };
  }

  let unit = '';
  let name = rest.trim();
  const word = name.split(/\s+/)[0].toLowerCase();
  if (UNITS.includes(word)) {
    unit = word;
    name = name.slice(word.length).trim().replace(/^of\s+/i, '');
  }
  return { name: name || text, quantity, unit };
}

const COLUMNS = 'id, name, quantity::float8 AS quantity, unit, checked';

router.get('/', async (req, res) => {
  const result = await pool.query(
    `SELECT ${COLUMNS} FROM grocery_items WHERE user_id = $1 ORDER BY id`,
    [req.user.id]
  );
  res.json({ items: result.rows });
});

router.post('/', async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 100);
  const unit = String(req.body.unit || '').trim().slice(0, 20);
  if (!name) return res.status(400).json({ error: 'Please enter an item.' });

  const quantity = parseQuantity(req.body.quantity);
  if (quantity.error) return res.status(400).json({ error: quantity.error });

  const result = await pool.query(
    `INSERT INTO grocery_items (user_id, name, quantity, unit)
     VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
    [req.user.id, name, quantity.value, unit]
  );
  res.status(201).json({ item: result.rows[0] });
});

// Add all ingredients from a recipe to the grocery list.
router.post('/recipe', async (req, res) => {
  const ingredients = req.body.ingredients;

  if (!Array.isArray(ingredients) || ingredients.length === 0) {
    return res.status(400).json({ error: 'No recipe ingredients were provided.' });
  }
  if (ingredients.length > 100) {
    return res.status(400).json({ error: 'Too many ingredients.' });
  }

  const items = ingredients
    .map((ingredient) => String(ingredient || '').trim().slice(0, 100))
    .filter((ingredient) => ingredient.length > 0)
    .map(parseIngredient);

  if (items.length === 0) {
    return res.status(400).json({ error: 'No valid ingredients were found.' });
  }

  const result = await pool.query(
    `INSERT INTO grocery_items (user_id, name, quantity, unit)
     SELECT $1, name, quantity, unit
       FROM unnest($2::text[], $3::numeric[], $4::text[]) AS item(name, quantity, unit)
     RETURNING ${COLUMNS}`,
    [
      req.user.id,
      items.map((item) => item.name),
      items.map((item) => item.quantity),
      items.map((item) => item.unit),
    ]
  );

  res.status(201).json({
    message: 'Recipe ingredients added to your grocery list!',
    items: result.rows,
  });
});

router.patch('/:id', async (req, res) => {
  if (typeof req.body.checked !== 'boolean') {
    return res.status(400).json({ error: 'checked must be true or false.' });
  }
  const result = await pool.query(
    `UPDATE grocery_items SET checked = $1
      WHERE id = $2 AND user_id = $3 RETURNING ${COLUMNS}`,
    [req.body.checked, Number(req.params.id) || 0, req.user.id]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: 'Item not found.' });
  res.json({ item: result.rows[0] });
});

router.delete('/:id', async (req, res) => {
  const result = await pool.query('DELETE FROM grocery_items WHERE id = $1 AND user_id = $2', [
    Number(req.params.id) || 0,
    req.user.id,
  ]);
  if (result.rowCount === 0) return res.status(404).json({ error: 'Item not found.' });
  res.json({ ok: true });
});

module.exports = router;
