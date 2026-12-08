const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const pool = require('../server/database');
const { applySchema } = require('../server/schema');
const app = require('../server/server');

let server;
let base;
const stamp = Date.now();
const emailA = `test-a-${stamp}@example.com`;
const emailB = `test-b-${stamp}@example.com`;
let tokenA;
let tokenB;

async function call(method, url, token, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

before(async () => {
  // Make sure the tables exist, then start the app on a free port.
  await applySchema();
  server = http.createServer(app).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await pool.query('DELETE FROM users WHERE email = ANY($1)', [[emailA, emailB]]);
  server.close();
  await pool.end();
});

test('register creates an account and returns a token', async () => {
  const res = await call('POST', '/api/auth/register', null, {
    name: 'Test A',
    email: emailA,
    password: 'password123',
  });
  assert.strictEqual(res.status, 201);
  assert.ok(res.body.token);
  tokenA = res.body.token;

  const other = await call('POST', '/api/auth/register', null, {
    name: 'Test B',
    email: emailB,
    password: 'password123',
  });
  tokenB = other.body.token;
});

test('register rejects a duplicate email, short password, and bad email', async () => {
  const dup = await call('POST', '/api/auth/register', null, {
    name: 'Again',
    email: emailA,
    password: 'password123',
  });
  assert.strictEqual(dup.status, 409);

  const short = await call('POST', '/api/auth/register', null, {
    name: 'X',
    email: `short-${stamp}@example.com`,
    password: 'abc',
  });
  assert.strictEqual(short.status, 400);

  const bad = await call('POST', '/api/auth/register', null, {
    name: 'X',
    email: 'not-an-email',
    password: 'password123',
  });
  assert.strictEqual(bad.status, 400);
});

test('login works with the right password and fails with the wrong one', async () => {
  const good = await call('POST', '/api/auth/login', null, { email: emailA, password: 'password123' });
  assert.strictEqual(good.status, 200);
  assert.ok(good.body.token);

  const bad = await call('POST', '/api/auth/login', null, { email: emailA, password: 'wrongpassword' });
  assert.strictEqual(bad.status, 401);
});

test('passwords are not stored as plain text', async () => {
  const result = await pool.query('SELECT password_hash FROM users WHERE email = $1', [emailA]);
  assert.ok(!result.rows[0].password_hash.includes('password123'));
});

test('protected routes require a login', async () => {
  for (const url of ['/api/mealplan', '/api/grocery', '/api/auth/me']) {
    const res = await call('GET', url, null);
    assert.strictEqual(res.status, 401, url);
  }
  const fake = await call('GET', '/api/grocery', 'not-a-real-token');
  assert.strictEqual(fake.status, 401);
});

test('meal plan saves, loads, updates, and clears a slot', async () => {
  const save = await call('PUT', '/api/mealplan', tokenA, { day: 'Monday', meal: 'lunch', text: 'Chicken bowl' });
  assert.strictEqual(save.status, 200);

  await call('PUT', '/api/mealplan', tokenA, { day: 'Monday', meal: 'lunch', text: 'Omelet' });
  let plan = await call('GET', '/api/mealplan', tokenA);
  assert.strictEqual(plan.body.plan.Monday.lunch.text, 'Omelet');

  await call('PUT', '/api/mealplan', tokenA, { day: 'Monday', meal: 'lunch', text: '' });
  plan = await call('GET', '/api/mealplan', tokenA);
  assert.strictEqual(plan.body.plan.Monday, undefined);
});

test('meal plan rejects an invalid day or meal', async () => {
  const day = await call('PUT', '/api/mealplan', tokenA, { day: 'Funday', meal: 'lunch', text: 'x' });
  assert.strictEqual(day.status, 400);
  const meal = await call('PUT', '/api/mealplan', tokenA, { day: 'Monday', meal: 'snack', text: 'x' });
  assert.strictEqual(meal.status, 400);
});

test('grocery list adds, checks, and deletes items', async () => {
  const added = await call('POST', '/api/grocery', tokenA, { name: 'Milk', quantity: 1, unit: 'gallon' });
  assert.strictEqual(added.status, 201);
  assert.strictEqual(added.body.item.quantity, 1);
  assert.strictEqual(added.body.item.unit, 'gallon');
  const id = added.body.item.id;

  const checked = await call('PATCH', `/api/grocery/${id}`, tokenA, { checked: true });
  assert.strictEqual(checked.body.item.checked, true);

  let list = await call('GET', '/api/grocery', tokenA);
  assert.strictEqual(list.body.items.length, 1);

  const removed = await call('DELETE', `/api/grocery/${id}`, tokenA);
  assert.strictEqual(removed.status, 200);
  list = await call('GET', '/api/grocery', tokenA);
  assert.strictEqual(list.body.items.length, 0);
});

test('users cannot see or change each other\'s data', async () => {
  const added = await call('POST', '/api/grocery', tokenA, { name: 'Eggs', quantity: 12 });
  const id = added.body.item.id;
  await call('PUT', '/api/mealplan', tokenA, { day: 'Friday', meal: 'dinner', text: 'Pasta' });

  const theirList = await call('GET', '/api/grocery', tokenB);
  assert.strictEqual(theirList.body.items.length, 0);
  const theirPlan = await call('GET', '/api/mealplan', tokenB);
  assert.deepStrictEqual(theirPlan.body.plan, {});

  const steal = await call('DELETE', `/api/grocery/${id}`, tokenB);
  assert.strictEqual(steal.status, 404);
  const edit = await call('PATCH', `/api/grocery/${id}`, tokenB, { checked: true });
  assert.strictEqual(edit.status, 404);
});

test('logout ends the session', async () => {
  const login = await call('POST', '/api/auth/login', null, { email: emailB, password: 'password123' });
  const token = login.body.token;
  assert.strictEqual((await call('GET', '/api/auth/me', token)).status, 200);
  await call('POST', '/api/auth/logout', token);
  assert.strictEqual((await call('GET', '/api/auth/me', token)).status, 401);
});

test('recipes can be browsed without an account', async () => {
  const res = await call('GET', '/api/recipes', null);
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.recipes.length >= 3);
  assert.ok(Array.isArray(res.body.recipes[0].ingredients));
});

