import { useMemo } from 'react';
import { useStore } from './store';
import type { Category, CategoryId } from '../types';

export function useCategories(): Record<CategoryId, Category> {
  const cats = useStore((s) => s.base.categories);
  return useMemo(() => Object.fromEntries(cats.map((c) => [c.id, c])) as Record<CategoryId, Category>, [cats]);
}

/** Couleur avec transparence à partir d'un hex. */
export const alpha = (hex: string, a: number) =>
  hex + Math.round(a * 255).toString(16).padStart(2, '0');
