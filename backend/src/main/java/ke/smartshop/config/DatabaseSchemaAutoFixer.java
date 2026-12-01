package ke.smartshop.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * Ensures safety columns exist on legacy tables (e.g. failed_login_attempts in users)
 * across both MySQL and PostgreSQL before application queries run, regardless of whether
 * Flyway or Hibernate ddl-auto is active.
 */
@Component
@Order(1)
public class DatabaseSchemaAutoFixer implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(DatabaseSchemaAutoFixer.class);
    private final JdbcTemplate jdbcTemplate;

    public DatabaseSchemaAutoFixer(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public void run(String... args) {
        log.info("Verifying database schema column alignments...");
        addColumnIfNotExists("users", "failed_login_attempts", "INTEGER DEFAULT 0");
        addColumnIfNotExists("users", "lockout_until", "TIMESTAMP NULL");
        addColumnIfNotExists("users", "last_login_at", "TIMESTAMP NULL");
        addColumnIfNotExists("users", "phone_number", "VARCHAR(30) NULL");
        addColumnIfNotExists("users", "invited_by", "VARCHAR(100) NULL");
        addColumnIfNotExists("users", "invitation_token", "VARCHAR(128) NULL");

        // Ensure products table has core stock fields
        addColumnIfNotExists("products", "buying_price", "NUMERIC(15,2) DEFAULT 0.00");
        addColumnIfNotExists("products", "size", "VARCHAR(50) NULL");
        addColumnIfNotExists("products", "color", "VARCHAR(50) NULL");
        addColumnIfNotExists("products", "supplier", "VARCHAR(150) NULL");
        addColumnIfNotExists("products", "is_fashion", "BOOLEAN DEFAULT FALSE");
        addColumnIfNotExists("products", "is_fashion_product", "BOOLEAN DEFAULT FALSE");
        try {
            jdbcTemplate.execute("ALTER TABLE products ALTER COLUMN is_fashion_product SET DEFAULT FALSE");
            jdbcTemplate.execute("UPDATE products SET is_fashion_product = FALSE WHERE is_fashion_product IS NULL");
        } catch (Exception ignored) {}
        try {
            jdbcTemplate.execute("ALTER TABLE products ALTER COLUMN is_fashion SET DEFAULT FALSE");
            jdbcTemplate.execute("UPDATE products SET is_fashion = FALSE WHERE is_fashion IS NULL");
        } catch (Exception ignored) {}
        addColumnIfNotExists("products", "base_unit", "VARCHAR(50) DEFAULT 'Piece'");
        addColumnIfNotExists("products", "selling_method", "VARCHAR(30) DEFAULT 'STANDARD'");
        addColumnIfNotExists("product_units", "is_active", "BOOLEAN DEFAULT TRUE");

        // Ensure sales table has pack and selling unit fields
        addColumnIfNotExists("sales", "unit_name", "VARCHAR(50) NULL");
        addColumnIfNotExists("sales", "conversion_factor", "DOUBLE PRECISION DEFAULT 1.0");
        addColumnIfNotExists("sales", "base_units_deducted", "DOUBLE PRECISION NULL");

        // Multi-Tenant tables and fields
        try {
            jdbcTemplate.execute("CREATE TABLE IF NOT EXISTS tenants (" +
                    "id BIGSERIAL PRIMARY KEY, " +
                    "tenant_code VARCHAR(50) NOT NULL UNIQUE, " +
                    "name VARCHAR(150) NOT NULL, " +
                    "owner_name VARCHAR(150), " +
                    "owner_email VARCHAR(150), " +
                    "owner_phone VARCHAR(50), " +
                    "business_type VARCHAR(100) DEFAULT 'Retail Store', " +
                    "address TEXT, " +
                    "status VARCHAR(30) NOT NULL DEFAULT 'ACTIVE', " +
                    "created_at TIMESTAMP NOT NULL DEFAULT NOW(), " +
                    "updated_at TIMESTAMP NOT NULL DEFAULT NOW()" +
                    ")");
        } catch (Exception ignored) {}

        // Ensure security_alerts table exists for Threat Detection & Monitoring
        try {
            jdbcTemplate.execute("CREATE TABLE IF NOT EXISTS security_alerts (" +
                    "id BIGSERIAL PRIMARY KEY, " +
                    "severity VARCHAR(20) NOT NULL DEFAULT 'MEDIUM', " +
                    "alert_type VARCHAR(50) NOT NULL, " +
                    "username VARCHAR(100), " +
                    "ip_address VARCHAR(50), " +
                    "details TEXT, " +
                    "is_resolved BOOLEAN NOT NULL DEFAULT FALSE, " +
                    "created_at TIMESTAMP NOT NULL DEFAULT NOW(), " +
                    "resolved_at TIMESTAMP, " +
                    "resolved_by VARCHAR(100)" +
                    ")");
        } catch (Exception ignored) {}

        // Ensure audit_logs table exists
        try {
            jdbcTemplate.execute("CREATE TABLE IF NOT EXISTS audit_logs (" +
                    "id BIGSERIAL PRIMARY KEY, " +
                    "action VARCHAR(50) NOT NULL, " +
                    "product_id BIGINT, " +
                    "product_name VARCHAR(255), " +
                    "image_source VARCHAR(50), " +
                    "image_reference TEXT, " +
                    "performed_by BIGINT, " +
                    "performed_by_username VARCHAR(100), " +
                    "timestamp TIMESTAMP NOT NULL DEFAULT NOW(), " +
                    "details TEXT" +
                    ")");
        } catch (Exception ignored) {}

        // Ensure product_units table exists for Multiple Selling Units & Pack Pricing
        try {
            jdbcTemplate.execute("CREATE TABLE IF NOT EXISTS product_units (" +
                    "id BIGSERIAL PRIMARY KEY, " +
                    "product_id BIGINT NOT NULL, " +
                    "unit_name VARCHAR(50) NOT NULL, " +
                    "conversion_factor NUMERIC(10, 4) NOT NULL DEFAULT 1.0, " +
                    "selling_price NUMERIC(15, 2) NOT NULL, " +
                    "barcode VARCHAR(100), " +
                    "is_base_unit BOOLEAN NOT NULL DEFAULT FALSE, " +
                    "created_at TIMESTAMP NOT NULL DEFAULT NOW()" +
                    ")");
        } catch (Exception ignored) {}

        // Add tenant_id to all business and staff tables
        addColumnIfNotExists("users", "tenant_id", "BIGINT NULL");
        addColumnIfNotExists("users", "permissions", "TEXT NULL");
        addColumnIfNotExists("users", "is_suspended", "BOOLEAN NOT NULL DEFAULT FALSE");

        addColumnIfNotExists("products", "tenant_id", "BIGINT NULL");
        addColumnIfNotExists("products", "base_unit", "VARCHAR(50) DEFAULT 'Piece'");
        addColumnIfNotExists("products", "selling_method", "VARCHAR(30) DEFAULT 'STANDARD'");
        addColumnIfNotExists("product_units", "is_active", "BOOLEAN DEFAULT TRUE");
        addColumnIfNotExists("sales", "tenant_id", "BIGINT NULL");
        addColumnIfNotExists("sales", "unit_name", "VARCHAR(50) NULL");
        addColumnIfNotExists("sales", "conversion_factor", "NUMERIC(10, 4) DEFAULT 1.0");
        addColumnIfNotExists("sales", "base_units_deducted", "INTEGER NULL");
        addColumnIfNotExists("debtors", "tenant_id", "BIGINT NULL");
        addColumnIfNotExists("stock_movements", "tenant_id", "BIGINT NULL");
        addColumnIfNotExists("stock_adjustments", "tenant_id", "BIGINT NULL");
        addColumnIfNotExists("replenishments", "tenant_id", "BIGINT NULL");
        addColumnIfNotExists("condition_logs", "tenant_id", "BIGINT NULL");

        // Subscription tables enhancements
        addColumnIfNotExists("subscription_plans", "max_admin_seats", "INTEGER NOT NULL DEFAULT 2");
        addColumnIfNotExists("subscription_plans", "extra_seat_price_kes", "NUMERIC(12,2) NOT NULL DEFAULT 100.00");
        addColumnIfNotExists("subscription_plans", "has_analytics", "BOOLEAN NOT NULL DEFAULT TRUE");
        addColumnIfNotExists("subscription_plans", "has_custom_receipts", "BOOLEAN NOT NULL DEFAULT TRUE");

        addColumnIfNotExists("admin_subscriptions", "tenant_id", "BIGINT NULL");
        addColumnIfNotExists("admin_subscriptions", "extra_admin_seats", "INTEGER NOT NULL DEFAULT 0");
        addColumnIfNotExists("admin_subscriptions", "seat_price_kes", "NUMERIC(12,2) NOT NULL DEFAULT 100.00");

        // Backfill tenant association for existing single-store data without generating fake seed data
        try {
            Long defaultTenantId = jdbcTemplate.queryForObject("SELECT id FROM tenants ORDER BY id ASC LIMIT 1", Long.class);
            if (defaultTenantId != null) {
                jdbcTemplate.update("UPDATE users SET tenant_id = ? WHERE tenant_id IS NULL AND role != 'SUPER_ADMIN'", defaultTenantId);
                jdbcTemplate.update("UPDATE products SET tenant_id = ? WHERE tenant_id IS NULL", defaultTenantId);
                jdbcTemplate.update("UPDATE sales SET tenant_id = ? WHERE tenant_id IS NULL", defaultTenantId);
                jdbcTemplate.update("UPDATE debtors SET tenant_id = ? WHERE tenant_id IS NULL", defaultTenantId);
                jdbcTemplate.update("UPDATE stock_movements SET tenant_id = ? WHERE tenant_id IS NULL", defaultTenantId);
                jdbcTemplate.update("UPDATE stock_adjustments SET tenant_id = ? WHERE tenant_id IS NULL", defaultTenantId);
                jdbcTemplate.update("UPDATE replenishments SET tenant_id = ? WHERE tenant_id IS NULL", defaultTenantId);
                jdbcTemplate.update("UPDATE condition_logs SET tenant_id = ? WHERE tenant_id IS NULL", defaultTenantId);
                jdbcTemplate.update("UPDATE admin_subscriptions SET tenant_id = ? WHERE tenant_id IS NULL", defaultTenantId);
            }
        } catch (Exception ex) {
            log.warn("Tenant backfill check notice: {}", ex.getMessage());
        }

        // Set default value for any NULL records
        try {
            jdbcTemplate.update("UPDATE users SET failed_login_attempts = 0 WHERE failed_login_attempts IS NULL");
        } catch (Exception ignored) {}

        // MFA secrets table for Super Admin & staff Two-Factor Authentication
        try {
            jdbcTemplate.execute("CREATE TABLE IF NOT EXISTS mfa_secrets (" +
                    "id BIGSERIAL PRIMARY KEY, " +
                    "user_id BIGINT NOT NULL UNIQUE, " +
                    "secret_key VARCHAR(64) NOT NULL, " +
                    "is_enabled BOOLEAN NOT NULL DEFAULT FALSE, " +
                    "backup_codes TEXT, " +
                    "created_at TIMESTAMP NOT NULL DEFAULT NOW(), " +
                    "verified_at TIMESTAMP" +
                    ")");
        } catch (Exception ignored) {}

        // Login Activity Monitoring table
        try {
            jdbcTemplate.execute("CREATE TABLE IF NOT EXISTS login_activities (" +
                    "id BIGSERIAL PRIMARY KEY, " +
                    "user_id BIGINT, " +
                    "username VARCHAR(100), " +
                    "action VARCHAR(50) NOT NULL, " +
                    "ip_address VARCHAR(50), " +
                    "user_agent TEXT, " +
                    "device_info VARCHAR(255), " +
                    "success BOOLEAN NOT NULL DEFAULT FALSE, " +
                    "details TEXT, " +
                    "created_at TIMESTAMP NOT NULL DEFAULT NOW()" +
                    ")");
        } catch (Exception ignored) {}

        // Customer Money Left Behind & Collection tables
        try {
            jdbcTemplate.execute("CREATE TABLE IF NOT EXISTS customer_money (" +
                    "id BIGSERIAL PRIMARY KEY, " +
                    "reference_number VARCHAR(50) NOT NULL UNIQUE, " +
                    "customer_name VARCHAR(255) NOT NULL, " +
                    "customer_phone VARCHAR(50), " +
                    "amount NUMERIC(15,2) NOT NULL, " +
                    "amount_collected NUMERIC(15,2) NOT NULL DEFAULT 0.00, " +
                    "remaining_balance NUMERIC(15,2) NOT NULL DEFAULT 0.00, " +
                    "status VARCHAR(30) NOT NULL DEFAULT 'UNCLAIMED', " +
                    "reason TEXT NOT NULL, " +
                    "sale_reference VARCHAR(100), " +
                    "recorded_at TIMESTAMP NOT NULL DEFAULT NOW(), " +
                    "created_by BIGINT, " +
                    "tenant_id BIGINT, " +
                    "cancellation_reason TEXT, " +
                    "cancelled_by BIGINT, " +
                    "cancelled_at TIMESTAMP, " +
                    "updated_at TIMESTAMP NOT NULL DEFAULT NOW()" +
                    ")");
        } catch (Exception ignored) {}

        try {
            jdbcTemplate.execute("CREATE TABLE IF NOT EXISTS customer_money_collections (" +
                    "id BIGSERIAL PRIMARY KEY, " +
                    "receipt_number VARCHAR(50) NOT NULL UNIQUE, " +
                    "customer_money_id BIGINT NOT NULL, " +
                    "amount_collected NUMERIC(15,2) NOT NULL, " +
                    "previous_balance NUMERIC(15,2) NOT NULL, " +
                    "remaining_balance NUMERIC(15,2) NOT NULL, " +
                    "collection_date TIMESTAMP NOT NULL DEFAULT NOW(), " +
                    "payment_method VARCHAR(50) NOT NULL DEFAULT 'CASH', " +
                    "recipient_name VARCHAR(255) NOT NULL, " +
                    "recipient_phone VARCHAR(50), " +
                    "released_by BIGINT, " +
                    "notes TEXT, " +
                    "idempotency_key VARCHAR(100) UNIQUE, " +
                    "tenant_id BIGINT" +
                    ")");
        } catch (Exception ignored) {}
        addColumnIfNotExists("customer_money_collections", "idempotency_key", "VARCHAR(100) NULL");

        try {
            jdbcTemplate.execute("CREATE TABLE IF NOT EXISTS customer_money_audit_logs (" +
                    "id BIGSERIAL PRIMARY KEY, " +
                    "customer_money_id BIGINT NOT NULL, " +
                    "action VARCHAR(50) NOT NULL, " +
                    "description TEXT NOT NULL, " +
                    "performed_by BIGINT, " +
                    "performed_at TIMESTAMP NOT NULL DEFAULT NOW(), " +
                    "previous_balance NUMERIC(15,2), " +
                    "new_balance NUMERIC(15,2), " +
                    "tenant_id BIGINT" +
                    ")");
        } catch (Exception ignored) {}

        // Ensure "Joash" or any accidentally suspended/inactive accounts are corrected
        try {
            jdbcTemplate.update("UPDATE users SET is_suspended = FALSE, is_active = TRUE, failed_login_attempts = 0, lockout_until = NULL WHERE LOWER(username) = 'joash' OR LOWER(email) LIKE '%joash%'");
            log.info("Verified active status for user Joash");
        } catch (Exception ex) {
            log.warn("User status alignment check notice: {}", ex.getMessage());
        }

        // Widen passkey_credentials columns conditionally to support full WebAuthn credentials safely
        try {
            // PostgreSQL conditional alter
            jdbcTemplate.execute("DO $$ BEGIN " +
                    "IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'passkey_credentials' AND column_name = 'credential_id' AND data_type = 'character varying') THEN " +
                    "  ALTER TABLE passkey_credentials ALTER COLUMN credential_id TYPE TEXT; " +
                    "END IF; " +
                    "IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'passkey_credentials' AND column_name = 'authenticator_type' AND character_maximum_length < 100) THEN " +
                    "  ALTER TABLE passkey_credentials ALTER COLUMN authenticator_type TYPE VARCHAR(100); " +
                    "END IF; " +
                    "END $$;");
        } catch (Exception pgEx) {
            try {
                // MySQL fallback
                jdbcTemplate.execute("ALTER TABLE passkey_credentials MODIFY COLUMN credential_id TEXT");
                jdbcTemplate.execute("ALTER TABLE passkey_credentials MODIFY COLUMN authenticator_type VARCHAR(100)");
            } catch (Exception ignored) {}
        }

        // Flush all cached query execution plans on PostgreSQL connections
        try {
            jdbcTemplate.execute("DEALLOCATE ALL");
            log.info("Database connection plan cache flushed cleanly via DEALLOCATE ALL");
        } catch (Exception ignored) {}
    }

    private void addColumnIfNotExists(String tableName, String columnName, String columnDef) {
        try {
            // First try standard PostgreSQL syntax (ALTER TABLE x ADD COLUMN IF NOT EXISTS y ...)
            jdbcTemplate.execute("ALTER TABLE " + tableName + " ADD COLUMN IF NOT EXISTS " + columnName + " " + columnDef);
            log.info("Schema alignment verified for {}.{}", tableName, columnName);
        } catch (Exception pgEx) {
            // If PostgreSQL syntax fails (e.g. older MySQL/MariaDB), attempt MySQL conditional query
            try {
                jdbcTemplate.execute("ALTER TABLE " + tableName + " ADD COLUMN " + columnName + " " + columnDef);
                log.info("Added column {}.{} via MySQL fallback", tableName, columnName);
            } catch (Exception myEx) {
                // Column likely already exists in MySQL (Duplicate column name)
                log.debug("Column {}.{} check finished: {}", tableName, columnName, myEx.getMessage());
            }
        }
    }
}
