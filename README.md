# Smart Shop Stock Management System — Kenya Retail POS Edition

An enterprise-grade, high-performance, and visually modern Stock Management & Point-of-Sale System designed specifically for retail shops, dukas, grocers, and supermarkets in Kenya.

Built with a modern multi-page HTML5/CSS3/JavaScript frontend and a robust Java Spring Boot 3 + PostgreSQL backend featuring Google Gemini AI product intelligence.

---

## 🎨 Visual Identity & Color System

- **Deep Midnight Navy (`#14213D`)**: Sidebar, topbar navigation, brand accents
- **Emerald Green (`#10B981`)**: Sales confirmations, stock updates, positive financial metrics
- **Soft Background (`#F5F7FA`)**: Comfortable, low-fatigue layout background
- **Clean White (`#FFFFFF`)**: Elevated cards, tables, modals, and receipts
- **Dark Text (`#1F2937`)**: High-contrast, easily readable primary text
- **Muted Slate (`#64748B`)**: Secondary labels, subtotals, and system metadata
- **Warning Amber (`#F59E0B`)**: Product-specific low-stock threshold alerts
- **Danger Red (`#EF4444`)**: Out-of-stock items, damaged write-offs, and reversals

---

## 🌟 Architecture & Key Modules

```
Shop management/
├── frontend/                     # Pure HTML5 / CSS3 / ES6+ JavaScript Multi-Page Web App
│   ├── index.html                # Executive Dashboard with 6 metric cards, charts & quick POS
│   ├── open-website.bat          # 1-Click launcher for frontend
│   ├── pages/
│   │   ├── stock.html            # Inventory management, valuation table, search & filters
│   │   ├── add-item.html         # Add Product with AI verification & AI image generator
│   │   ├── record-sale.html      # 5-step Point of Sale (POS) with receipt generator
│   │   ├── sales-history.html    # Auditable sales history, receipt reprint & reversal
│   │   ├── low-stock.html        # Smart reorder prioritization & stock threshold alerts
│   │   ├── movements.html        # Complete Stock Movement Ledger (Audit trail)
│   │   ├── expiry.html           # Expiry tracking & condition-based stock removal
│   │   ├── reports.html          # 5-tab analytical reports (Valuation, Sales, CSV/Print)
│   │   ├── settings.html         # Shop profile, backend URL config & database backup/restore
│   │   └── login.html            # Staff login & first-run Admin setup
│   ├── css/                      # Modular styling (style, dashboard, stock, forms, responsive)
│   └── js/                       # Modular ES6 controllers (api, ai-product, app, stock, etc.)
│
├── backend/                      # Production-ready Java Spring Boot 3 Backend
│   ├── pom.xml                   # Maven project config (Spring Boot 4.2.0, Java 25, JPA, MySQL/Pg)
│   ├── .env.template             # Secure environment variables template
│   └── src/main/
│       ├── java/ke/smartshop/
│       │   ├── config/           # Spring Security (JWT), CORS, WebMvc image serving
│       │   ├── controller/       # REST APIs: Products, Sales, Stock, AI, Auth, Dashboard, Setup
│       │   ├── entity/           # JPA Entities: Product, User, Sale, StockMovement, etc.
│       │   ├── repository/       # Spring Data JPA Repositories
│       │   ├── service/          # Business logic: Gemini AI proxy, JWT, Image Storage
│       │   └── exception/        # Global Exception Handler
│       └── resources/
│           ├── application.properties # Production configuration (environment-driven)
│           └── db/migration/     # Flyway SQL schema migrations (V1, V2, V3)
│
├── start-shop.bat                # Interactive Control Center (Launch frontend, backend, or DB)
├── start-backend.bat             # 1-Click launcher for Spring Boot backend
├── open-website.bat              # 1-Click direct frontend launcher
├── create-xampp-database.bat     # Automatic XAMPP MySQL database creator & schema importer
├── smartduka-setup.php           # Browser-based XAMPP database creator (http://localhost/smartduka-setup.php)
├── smartduka_xampp.sql           # Complete MySQL/phpMyAdmin database schema (Zero Seed Data)
└── README.md                     # Comprehensive system documentation
```

---

## 🤖 Automatic AI Product Detection & Image Retrieval Pipeline

