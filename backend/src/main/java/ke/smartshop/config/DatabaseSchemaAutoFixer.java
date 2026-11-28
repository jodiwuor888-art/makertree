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

        // Set default value for any NULL records
        try {
            jdbcTemplate.update("UPDATE users SET failed_login_attempts = 0 WHERE failed_login_attempts IS NULL");
        } catch (Exception ignored) {}

        // Widen passkey_credentials.authenticator_type from VARCHAR(50) to VARCHAR(100)
        try {
            jdbcTemplate.execute("ALTER TABLE passkey_credentials ALTER COLUMN authenticator_type TYPE VARCHAR(100)");
        } catch (Exception ex) {
            try {
                jdbcTemplate.execute("ALTER TABLE passkey_credentials MODIFY COLUMN authenticator_type VARCHAR(100)");
            } catch (Exception ignored) {}
        }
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
