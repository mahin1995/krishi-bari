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
