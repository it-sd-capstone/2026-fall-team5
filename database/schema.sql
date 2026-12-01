-- MealDeal schema (PostgreSQL). Safe to run more than once.

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recipes (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title        TEXT NOT NULL,
  ingredients  TEXT NOT NULL,
  instructions TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE recipes ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE recipes ADD COLUMN IF NOT EXISTS calories INTEGER;
ALTER TABLE recipes ADD COLUMN IF NOT EXISTS protein_g INTEGER;
ALTER TABLE recipes ADD COLUMN IF NOT EXISTS carbs_g INTEGER;

-- One entry per user, weekday, and meal.
CREATE TABLE IF NOT EXISTS meal_plan_entries (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     TEXT NOT NULL CHECK (day IN ('Monday','Tuesday','Wednesday','Thursday','Friday')),
  meal    TEXT NOT NULL CHECK (meal IN ('breakfast','lunch','dinner')),
  text    TEXT NOT NULL,
  PRIMARY KEY (user_id, day, meal)
);

CREATE TABLE IF NOT EXISTS grocery_items (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  quantity   TEXT NOT NULL DEFAULT '',
  checked    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Starter recipes (shared, no owner). Only added when a title is missing.
INSERT INTO recipes (title, description, ingredients, instructions, calories, protein_g, carbs_g)
SELECT v.title, v.description, v.ingredients, v.instructions, v.calories, v.protein_g, v.carbs_g
FROM (VALUES
  ('Chicken Alfredo', 'Creamy Alfredo pasta with grilled chicken.',
   E'Chicken breast\nFettuccine pasta\nHeavy cream\nParmesan cheese\nGarlic',
   'Grill the chicken and slice it. Boil the pasta. Simmer cream, garlic, and parmesan into a sauce, then toss with the pasta and chicken.',
   620, 42, 55),
  ('Grilled Chicken Bowl', 'A healthy bowl with chicken, rice, and vegetables.',
   E'Chicken breast\nBrown rice\nBroccoli\nAvocado\nOlive oil',
   'Cook the rice. Grill the chicken and steam the broccoli. Layer everything in a bowl, add sliced avocado, and drizzle with olive oil.',
   480, 40, 45),
  ('Breakfast Omelet', 'A simple omelet with eggs, cheese, and vegetables.',
   E'3 eggs\nCheddar cheese\nSpinach\nBell peppers\nButter',
   'Melt butter in a pan. Saute the peppers and spinach, pour in the beaten eggs, add cheese, and fold when set.',
   350, 24, 8)
) AS v(title, description, ingredients, instructions, calories, protein_g, carbs_g)
WHERE NOT EXISTS (SELECT 1 FROM recipes r WHERE r.title = v.title AND r.user_id IS NULL);
