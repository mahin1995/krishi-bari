-- Until now stock left at CONFIRMED. Mark those orders so the new
-- "stock leaves at DELIVERED" flow neither deducts twice nor forgets to put back on cancel.
UPDATE orders SET stock_deducted = TRUE WHERE status IN ('CONFIRMED', 'SHIPPED', 'DELIVERED');
