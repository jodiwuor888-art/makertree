package ke.smartshop.constant;

import java.util.List;
import java.util.Map;

/**
 * Platform standard permission codes for Role-Based Access Control (RBAC).
 */
public final class Permissions {

    private Permissions() {}

    // Product & Stock Permissions
    public static final String VIEW_PRODUCTS = "VIEW_PRODUCTS";
    public static final String REGISTER_PRODUCTS = "REGISTER_PRODUCTS";
    public static final String EDIT_PRODUCTS = "EDIT_PRODUCTS";
    public static final String DELETE_PRODUCTS = "DELETE_PRODUCTS";
    public static final String MANAGE_CATEGORIES = "MANAGE_CATEGORIES";
    public static final String ADD_STOCK = "ADD_STOCK";
    public static final String ADJUST_STOCK = "ADJUST_STOCK";
    public static final String VIEW_STOCK_MOVEMENTS = "VIEW_STOCK_MOVEMENTS";
    public static final String VIEW_STOCK_REPORTS = "VIEW_STOCK_REPORTS";

    // Procurement Permissions
    public static final String VIEW_SUPPLIERS = "VIEW_SUPPLIERS";
    public static final String REGISTER_SUPPLIERS = "REGISTER_SUPPLIERS";
    public static final String EDIT_SUPPLIERS = "EDIT_SUPPLIERS";
    public static final String RECORD_PURCHASES = "RECORD_PURCHASES";
    public static final String CONFIRM_GOODS_RECEIVED = "CONFIRM_GOODS_RECEIVED";
    public static final String RECORD_SUPPLIER_PAYMENTS = "RECORD_SUPPLIER_PAYMENTS";
    public static final String VIEW_PURCHASE_REPORTS = "VIEW_PURCHASE_REPORTS";

    // Sales Permissions
    public static final String PROCESS_SALES = "PROCESS_SALES";
    public static final String VIEW_SALES_HISTORY = "VIEW_SALES_HISTORY";
    public static final String GENERATE_RECEIPTS = "GENERATE_RECEIPTS";
    public static final String PROCESS_RETURNS = "PROCESS_RETURNS";
    public static final String REVERSE_SALES = "REVERSE_SALES";
    public static final String VIEW_SALES_REPORTS = "VIEW_SALES_REPORTS";

    // Debt Management Permissions
    public static final String REGISTER_DEBTORS = "REGISTER_DEBTORS";
    public static final String RECORD_DEBTS = "RECORD_DEBTS";
    public static final String RECORD_REPAYMENTS = "RECORD_REPAYMENTS";
    public static final String VIEW_DEBT_BALANCES = "VIEW_DEBT_BALANCES";
    public static final String VIEW_DEBT_HISTORY = "VIEW_DEBT_HISTORY";
    public static final String VIEW_DEBT_REPORTS = "VIEW_DEBT_REPORTS";

    // Customer Money Left Behind & Collection Permissions
    public static final String RECORD_CUSTOMER_MONEY = "RECORD_CUSTOMER_MONEY";
    public static final String VIEW_CUSTOMER_MONEY = "VIEW_CUSTOMER_MONEY";
    public static final String RELEASE_CUSTOMER_MONEY = "RELEASE_CUSTOMER_MONEY";
    public static final String CANCEL_CUSTOMER_MONEY = "CANCEL_CUSTOMER_MONEY";
    public static final String VIEW_CUSTOMER_MONEY_REPORTS = "VIEW_CUSTOMER_MONEY_REPORTS";
    public static final String VIEW_CUSTOMER_MONEY_AUDIT = "VIEW_CUSTOMER_MONEY_AUDIT";

    // Expense Permissions
    public static final String RECORD_EXPENSES = "RECORD_EXPENSES";
    public static final String EDIT_EXPENSES = "EDIT_EXPENSES";
    public static final String VIEW_EXPENSES = "VIEW_EXPENSES";
    public static final String VIEW_EXPENSE_REPORTS = "VIEW_EXPENSE_REPORTS";

    // Reports Permissions
    public static final String VIEW_REPORTS = "VIEW_REPORTS";
    public static final String EXPORT_REPORTS = "EXPORT_REPORTS";

    // System Administration Permissions
    public static final String MANAGE_EMPLOYEES = "MANAGE_EMPLOYEES";
    public static final String ASSIGN_PERMISSIONS = "ASSIGN_PERMISSIONS";
    public static final String MANAGE_SHOP_SETTINGS = "MANAGE_SHOP_SETTINGS";
    public static final String VIEW_SUBSCRIPTION = "VIEW_SUBSCRIPTION";

    /**
     * Map of group to permissions for UI permission assignment dialogs.
     */
    public static final Map<String, List<String>> ALL_GROUPED_PERMISSIONS = Map.of(
        "Products & Stock", List.of(VIEW_PRODUCTS, REGISTER_PRODUCTS, EDIT_PRODUCTS, DELETE_PRODUCTS, MANAGE_CATEGORIES, ADD_STOCK, ADJUST_STOCK, VIEW_STOCK_MOVEMENTS, VIEW_STOCK_REPORTS),
        "Sales & Cashier", List.of(PROCESS_SALES, VIEW_SALES_HISTORY, GENERATE_RECEIPTS, PROCESS_RETURNS, REVERSE_SALES, VIEW_SALES_REPORTS),
        "Debt Management", List.of(REGISTER_DEBTORS, RECORD_DEBTS, RECORD_REPAYMENTS, VIEW_DEBT_BALANCES, VIEW_DEBT_HISTORY, VIEW_DEBT_REPORTS),
        "Customer Money Held", List.of(RECORD_CUSTOMER_MONEY, VIEW_CUSTOMER_MONEY, RELEASE_CUSTOMER_MONEY, CANCEL_CUSTOMER_MONEY, VIEW_CUSTOMER_MONEY_REPORTS, VIEW_CUSTOMER_MONEY_AUDIT),
        "Procurement & Suppliers", List.of(VIEW_SUPPLIERS, REGISTER_SUPPLIERS, EDIT_SUPPLIERS, RECORD_PURCHASES, CONFIRM_GOODS_RECEIVED, RECORD_SUPPLIER_PAYMENTS, VIEW_PURCHASE_REPORTS),
        "Expenses", List.of(RECORD_EXPENSES, EDIT_EXPENSES, VIEW_EXPENSES, VIEW_EXPENSE_REPORTS),
        "Business Reports", List.of(VIEW_REPORTS, EXPORT_REPORTS),
        "Administration", List.of(MANAGE_EMPLOYEES, ASSIGN_PERMISSIONS, MANAGE_SHOP_SETTINGS, VIEW_SUBSCRIPTION)
    );
}
