-- MealDeal schema. Safe to run more than once.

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
ALTER TABLE recipes ADD COLUMN IF NOT EXISTS fat_g INTEGER;

-- Meal planner with eaten status.
-- Supports all seven days of the week.

CREATE TABLE IF NOT EXISTS meal_plan_entries (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day     TEXT NOT NULL,
  meal    TEXT NOT NULL CHECK (meal IN ('breakfast','lunch','dinner')),
  text    TEXT NOT NULL,
  eaten   BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (user_id, day, meal),
  CHECK (day IN (
    'Monday','Tuesday','Wednesday','Thursday',
    'Friday','Saturday','Sunday'
  ))
);

-- Update existing meal planner tables.

ALTER TABLE meal_plan_entries
ADD COLUMN IF NOT EXISTS eaten BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE meal_plan_entries
DROP CONSTRAINT IF EXISTS meal_plan_entries_day_check;

ALTER TABLE meal_plan_entries
ADD CONSTRAINT meal_plan_entries_day_check
CHECK (day IN (
  'Monday','Tuesday','Wednesday','Thursday',
  'Friday','Saturday','Sunday'
));

-- Individual macro goals for each user.

CREATE TABLE IF NOT EXISTS macro_goals (
  user_id    INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  calories   INTEGER NOT NULL DEFAULT 2000,
  protein_g  INTEGER NOT NULL DEFAULT 150,
  carbs_g    INTEGER NOT NULL DEFAULT 200,
  fat_g      INTEGER NOT NULL DEFAULT 65
);

-- Quantity is a positive number; the unit is optional text.
CREATE TABLE IF NOT EXISTS grocery_items (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  quantity   NUMERIC NOT NULL DEFAULT 1,
  unit       TEXT NOT NULL DEFAULT '',
  checked    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT grocery_quantity_positive CHECK (quantity > 0)
);
ALTER TABLE grocery_items ADD COLUMN IF NOT EXISTS unit TEXT NOT NULL DEFAULT '';

-- One-time upgrade for databases that still have the old text quantity column
-- (for example "1 gal"). The number moves to quantity and the rest becomes the
-- unit. Anything that is not a positive number becomes quantity 1, so no item
-- is lost. Databases that are already upgraded skip this block.
DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns
       WHERE table_schema = current_schema()
         AND table_name = 'grocery_items' AND column_name = 'quantity') = 'text' THEN
    UPDATE grocery_items SET
      unit = trim(regexp_replace(quantity, '^\s*[0-9]+(\.[0-9]+)?', '')),
      quantity = CASE
        WHEN quantity ~ '^\s*[0-9]+(\.[0-9]+)?'
         AND substring(quantity from '^\s*([0-9]+(?:\.[0-9]+)?)')::numeric > 0
        THEN substring(quantity from '^\s*([0-9]+(?:\.[0-9]+)?)')
        ELSE '1'
      END;
    ALTER TABLE grocery_items ALTER COLUMN quantity DROP DEFAULT;
    ALTER TABLE grocery_items ALTER COLUMN quantity TYPE NUMERIC USING quantity::numeric;
    ALTER TABLE grocery_items ALTER COLUMN quantity SET DEFAULT 1;
    ALTER TABLE grocery_items ADD CONSTRAINT grocery_quantity_positive CHECK (quantity > 0);
  END IF;
END $$;

-- Starter recipes.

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
WHERE NOT EXISTS (
  SELECT 1 FROM recipes r
  WHERE r.title = v.title AND r.user_id IS NULL
);

-- Saved recipes for each user.

CREATE TABLE IF NOT EXISTS favorites (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_key  TEXT NOT NULL,
  recipe_data JSONB NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, recipe_key)
);

-- Additional MealDeal recipes.

INSERT INTO recipes
  (title, description, ingredients, instructions, calories, protein_g, carbs_g)
SELECT
  v.title, v.description, v.ingredients, v.instructions,
  v.calories, v.protein_g, v.carbs_g
