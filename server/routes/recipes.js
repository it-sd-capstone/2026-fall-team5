const express = require('express');
const pool = require('../database');
const { requireAuth } = require('../auth');

const router = express.Router();

function cleanText(value) {
  return String(value || '').replace(/<[^>]*>/g, '').trim();
}

function getNutrition(nutrition, name) {
  const nutrient = nutrition?.nutrients?.find(
    (item) => item.name === name
  );

  return nutrient ? Math.round(nutrient.amount) : null;
}


// Browse local recipes and search TheMealDB.
router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 100);
  const ingredients = String(req.query.ingredients || '').trim().slice(0, 200);
  const searchTerm = q || ingredients;
  const pattern = `%${searchTerm.replace(/[\\%_]/g, '\\$&')}%`;

  try {
    // Load recipes saved in our PostgreSQL database.
    const result = await pool.query(
      `SELECT id, title, description, ingredients, instructions,
              calories, protein_g, carbs_g
         FROM recipes
        WHERE $1 = ''
           OR title ILIKE $2
           OR description ILIKE $2
           OR ingredients ILIKE $2
        ORDER BY title`,
      [searchTerm, pattern]
    );

    const localRecipes = result.rows.map((recipe) => ({
      ...recipe,
      ingredients: recipe.ingredients
        ? recipe.ingredients.split('\n')
        : []
    }));

    let onlineRecipes = [];
    let onlineSearchUnavailable = false;

    // Search TheMealDB when the user enters a search.
    if (searchTerm) {
      const baseUrl = 'https://www.themealdb.com/api/json/v1/1';
      const foundMeals = new Map();
      let successfulRequests = 0;

      // Search by recipe name.
      try {
        const params = new URLSearchParams({ s: q || ingredients });
        const response = await fetch(
          `${baseUrl}/search.php?${params}`
        );

        if (!response.ok) throw new Error('Recipe search failed.');

        const data = await response.json();
        successfulRequests++;

        (data.meals || []).forEach((meal) => {
          foundMeals.set(meal.idMeal, meal);
        });
      } catch (error) {
        console.error('TheMealDB name search:', error.message);
      }

      // Search by the first ingredient.
      try {
        const ingredient = (ingredients || q)
          .split(',')[0]
          .trim()
          .replace(/\s+/g, '_');

        const params = new URLSearchParams({ i: ingredient });
        const response = await fetch(
          `${baseUrl}/filter.php?${params}`
        );

        if (!response.ok) throw new Error('Ingredient search failed.');

        const data = await response.json();
        successfulRequests++;

        const meals = (data.meals || []).slice(0, 8);

        // Get full recipe details for ingredient matches.
        const details = await Promise.all(
          meals.map(async (meal) => {
            if (foundMeals.has(meal.idMeal)) return null;

            const detailResponse = await fetch(
              `${baseUrl}/lookup.php?i=${encodeURIComponent(meal.idMeal)}`
            );

            if (!detailResponse.ok) return null;

            const detailData = await detailResponse.json();
            return detailData.meals?.[0] || null;
          })
        );

        details.filter(Boolean).forEach((meal) => {
          foundMeals.set(meal.idMeal, meal);
        });
      } catch (error) {
        console.error('TheMealDB ingredient search:', error.message);
      }

      if (successfulRequests === 0) {
        onlineSearchUnavailable = true;
      }

      // Convert TheMealDB recipes into MealDeal's recipe format.
      onlineRecipes = Array.from(foundMeals.values()).map((meal) => {
        const mealIngredients = [];

        for (let i = 1; i <= 20; i++) {
          const ingredient = meal[`strIngredient${i}`]?.trim();
          const measure = meal[`strMeasure${i}`]?.trim();

          if (ingredient) {
            mealIngredients.push(
              measure ? `${measure} ${ingredient}` : ingredient
            );
          }
        }

        return {
          id: `themealdb-${meal.idMeal}`,
          title: meal.strMeal,
          image: meal.strMealThumb || null,
          description: [meal.strCategory, meal.strArea]
            .filter(Boolean)
            .join(' • '),
          ingredients: mealIngredients,
          instructions: cleanText(meal.strInstructions),
          calories: null,
          protein_g: null,
          carbs_g: null
        };
      });
    }

    // Combine saved recipes and online recipes without duplicates.
    const combinedRecipes = [...localRecipes, ...onlineRecipes];
    const seen = new Set();

    const recipes = combinedRecipes.filter((recipe) => {
      const title = recipe.title.toLowerCase();

      if (seen.has(title)) return false;

      seen.add(title);
      return true;
    });

    res.json({ recipes, onlineSearchUnavailable });
  } catch (error) {
    if (pool.isConnectionError(error)) throw error;
    console.error('Recipe database error:', error);
    res.status(500).json({ error: 'Unable to load recipes.' });
  }
});


