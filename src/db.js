const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');
const dir = process.env.STUDIO_DATA || path.join(__dirname, '..', 'data');
fs.mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(process.env.STUDIO_DB || path.join(dir, 'studio.db'));
db.exec(`
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS games(
  id TEXT PRIMARY KEY, slug TEXT UNIQUE, title TEXT, tagline TEXT, genre TEXT, category TEXT,
  age_rating TEXT DEFAULT 'E', status TEXT DEFAULT 'draft',  -- draft | in_review | published | unlisted | suspended
  price_cents INTEGER DEFAULT 0, icon_color TEXT, design TEXT, research TEXT, prompt TEXT,
  current_version INTEGER DEFAULT 1, created_at INTEGER, published_at INTEGER);
CREATE TABLE IF NOT EXISTS versions(
  game_id TEXT, version INTEGER, html TEXT, notes TEXT, source TEXT, created_at INTEGER,
  PRIMARY KEY(game_id,version));
CREATE TABLE IF NOT EXISTS installs(
  game_id TEXT, device_id TEXT, first_at INTEGER, last_open_at INTEGER, uninstalled INTEGER DEFAULT 0,
  PRIMARY KEY(game_id,device_id));
CREATE TABLE IF NOT EXISTS download_events(id INTEGER PRIMARY KEY AUTOINCREMENT, game_id TEXT, device_id TEXT, version INTEGER, at INTEGER);
CREATE TABLE IF NOT EXISTS sessions(
  id TEXT PRIMARY KEY, game_id TEXT, device_id TEXT, version INTEGER, started_at INTEGER,
  last_beat_at INTEGER, active_seconds INTEGER DEFAULT 0, best_score INTEGER DEFAULT 0, ended INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS s_game ON sessions(game_id, started_at);
CREATE TABLE IF NOT EXISTS reviews(
  id INTEGER PRIMARY KEY AUTOINCREMENT, game_id TEXT, device_id TEXT, rating INTEGER, text TEXT, at INTEGER, reply TEXT,
  UNIQUE(game_id,device_id));
CREATE TABLE IF NOT EXISTS errors(
  id INTEGER PRIMARY KEY AUTOINCREMENT, game_id TEXT, version INTEGER, device_id TEXT, message TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY AUTOINCREMENT, game_id TEXT, reason TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS research_cache(key TEXT PRIMARY KEY, json TEXT, at INTEGER);
`);
// Migrations for multi-file builds (idempotent)
for (const sql of ["ALTER TABLE versions ADD COLUMN kind TEXT DEFAULT 'html'", "ALTER TABLE games ADD COLUMN target TEXT DEFAULT 'template'", "ALTER TABLE games ADD COLUMN language TEXT DEFAULT 'JavaScript'", "ALTER TABLE versions ADD COLUMN bytes INTEGER DEFAULT 0",
  // game manager: staged releases, listing details, maintenance mode, review moderation
  "ALTER TABLE games ADD COLUMN live_version INTEGER", "ALTER TABLE games ADD COLUMN description TEXT DEFAULT ''", "ALTER TABLE games ADD COLUMN tags TEXT DEFAULT ''",
  "ALTER TABLE games ADD COLUMN maintenance INTEGER DEFAULT 0", "ALTER TABLE games ADD COLUMN maintenance_msg TEXT DEFAULT ''", "ALTER TABLE reviews ADD COLUMN hidden INTEGER DEFAULT 0"]) { try { db.exec(sql); } catch { /* column exists */ } }
db.exec("CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY AUTOINCREMENT, game_id TEXT, at INTEGER, kind TEXT, msg TEXT); CREATE INDEX IF NOT EXISTS act_game ON activity(game_id, at)");
db.exec("UPDATE games SET live_version=current_version WHERE live_version IS NULL AND status IN ('published','unlisted')");
module.exports = db;