FROM (VALUES

  ('Turkey Taco Bowl',
   'A high-protein taco bowl with seasoned turkey, rice, and vegetables.',
   E'Ground turkey\nBrown rice\nTaco seasoning\nBlack beans\nCorn\nSalsa\nAvocado',
   'Cook the ground turkey with taco seasoning. Prepare the rice. Add rice, turkey, beans, and corn to a bowl. Top with salsa and avocado.',
   520, 38, 52),

  ('Chicken Tacos',
   'Easy chicken tacos with fresh toppings.',
   E'Chicken breast\nTortillas\nTaco seasoning\nLettuce\nTomato\nShredded cheese\nGreek yogurt',
   'Season and cook the chicken until fully cooked. Slice into strips. Fill tortillas with chicken, lettuce, tomato, cheese, and Greek yogurt.',
   430, 40, 35),

  ('Beef Stir Fry',
   'A quick beef and vegetable stir fry served over rice.',
   E'Lean beef\nBrown rice\nBroccoli\nBell peppers\nSoy sauce\nGarlic\nOlive oil',
   'Cook the rice. Slice the beef and cook in olive oil. Add vegetables, garlic, and soy sauce. Stir fry until the vegetables are tender and the beef is cooked.',
   490, 36, 48),

  ('Garlic Shrimp Pasta',
   'Garlic shrimp tossed with pasta for an easy dinner.',
   E'Shrimp\nPasta\nGarlic\nOlive oil\nParmesan cheese\nLemon\nSpinach',
   'Cook the pasta. Saute garlic and shrimp in olive oil until the shrimp are fully cooked. Add spinach, lemon juice, and pasta. Top with parmesan.',
   510, 34, 58),

  ('Greek Chicken Salad',
   'A fresh salad with grilled chicken and Greek-inspired toppings.',
   E'Chicken breast\nRomaine lettuce\nCucumber\nTomato\nFeta cheese\nRed onion\nGreek dressing',
   'Grill the chicken and slice it. Chop the vegetables. Combine lettuce, cucumber, tomato, onion, and feta. Add chicken and dressing.',
   390, 42, 18),

  ('Egg and Avocado Toast',
   'A simple breakfast with eggs and healthy fats.',
   E'2 eggs\nWhole wheat bread\nAvocado\nSalt\nBlack pepper',
   'Toast the bread. Cook the eggs to your preference. Mash avocado onto the toast and add eggs, salt, and pepper.',
   350, 18, 30),

  ('Protein Pancakes',
   'Fluffy pancakes made with protein-rich ingredients.',
   E'Oats\n2 eggs\nBanana\nProtein powder\nMilk\nBaking powder',
   'Blend oats, eggs, banana, protein powder, milk, and baking powder. Pour batter onto a heated nonstick pan. Cook both sides until golden.',
   420, 32, 45),

  ('BBQ Chicken Wrap',
   'A filling chicken wrap with barbecue sauce.',
   E'Chicken breast\nWhole wheat tortilla\nBBQ sauce\nLettuce\nShredded cheese\nGreek yogurt',
   'Cook and shred the chicken. Mix with BBQ sauce. Add chicken, lettuce, cheese, and Greek yogurt to a tortilla. Fold into a wrap.',
   440, 39, 42),

  ('Salmon Rice Bowl',
   'A balanced salmon bowl with rice and fresh vegetables.',
   E'Salmon fillet\nBrown rice\nCucumber\nAvocado\nSoy sauce\nLemon juice',
   'Cook the rice. Season salmon with lemon juice and cook until fully cooked. Add rice, salmon, cucumber, and avocado to a bowl. Drizzle with soy sauce.',
   540, 36, 50),

  ('Turkey Meatballs',
   'Homemade turkey meatballs served with pasta sauce.',
   E'Ground turkey\nEgg\nBreadcrumbs\nGarlic\nItalian seasoning\nMarinara sauce\nPasta',
   'Mix turkey, egg, breadcrumbs, garlic, and Italian seasoning. Form meatballs and bake at 400 degrees F until fully cooked. Serve with warm marinara and pasta.',
   530, 39, 55),

  ('Veggie Omelet',
   'A vegetable-filled omelet for a quick breakfast.',
   E'3 eggs\nSpinach\nBell peppers\nOnion\nCheddar cheese\nButter',
   'Beat the eggs. Saute vegetables in butter. Pour eggs into the pan. Add cheese and fold the omelet when the eggs are set.',
   360, 25, 9),

  ('Chicken Quesadilla',
   'A cheesy chicken quesadilla with a crispy tortilla.',
   E'Chicken breast\nFlour tortilla\nShredded cheese\nBell peppers\nOnion\nSalsa',
   'Cook and slice the chicken. Add chicken, cheese, peppers, and onion to half a tortilla. Fold and cook in a pan until golden and the cheese melts. Serve with salsa.',
   480, 40, 38)

) AS v(title, description, ingredients, instructions, calories, protein_g, carbs_g)
WHERE NOT EXISTS (
  SELECT 1
  FROM recipes r
  WHERE LOWER(r.title) = LOWER(v.title)
    AND r.user_id IS NULL
);