The system features an automated, intelligent product registration workflow:

1. **Automatic Debounced Name Detection**:
   - Triggers when the user finishes typing and pauses briefly (~700ms debounce), on blur, or upon pressing Enter.
   - Detects category, subcategory, brand, packaging type, and product description.
   - Example: Typing `Bar Soap` automatically identifies *Personal Care › Bathing & Hygiene*, sets packaging to *Bar / 200g*, and drafts an inventory description.

2. **Genuine Product Image Search from External Catalogs**:
   - Automatically queries trusted public catalogs (Open Food Facts API, Wikimedia Commons) for genuine packaging photographs matching the product and brand.
   - Prioritizes real photographs showing physical packaging over generic illustrations.
   - Displays image preview with `Genuine Retrieved Image (Open Catalog)` source badge and tracks original source URLs.

3. **AI Image Generation Fallback**:
   - If genuine external product photography is not found, the system offers an AI-generated product illustration with clean white studio lighting via Gemini Imagen 3.
   - Transparently labeled with `AI-Generated Illustration` badges. Users can regenerate, upload authentic photos, or remove images.

4. **Duplicate Product Prevention**:
   - Compares against existing inventory items in real-time.
   - Displays existing product pricing and stock levels with options to view or update rather than duplicate records.

5. **User Confirmation Safeguard**:
   - AI suggestions and images are never permanently saved until the user explicitly reviews and clicks **Save Stock Item**.

6. **Offline Graceful Degradation**:
   - If backend AI services are unreachable, an intelligent local heuristic classifier executes seamlessly in the browser.

---

## 🛡️ Enterprise Stock Control & Audit Ledger

- **Immutable Stock Movement Ledger**:
  Tracks all stock changes across 8 distinct movement types:
  - `INITIAL_REGISTRATION` (Product creation)
  - `REPLENISHMENT` (New stock arrival)
  - `SALE` (POS customer purchase)
  - `SALE_REVERSAL` (Admin transaction rollback with stock restoration)
  - `ADJUSTMENT` (Controlled count adjustments with mandatory justification)
  - `DAMAGED` (Physical loss write-off)
  - `EXPIRED` (Perishable goods write-off)
  - `CONDITION_REMOVAL` (Audit clearance)

- **Role-Based Access Control (RBAC)**:
  - **Administrator (`ADMIN`)**: Full inventory control, replenishment, controlled adjustments, sales reversal, write-offs, product registration, and system settings.
  - **Cashier (`CASHIER`)**: Dedicated POS sales operations, receipt issuance, and stock lookup.

- **Automated Valuation Formula**:
  $$\text{Total Stock Amount} = \text{Unit Selling Price} \times \text{Remaining Quantity}$$

- **Zero Seed Data Policy**:
  - The application contains no mock data.
  - New installations start with a clean state and guided onboarding.

---

## 🚀 Getting Started

### Prerequisites
- **Web Browser**: Any modern browser (Chrome, Edge, Firefox, Safari).
- **Local Database (XAMPP)**: XAMPP with Apache and MySQL started (default: port 3306, user `root`, no password).
- **Backend (Optional for full-stack mode)**: Java 25+ and Maven 3.9+.
- **Online Production (When hosting online)**: Any cloud MySQL (PlanetScale, AWS RDS, Cleardb) or PostgreSQL (Supabase, Railway, Neon, Render).

---

### Option 1: Standalone Frontend Mode (Immediate Use)

The frontend features a built-in offline engine with `localStorage` persistence that functions without running any database or backend:

1. Double-click **`open-website.bat`**, OR open `frontend\index.html` directly in your browser.
2. The entire interface, POS, valuation calculations, and local product detection will be fully operational.

---

### Option 2: Local XAMPP MySQL Mode (Recommended Before Hosting Online)

Before deploying online, test locally with XAMPP:

1. **Start XAMPP**:
   - Open **XAMPP Control Panel**.
   - Click **Start** on **Apache** and **MySQL** (both should turn green).

