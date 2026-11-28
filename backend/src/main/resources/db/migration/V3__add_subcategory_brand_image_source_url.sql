-- ============================================================
-- V3__add_subcategory_brand_image_source_url.sql
-- Add subcategory, brand, packaging type, and image source URL
-- ============================================================

ALTER TABLE products ADD COLUMN IF NOT EXISTS subcategory VARCHAR(100);
ALTER TABLE products ADD COLUMN IF NOT EXISTS brand VARCHAR(100);
ALTER TABLE products ADD COLUMN IF NOT EXISTS packaging_type VARCHAR(50);
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_source_url TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS image_type VARCHAR(30); -- 'RETRIEVED' | 'AI_GENERATED' | 'UPLOADED'

CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand);
CREATE INDEX IF NOT EXISTS idx_products_subcategory ON products(subcategory);
