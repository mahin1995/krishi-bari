-- Krishi Bari schema (PostgreSQL / Neon). Idempotent: safe to run many times.
-- Money is NUMERIC(12,2). Quantities are integers.

CREATE TABLE IF NOT EXISTS categories (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order  INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vendors (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  phone       TEXT,
  address     TEXT,
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id                   SERIAL PRIMARY KEY,
  slug                 TEXT NOT NULL UNIQUE,
  name                 TEXT NOT NULL,
  description          TEXT NOT NULL DEFAULT '',
  category_id          INT REFERENCES categories(id),
  selling_price        NUMERIC(12,2) NOT NULL CHECK (selling_price >= 0),
  compare_at_price     NUMERIC(12,2) CHECK (compare_at_price IS NULL OR compare_at_price >= 0), -- old price, shown struck through
  avg_cost_price       NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (avg_cost_price >= 0),
  stock_qty            INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  low_stock_threshold  INT NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  pack_size            TEXT NOT NULL DEFAULT '',
  badge                TEXT,
  keywords             TEXT NOT NULL DEFAULT '',
  sort_order           INT NOT NULL DEFAULT 0,
  active               BOOLEAN NOT NULL DEFAULT TRUE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_category_idx ON products(category_id);

CREATE TABLE IF NOT EXISTS product_images (
  id          SERIAL PRIMARY KEY,
  product_id  INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url         TEXT NOT NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  is_primary  BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX IF NOT EXISTS product_images_product_idx ON product_images(product_id, sort_order);
CREATE UNIQUE INDEX IF NOT EXISTS product_images_one_primary ON product_images(product_id) WHERE is_primary;

CREATE TABLE IF NOT EXISTS purchases (
  id             SERIAL PRIMARY KEY,
  vendor_id      INT NOT NULL REFERENCES vendors(id),
  purchase_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  note           TEXT,
  total_amount   NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS purchases_vendor_idx ON purchases(vendor_id, purchase_date);

CREATE TABLE IF NOT EXISTS purchase_items (
  id            SERIAL PRIMARY KEY,
  purchase_id   INT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  product_id    INT NOT NULL REFERENCES products(id),
  qty           INT NOT NULL CHECK (qty > 0),
  buying_price  NUMERIC(12,2) NOT NULL CHECK (buying_price >= 0)
);
CREATE INDEX IF NOT EXISTS purchase_items_purchase_idx ON purchase_items(purchase_id);

-- qty is a signed delta: positive adds stock (IN, RETURN, ADJUST+), negative removes it (OUT, ADJUST-).
CREATE TABLE IF NOT EXISTS stock_movements (
  id          BIGSERIAL PRIMARY KEY,
  product_id  INT NOT NULL REFERENCES products(id),
  type        TEXT NOT NULL CHECK (type IN ('IN', 'OUT', 'ADJUST', 'RETURN')),
  qty         INT NOT NULL CHECK (qty <> 0),
  ref_type    TEXT,
  ref_id      INT,
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_movements_product_idx ON stock_movements(product_id, created_at);

CREATE TABLE IF NOT EXISTS delivery_zones (
  id                   SERIAL PRIMARY KEY,
  name                 TEXT NOT NULL,
  charge               NUMERIC(12,2) NOT NULL CHECK (charge >= 0),
  free_delivery_above  NUMERIC(12,2) CHECK (free_delivery_above IS NULL OR free_delivery_above >= 0),
  active               BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order           INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id                  SERIAL PRIMARY KEY,
  customer_name       TEXT NOT NULL,
  phone               TEXT NOT NULL,
  address             TEXT NOT NULL,
  delivery_zone_id    INT REFERENCES delivery_zones(id),
  delivery_zone_name  TEXT NOT NULL DEFAULT '',          -- snapshot
  delivery_charge     NUMERIC(12,2) NOT NULL DEFAULT 0,  -- snapshot
  subtotal            NUMERIC(12,2) NOT NULL,
  total               NUMERIC(12,2) NOT NULL,
  status              TEXT NOT NULL DEFAULT 'PENDING'
                      CHECK (status IN ('PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED')),
  note                TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at        TIMESTAMPTZ,
  shipped_at          TIMESTAMPTZ,
  delivered_at        TIMESTAMPTZ,
  cancelled_at        TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS orders_status_created_idx ON orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_delivered_idx ON orders(delivered_at) WHERE status = 'DELIVERED';

CREATE TABLE IF NOT EXISTS order_items (
  id               SERIAL PRIMARY KEY,
  order_id         INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id       INT NOT NULL REFERENCES products(id),
  product_name     TEXT NOT NULL,                   -- snapshot
  qty              INT NOT NULL CHECK (qty > 0),
  unit_sell_price  NUMERIC(12,2) NOT NULL,          -- snapshot
  unit_cost_price  NUMERIC(12,2) NOT NULL           -- snapshot
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items(order_id);
CREATE INDEX IF NOT EXISTS order_items_product_idx ON order_items(product_id);

CREATE TABLE IF NOT EXISTS expense_categories (
  id    SERIAL PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS expenses (
  id            SERIAL PRIMARY KEY,
  category_id   INT NOT NULL REFERENCES expense_categories(id),
  amount        NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  note          TEXT,
  expense_date  DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS expenses_date_idx ON expenses(expense_date);

CREATE TABLE IF NOT EXISTS admin_users (
  id             SERIAL PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,   -- stored lower-case
  password_hash  TEXT NOT NULL,          -- scrypt, see lib/auth/password.ts
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS comments (
  id          SERIAL PRIMARY KEY,
  comment     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Which one-time migrations (db/migrations, catalog seed) have run. See scripts/deploy-migrate.ts.
CREATE TABLE IF NOT EXISTS schema_migrations (
  name        TEXT PRIMARY KEY,
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================ v2: roles, soft delete, production, month close
-- ALTERs keep this file idempotent for databases created before v2.

-- Users and roles. OWNER: everything. MANAGER: everything except users and month close. STAFF: orders only.
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS name   TEXT NOT NULL DEFAULT '';
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS role   TEXT NOT NULL DEFAULT 'OWNER';
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT TRUE;
DO $$ BEGIN
  ALTER TABLE admin_users ADD CONSTRAINT admin_users_role_check CHECK (role IN ('OWNER', 'MANAGER', 'STAFF'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Login is by username. Existing accounts get their email as username (it can be changed on the users page);
-- email is optional from now on.
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS username TEXT;
UPDATE admin_users SET username = lower(email) WHERE username IS NULL;
ALTER TABLE admin_users ALTER COLUMN username SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS admin_users_username_key ON admin_users (username);
ALTER TABLE admin_users ALTER COLUMN email DROP NOT NULL;

-- Soft delete: a wrong entry is marked deleted (with who/why) instead of being removed.
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS created_by    INT REFERENCES admin_users(id);
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS deleted_at    TIMESTAMPTZ;
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS deleted_by    INT REFERENCES admin_users(id);
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS delete_reason TEXT;
ALTER TABLE expenses  ADD COLUMN IF NOT EXISTS created_by    INT REFERENCES admin_users(id);
ALTER TABLE expenses  ADD COLUMN IF NOT EXISTS deleted_at    TIMESTAMPTZ;
ALTER TABLE expenses  ADD COLUMN IF NOT EXISTS deleted_by    INT REFERENCES admin_users(id);
ALTER TABLE expenses  ADD COLUMN IF NOT EXISTS delete_reason TEXT;

-- In-house production. Each entry adds stock at an estimated (standard) unit cost.
CREATE TABLE IF NOT EXISTS production_entries (
  id               SERIAL PRIMARY KEY,
  product_id       INT NOT NULL REFERENCES products(id),
  production_date  DATE NOT NULL,
  qty              INT NOT NULL CHECK (qty > 0),
  unit_cost        NUMERIC(12,2) NOT NULL CHECK (unit_cost >= 0),   -- estimate used for stock value / COGS
  note             TEXT,
  created_by       INT REFERENCES admin_users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at       TIMESTAMPTZ,
  deleted_by       INT REFERENCES admin_users(id),
  delete_reason    TEXT
);
CREATE INDEX IF NOT EXISTS production_entries_date_idx ON production_entries(production_date) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS production_cost_categories (
  id    SERIAL PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE
);

-- Actual production spending. product_id NULL = shared cost, split across products by produced qty.
CREATE TABLE IF NOT EXISTS production_costs (
  id             SERIAL PRIMARY KEY,
  cost_date      DATE NOT NULL,
  product_id     INT REFERENCES products(id),
  category_id    INT NOT NULL REFERENCES production_cost_categories(id),
  amount         NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  note           TEXT,
  created_by     INT REFERENCES admin_users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ,
  deleted_by     INT REFERENCES admin_users(id),
  delete_reason  TEXT
);
CREATE INDEX IF NOT EXISTS production_costs_date_idx ON production_costs(cost_date) WHERE deleted_at IS NULL;

-- Month close. A CLOSED month accepts no new or deleted entries. month = first day of the month.
CREATE TABLE IF NOT EXISTS month_closings (
  month        DATE PRIMARY KEY CHECK (EXTRACT(DAY FROM month) = 1),
  status       TEXT NOT NULL CHECK (status IN ('CLOSED', 'OPEN')),
  closed_at    TIMESTAMPTZ,
  closed_by    INT REFERENCES admin_users(id),
  reopened_at  TIMESTAMPTZ,
  reopened_by  INT REFERENCES admin_users(id),
  summary      JSONB                                   -- report snapshot taken at close
);

-- Actual production cost per product, fixed at month close. Next month's estimate defaults to it.
CREATE TABLE IF NOT EXISTS month_production_costs (
  month             DATE NOT NULL REFERENCES month_closings(month) ON DELETE CASCADE,
  product_id        INT NOT NULL REFERENCES products(id),
  produced_qty      INT NOT NULL,
  estimated_cost    NUMERIC(12,2) NOT NULL,
  actual_cost       NUMERIC(12,2) NOT NULL,
  actual_unit_cost  NUMERIC(12,2),
  PRIMARY KEY (month, product_id)
);

-- ============================================================ v3
-- Stock leaves when an order is DELIVERED (not when confirmed). stock_deducted
-- records whether this order's stock is out, so a cancel only puts back what left.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS stock_deducted BOOLEAN NOT NULL DEFAULT FALSE;

-- Coupon codes (checkout) and the website offer pop-up.
CREATE TABLE IF NOT EXISTS coupons (
  id            SERIAL PRIMARY KEY,
  code          TEXT NOT NULL UNIQUE,                       -- stored upper-case
  kind          TEXT NOT NULL CHECK (kind IN ('PERCENT', 'FIXED')),
  value         NUMERIC(12,2) NOT NULL CHECK (value > 0),
  min_order     NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (min_order >= 0),
  max_discount  NUMERIC(12,2) CHECK (max_discount IS NULL OR max_discount > 0),
  starts_on     DATE,
  ends_on       DATE,
  usage_limit   INT CHECK (usage_limit IS NULL OR usage_limit > 0),
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (kind <> 'PERCENT' OR value <= 100)
);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_code TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount NUMERIC(12,2) NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS orders_coupon_idx ON orders(coupon_code) WHERE coupon_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS promos (
  id           SERIAL PRIMARY KEY,
  title        TEXT NOT NULL,
  body         TEXT,
  image_url    TEXT,
  button_text  TEXT,
  button_link  TEXT,
  coupon_id    INT REFERENCES coupons(id),
  starts_on    DATE,
  ends_on      DATE,
  active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Refunds on delivered orders: money back, optionally goods back to stock.
CREATE TABLE IF NOT EXISTS refunds (
  id             SERIAL PRIMARY KEY,
  order_id       INT NOT NULL REFERENCES orders(id),
  refund_date    DATE NOT NULL,
  amount         NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  reason         TEXT NOT NULL,
  created_by     INT REFERENCES admin_users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ,
  deleted_by     INT REFERENCES admin_users(id),
  delete_reason  TEXT
);
CREATE INDEX IF NOT EXISTS refunds_order_idx ON refunds(order_id);
CREATE INDEX IF NOT EXISTS refunds_date_idx ON refunds(refund_date) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS refund_items (
  id          SERIAL PRIMARY KEY,
  refund_id   INT NOT NULL REFERENCES refunds(id) ON DELETE CASCADE,
  product_id  INT NOT NULL REFERENCES products(id),
  qty         INT NOT NULL CHECK (qty > 0),
  restock     BOOLEAN NOT NULL,                   -- TRUE: good, back to stock; FALSE: returned damaged
  unit_cost   NUMERIC(12,2) NOT NULL              -- cost snapshot from the order line
);

-- Damaged / spoiled stock written off (a loss at the average cost of the day).
CREATE TABLE IF NOT EXISTS stock_damages (
  id             SERIAL PRIMARY KEY,
  damage_date    DATE NOT NULL,
  product_id     INT NOT NULL REFERENCES products(id),
  qty            INT NOT NULL CHECK (qty > 0),
  unit_cost      NUMERIC(12,2) NOT NULL,
  reason         TEXT NOT NULL,
  created_by     INT REFERENCES admin_users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ,
  deleted_by     INT REFERENCES admin_users(id),
  delete_reason  TEXT
);
CREATE INDEX IF NOT EXISTS stock_damages_date_idx ON stock_damages(damage_date) WHERE deleted_at IS NULL;

-- Bulk sales to other businesses (vendors table holds both suppliers and buyers).
CREATE TABLE IF NOT EXISTS wholesale_sales (
  id             SERIAL PRIMARY KEY,
  vendor_id      INT NOT NULL REFERENCES vendors(id),
  sale_date      DATE NOT NULL,
  note           TEXT,
  total_amount   NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
  created_by     INT REFERENCES admin_users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ,
  deleted_by     INT REFERENCES admin_users(id),
  delete_reason  TEXT
);
CREATE INDEX IF NOT EXISTS wholesale_sales_date_idx ON wholesale_sales(sale_date) WHERE deleted_at IS NULL;
CREATE TABLE IF NOT EXISTS wholesale_sale_items (
  id          SERIAL PRIMARY KEY,
  sale_id     INT NOT NULL REFERENCES wholesale_sales(id) ON DELETE CASCADE,
  product_id  INT NOT NULL REFERENCES products(id),
  qty         INT NOT NULL CHECK (qty > 0),
  unit_price  NUMERIC(12,2) NOT NULL CHECK (unit_price >= 0),
  unit_cost   NUMERIC(12,2) NOT NULL              -- average cost when it left stock
);

-- Cash book: hand-written cash in/out (owner deposit, withdrawal, opening balance...).
-- Everything else (orders, refunds, purchases, expenses...) is read from its own table.
CREATE TABLE IF NOT EXISTS cash_entries (
  id             SERIAL PRIMARY KEY,
  entry_date     DATE NOT NULL,
  direction      TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
  amount         NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  note           TEXT NOT NULL,
  created_by     INT REFERENCES admin_users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ,
  deleted_by     INT REFERENCES admin_users(id),
  delete_reason  TEXT
);
CREATE INDEX IF NOT EXISTS cash_entries_date_idx ON cash_entries(entry_date) WHERE deleted_at IS NULL;

-- Supplier dues. A purchase records how much was paid on the day (paid_amount); the rest is owed
-- to the supplier until a vendor_payments row pays it. Due = opening_due + purchases − paid.
-- Existing purchases are backfilled as fully paid, so past cash-book balances do not change.
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS paid_amount NUMERIC(12,2);
UPDATE purchases SET paid_amount = total_amount WHERE paid_amount IS NULL;
ALTER TABLE purchases ALTER COLUMN paid_amount SET NOT NULL;
DO $$ BEGIN
  ALTER TABLE purchases ADD CONSTRAINT purchases_paid_check CHECK (paid_amount >= 0 AND paid_amount <= total_amount);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Money already owed to the supplier before it was entered here.
ALTER TABLE vendors ADD COLUMN IF NOT EXISTS opening_due NUMERIC(12,2) NOT NULL DEFAULT 0;
DO $$ BEGIN
  ALTER TABLE vendors ADD CONSTRAINT vendors_opening_due_check CHECK (opening_due >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Later payments to a supplier. Every payment is cash out in the cash book; method is a label.
CREATE TABLE IF NOT EXISTS vendor_payments (
  id             SERIAL PRIMARY KEY,
  vendor_id      INT NOT NULL REFERENCES vendors(id),
  payment_date   DATE NOT NULL,
  amount         NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  method         TEXT NOT NULL DEFAULT 'CASH' CHECK (method IN ('CASH', 'BANK', 'MOBILE')),
  purchase_id    INT REFERENCES purchases(id),
  note           TEXT,
  created_by     INT REFERENCES admin_users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at     TIMESTAMPTZ,
  deleted_by     INT REFERENCES admin_users(id),
  delete_reason  TEXT
);
CREATE INDEX IF NOT EXISTS vendor_payments_vendor_idx ON vendor_payments(vendor_id, payment_date) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS vendor_payments_date_idx ON vendor_payments(payment_date) WHERE deleted_at IS NULL;
