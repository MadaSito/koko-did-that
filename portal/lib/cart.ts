'use client';
import { useEffect, useState } from 'react';
export type CartItem = { id: string; quantity: number };
const KEY = 'kdt_cart_v1';
function read(): CartItem[] {
 try { const value = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(value) ? value.filter(item => item && typeof item.id === 'string' && Number.isInteger(item.quantity) && item.quantity > 0).slice(0, 50) : []; } catch { return []; }
}
function write(items: CartItem[]) {
 try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* storage may be disabled */ }
 window.dispatchEvent(new CustomEvent('kdt-cart-changed'));
}
export function useCart() {
 const [items, setItems] = useState<CartItem[]>([]);
 useEffect(() => {
  const sync = () => setItems(read());
  sync();
  window.addEventListener('kdt-cart-changed', sync);
  window.addEventListener('storage', sync);
  return () => { window.removeEventListener('kdt-cart-changed', sync); window.removeEventListener('storage', sync); };
 }, []);
 const update = (next: CartItem[]) => { write(next); setItems(next); };
 return {
  items,
  count: items.reduce((sum, item) => sum + item.quantity, 0),
  add: (id: string, quantity = 1) => { const current = read(); const found = current.find(item => item.id === id); update(found ? current.map(item => item.id === id ? { ...item, quantity: Math.min(99, item.quantity + quantity) } : item) : [...current, { id, quantity: Math.min(99, quantity) }]); },
  setQuantity: (id: string, quantity: number) => update(quantity < 1 ? read().filter(item => item.id !== id) : read().map(item => item.id === id ? { ...item, quantity: Math.min(99, quantity) } : item)),
  remove: (id: string) => update(read().filter(item => item.id !== id)),
  clear: () => update([]),
 };
}
export function useCartCount() {
 const [count, setCount] = useState(0);
 useEffect(() => {
  const sync = () => setCount(read().reduce((sum, item) => sum + item.quantity, 0));
  sync();
  window.addEventListener('kdt-cart-changed', sync);
  window.addEventListener('storage', sync);
  return () => { window.removeEventListener('kdt-cart-changed', sync); window.removeEventListener('storage', sync); };
 }, []);
 return count;
}
