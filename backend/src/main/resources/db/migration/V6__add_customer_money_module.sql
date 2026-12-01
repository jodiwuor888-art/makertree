-- ============================================================
-- V6__add_customer_money_module.sql
-- Smart Shop Stock Management System — Customer Money Left Behind & Collection Management
-- ============================================================

-- ---- CUSTOMER MONEY (MONEY LEFT BEHIND / HELD IN TRUST) ----
CREATE TABLE IF NOT EXISTS customer_money (
    id                  BIGSERIAL PRIMARY KEY,
    reference_number    VARCHAR(50)   NOT NULL UNIQUE,
    customer_name       VARCHAR(255)  NOT NULL,
    customer_phone      VARCHAR(50),
    amount              NUMERIC(15,2) NOT NULL CHECK (amount > 0),
    amount_collected    NUMERIC(15,2) NOT NULL DEFAULT 0.00 CHECK (amount_collected >= 0),
    remaining_balance   NUMERIC(15,2) NOT NULL DEFAULT 0.00 CHECK (remaining_balance >= 0),
    status              VARCHAR(30)   NOT NULL DEFAULT 'UNCLAIMED', -- 'UNCLAIMED' | 'PARTIALLY_COLLECTED' | 'COLLECTED' | 'CANCELLED'
    reason              TEXT          NOT NULL,
    sale_reference      VARCHAR(100),
    recorded_at         TIMESTAMP     NOT NULL DEFAULT NOW(),
    created_by          BIGINT        REFERENCES users(id) ON DELETE SET NULL,
    tenant_id           BIGINT        REFERENCES tenants(id) ON DELETE CASCADE,
    cancellation_reason TEXT,
    cancelled_by        BIGINT        REFERENCES users(id) ON DELETE SET NULL,
    cancelled_at        TIMESTAMP,
    updated_at          TIMESTAMP     NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_customer_money_ref ON customer_money(reference_number);
CREATE INDEX IF NOT EXISTS idx_customer_money_customer ON customer_money(customer_name);
CREATE INDEX IF NOT EXISTS idx_customer_money_phone ON customer_money(customer_phone);
CREATE INDEX IF NOT EXISTS idx_customer_money_status ON customer_money(status);
CREATE INDEX IF NOT EXISTS idx_customer_money_recorded ON customer_money(recorded_at);
CREATE INDEX IF NOT EXISTS idx_customer_money_tenant ON customer_money(tenant_id);

-- ---- CUSTOMER MONEY COLLECTIONS (PAYOUT TRANSACTIONS) ----
CREATE TABLE IF NOT EXISTS customer_money_collections (
    id                  BIGSERIAL PRIMARY KEY,
    receipt_number      VARCHAR(50)   NOT NULL UNIQUE,
    customer_money_id   BIGINT        NOT NULL REFERENCES customer_money(id) ON DELETE RESTRICT,
    amount_collected    NUMERIC(15,2) NOT NULL CHECK (amount_collected > 0),
    previous_balance    NUMERIC(15,2) NOT NULL,
    remaining_balance   NUMERIC(15,2) NOT NULL,
    collection_date     TIMESTAMP     NOT NULL DEFAULT NOW(),
    payment_method      VARCHAR(50)   NOT NULL DEFAULT 'CASH', -- 'CASH' | 'MPESA' | 'BANK_TRANSFER' | 'OTHER'
    recipient_name      VARCHAR(255)  NOT NULL,
    recipient_phone     VARCHAR(50),
    released_by         BIGINT        REFERENCES users(id) ON DELETE SET NULL,
    notes               TEXT,
    idempotency_key     VARCHAR(100)  UNIQUE,
    tenant_id           BIGINT        REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cm_collections_money ON customer_money_collections(customer_money_id);
CREATE INDEX IF NOT EXISTS idx_cm_collections_date ON customer_money_collections(collection_date);
CREATE INDEX IF NOT EXISTS idx_cm_collections_receipt ON customer_money_collections(receipt_number);
CREATE INDEX IF NOT EXISTS idx_cm_collections_tenant ON customer_money_collections(tenant_id);

-- ---- CUSTOMER MONEY AUDIT LOGS ----
CREATE TABLE IF NOT EXISTS customer_money_audit_logs (
    id                  BIGSERIAL PRIMARY KEY,
    customer_money_id   BIGINT        NOT NULL REFERENCES customer_money(id) ON DELETE CASCADE,
    action              VARCHAR(50)   NOT NULL, -- 'RECORDED' | 'COLLECTED' | 'PARTIALLY_COLLECTED' | 'EDITED' | 'CANCELLED'
    description         TEXT          NOT NULL,
    performed_by        BIGINT        REFERENCES users(id) ON DELETE SET NULL,
    performed_at        TIMESTAMP     NOT NULL DEFAULT NOW(),
    previous_balance    NUMERIC(15,2),
    new_balance         NUMERIC(15,2),
    tenant_id           BIGINT        REFERENCES tenants(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cm_audit_money ON customer_money_audit_logs(customer_money_id);
CREATE INDEX IF NOT EXISTS idx_cm_audit_performed_at ON customer_money_audit_logs(performed_at);
