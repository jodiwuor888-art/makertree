-- ============================================================
-- V2__add_image_fields_and_indexes.sql
-- Additional image storage path column and performance indexes
-- ============================================================

-- Add local file path column for uploaded/generated images stored on disk
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_file_path TEXT;

-- Track whether this product's AI analysis has been run
ALTER TABLE products ADD COLUMN IF NOT EXISTS ai_analyzed BOOLEAN DEFAULT FALSE;

-- Composite index for low-stock queries
CREATE INDEX IF NOT EXISTS idx_products_low_stock
  ON products(remaining_quantity, min_stock_threshold)
  WHERE remaining_quantity > 0;

-- Index for sold-out queries
CREATE INDEX IF NOT EXISTS idx_products_sold_out
  ON products(remaining_quantity)
  WHERE remaining_quantity = 0;

-- Index for expiry monitoring queries (non-null expiry dates)
CREATE INDEX IF NOT EXISTS idx_products_expiry_non_null
  ON products(expiry_date)
  WHERE expiry_date IS NOT NULL;

-- Full-text search index on product name for AI duplicate detection
CREATE INDEX IF NOT EXISTS idx_products_name_trgm
  ON products USING gin(name gin_trgm_ops);

-- Note: requires pg_trgm extension. Run once if not installed:
-- CREATE EXTENSION IF NOT EXISTS pg_trgm;