2. **Launch Spring Boot Backend**:
   - Double-click **`start-backend.bat`** in the project root.
   - Spring Boot connects to XAMPP MySQL on `localhost:3306` with user `root` and **automatically creates the `smartduka` database and all tables**.
   - *(Optional)* You can also view or import the database in **phpMyAdmin** at `http://localhost/phpmyadmin` using [`smartduka_xampp.sql`](file:///c:/Users/jodiw/OneDrive/Desktop/Shop%20management/smartduka_xampp.sql).

3. **Launch Frontend**:
   - Double-click **`open-website.bat`**. The frontend automatically detects the online Spring Boot API at `http://localhost:8080/api`.

---

### Option 3: Online Production Hosting (MySQL or PostgreSQL)

When ready to host online, simply update `backend\.env`:

```env
# For Cloud MySQL / MariaDB (AWS RDS, PlanetScale, cPanel, Cleardb):
SPRING_DATASOURCE_URL=jdbc:mysql://your-cloud-db-host:3306/smartduka?useSSL=true
SPRING_DATASOURCE_USERNAME=your_username
SPRING_DATASOURCE_PASSWORD=your_password

# OR for Cloud PostgreSQL (Supabase, Railway, Neon, Render):
SPRING_DATASOURCE_URL=jdbc:postgresql://your-postgres-host:5432/smartduka
SPRING_DATASOURCE_USERNAME=postgres
SPRING_DATASOURCE_PASSWORD=your_password
FLYWAY_ENABLED=true
```

4. **Launch Frontend**:
   Double-click **`frontend\open-website.bat`**. The frontend automatically detects the online Spring Boot API at `http://localhost:8080/api`.

---

## 📡 REST API Endpoint Catalog

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/setup/create-admin` | Public (1st run) | Create first administrator account |
| `GET` | `/api/setup/status` | Public | Check if initial setup is needed |
| `POST` | `/api/auth/login` | Public | Authenticate user & return JWT token |
| `GET` | `/api/auth/me` | Authenticated | Get current authenticated user profile |
| `GET` | `/api/dashboard/metrics` | Authenticated | 6 summary metric cards & financial figures |
| `GET` | `/api/products` | Authenticated | List all products with search & category filters |
| `GET` | `/api/products/{id}` | Authenticated | Retrieve single product details |
| `GET` | `/api/products/low-stock` | Authenticated | Get products below per-item threshold |
| `GET` | `/api/products/sold-out` | Authenticated | Get products with 0 stock remaining |
| `POST` | `/api/products` | Admin Only | Register new product with AI metadata |
| `DELETE` | `/api/products/{id}` | Admin Only | Remove product from store catalogue |
| `GET` | `/api/sales` | Authenticated | Retrieve full sales history transactions |
| `POST` | `/api/sales` | Authenticated | Record new sale with receipt generation |
| `POST` | `/api/sales/{id}/reverse`| Admin Only | Reverse sale & restore stock quantity |
| `POST` | `/api/stock/{id}/replenish` | Admin Only | Record stock replenishment arrival |
| `POST` | `/api/stock/{id}/adjust` | Admin Only | Controlled stock adjustment with mandatory reason |
| `GET` | `/api/stock/movements` | Authenticated | Complete stock audit movement ledger |
| `POST` | `/api/condition/write-off` | Admin Only | Record damaged or expired write-offs |
| `POST` | `/api/stock/{id}/customer-return` | Authenticated | Record customer product returns (+stock) |
| `POST` | `/api/ai/detect-product` | Admin Only | Full automatic AI detection (category, brand, external image) |
| `POST` | `/api/ai/search-image` | Admin Only | External genuine image catalog search (Open Food Facts / Wikimedia) |
| `POST` | `/api/ai/analyze-product` | Admin Only | Backend Gemini AI category & description proxy |
| `POST` | `/api/ai/generate-image` | Admin Only | Backend Gemini AI product illustration generator |
| `GET` | `/api/ai/status` | Authenticated | Check AI service connectivity & features |

---

## 🔒 Security Best Practices

- **Zero Client-Side Secrets**: All Gemini AI keys and JWT signing secrets remain in server environment variables.
- **Role-Based Guards**: Protected actions (replenish, adjust, reverse, register, delete) enforce `@PreAuthorize("hasRole('ADMIN')")`.
- **First-Run Admin Setup**: No hardcoded passwords exist; initial administrative access is created via an explicit one-time setup mechanism.
- **Audit Traceability**: Every stock change records the timestamp, user responsible, reason, previous quantity, and new quantity.