// Add a recipe to the logged-in user's recipe collection.
router.post('/', requireAuth, async (req, res) => {
  const title = String(req.body.title || '').trim().slice(0, 100);
  const description = String(req.body.description || '').trim().slice(0, 500);
  const instructions = String(req.body.instructions || '').trim().slice(0, 5000);
  const ingredients = req.body.ingredients;

  const calories = req.body.calories === '' || req.body.calories == null
    ? null : Number(req.body.calories);
  const protein = req.body.protein_g === '' || req.body.protein_g == null
    ? null : Number(req.body.protein_g);
  const carbs = req.body.carbs_g === '' || req.body.carbs_g == null
    ? null : Number(req.body.carbs_g);

  if (!title) {
    return res.status(400).json({ error: 'Please enter a recipe name.' });
  }

  if (!Array.isArray(ingredients) || ingredients.length === 0) {
    return res.status(400).json({ error: 'Please enter at least one ingredient.' });
  }

  if (ingredients.length > 100) {
    return res.status(400).json({ error: 'Too many ingredients.' });
  }

  if (!instructions) {
    return res.status(400).json({ error: 'Please enter cooking instructions.' });
  }

  const cleanIngredients = ingredients
    .map((item) => String(item || '').trim().slice(0, 200))
    .filter(Boolean);

  if (cleanIngredients.length === 0) {
    return res.status(400).json({ error: 'Please enter valid ingredients.' });
  }

  const nutritionValues = [calories, protein, carbs];

  if (nutritionValues.some((value) =>
    value !== null && (!Number.isFinite(value) || value < 0 || value > 100000)
  )) {
    return res.status(400).json({ error: 'Please enter valid nutrition numbers.' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO recipes
        (user_id, title, description, ingredients, instructions,
         calories, protein_g, carbs_g)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, title, description, ingredients, instructions,
                 calories, protein_g, carbs_g`,
      [
        req.user.id,
        title,
        description,
        cleanIngredients.join('\n'),
        instructions,
        calories,
        protein,
        carbs
      ]
    );

    const recipe = result.rows[0];

    res.status(201).json({
      message: 'Your recipe was saved!',
      recipe: {
        ...recipe,
        ingredients: recipe.ingredients.split('\n')
      }
    });
  } catch (error) {
    if (pool.isConnectionError(error)) throw error;
    console.error('Save recipe error:', error);
    res.status(500).json({ error: 'Unable to save your recipe.' });
  }
});

// Get an individual recipe saved in PostgreSQL.
router.get('/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, title, description, ingredients, instructions,
              calories, protein_g, carbs_g
         FROM recipes
        WHERE id = $1`,
      [Number(req.params.id) || 0]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Recipe not found.' });
    }

    const recipe = result.rows[0];

    res.json({
      recipe: {
        ...recipe,
        ingredients: recipe.ingredients
          ? recipe.ingredients.split('\n')
          : []
      }
    });
  } catch (error) {
    if (pool.isConnectionError(error)) throw error;
    console.error('Recipe lookup error:', error);
    res.status(500).json({ error: 'Unable to load recipe.' });
  }
});

module.exports = router;
