# MealDeal

MealDeal is a website for planning meals, tracking nutrition facts, creating recipes, and building grocery lists. Users plan breakfast, lunch, and dinner for Monday through Friday. Anyone can browse recipes without an account. Creating an account lets users save recipes, meal plans, and grocery lists. The site is built with Node.js and Express on the server and PostgreSQL for data storage.

## Installation

### Requirements

- [Node.js](https://nodejs.org/) 20 or newer (includes npm)
- [PostgreSQL](https://www.postgresql.org/download/) 14 or newer
- [Git](https://git-scm.com/) and [Visual Studio Code](https://code.visualstudio.com/)

### Steps

1. Clone the repository and open the folder in Visual Studio Code:

   ```
   git clone https://github.com/it-sd-capstone/2026-fall-team5.git
   cd 2026-fall-team5
   code .
   ```

2. Open a terminal in Visual Studio Code and install the dependencies:

   ```
   npm install
   ```

3. Create the PostgreSQL database named `mealdeal`:

   ```
   createdb -U postgres mealdeal
   ```

4. Copy the example environment file to a new file named `.env` in the project's root folder (the same folder as `package.json`):

   ```
   cp .env.example .env
   ```

5. Open `.env` and set the values for your PostgreSQL server. The `.env` file is ignored by Git, so your password is never committed.

   ```
   DB_HOST=localhost
   DB_PORT=5432
   DB_USER=postgres
   DB_PASSWORD=your_password
   DB_NAME=mealdeal
   PORT=3000
   ```

6. Create the database tables from `database/schema.sql`:

   ```
   npm run db:init
   ```

## Testing

### Automated tests

The automated tests confirm that Node.js can connect to PostgreSQL and that the server's database features work: creating an account, logging in and out, saving and loading a weekly meal plan, managing a grocery list (including rejecting negative and non-numeric quantities), searching recipes, handling a database that cannot be reached, and keeping each user's data private. PostgreSQL must be running and `.env` must be configured first. The tests create their own temporary accounts and remove them when they finish.

```
npm test
```

Expected result: 26 passing tests and zero failures.

### Manual tests

Start the server with `npm start` (it creates or upgrades the tables on startup; `npm run db:init` does the same by hand), then open http://localhost:3000.

| # | Steps | Expected result |
|---|-------|-----------------|
| 1 | Open http://localhost:3000/api/health | The page shows `{"status":"ok","database":"connected", ...}` |
| 2 | Open the Recipes page without logging in | Three starter recipes are listed |
| 3 | On the Recipes page, search for `broccoli` | Only Grilled Chicken Bowl is shown |
| 4 | On the Recipes page, search for `zzzz` | The message "No recipes found." appears |
| 5 | Open the Grocery List or Meal Planner page without logging in | A message asks you to log in or create an account |
| 6 | Open http://localhost:3000 | The Login page opens (there is no landing page), and logging in sends you to the Dashboard |
| 6b | Create an account on the Register page (required fields are marked with *) | The dashboard opens and the menu shows "Log out" |
| 7 | On the Grocery List page, add "Milk" with quantity `1` and unit `gal`, check it, then refresh the page | "Milk - 1 gal" is still listed and still checked |
| 8 | On the Grocery List page, try quantity `-3`, `0`, and leave it empty | Each is rejected with a clear message ("Quantity cannot be negative.", "Quantity must be greater than zero.", "Please enter a quantity.") and nothing is added |
| 8b | On the Grocery List page, click Delete on an item | The item disappears and stays gone after a refresh |
| 9 | On the Meal Planner page, type "Chicken Alfredo" under Monday lunch and click outside the box | "Saved Monday lunch." appears, and the text is still there after a refresh |
| 10 | Click Log out, then log in with a wrong password | "Incorrect email or password." appears |
| 11 | Log in with the correct password | The dashboard opens and your saved grocery list and meal plan are back |

## Usage

### Run locally

1. Make sure PostgreSQL is running.
2. Start the server:

   ```
   npm start
   ```

3. Open http://localhost:3000 in a web browser.

For development, `npm run dev` restarts the server automatically when a file changes.

### Live website

MealDeal is hosted at: https://mealdeal-jid8.onrender.com/

When deploying to [Render](https://render.com/), create a PostgreSQL database and a Web Service from this repository, then set these values:

- Build command: `npm install`
- Start command: `npm start`
- Environment variable `DATABASE_URL`: the PostgreSQL connection URL that Render provides

The server creates and upgrades its own tables every time it starts, so a redeploy is enough to bring the hosted database up to date. If the database cannot be reached, the site answers "MealDeal cannot reach its database right now" (HTTP 503) instead of crashing, and it recovers by itself when the database comes back. Render's free PostgreSQL databases expire after 30 days, so if `/api/health` keeps reporting `unreachable`, check that the database still exists in the Render dashboard and that `DATABASE_URL` matches it.
