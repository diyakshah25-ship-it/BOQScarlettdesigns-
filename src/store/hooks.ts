import { useMemo } from 'react';
import { useStore } from './store';
import { productMap } from '../lib/projectIO';
import type { Product } from '../types';

export function useProducts(): Map<string, Product> {
  const products = useStore((s) => s.library.products);
  return useMemo(() => productMap(products), [products]);
}
