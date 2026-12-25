-- Kembalo: one database, many shops. Every customer row belongs to exactly one shop.
CREATE TABLE IF NOT EXISTS shops (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, type TEXT NOT NULL, country TEXT NOT NULL, lang TEXT NOT NULL,
  ink TEXT NOT NULL, google TEXT, whatsapp TEXT, needed INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', -- active | paused | demo
  staff_pin TEXT, owner_pin TEXT, pin_v INTEGER NOT NULL DEFAULT 1, fee REAL, paid_until TEXT, note TEXT,
  created INTEGER NOT NULL, touched INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS branches (id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, name TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS branches_shop ON branches(shop_id);
CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, name TEXT NOT NULL, price REAL NOT NULL, earns INTEGER NOT NULL, reward INTEGER NOT NULL DEFAULT 0,
  remind INTEGER, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS services_shop ON services(shop_id);
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL, phone TEXT, bday TEXT, lang TEXT NOT NULL,
  joined INTEGER NOT NULL, consent INTEGER, no_msg INTEGER NOT NULL DEFAULT 0, sample INTEGER NOT NULL DEFAULT 0, last INTEGER, visits INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS customers_code ON customers(shop_id, code);
CREATE UNIQUE INDEX IF NOT EXISTS customers_phone ON customers(shop_id, phone) WHERE phone IS NOT NULL;
-- A card remembers the rule it started with, so a later change never moves the goal on someone.
CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, customer_id TEXT NOT NULL, needed INTEGER NOT NULL, earns TEXT NOT NULL,
  reward_id TEXT, reward_name TEXT, stamps INTEGER NOT NULL DEFAULT 0, paper INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open', opened INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS cards_customer ON cards(customer_id);
CREATE INDEX IF NOT EXISTS cards_shop ON cards(shop_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS cards_one_open ON cards(customer_id) WHERE status = 'open';
CREATE TABLE IF NOT EXISTS visits (
  id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, branch_id TEXT, customer_id TEXT NOT NULL, t INTEGER NOT NULL, total REAL NOT NULL, first INTEGER NOT NULL DEFAULT 0,
  stamp_card TEXT, free_card TEXT, undone TEXT, stars INTEGER, note TEXT);
CREATE INDEX IF NOT EXISTS visits_customer ON visits(customer_id, t);
CREATE INDEX IF NOT EXISTS visits_shop ON visits(shop_id, t);
CREATE TABLE IF NOT EXISTS items (visit_id TEXT NOT NULL, service_id TEXT NOT NULL, name TEXT NOT NULL, price REAL NOT NULL, free INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (visit_id, service_id)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, customer_id TEXT NOT NULL, kind TEXT NOT NULL, t INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS messages_customer ON messages(customer_id, t);
CREATE INDEX IF NOT EXISTS messages_shop ON messages(shop_id, t);
CREATE TABLE IF NOT EXISTS log (id TEXT PRIMARY KEY, shop_id TEXT NOT NULL, t INTEGER NOT NULL, role TEXT NOT NULL, branch TEXT, act TEXT NOT NULL, customer_id TEXT, detail TEXT);
CREATE INDEX IF NOT EXISTS log_shop ON log(shop_id, t);
CREATE TABLE IF NOT EXISTS limits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);
