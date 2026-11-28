-- ============================================================
-- V1__initial_schema.sql
-- Smart Shop Stock Management System — Kenya Retail POS
-- Initial database schema
-- ============================================================

-- ---- USERS ----
CREATE TABLE users (
    id              BIGSERIAL PRIMARY KEY,
    username        VARCHAR(100) NOT NULL UNIQUE,
    email           VARCHAR(255) UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    full_name       VARCHAR(255),
    role            VARCHAR(20)  NOT NULL DEFAULT 'CASHIER',  -- 'ADMIN' | 'CASHIER'
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMP    NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP    NOT NULL DEFAULT NOW()
);

-- ---- PRODUCTS ----
CREATE TABLE products (
    id                       BIGSERIAL PRIMARY KEY,
    name                     VARCHAR(255) NOT NULL,
    category                 VARCHAR(100),
    description              TEXT,
    unit_price               NUMERIC(15,2) NOT NULL CHECK (unit_price > 0),
    initial_quantity         INTEGER NOT NULL CHECK (initial_quantity >= 0),
    remaining_quantity       INTEGER NOT NULL DEFAULT 0 CHECK (remaining_quantity >= 0),
    min_stock_threshold      INTEGER NOT NULL DEFAULT 5 CHECK (min_stock_threshold >= 0),
    expiry_date              DATE,
    -- Image fields
    image_url                TEXT,
    image_source             VARCHAR(20),   -- 'UPLOADED' | 'AI_GENERATED' | 'RETRIEVED' | NULL
    image_approved           BOOLEAN DEFAULT FALSE,
    -- AI metadata
    ai_suggested_category    VARCHAR(100),
    ai_suggested_description TEXT,
    -- Audit
    created_by               BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at               TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at               TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_products_name ON products(name);
CREATE INDEX idx_products_category ON products(category);
CREATE INDEX idx_products_remaining_qty ON products(remaining_quantity);
CREATE INDEX idx_products_expiry ON products(expiry_date);

-- ---- SALES ----
CREATE TABLE sales (
    id              BIGSERIAL PRIMARY KEY,
    receipt_no      VARCHAR(30) NOT NULL UNIQUE,
    product_id      BIGINT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity_sold   INTEGER NOT NULL CHECK (quantity_sold > 0),
    unit_price      NUMERIC(15,2) NOT NULL CHECK (unit_price > 0),
    total_amount    NUMERIC(15,2) NOT NULL,
    payment_method  VARCHAR(30) DEFAULT 'CASH',   -- 'CASH' | 'MPESA' | 'CREDIT'
    cashier_id      BIGINT REFERENCES users(id) ON DELETE SET NULL,
    -- Reversal fields
    is_reversed     BOOLEAN NOT NULL DEFAULT FALSE,
    reversed_by     BIGINT REFERENCES users(id) ON DELETE SET NULL,
    reversal_reason TEXT,
    reversed_at     TIMESTAMP,
    -- Notes
    notes           TEXT,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sales_product ON sales(product_id);
CREATE INDEX idx_sales_cashier ON sales(cashier_id);
CREATE INDEX idx_sales_created ON sales(created_at);
CREATE INDEX idx_sales_receipt ON sales(receipt_no);

-- ---- STOCK MOVEMENTS (AUDIT LEDGER) ----
CREATE TABLE stock_movements (
    id               BIGSERIAL PRIMARY KEY,
    product_id       BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    movement_type    VARCHAR(30) NOT NULL,
    -- Movement types: INITIAL_REGISTRATION | REPLENISHMENT | SALE | SALE_REVERSAL |
    --                 ADJUSTMENT | CUSTOMER_RETURN | DAMAGED | EXPIRED | CONDITION_REMOVAL
    quantity_change  INTEGER NOT NULL,     -- positive = added, negative = deducted
    previous_qty     INTEGER NOT NULL,
    new_qty          INTEGER NOT NULL,
    reference_id     BIGINT,              -- e.g. sale_id or replenishment_id
    reason           TEXT,
    performed_by     BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at       TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_movements_product ON stock_movements(product_id);
CREATE INDEX idx_movements_type ON stock_movements(movement_type);
CREATE INDEX idx_movements_created ON stock_movements(created_at);

-- ---- REPLENISHMENTS ----
CREATE TABLE replenishments (
    id              BIGSERIAL PRIMARY KEY,
    product_id      BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    quantity_added  INTEGER NOT NULL CHECK (quantity_added > 0),
    previous_qty    INTEGER NOT NULL,
    new_qty         INTEGER NOT NULL,
    performed_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
    notes           TEXT,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_replenishments_product ON replenishments(product_id);

-- ---- STOCK ADJUSTMENTS ----
CREATE TABLE stock_adjustments (
    id                  BIGSERIAL PRIMARY KEY,
    product_id          BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    adjustment_type     VARCHAR(20) NOT NULL,  -- 'INCREASE' | 'DECREASE'
    quantity_adjusted   INTEGER NOT NULL CHECK (quantity_adjusted > 0),
    previous_qty        INTEGER NOT NULL,
    new_qty             INTEGER NOT NULL,
    reason              TEXT NOT NULL,          -- mandatory for adjustments
    approved_by         BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at          TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_adjustments_product ON stock_adjustments(product_id);

-- ---- CONDITION / WRITE-OFF LOGS ----
CREATE TABLE condition_logs (
    id              BIGSERIAL PRIMARY KEY,
    product_id      BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    condition_type  VARCHAR(20) NOT NULL,  -- 'DAMAGED' | 'EXPIRED'
    quantity        INTEGER NOT NULL CHECK (quantity > 0),
    previous_qty    INTEGER NOT NULL,
    new_qty         INTEGER NOT NULL,
    reason          TEXT,
    performed_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_condition_logs_product ON condition_logs(product_id);