test('recipe search finds matches by title and by ingredient, ignoring case', async () => {
  const byTitle = await call('GET', '/api/recipes?q=omelet', null);
  assert.ok(byTitle.body.recipes.some((r) => r.title === 'Breakfast Omelet'));

  const byIngredient = await call('GET', '/api/recipes?q=BROCCOLI', null);
  assert.ok(byIngredient.body.recipes.some((r) => r.title === 'Grilled Chicken Bowl'));

  const none = await call('GET', '/api/recipes?q=zzzznotarecipe', null);
  assert.strictEqual(none.body.recipes.length, 0);
});

test('recipe search treats % and quotes as plain text', async () => {
  // Only saved recipes are checked: results from the online TheMealDB search
  // (ids start with "themealdb-") depend on the internet, not on our database.
  const saved = (res) => res.body.recipes.filter((r) => !String(r.id).startsWith('themealdb-'));

  const percent = await call('GET', '/api/recipes?q=%25', null);
  assert.strictEqual(percent.status, 200);
  assert.strictEqual(saved(percent).length, 0);
  const quote = await call('GET', "/api/recipes?q=' OR 1=1 --", null);
  assert.strictEqual(saved(quote).length, 0);
});

test('a single recipe can be loaded by id', async () => {
  const list = await call('GET', '/api/recipes', null);
  const res = await call('GET', `/api/recipes/${list.body.recipes[0].id}`, null);
  assert.strictEqual(res.status, 200);
  const missing = await call('GET', '/api/recipes/999999', null);
  assert.strictEqual(missing.status, 404);
});

test('grocery quantities must be numbers above zero', async () => {
  // Issues #1 (negative quantities) and #2 (quantities should be numbers).
  const bad = [-1, '-5', 0, '0', 'abc', '1 gal', '', null, undefined, 10001, true, [3]];
  for (const quantity of bad) {
    const res = await call('POST', '/api/grocery', tokenA, { name: 'Bad', quantity });
    assert.strictEqual(res.status, 400, `quantity ${JSON.stringify(quantity)} should be rejected`);
    assert.ok(res.body.error);
  }
  const negative = await call('POST', '/api/grocery', tokenA, { name: 'Bad', quantity: -2 });
  assert.match(negative.body.error, /negative/i);

  const list = await call('GET', '/api/grocery', tokenA);
  assert.ok(!list.body.items.some((item) => item.name === 'Bad'));
});

