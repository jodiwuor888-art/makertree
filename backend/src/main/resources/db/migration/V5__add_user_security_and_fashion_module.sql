-- ============================================================
-- V5__add_user_security_and_fashion_module.sql
-- Mama Velma Smart Shop — PostgreSQL & MySQL Compatibility Migration
-- Adds failed login attempts, lockout tracking, biometric credentials,
-- and the entire Clothing, Shoes & Fashion Inventory Module tables.
-- ============================================================

-- 1. Patch 'users' table with lockout, rate-limiting, and junior admin columns
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_number VARCHAR(30);
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS lockout_until TIMESTAMP;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP;
ALTER TABLE users ADD COLUMN IF NOT EXISTS invited_by VARCHAR(100);
ALTER TABLE users ADD COLUMN IF NOT EXISTS invitation_token VARCHAR(128);

-- Ensure existing rows have failed_login_attempts set to 0 rather than NULL
UPDATE users SET failed_login_attempts = 0 WHERE failed_login_attempts IS NULL;

-- 1b. Patch 'products' table with size, color, buying_price and supplier
ALTER TABLE products ADD COLUMN IF NOT EXISTS buying_price NUMERIC(15,2) DEFAULT 0.00;
ALTER TABLE products ADD COLUMN IF NOT EXISTS size VARCHAR(50);
ALTER TABLE products ADD COLUMN IF NOT EXISTS color VARCHAR(50);
ALTER TABLE products ADD COLUMN IF NOT EXISTS supplier VARCHAR(150);

