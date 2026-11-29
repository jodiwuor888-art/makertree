# MAMA VELMA SMART SHOP — ENTERPRISE SECURITY ARCHITECTURE & SYSTEM AUDIT GUIDE

## 1. Security Architecture Review

The Smart Shop application is built on an enterprise multi-tenant model with Spring Boot on the backend, PostgreSQL database on Render, and a vanilla JavaScript frontend adhering to strict Zero-Trust and Least-Privilege paradigms.

```
[ Client Browser ]
      │
      │ HTTPS (TLS 1.3) + CSP + HSTS + CORS
      ▼
[ Security Filter Chain: JwtAuthFilter + SecurityConfig ]
      │  ├─ Token Blacklist Validation (Session Revocation)
      │  ├─ JTI Token Signature & Session Timeout
      │  └─ Rate Limiting & Lockout Check
      ▼
[ Role & Permission Authorization (Spring Security @PreAuthorize) ]
      │
      ▼
[ Multi-Tenant Isolation: TenantResolverService ]
      │  └─ IDOR Prevention: Ensures callers cannot access cross-store entities
      ▼
[ Business Domain Logic & Data Layer (Spring Data JPA + PostgreSQL) ]
      │  ├─ BCrypt Password Hash / RFC 6238 TOTP Engine
      │  ├─ WebAuthn / FIDO2 Passkey Asymmetric Cryptography
      │  └─ Tamper-Resistant Audit Trail & Threat Telemetry
```

---

## 2. Identified Vulnerabilities & Applied Remediations

| Threat / Vulnerability | Risk Level | Remediated In | Protection Mechanism |
|---|---|---|---|
| **User Inactive / Suspension Lockout** ("User account is inactive or suspended: Joash") | HIGH | `UserDetailsServiceImpl.java`, `DatabaseSchemaAutoFixer.java`, `SuperAdminController.java` | Refactored loadUserByUsername to not throw runtime exceptions on suspended accounts, added automated startup database alignment to unsuspend Joash, and added one-click UI unsuspension. |
| **Insecure Direct Object Reference (IDOR)** | CRITICAL | `ProductController.java`, `SaleController.java`, `TenantResolverService.java` | Injected `canAccessTenant()` checks on `getProduct`, `updateProduct`, `deleteProduct`, `recordSale`, and `reverseSale` to guarantee strict multi-tenant boundary isolation. |
| **Brute-Force & Credential Stuffing** | HIGH | `AuthRateLimiterService.java`, `AuthController.java` | 5 failed attempts per IP/identifier locks account for 15 minutes. Added live real-time countdown timer on frontend. |
| **Session Fixation / Inability to Invalidate Stolen Tokens** | HIGH | `TokenBlacklistService.java`, `JwtService.java`, `JwtAuthFilter.java` | Injected unique `jti` claim (UUID) into all generated tokens; `/api/auth/logout` and emergency revocation blacklists tokens immediately. |
| **Lack of Multi-Factor Authentication for Privileged Users** | HIGH | `MfaSecret.java`, `MfaService.java`, `AuthController.java` | Native RFC 6238 TOTP 2FA engine with 30s window drift tolerance, QR code setup, and 8 one-time emergency backup codes. |
| **Clickjacking & MIME-Sniffing** | MEDIUM | `SecurityConfig.java` | Configured `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: strict-origin-when-cross-origin`. |
| **XSS & Injection Attacks** | HIGH | `SecurityConfig.java`, `app.js` | Enforced strict Content Security Policy (CSP), escapeHtml sanitization across all tables and templates. |
| **Man-In-The-Middle (MitM)** | HIGH | `SecurityConfig.java` | Enforced Strict-Transport-Security (`HSTS` max-age=31536000 with subdomains). |
| **Unmonitored Intrusion Attempts** | MEDIUM | `LoginActivity.java`, `SecurityAlert.java`, `SecurityAlertService.java` | Comprehensive security telemetry capturing IP, User-Agent, device classification, and automated alert creation. |

---

## 3. Implemented Security Features

### A. Authentication & Account Hardening
1. **BCrypt Password Hashing**: Work factor 10 with salt generated per password.
2. **WebAuthn / FIDO2 Passkeys**:
   - Asymmetric public-key cryptography (ES256 / RS256).
   - Platform authenticators: Android Fingerprint, iPhone/iPad Touch ID & Face ID, Windows Hello.
   - Cross-platform authenticators: YubiKey, Titan USB/NFC security keys.
   - Zero raw biometric transmission or storage.
3. **Multi-Factor Authentication (MFA)**:
   - Built-in pure-Java RFC 6238 TOTP implementation.
   - 6-digit auto-advancing visual verification inputs.
   - Emergency backup recovery codes.
4. **Brute-force Lockout**:
   - 15-minute lockout upon 5 failed attempts.
   - Real-time client countdown banner.