test('grocery quantities accept whole numbers, decimals, and numeric text', async () => {
  const whole = await call('POST', '/api/grocery', tokenA, { name: 'Apples', quantity: 6 });
  assert.strictEqual(whole.status, 201);
  assert.strictEqual(whole.body.item.quantity, 6);

  const decimal = await call('POST', '/api/grocery', tokenA, { name: 'Flour', quantity: '2.5', unit: 'lb' });
  assert.strictEqual(decimal.status, 201);
  assert.strictEqual(decimal.body.item.quantity, 2.5);

  await call('DELETE', `/api/grocery/${whole.body.item.id}`, tokenA);
  await call('DELETE', `/api/grocery/${decimal.body.item.id}`, tokenA);
});

test('grocery items still need a name', async () => {
  const res = await call('POST', '/api/grocery', tokenA, { name: '   ', quantity: 1 });
  assert.strictEqual(res.status, 400);
});

test('register reports a missing name or email clearly', async () => {
  const noName = await call('POST', '/api/auth/register', null, {
    email: `noname-${stamp}@example.com`,
    password: 'password123',
  });
  assert.strictEqual(noName.status, 400);
  assert.match(noName.body.error, /name/i);

  const noEmail = await call('POST', '/api/auth/register', null, { name: 'X', password: 'password123' });
  assert.strictEqual(noEmail.status, 400);
  assert.match(noEmail.body.error, /email/i);
});

test('the site opens on the login page, not a landing page', async () => {
  const res = await fetch(`${base}/`, { redirect: 'manual' });
  assert.strictEqual(res.status, 302);
  assert.strictEqual(res.headers.get('location'), '/login.html');
  assert.strictEqual((await fetch(`${base}/index.html`)).status, 404);
});

test('the health check reports a connected database', async () => {
  const res = await call('GET', '/api/health', null);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.database, 'connected');
});

test('an unreachable database gives a clear 503 instead of a crash', async () => {
  // Issues #6 and #7: pretend the database refuses connections.
  const realQuery = pool.query;
  pool.query = async () => {
    const err = new Error('connect ECONNREFUSED 127.0.0.1:5432');
    err.code = 'ECONNREFUSED';
    throw err;
  };
  try {
    const health = await call('GET', '/api/health', null);
    assert.strictEqual(health.status, 503);
    assert.strictEqual(health.body.database, 'unreachable');

    const register = await call('POST', '/api/auth/register', null, {
      name: 'Down',
      email: `down-${stamp}@example.com`,
      password: 'password123',
    });
    assert.strictEqual(register.status, 503);
    assert.match(register.body.error, /database/i);
  } finally {
    pool.query = realQuery;
  }
});

test('running the database setup twice is safe', async () => {
  await applySchema();
  await applySchema();
  const res = await call('GET', '/api/recipes', null);
  assert.strictEqual(res.status, 200);
});

test('recipe ingredients are added to the grocery list with numeric quantities', async () => {
  const res = await call('POST', '/api/grocery/recipe', tokenA, {
    ingredients: ['2 eggs', '1/2 cup milk', '1 tbsp Sugar', 'Pinch of salt', '200g Flour'],
  });
  assert.strictEqual(res.status, 201);
  const byName = Object.fromEntries(res.body.items.map((item) => [item.name, item]));

  assert.strictEqual(byName.eggs.quantity, 2);
  assert.strictEqual(byName.milk.quantity, 0.5);
  assert.strictEqual(byName.milk.unit, 'cup');
  assert.strictEqual(byName.Sugar.unit, 'tbsp');
  assert.strictEqual(byName['Pinch of salt'].quantity, 1);
  assert.strictEqual(byName.Flour.quantity, 200);
  assert.strictEqual(byName.Flour.unit, 'g');

  for (const item of res.body.items) await call('DELETE', `/api/grocery/${item.id}`, tokenA);

  const empty = await call('POST', '/api/grocery/recipe', tokenA, { ingredients: [] });
  assert.strictEqual(empty.status, 400);
});
