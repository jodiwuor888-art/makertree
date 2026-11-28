-- ============================================================
-- SMART SHOP STOCK MANAGEMENT SYSTEM — XAMPP / MySQL Database Schema
-- Ready for 1-Click Import into XAMPP phpMyAdmin (http://localhost/phpmyadmin)
-- Strict Zero Seed Data Policy: Schema only, no fake records
-- ============================================================

CREATE DATABASE IF NOT EXISTS `smartduka` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `smartduka`;

-- 1. USERS TABLE
CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(100) NOT NULL UNIQUE,
  `email` VARCHAR(255) NULL UNIQUE,
  `password_hash` VARCHAR(255) NOT NULL,
  `full_name` VARCHAR(255) NULL,
  `role` VARCHAR(20) NOT NULL DEFAULT 'CASHIER',
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 2. PRODUCTS TABLE
CREATE TABLE IF NOT EXISTS `products` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(255) NOT NULL,
  `category` VARCHAR(100) NULL,
  `subcategory` VARCHAR(100) NULL,
  `brand` VARCHAR(100) NULL,
  `packaging_type` VARCHAR(50) NULL,
  `description` TEXT NULL,
  `unit_price` DECIMAL(15,2) NOT NULL,
  `initial_quantity` INT NOT NULL DEFAULT 0,
  `remaining_quantity` INT NOT NULL DEFAULT 0,
  `min_stock_threshold` INT NOT NULL DEFAULT 5,
  `expiry_date` DATE NULL,
  `image_url` TEXT NULL,
  `image_file_path` TEXT NULL,
  `image_source` VARCHAR(50) NULL,
  `image_source_url` TEXT NULL,
  `image_type` VARCHAR(30) NULL,
  `image_approved` BOOLEAN DEFAULT FALSE,
  `ai_suggested_category` VARCHAR(100) NULL,
  `ai_suggested_description` TEXT NULL,
  `ai_analyzed` BOOLEAN DEFAULT FALSE,
  `created_by` BIGINT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_products_name` (`name`),
  INDEX `idx_products_category` (`category`),
  INDEX `idx_products_brand` (`brand`),
  INDEX `idx_products_remaining_qty` (`remaining_quantity`),
  CONSTRAINT `fk_products_created_by` FOREIGN KEY (`created_by`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 3. SALES TABLE
CREATE TABLE IF NOT EXISTS `sales` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `receipt_no` VARCHAR(30) NOT NULL UNIQUE,
  `product_id` BIGINT NOT NULL,
  `quantity_sold` INT NOT NULL,
  `unit_price` DECIMAL(15,2) NOT NULL,
  `total_amount` DECIMAL(15,2) NOT NULL,
  `payment_method` VARCHAR(30) DEFAULT 'CASH',
  `cashier_id` BIGINT NULL,
  `is_reversed` BOOLEAN NOT NULL DEFAULT FALSE,
  `reversed_by` BIGINT NULL,
  `reversal_reason` TEXT NULL,
  `reversed_at` DATETIME NULL,
  `notes` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_sales_receipt` (`receipt_no`),
  INDEX `idx_sales_created` (`created_at`),
  CONSTRAINT `fk_sales_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_sales_cashier` FOREIGN KEY (`cashier_id`) REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 4. STOCK MOVEMENTS (AUDIT LEDGER) TABLE
CREATE TABLE IF NOT EXISTS `stock_movements` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `product_id` BIGINT NOT NULL,
  `movement_type` VARCHAR(30) NOT NULL,
  `quantity_change` INT NOT NULL,
  `previous_qty` INT NOT NULL,
  `new_qty` INT NOT NULL,
  `reference_id` BIGINT NULL,
  `reason` TEXT NULL,
  `performed_by` BIGINT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_movements_product` (`product_id`),
  INDEX `idx_movements_type` (`movement_type`),
  CONSTRAINT `fk_movements_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 5. REPLENISHMENTS TABLE
CREATE TABLE IF NOT EXISTS `replenishments` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `product_id` BIGINT NOT NULL,
  `quantity_added` INT NOT NULL,
  `previous_qty` INT NOT NULL,
  `new_qty` INT NOT NULL,
  `performed_by` BIGINT NULL,
  `notes` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_rep_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 6. STOCK ADJUSTMENTS TABLE
CREATE TABLE IF NOT EXISTS `stock_adjustments` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `product_id` BIGINT NOT NULL,
  `adjustment_type` VARCHAR(20) NOT NULL,
  `quantity_adjusted` INT NOT NULL,
  `previous_qty` INT NOT NULL,
  `new_qty` INT NOT NULL,
  `reason` TEXT NOT NULL,
  `approved_by` BIGINT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_adj_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 7. CONDITION LOGS (DAMAGED / EXPIRED WRITE-OFFS)
CREATE TABLE IF NOT EXISTS `condition_logs` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `product_id` BIGINT NOT NULL,
  `condition_type` VARCHAR(20) NOT NULL,
  `quantity` INT NOT NULL,
  `previous_qty` INT NOT NULL,
  `new_qty` INT NOT NULL,
  `reason` TEXT NULL,
  `performed_by` BIGINT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_cond_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
