package ke.smartshop.config;

import com.zaxxer.hikari.HikariDataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.BeansException;
import org.springframework.beans.factory.config.BeanPostProcessor;
import org.springframework.context.annotation.Configuration;

import java.sql.Connection;
import java.sql.Statement;

/**
 * Hardens HikariCP connection pool against PostgreSQL statement plan caching issues.
 * Specifically prevents: "ERROR: cached plan must not change result type" by setting
 * prepareThreshold=0 and issuing DEALLOCATE ALL on new/recycled connections.
 */
@Configuration
public class DatabaseConnectionPoolConfig implements BeanPostProcessor {

    private static final Logger log = LoggerFactory.getLogger(DatabaseConnectionPoolConfig.class);

    @Override
    public Object postProcessAfterInitialization(Object bean, String beanName) throws BeansException {
        if (bean instanceof HikariDataSource hikari) {
            String url = hikari.getJdbcUrl();
            String driverClass = hikari.getDriverClassName();
            
            boolean isPostgreSql = (url != null && (url.toLowerCase().contains("postgresql") || url.toLowerCase().contains("postgres")))
                    || (driverClass != null && driverClass.toLowerCase().contains("postgresql"));

            if (isPostgreSql) {
                log.info("PostgreSQL detected on Hikari pool '{}'. Applying anti-plan-caching configuration...", beanName);
                try {
                    if (hikari.getHikariPoolMXBean() == null) {
                        // Configure before the pool starts; Hikari configuration cannot be changed afterward.
                        hikari.addDataSourceProperty("prepareThreshold", "0");
                        hikari.addDataSourceProperty("preparedStatementCacheQueries", "0");
                        hikari.addDataSourceProperty("preparedStatementCacheSizeMiB", "0");
                        hikari.addDataSourceProperty("autosave", "CONSERVATIVE");
                        hikari.setConnectionInitSql("DEALLOCATE ALL");
                        log.info("Configured connection-init-sql='DEALLOCATE ALL' on HikariDataSource");
                    } else {
                        try (Connection conn = hikari.getConnection(); Statement stmt = conn.createStatement()) {
                            stmt.execute("DEALLOCATE ALL");
                            log.info("Executed immediate 'DEALLOCATE ALL' on active HikariDataSource");
                        }
                    }
                } catch (Exception e) {
                    log.warn("Notice while tuning PostgreSQL pool settings: {}", e.getMessage());
                }
            } else {
                log.info("Database pool '{}' initialized (non-PostgreSQL or local development).", beanName);
            }
        }
        return bean;
    }
}
