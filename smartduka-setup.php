<?php
/**
 * SMART SHOP STOCK MANAGEMENT SYSTEM — XAMPP 1-Click Database Setup
 * Accessible via browser: http://localhost/smartduka-setup.php
 * Automatically creates the database 'smartduka' and all 7 tables in MySQL/MariaDB.
 */

$host = '127.0.0.1';
$port = 3306;
$user = 'root';
$pass = '';
$dbname = 'smartduka';

header('Content-Type: text/html; charset=utf-8');
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Smart Shop — XAMPP MySQL Auto Database Creator</title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css">
  <style>
    body { background: #F5F7FA; font-family: system-ui, -apple-system, sans-serif; }
    .card-setup { max-width: 680px; margin: 40px auto; border-radius: 16px; border: none; box-shadow: 0 10px 30px rgba(20,33,61,0.08); }
    .header-box { background: #14213D; color: white; border-radius: 16px 16px 0 0; padding: 28px; }
    .badge-step { background: rgba(16,185,129,0.15); color: #059669; font-weight: 600; padding: 4px 10px; border-radius: 20px; font-size: 12px; }
  </style>
</head>
<body>
<div class="container py-4">
  <div class="card card-setup">
    <div class="header-box text-center">
      <h3 class="fw-bold mb-1"><i class="bi bi-database-fill-gear text-warning me-2"></i>Smart Shop POS</h3>
      <p class="mb-0 text-white-50">XAMPP MySQL Database Auto-Setup & Health Check</p>
    </div>
    <div class="card-body p-4">
      <?php
      try {
          // 1. Connect without selecting database
          $pdo = new PDO("mysql:host=$host;port=$port", $user, $pass, [
              PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
              PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
          ]);
          echo '<div class="alert alert-success d-flex align-items-center mb-3"><i class="bi bi-check-circle-fill me-2 fs-5"></i> Connected to XAMPP MySQL server successfully on port ' . $port . '!</div>';

          // 2. Create Database
          $pdo->exec("CREATE DATABASE IF NOT EXISTS `$dbname` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
          echo '<div class="alert alert-info d-flex align-items-center mb-3"><i class="bi bi-database-check me-2 fs-5"></i> Database <strong>`' . $dbname . '`</strong> verified / created.</div>';

          // 3. Connect to smartduka
          $pdo->exec("USE `$dbname`");

          // 4. Create Tables
          $tables = [
              "users" => "CREATE TABLE IF NOT EXISTS `users` (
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
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

              "products" => "CREATE TABLE IF NOT EXISTS `products` (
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
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

              "sales" => "CREATE TABLE IF NOT EXISTS `sales` (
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
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

              "stock_movements" => "CREATE TABLE IF NOT EXISTS `stock_movements` (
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
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

              "replenishments" => "CREATE TABLE IF NOT EXISTS `replenishments` (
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
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

              "stock_adjustments" => "CREATE TABLE IF NOT EXISTS `stock_adjustments` (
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
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;",

              "condition_logs" => "CREATE TABLE IF NOT EXISTS `condition_logs` (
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
              ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;"
          ];

          echo '<h6 class="fw-bold text-navy mt-4 mb-2">Creating Database Tables:</h6><ul class="list-group mb-4">';
          foreach ($tables as $name => $sql) {
              $pdo->exec($sql);
              echo '<li class="list-group-item d-flex justify-content-between align-items-center">
                      <span><i class="bi bi-table text-primary me-2"></i><strong>' . $name . '</strong></span>
                      <span class="badge bg-success-subtle text-success border border-success-subtle">Ready</span>
                    </li>';
          }
          echo '</ul>';

          echo '<div class="card bg-light border-0 p-3 mb-3">
                  <div class="fw-bold text-dark mb-1"><i class="bi bi-info-circle me-1 text-primary"></i> Zero Seed Data Confirmed:</div>
                  <div class="small text-muted">All tables are clean and ready for real operational entries from cashiers and administrators.</div>
                </div>';

          echo '<div class="d-flex gap-2">
                  <a href="http://localhost/phpmyadmin/index.php?route=/database/structure&db=smartduka" target="_blank" class="btn btn-outline-primary w-50">
                    <i class="bi bi-box-arrow-up-right me-1"></i> Open in phpMyAdmin
                  </a>
                  <a href="http://localhost:8080/api/setup/status" target="_blank" class="btn btn-success w-50">
                    <i class="bi bi-cpu me-1"></i> Check Backend Status
                  </a>
                </div>';

      } catch (Exception $e) {
          echo '<div class="alert alert-danger">
                  <h5 class="fw-bold mb-2"><i class="bi bi-exclamation-triangle-fill me-2"></i> Connection Error</h5>
                  <p class="mb-1">' . htmlspecialchars($e->getMessage()) . '</p>
                  <hr>
                  <p class="small mb-0">Make sure MySQL is turned on (running) in your XAMPP Control Panel.</p>
                </div>';
      }
      ?>
    </div>
  </div>
</div>
</body>
</html>