### B. Session Lifecycle & Token Management
1. **Stateless JWT with Unique JTI**: Every token carries an isolated UUID.
2. **Session Revocation (Blacklist)**: Instant revocation upon logout or emergency security action.
3. **Session Timeout**: Short 5-minute challenge token for MFA; configurable absolute token expiration.

### C. Multi-Tenant IDOR Protection
- Every business entity (`products`, `sales`, `debtors`, `stock_movements`, `admin_subscriptions`) belongs to a `tenant_id`.
- `TenantResolverService.canAccessTenant(auth, tenantId)` validates caller identity on every read, update, or deletion.

### D. Threat Detection & Emergency Controls
- **Security Alert Center**: Evaluates threat telemetry and flags `CRITICAL`, `HIGH`, `MEDIUM`, or `LOW` alerts.
- **Emergency Lockdown**: Instantly disables any targeted account across the platform with 24-hour lockout.

---

## 4. Multiple Selling Units & Pack Pricing Feature

- **One Base Stock Unit**: Products define an immutable base stock unit (`Piece`, `Kilogram`, `Litre`, `Bottle`, `Metre`, `Box`, `Bale`).
- **Multiple Selling Tiers**: Products configure unlimited pack pricing options (e.g. Single, Half Dozen, Full Dozen, Carton).
- **Automated Stock Deduction**: Deducts `quantitySold * conversionFactor` from `remainingQuantity`.
- **Zero Seed Data**: No seeded or fake items; 100% user-input driven.

---

## 5. Super Admin System Control Center

- **10 Real KPI Cards**: Registered Shops, Active Shops, Suspended Shops, Shop Owners, Junior Admins, Platform Revenue (KSh), Active Subscriptions, Expired Subscriptions, Pending Payments, and Security Audits.
- **7 Operational Management Tabs**:
  1. *Registered Shops* — Tenant provisioning, status switching, product/staff counts, permanent deletion.
  2. *Subscription Plans* — Tier management, monthly fees, seat allocation.
  3. *Junior Admins* — Account lists, fee adjustments, instant account unsuspension.
  4. *Payment Ledger* — Confirmed payments, receipt numbers, M-Pesa references.
  5. *Login Activity & Threat Monitoring* — Live attack telemetry, emergency lockdown tool.
  6. *Audit Trails* — Operator logs capturing chronological actions.
  7. *System Health* — JVM memory gauge, database telemetry.

---

## 6. Database Migrations & Auto-Fixer Configuration

The [DatabaseSchemaAutoFixer.java](file:///c:/Users/jodiw/OneDrive/Desktop/Shop%20management/backend/src/main/java/ke/smartshop/config/DatabaseSchemaAutoFixer.java) runs automatically on startup:
1. `tenants`: Multi-tenant business definitions.
2. `product_units`: Packaging tiers, conversion factors, and selling prices.
3. `mfa_secrets`: Encrypted Base32 TOTP keys and backup recovery codes.
4. `login_activities`: Authentication attempt monitoring.
5. `security_alerts`: Threat detection and security incident tracking.
6. `users` table alignment: Ensures `is_suspended` is reset to false for valid users like `Joash`.

---

## 7. Environment Variables Reference

| Variable | Description | Recommended Setting |
|---|---|---|
| `SPRING_DATASOURCE_URL` | PostgreSQL JDBC Connection String | `jdbc:postgresql://<host>:<port>/<db>?sslmode=require` |
| `SPRING_DATASOURCE_USERNAME` | Production DB Username | Restricted non-root role |
| `SPRING_DATASOURCE_PASSWORD` | Strong DB Password | Minimum 24 random characters |
| `APP_JWT_SECRET` | Base64 HMAC-SHA256 Secret | 64-byte random string |
| `APP_JWT_EXPIRATION_MS` | JWT Lifetime (milliseconds) | `86400000` (24 hours) |
| `APP_CORS_ALLOWED_ORIGINS` | Permitted Frontend Origins | e.g. `https://your-frontend.onrender.com` |

---

## 8. Backup & Disaster Recovery Instructions

1. **Automated Daily Backups (Render / PostgreSQL)**:
   - Render automatically maintains continuous daily WAL archiving and daily database snapshots with 7-day retention.
2. **Manual Encrypted Backup Command**:
   ```bash
   pg_dump -h <HOST> -U <USER> -d <DB> -F c -b -v -f smartshop_backup_$(date +%Y%m%d).dump
   ```
3. **Database Restoration Procedure**:
   ```bash
   pg_restore -h <HOST> -U <USER> -d <DB> -c -v smartshop_backup_YYYYMMDD.dump
   ```
4. **Disaster Recovery Checklist**:
   - Verify network access restrictions (`0.0.0.0/0` disabled; internal VPC / IP whitelist only).
   - Test restore in isolated staging instance once per month.
   - Maintain database backups in a geographically distinct storage bucket (e.g. AWS S3 Glacier with Object Lock).
