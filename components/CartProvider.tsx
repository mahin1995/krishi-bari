'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MAX_QUANTITY, type StoreDeliveryZone, type StoreProduct } from '@/lib/schemas';
import { CartDialog } from './CartDialog';

/** productId -> quantity (1..99) */
export type CartLines = Readonly<Record<string, number>>;

export type DialogView =
  | { kind: 'closed' }
  | { kind: 'cart' }
  | { kind: 'checkout'; directItems: CartLines | null }
  | { kind: 'done'; orderId: number; items: CartLines; total: number };

interface CartContextValue {
  productMap: ReadonlyMap<string, StoreProduct>;
  zones: readonly StoreDeliveryZone[];
  cart: CartLines;
  clearCart: () => void;
  itemCount: number;
  setQuantity: (id: string, quantity: number) => void;
  addProduct: (id: string, count?: number) => void;
  orderNow: (id: string, quantity?: number) => void;
  openCart: () => void;
  view: DialogView;
  setView: (view: DialogView) => void;
}

const STORAGE_KEY = 'matir-haat-cart'; // kept from the static site so existing carts survive
const CartContext = createContext<CartContextValue | null>(null);

function readStoredCart(productMap: ReadonlyMap<string, StoreProduct>): CartLines {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (!saved || typeof saved !== 'object') return {};
    const lines: Record<string, number> = {};
    for (const id of productMap.keys()) {
      const count = (saved as Record<string, unknown>)[id];
      if (Number.isInteger(count) && (count as number) > 0 && (count as number) <= MAX_QUANTITY) {
        lines[id] = count as number;
      }
    }
    return lines;
  } catch {
    return {};
  }
}

/** Display-only subtotal; the server recomputes prices from the database when ordering. */
export function subtotal(items: CartLines, productMap: ReadonlyMap<string, StoreProduct>): number {
  const paisa = Object.entries(items).reduce((sum, [id, count]) => sum + Math.round((productMap.get(id)?.price ?? 0) * 100) * count, 0);
  return paisa / 100;
}

interface Props {
  products: readonly StoreProduct[];
  zones: readonly StoreDeliveryZone[];
  children: ReactNode;
}

export function CartProvider({ products, zones, children }: Props) {
  const productMap = useMemo(() => new Map(products.map((p) => [p.slug, p])), [products]);
  const getProduct = useCallback((id: string) => productMap.get(id), [productMap]);
  const [cart, setCart] = useState<CartLines>({});
  const [view, setView] = useState<DialogView>({ kind: 'closed' });
  const [toast, setToast] = useState<{ text: string; visible: boolean }>({ text: '', visible: false });
  const loaded = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // localStorage exists only in the browser, so the cart is read after hydration.
  useEffect(() => {
    setCart(readStoredCart(productMap));
    loaded.current = true;
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setCart(readStoredCart(productMap));
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) setCart(readStoredCart(productMap));
    };
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('storage', onStorage);
      clearTimeout(toastTimer.current);
    };
  }, [productMap]);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // The current tab still keeps the cart when storage is unavailable.
    }
  }, [cart]);

  const setQuantity = useCallback((id: string, quantity: number) => {
    if (!getProduct(id)) return;
    setCart((current) => {
      const next = { ...current };
      if (quantity > 0) next[id] = Math.min(MAX_QUANTITY, quantity);
      else delete next[id];
      return next;
    });
  }, [getProduct]);

  const addProduct = useCallback((id: string, count = 1) => {
    const product = getProduct(id);
    if (!product) return;
    setCart((current) => ({ ...current, [id]: Math.min(MAX_QUANTITY, (current[id] ?? 0) + count) }));
    setToast({ text: product.name + ' কার্টে যোগ হয়েছে', visible: true });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast((t) => ({ ...t, visible: false })), 2400);
  }, [getProduct]);

  const orderNow = useCallback((id: string, quantity = 1) => {
    if (getProduct(id)) setView({ kind: 'checkout', directItems: { [id]: quantity } });
  }, [getProduct]);

  const clearCart = useCallback(() => setCart({}), []);

  const openCart = useCallback(() => setView({ kind: 'cart' }), []);

  const value = useMemo<CartContextValue>(() => ({
    productMap,
    zones,
    cart,
    clearCart,
    itemCount: Object.values(cart).reduce((sum, count) => sum + count, 0),
    setQuantity,
    addProduct,
    orderNow,
    openCart,
    view,
    setView,
  }), [productMap, zones, cart, clearCart, setQuantity, addProduct, orderNow, openCart, view]);

  return (
    <CartContext.Provider value={value}>
      {children}
      <CartDialog />
      <div className={toast.visible ? 'toast visible' : 'toast'} role="status">{toast.text}</div>
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used inside <CartProvider>');
  return context;
}
