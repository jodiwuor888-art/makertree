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

        // Add tenant_id to all business and staff tables
        addColumnIfNotExists("users", "tenant_id", "BIGINT NULL");
        addColumnIfNotExists("users", "permissions", "TEXT NULL");
        addColumnIfNotExists("users", "is_suspended", "BOOLEAN NOT NULL DEFAULT FALSE");

        addColumnIfNotExists("products", "tenant_id", "BIGINT NULL");
        addColumnIfNotExists("sales", "tenant_id", "BIGINT NULL");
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

        // Backfill default tenant for existing single-store data
        try {
            Integer count = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM tenants", Integer.class);
            if (count == null || count == 0) {
                jdbcTemplate.execute("INSERT INTO tenants (tenant_code, name, owner_name, owner_email, owner_phone, business_type, status, created_at, updated_at) " +
                        "VALUES ('MAMA-VELMA-01', 'Mama Velma Smart Shop', 'Mama Velma', 'admin@smartshop.ke', '+254700000000', 'Retail Store', 'ACTIVE', NOW(), NOW())");
            }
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

        // Ensure products table has fashion/apparel fields
        addColumnIfNotExists("products", "buying_price", "NUMERIC(15,2) DEFAULT 0.00");
        addColumnIfNotExists("products", "size", "VARCHAR(50) NULL");
        addColumnIfNotExists("products", "color", "VARCHAR(50) NULL");
        addColumnIfNotExists("products", "supplier", "VARCHAR(150) NULL");
        addColumnIfNotExists("products", "is_fashion", "BOOLEAN DEFAULT FALSE");

        // Widen passkey_credentials columns to support full WebAuthn credentials safely
        try {
            jdbcTemplate.execute("ALTER TABLE passkey_credentials ALTER COLUMN authenticator_type TYPE VARCHAR(100)");
        } catch (Exception ex) {
            try {
                jdbcTemplate.execute("ALTER TABLE passkey_credentials MODIFY COLUMN authenticator_type VARCHAR(100)");
            } catch (Exception ignored) {}
        }

        try {
            jdbcTemplate.execute("ALTER TABLE passkey_credentials ALTER COLUMN credential_id TYPE TEXT");
        } catch (Exception ex) {
            try {
                jdbcTemplate.execute("ALTER TABLE passkey_credentials MODIFY COLUMN credential_id TEXT");
            } catch (Exception ignored) {}
        }

        try {
            jdbcTemplate.execute("ALTER TABLE passkey_credentials ALTER COLUMN device_name TYPE VARCHAR(255)");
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
