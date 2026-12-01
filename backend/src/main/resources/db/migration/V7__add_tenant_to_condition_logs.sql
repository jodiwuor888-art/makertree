ALTER TABLE condition_logs
    ADD COLUMN tenant_id BIGINT REFERENCES tenants(id) ON DELETE CASCADE;

CREATE INDEX idx_condition_logs_tenant ON condition_logs(tenant_id);
