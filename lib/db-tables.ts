export const REQUIRED_TABLES = [
  'categories', 'vendors', 'products', 'product_images', 'purchases', 'purchase_items',
  'stock_movements', 'delivery_zones', 'orders', 'order_items', 'expense_categories',
  'expenses', 'admin_users', 'comments', 'schema_migrations', 'production_entries',
  'production_cost_categories', 'production_costs', 'month_closings', 'month_production_costs',
  'coupons', 'promos', 'refunds', 'refund_items', 'stock_damages', 'wholesale_sales', 'wholesale_sale_items', 'cash_entries',
  'vendor_payments',
] as const;