-- 2. Passkey / WebAuthn Credentials Table
CREATE TABLE IF NOT EXISTS passkey_credentials (
    id BIGSERIAL PRIMARY KEY,
    username VARCHAR(100) NOT NULL,
    credential_id VARCHAR(512) NOT NULL UNIQUE,
    public_key_cose TEXT NOT NULL,
    sign_count BIGINT NOT NULL DEFAULT 0,
    device_label VARCHAR(150),
    transports VARCHAR(255),
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_passkey_username ON passkey_credentials(username);

-- 3. Subscription & Junior Admin Billing Tables
CREATE TABLE IF NOT EXISTS subscription_plans (
    id BIGSERIAL PRIMARY KEY,
    plan_code VARCHAR(50) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    monthly_price_kes NUMERIC(15,2) NOT NULL DEFAULT 0,
    max_staff_accounts INTEGER NOT NULL DEFAULT 3,
    max_monthly_sales INTEGER NOT NULL DEFAULT 1000,
    max_products INTEGER NOT NULL DEFAULT 200,
    has_analytics BOOLEAN NOT NULL DEFAULT FALSE,
    has_custom_receipts BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_subscriptions (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL,
    plan_id BIGINT,
    status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    current_period_start TIMESTAMP NOT NULL DEFAULT NOW(),
    current_period_end TIMESTAMP NOT NULL DEFAULT NOW(),
    grace_period_until TIMESTAMP,
    monthly_rate_kes NUMERIC(15,2) NOT NULL DEFAULT 0,
    auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
    payment_method VARCHAR(50) DEFAULT 'MPESA',
    mpesa_phone_number VARCHAR(30),
    last_payment_date TIMESTAMP,
    notes TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_admin_sub_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_admin_sub_plan FOREIGN KEY (plan_id) REFERENCES subscription_plans(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_sub_user ON admin_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS subscription_payments (
    id BIGSERIAL PRIMARY KEY,
    subscription_id BIGINT NOT NULL,
    user_id BIGINT NOT NULL,
    amount_kes NUMERIC(15,2) NOT NULL,
    payment_method VARCHAR(50) NOT NULL DEFAULT 'MPESA',
    mpesa_receipt_number VARCHAR(100),
    status VARCHAR(30) NOT NULL DEFAULT 'COMPLETED',
    period_start TIMESTAMP NOT NULL DEFAULT NOW(),
    period_end TIMESTAMP NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMP NOT NULL DEFAULT NOW(),
    approved_by VARCHAR(100),
    notes TEXT,
    CONSTRAINT fk_sub_pay_sub FOREIGN KEY (subscription_id) REFERENCES admin_subscriptions(id) ON DELETE CASCADE,
    CONSTRAINT fk_sub_pay_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_sub_pay_user ON subscription_payments(user_id);

-- 4. Clothing, Shoes & Fashion Inventory Module Tables
CREATE TABLE IF NOT EXISTS fashion_categories (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    code VARCHAR(50) NOT NULL UNIQUE,
    description TEXT,
    icon VARCHAR(100),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fashion_suppliers (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    contact_person VARCHAR(150),
    phone VARCHAR(50),
    email VARCHAR(150),
    address TEXT,
    city VARCHAR(100),
    total_orders INTEGER NOT NULL DEFAULT 0,
    outstanding_balance NUMERIC(15,2) NOT NULL DEFAULT 0.00,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fashion_variants (
    id BIGSERIAL PRIMARY KEY,
    product_id BIGINT NOT NULL,
    size VARCHAR(50) NOT NULL,
    color VARCHAR(50) NOT NULL,
    brand VARCHAR(100),
    model_style VARCHAR(100),
    sku VARCHAR(100),
    buying_price NUMERIC(15,2) NOT NULL DEFAULT 0.00,
    selling_price NUMERIC(15,2) NOT NULL DEFAULT 0.00,
    quantity INTEGER NOT NULL DEFAULT 0,
    min_stock_level INTEGER NOT NULL DEFAULT 3,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    image_url TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_variant_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
    CONSTRAINT uq_product_size_color UNIQUE (product_id, size, color)
);
CREATE INDEX IF NOT EXISTS idx_variant_product ON fashion_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_variant_sku ON fashion_variants(sku);

CREATE TABLE IF NOT EXISTS fashion_purchase_orders (
    id BIGSERIAL PRIMARY KEY,
    po_number VARCHAR(100) NOT NULL UNIQUE,
    supplier_id BIGINT,
    status VARCHAR(50) NOT NULL DEFAULT 'DRAFT',
    total_amount NUMERIC(15,2) NOT NULL DEFAULT 0.00,
    amount_paid NUMERIC(15,2) NOT NULL DEFAULT 0.00,
    invoice_number VARCHAR(100),
    notes TEXT,
    created_by VARCHAR(100),
    received_by VARCHAR(100),
    order_date TIMESTAMP NOT NULL DEFAULT NOW(),
    received_date TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_po_supplier FOREIGN KEY (supplier_id) REFERENCES fashion_suppliers(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS fashion_purchase_items (
    id BIGSERIAL PRIMARY KEY,
    purchase_order_id BIGINT NOT NULL,
    product_id BIGINT NOT NULL,
    variant_id BIGINT,
    size VARCHAR(50),
    color VARCHAR(50),
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_buying_price NUMERIC(15,2) NOT NULL DEFAULT 0.00,
    subtotal NUMERIC(15,2) NOT NULL DEFAULT 0.00,
    received_quantity INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_po_item_po FOREIGN KEY (purchase_order_id) REFERENCES fashion_purchase_orders(id) ON DELETE CASCADE,
    CONSTRAINT fk_po_item_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    CONSTRAINT fk_po_item_variant FOREIGN KEY (variant_id) REFERENCES fashion_variants(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS fashion_exchanges (
    id BIGSERIAL PRIMARY KEY,
    exchange_number VARCHAR(100) NOT NULL UNIQUE,
    original_sale_id BIGINT,
    product_id BIGINT NOT NULL,
    returned_variant_id BIGINT,
    replacement_variant_id BIGINT,
    returned_size VARCHAR(50),
    returned_color VARCHAR(50),
    replacement_size VARCHAR(50),
    replacement_color VARCHAR(50),
    quantity INTEGER NOT NULL DEFAULT 1,
    price_difference NUMERIC(15,2) NOT NULL DEFAULT 0.00,
    additional_payment NUMERIC(15,2) NOT NULL DEFAULT 0.00,
    refund_amount NUMERIC(15,2) NOT NULL DEFAULT 0.00,
    reason TEXT,
    authorized_by VARCHAR(100),
    exchange_date TIMESTAMP NOT NULL DEFAULT NOW(),
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    CONSTRAINT fk_exchange_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
    CONSTRAINT fk_exchange_orig_sale FOREIGN KEY (original_sale_id) REFERENCES sales(id) ON DELETE SET NULL,
    CONSTRAINT fk_exchange_ret_variant FOREIGN KEY (returned_variant_id) REFERENCES fashion_variants(id) ON DELETE SET NULL,
    CONSTRAINT fk_exchange_rep_variant FOREIGN KEY (replacement_variant_id) REFERENCES fashion_variants(id) ON DELETE SET NULL
);

-- 5. Add fashion fields to sales table if not present
ALTER TABLE sales ADD COLUMN IF NOT EXISTS variant_id BIGINT;
ALTER TABLE sales ADD COLUMN IF NOT EXISTS size VARCHAR(50);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS color VARCHAR(50);
ALTER TABLE sales ADD COLUMN IF NOT EXISTS buying_price NUMERIC(15,2) DEFAULT 0.00;
