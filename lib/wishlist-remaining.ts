// Server-only: uses the Supabase service role. Never import from client code.
import { createSupabaseServiceClient } from '@/lib/supabase-service'

/**
 * Units already gifted per wishlist item, summed from completed orders.
 * Derived from order history (not a counter), so retried webhooks or
 * duplicate callbacks can never double-count.
 */
export async function getGiftedUnits(itemIds: string[]): Promise<Map<string, number>> {
  const gifted = new Map<string, number>()
  const ids = Array.from(new Set(itemIds.filter(Boolean)))
  if (ids.length === 0) return gifted

  const service = createSupabaseServiceClient()
  const { data, error } = await service
    .from('order_items')
    .select('wishlist_item_id, quantity, orders!inner(status)')
    .in('wishlist_item_id', ids)
    .eq('orders.status', 'completed')

  if (error) {
    console.error('Failed to load gifted units:', error)
    return gifted
  }

  for (const row of data || []) {
    const id = row.wishlist_item_id as string | null
    if (!id) continue
    gifted.set(id, (gifted.get(id) || 0) + (Number(row.quantity) || 1))
  }
  return gifted
}

/** Units the owner asked for (defaults to 1 when unset / before the migration). */
export function wantedUnits(item: { quantity?: number | null }): number {
  const n = Number(item.quantity)
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1
}

/** Remaining units = wanted − already gifted (never below 0). */
export function remainingUnits(item: { id: string; quantity?: number | null }, gifted: Map<string, number>) {
  return Math.max(0, wantedUnits(item) - (gifted.get(item.id) || 0))
}

/**
 * Attach `remaining_quantity` to each item and treat items with nothing left
 * as purchased, so the public wishlist hides "add to cart" for them.
 */
export async function withRemainingUnits<T extends { id: string; quantity?: number | null; is_purchased: boolean }>(
  items: T[]
): Promise<Array<T & { remaining_quantity: number }>> {
  const gifted = await getGiftedUnits(items.map((i) => i.id))
  return items.map((item) => {
    const remaining_quantity = remainingUnits(item, gifted)
    return {
      ...item,
      remaining_quantity,
      is_purchased: item.is_purchased || remaining_quantity === 0,
    }
  })
}
