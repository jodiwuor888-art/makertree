-- ============================================================
-- V4__add_debt_management_module.sql
-- Smart Shop Stock Management System — General Debt Management & Money Lending Module
-- ============================================================

-- ---- DEBTORS ----
CREATE TABLE debtors (
    id              BIGSERIAL PRIMARY KEY,
    full_name       VARCHAR(255) NOT NULL,
    phone           VARCHAR(50)  NOT NULL,
    email           VARCHAR(255),
    id_number       VARCHAR(100),
    address         VARCHAR(255),
    notes           TEXT,
    is_active       BOOLEAN      NOT NULL DEFAULT TRUE,
    created_by      BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP    NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_debtors_name ON debtors(full_name);
CREATE INDEX idx_debtors_phone ON debtors(phone);

-- ---- DEBTS ----
CREATE TABLE debts (
    id                  BIGSERIAL PRIMARY KEY,
    debt_reference      VARCHAR(50)   NOT NULL UNIQUE,
    debtor_id           BIGINT        NOT NULL REFERENCES debtors(id) ON DELETE RESTRICT,
    debt_type           VARCHAR(50)   NOT NULL,  -- 'MONEY_LENT' | 'PRODUCT_CREDIT' | 'SERVICE_DEBT' | 'BUSINESS_DEBT' | 'OTHER'
    reason              TEXT          NOT NULL,
    original_amount     NUMERIC(15,2) NOT NULL CHECK (original_amount > 0),
    amount_paid         NUMERIC(15,2) NOT NULL DEFAULT 0.00 CHECK (amount_paid >= 0),
    remaining_balance   NUMERIC(15,2) NOT NULL DEFAULT 0.00 CHECK (remaining_balance >= 0),
    status              VARCHAR(30)   NOT NULL DEFAULT 'UNPAID',  -- 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE'
    debt_date           DATE          NOT NULL,
    due_date            DATE,
    notes               TEXT,
    product_id          BIGINT REFERENCES products(id) ON DELETE SET NULL,
    created_by          BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at          TIMESTAMP     NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMP     NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_debts_debtor ON debts(debtor_id);
CREATE INDEX idx_debts_status ON debts(status);
CREATE INDEX idx_debts_due_date ON debts(due_date);
CREATE INDEX idx_debts_created ON debts(created_at);

-- ---- DEBT PAYMENTS ----
CREATE TABLE debt_payments (
    id                  BIGSERIAL PRIMARY KEY,
    receipt_no          VARCHAR(50)   NOT NULL UNIQUE,
    debt_id             BIGINT        NOT NULL REFERENCES debts(id) ON DELETE RESTRICT,
    debtor_id           BIGINT        NOT NULL REFERENCES debtors(id) ON DELETE RESTRICT,
    amount              NUMERIC(15,2) NOT NULL CHECK (amount > 0),
    payment_method      VARCHAR(50)   NOT NULL DEFAULT 'CASH',  -- 'CASH' | 'MPESA' | 'BANK_TRANSFER' | 'OTHER'
    payment_reference   VARCHAR(100),
    payment_date        DATE          NOT NULL,
    previous_balance    NUMERIC(15,2) NOT NULL,
    new_balance         NUMERIC(15,2) NOT NULL,
    notes               TEXT,
    received_by         BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at          TIMESTAMP     NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_debt_payments_debt ON debt_payments(debt_id);
CREATE INDEX idx_debt_payments_debtor ON debt_payments(debtor_id);
CREATE INDEX idx_debt_payments_date ON debt_payments(payment_date);

-- ---- DEBT AUDIT LOGS ----
CREATE TABLE debt_audit_logs (
    id              BIGSERIAL PRIMARY KEY,
    debt_id         BIGINT REFERENCES debts(id) ON DELETE SET NULL,
    debtor_id       BIGINT REFERENCES debtors(id) ON DELETE SET NULL,
    action          VARCHAR(50)  NOT NULL,
    description     TEXT         NOT NULL,
    performed_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at      TIMESTAMP    NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_debt_audit_debt ON debt_audit_logs(debt_id);
CREATE INDEX idx_debt_audit_debtor ON debt_audit_logs(debtor_id);
