const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");

let dbInstance;
const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

function initDb() {
  if (dbInstance) return dbInstance;
  const dbPath = process.env.DATABASE_FILE
    ? path.resolve(process.cwd(), process.env.DATABASE_FILE)
    : path.join(__dirname, "threadslicer.db");
  dbInstance = new Database(dbPath);
  const schemaPath = path.join(__dirname, "schema.sql");
  if (fs.existsSync(schemaPath)) {
    const schema = fs.readFileSync(schemaPath, "utf8");
    dbInstance.exec(schema);
  } else {
    createTables(dbInstance);
  }
  return dbInstance;
}

function createTables(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT UNIQUE NOT NULL,
      plan TEXT NOT NULL DEFAULT 'free',
      usage_count INTEGER NOT NULL DEFAULT 0,
      period_start INTEGER NOT NULL,
      period_end INTEGER NOT NULL,
      stripe_customer_id TEXT,
      stripe_subscription_id TEXT
    );

    CREATE TABLE IF NOT EXISTS summaries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      tokens_used INTEGER,
      model TEXT,
      success INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);
}

function getDb() {
  if (!dbInstance) {
    initDb();
  }
  return dbInstance;
}

function getUserByDeviceId(deviceId) {
  return getDb().prepare("SELECT * FROM users WHERE device_id = ?").get(deviceId);
}

function getUserByStripeCustomer(customerId) {
  return getDb().prepare("SELECT * FROM users WHERE stripe_customer_id = ?").get(customerId);
}

function getOrCreateUser(deviceId) {
  let user = getUserByDeviceId(deviceId);
  if (user) return user;
  const now = Date.now();
  const start = Math.floor(now / 1000);
  const end = Math.floor((now + PERIOD_MS) / 1000);
  const info = getDb()
    .prepare(
      "INSERT INTO users (device_id, period_start, period_end) VALUES (?, ?, ?)"
    )
    .run(deviceId, start, end);
  user = getDb().prepare("SELECT * FROM users WHERE id = ?").get(info.lastInsertRowid);
  return user;
}

function resetPeriodIfNeeded(user) {
  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec <= user.period_end) return user;
  const newStart = nowSec;
  const newEnd = Math.floor((Date.now() + PERIOD_MS) / 1000);
  getDb()
    .prepare(
      "UPDATE users SET usage_count = 0, period_start = ?, period_end = ? WHERE id = ?"
    )
    .run(newStart, newEnd, user.id);
  return getDb().prepare("SELECT * FROM users WHERE id = ?").get(user.id);
}

function updateUsage(userId, increment = 1) {
  getDb()
    .prepare("UPDATE users SET usage_count = usage_count + ? WHERE id = ?")
    .run(increment, userId);
  return getDb().prepare("SELECT * FROM users WHERE id = ?").get(userId);
}

function logSummary(userId, metadata = {}) {
  const stmt = getDb().prepare(
    "INSERT INTO summaries (user_id, created_at, tokens_used, model, success) VALUES (?, ?, ?, ?, ?)"
  );
  stmt.run(
    userId,
    Math.floor(Date.now() / 1000),
    metadata.tokens_used || null,
    metadata.model || null,
    metadata.success ? 1 : 0
  );
}

function updateStripeInfo(userId, fields) {
  const sets = [];
  const values = [];
  Object.entries(fields).forEach(([key, value]) => {
    sets.push(`${key} = ?`);
    values.push(value);
  });
  if (!sets.length) {
    return getDb().prepare("SELECT * FROM users WHERE id = ?").get(userId);
  }
  values.push(userId);
  const sql = `UPDATE users SET ${sets.join(", ")} WHERE id = ?`;
  getDb().prepare(sql).run(...values);
  return getDb().prepare("SELECT * FROM users WHERE id = ?").get(userId);
}

module.exports = {
  initDb,
  getDb,
  getOrCreateUser,
  resetPeriodIfNeeded,
  updateUsage,
  logSummary,
  getUserByStripeCustomer,
  updateStripeInfo,
};
