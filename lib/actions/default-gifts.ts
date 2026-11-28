'use server'

import { createSupabaseServerClient } from '@/lib/supabase-server'
import { recordAdminAudit } from '@/lib/admin-audit'

export type DefaultGift = {
  id: string
  name_en: string
  name_ar: string | null
  description_en: string | null
  description_ar: string | null
  price: number
  quantity: number
  image_url: string | null
  product_url: string | null
  sort_order: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export type DefaultGiftInput = {
  name_en: string
  name_ar?: string | null
  description_en?: string | null
  description_ar?: string | null
  price: number | string
  quantity?: number | string
  image_url?: string | null
  product_url?: string | null
  sort_order?: number | string
  is_active?: boolean
}

const COLUMNS =
  'id, name_en, name_ar, description_en, description_ar, price, quantity, image_url, product_url, sort_order, is_active, created_at, updated_at'

function isMissingTable(error: { code?: string; message?: string } | null) {
  if (!error) return false
  const msg = error.message || ''
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    (msg.includes('default_gifts') && (msg.includes('does not exist') || msg.includes('schema cache')))
  )
}

function normalize(row: Record<string, unknown>): DefaultGift {
  return {
    ...(row as DefaultGift),
    price: Number(row.price),
    quantity: Number(row.quantity) || 1,
    sort_order: Number(row.sort_order) || 0,
  }
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const v = value.trim()
  return v ? v.slice(0, max) : null
}

function cleanUrl(value: unknown): string | null {
  const v = cleanText(value, 2000)
  if (!v) return null
  // Allow site-relative assets (/assets/...) and http(s) URLs only.
  if (v.startsWith('/') && !v.startsWith('//')) return v
  try {
    const u = new URL(v)
    return u.protocol === 'http:' || u.protocol === 'https:' ? v : null
  } catch {
    return null
  }
}

function validate(input: DefaultGiftInput) {
  const name_en = cleanText(input.name_en, 120)
  if (!name_en) throw new Error('English name is required')

  const price = Number(input.price)
  if (!Number.isFinite(price) || price <= 0) throw new Error('Price must be greater than 0')
  if (price > 1_000_000) throw new Error('Price is too large')

  const quantity = Math.floor(Number(input.quantity ?? 1))
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 999) {
    throw new Error('Quantity must be between 1 and 999')
  }

  const sortRaw = Math.floor(Number(input.sort_order ?? 0))
  const sort_order = Number.isFinite(sortRaw) ? sortRaw : 0

  return {
    name_en,
    name_ar: cleanText(input.name_ar, 120),
    description_en: cleanText(input.description_en, 1000),
    description_ar: cleanText(input.description_ar, 1000),
    price: Math.round(price * 100) / 100,
    quantity,
    image_url: cleanUrl(input.image_url),
    product_url: cleanUrl(input.product_url),
    sort_order,
    is_active: input.is_active ?? true,
  }
}

async function requireAdmin() {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') throw new Error('Admin access required')

  return { supabase, user }
}

/** Active default gifts for the "suggested gifts" picker (any visitor). */
export async function getDefaultGifts(): Promise<DefaultGift[]> {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase
    .from('default_gifts')
    .select(COLUMNS)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) {
    if (!isMissingTable(error)) console.error('Error loading default gifts:', error)
    return []
  }
  return (data || []).map(normalize)
}

/** All default gifts, including hidden ones (admin only). */
export async function adminListDefaultGifts(): Promise<{ gifts: DefaultGift[]; setupRequired?: boolean }> {
  const { supabase } = await requireAdmin()
  const { data, error } = await supabase
    .from('default_gifts')
    .select(COLUMNS)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })

  if (error) {
    if (isMissingTable(error)) return { gifts: [], setupRequired: true }
    console.error('Error loading default gifts (admin):', error)
    throw new Error('Failed to load default gifts')
  }
  return { gifts: (data || []).map(normalize) }
}

export async function adminCreateDefaultGift(input: DefaultGiftInput): Promise<DefaultGift> {
  const { supabase, user } = await requireAdmin()
  const values = validate(input)

  const { data, error } = await supabase.from('default_gifts').insert(values).select(COLUMNS).single()
  if (error || !data) {
    console.error('Error creating default gift:', error)
    throw new Error('Failed to create default gift')
  }

  await recordAdminAudit({
    actorId: user.id,
    action: 'default_gift_created',
    metadata: { gift_id: data.id, name_en: values.name_en, price: values.price },
  })
  return normalize(data)
}

export async function adminUpdateDefaultGift(id: string, input: DefaultGiftInput): Promise<DefaultGift> {
  const { supabase, user } = await requireAdmin()
  if (!id) throw new Error('Missing gift id')
  const values = validate(input)

  const { data, error } = await supabase
    .from('default_gifts')
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select(COLUMNS)
    .single()

  if (error || !data) {
    console.error('Error updating default gift:', error)
    throw new Error('Failed to update default gift')
  }

  await recordAdminAudit({
    actorId: user.id,
    action: 'default_gift_updated',
    metadata: { gift_id: id, name_en: values.name_en, price: values.price, is_active: values.is_active },
  })
  return normalize(data)
}

export async function adminDeleteDefaultGift(id: string): Promise<void> {
  const { supabase, user } = await requireAdmin()
  if (!id) throw new Error('Missing gift id')

  const { data, error } = await supabase
    .from('default_gifts')
    .delete()
    .eq('id', id)
    .select('id, name_en')

  if (error) {
    console.error('Error deleting default gift:', error)
    throw new Error('Failed to delete default gift')
  }
  if (!data || data.length === 0) throw new Error('Gift not found')

  await recordAdminAudit({
    actorId: user.id,
    action: 'default_gift_deleted',
    metadata: { gift_id: id, name_en: data[0].name_en },
  })
}
