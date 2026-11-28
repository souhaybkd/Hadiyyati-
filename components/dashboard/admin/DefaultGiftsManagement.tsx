'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Badge } from '@/components/ui/badge'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Gift,
  Plus,
  Pencil,
  Trash2,
  Loader2,
  AlertCircle,
  CheckCircle,
  ImageIcon,
  Upload,
  X,
  Eye,
  EyeOff,
} from 'lucide-react'
import {
  adminCreateDefaultGift,
  adminDeleteDefaultGift,
  adminListDefaultGifts,
  adminUpdateDefaultGift,
  type DefaultGift,
} from '@/lib/actions/default-gifts'
import { optimizeProductImage, validateImageFile } from '@/lib/storage'

type FormState = {
  name_en: string
  name_ar: string
  description_en: string
  description_ar: string
  price: string
  quantity: string
  image_url: string
  product_url: string
  sort_order: string
  is_active: boolean
}

const emptyForm = (nextSort: number): FormState => ({
  name_en: '',
  name_ar: '',
  description_en: '',
  description_ar: '',
  price: '',
  quantity: '1',
  image_url: '',
  product_url: '',
  sort_order: String(nextSort),
  is_active: true,
})

function toForm(g: DefaultGift): FormState {
  return {
    name_en: g.name_en,
    name_ar: g.name_ar || '',
    description_en: g.description_en || '',
    description_ar: g.description_ar || '',
    price: String(g.price),
    quantity: String(g.quantity || 1),
    image_url: g.image_url || '',
    product_url: g.product_url || '',
    sort_order: String(g.sort_order ?? 0),
    is_active: g.is_active,
  }
}

export function DefaultGiftsManagement() {
  const [gifts, setGifts] = useState<DefaultGift[]>([])
  const [loading, setLoading] = useState(true)
  const [setupRequired, setSetupRequired] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<DefaultGift | null>(null)
  const [form, setForm] = useState<FormState>(emptyForm(1))
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const [deleting, setDeleting] = useState<DefaultGift | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)

  const flash = (msg: string) => {
    setSuccess(msg)
    setTimeout(() => setSuccess(null), 3000)
  }

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await adminListDefaultGifts()
      setGifts(result.gifts)
      setSetupRequired(!!result.setupRequired)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load default gifts')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = () => {
    const nextSort = gifts.reduce((max, g) => Math.max(max, g.sort_order || 0), 0) + 1
    setEditing(null)
    setForm(emptyForm(nextSort))
    setFormError(null)
    setEditorOpen(true)
  }

  const openEdit = (gift: DefaultGift) => {
    setEditing(gift)
    setForm(toForm(gift))
    setFormError(null)
    setEditorOpen(true)
  }

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    if (formError) setFormError(null)
  }

  const handleUpload = async (file: File) => {
    const validation = validateImageFile(file)
    if (!validation.valid) {
      setFormError(validation.error || 'Invalid image')
      return
    }
    setUploading(true)
    setFormError(null)
    try {
      let toUpload = file
      try {
        toUpload = await optimizeProductImage(file)
      } catch {
        if (file.size > 4 * 1024 * 1024) {
          setFormError('Could not compress this image. Please use a JPEG or PNG under 4MB.')
          return
        }
      }
      const payload = new FormData()
      payload.append('file', toUpload)
      const res = await fetch('/api/upload/product-image', { method: 'POST', body: payload })
      const json = (await res.json().catch(() => ({}))) as { publicUrl?: string; error?: string }
      if (!res.ok || !json.publicUrl) {
        setFormError(json.error || 'Upload failed. Please try again.')
        return
      }
      set('image_url', json.publicUrl)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      const input = { ...form }
      if (editing) {
        const updated = await adminUpdateDefaultGift(editing.id, input)
        setGifts((prev) =>
          prev.map((g) => (g.id === updated.id ? updated : g)).sort((a, b) => a.sort_order - b.sort_order)
        )
        flash(`"${updated.name_en}" updated`)
      } else {
        const created = await adminCreateDefaultGift(input)
        setGifts((prev) => [...prev, created].sort((a, b) => a.sort_order - b.sort_order))
        flash(`"${created.name_en}" added`)
      }
      setEditorOpen(false)
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (gift: DefaultGift) => {
    setTogglingId(gift.id)
    setError(null)
    try {
      const updated = await adminUpdateDefaultGift(gift.id, { ...toForm(gift), is_active: !gift.is_active })
      setGifts((prev) => prev.map((g) => (g.id === updated.id ? updated : g)))
      flash(updated.is_active ? `"${updated.name_en}" is now visible to users` : `"${updated.name_en}" hidden from users`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update')
    } finally {
      setTogglingId(null)
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    setError(null)
    try {
      await adminDeleteDefaultGift(deleting.id)
      setGifts((prev) => prev.filter((g) => g.id !== deleting.id))
      flash(`"${deleting.name_en}" deleted`)
      setDeleting(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete')
      setDeleting(null)
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Gift className="h-6 w-6" /> Default Gifts
          </h1>
          <p className="text-sm text-muted-foreground">
            Suggested gifts users can pick when adding an item to their wishlist. Changes apply to the picker right
            away; items users already added are not changed.
          </p>
        </div>
        <Button onClick={openCreate} disabled={setupRequired}>
          <Plus className="h-4 w-4 mr-2" /> Add default gift
        </Button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 text-sm text-destructive bg-destructive/10 rounded-md">
          <AlertCircle className="h-4 w-4 flex-shrink-0" /> {error}
        </div>
      )}
      {success && (
        <div className="flex items-center gap-2 p-3 text-sm text-green-700 bg-green-50 rounded-md">
          <CheckCircle className="h-4 w-4 flex-shrink-0" /> {success}
        </div>
      )}

      {setupRequired && (
        <Card>
          <CardContent className="p-4 text-sm">
            The <code>default_gifts</code> table does not exist yet. Run{' '}
            <code>supabase schema/default_gifts_migration.sql</code> in the Supabase SQL editor, then reload this page.
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {loading ? 'Loading…' : `${gifts.length} gift${gifts.length === 1 ? '' : 's'}`}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex justify-center p-10">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : gifts.length === 0 && !setupRequired ? (
            <p className="p-6 text-sm text-muted-foreground">No default gifts yet. Add the first one.</p>
          ) : (
            <ul className="divide-y">
              {gifts.map((g) => (
                <li key={g.id} className="flex items-center gap-3 p-3 sm:p-4">
                  {g.image_url ? (
                    <img src={g.image_url} alt={g.name_en} className="h-14 w-14 rounded-md object-cover flex-shrink-0" />
                  ) : (
                    <div className="h-14 w-14 rounded-md bg-muted flex items-center justify-center flex-shrink-0">
                      <Gift className="h-6 w-6 text-muted-foreground" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium truncate">{g.name_en}</p>
                      {g.name_ar && (
                        <p className="text-sm text-muted-foreground truncate" dir="rtl">
                          {g.name_ar}
                        </p>
                      )}
                      {!g.is_active && <Badge variant="secondary">Hidden</Badge>}
                    </div>
                    <p className="text-sm text-muted-foreground">
                      ${g.price.toFixed(2)}
                      {g.quantity > 1 ? ` · ${g.quantity} units` : ''} · order {g.sort_order}
                    </p>
                    {g.description_en && (
                      <p className="text-xs text-muted-foreground truncate">{g.description_en}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <Button
                      variant="ghost"
                      size="icon"
                      title={g.is_active ? 'Hide from users' : 'Show to users'}
                      aria-label={g.is_active ? 'Hide from users' : 'Show to users'}
                      onClick={() => toggleActive(g)}
                      disabled={togglingId === g.id}
                    >
                      {togglingId === g.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : g.is_active ? (
                        <Eye className="h-4 w-4" />
                      ) : (
                        <EyeOff className="h-4 w-4" />
                      )}
                    </Button>
                    <Button variant="ghost" size="icon" title="Edit" aria-label="Edit" onClick={() => openEdit(g)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Delete"
                      aria-label="Delete"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleting(g)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Add / edit */}
      <Sheet open={editorOpen} onOpenChange={(open) => !saving && setEditorOpen(open)}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{editing ? 'Edit default gift' : 'Add default gift'}</SheetTitle>
            <SheetDescription>
              Users see the name and description in their selected language. Everything here is copied into their
              wishlist item, where they can still change it.
            </SheetDescription>
          </SheetHeader>

          <form onSubmit={handleSave} className="space-y-4 py-4">
            {formError && (
              <div className="flex items-center gap-2 p-3 text-sm text-destructive bg-destructive/10 rounded-md">
                <AlertCircle className="h-4 w-4 flex-shrink-0" /> {formError}
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="dg-name-en">Name (English) *</Label>
              <Input
                id="dg-name-en"
                value={form.name_en}
                onChange={(e) => set('name_en', e.target.value)}
                maxLength={120}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dg-name-ar">Name (Arabic)</Label>
              <Input
                id="dg-name-ar"
                dir="rtl"
                value={form.name_ar}
                onChange={(e) => set('name_ar', e.target.value)}
                maxLength={120}
                placeholder="Falls back to the English name if empty"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="dg-price">Price (USD) *</Label>
                <Input
                  id="dg-price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={form.price}
                  onChange={(e) => set('price', e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dg-qty">Units (quantity)</Label>
                <Input
                  id="dg-qty"
                  type="number"
                  step="1"
                  min="1"
                  max="999"
                  value={form.quantity}
                  onChange={(e) => set('quantity', e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="dg-desc-en">Description (English)</Label>
              <Textarea
                id="dg-desc-en"
                rows={2}
                value={form.description_en}
                onChange={(e) => set('description_en', e.target.value)}
                maxLength={1000}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dg-desc-ar">Description (Arabic)</Label>
              <Textarea
                id="dg-desc-ar"
                dir="rtl"
                rows={2}
                value={form.description_ar}
                onChange={(e) => set('description_ar', e.target.value)}
                maxLength={1000}
              />
            </div>

            <div className="space-y-2">
              <Label>Image</Label>
              {form.image_url ? (
                <div className="relative h-40 w-full overflow-hidden rounded-md border">
                  <img src={form.image_url} alt="" className="h-full w-full object-cover" />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="absolute top-2 right-2 h-8 w-8 rounded-full bg-white/90"
                    onClick={() => set('image_url', '')}
                    aria-label="Remove image"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-3 rounded-md border border-dashed p-4">
                  <ImageIcon className="h-6 w-6 text-muted-foreground" />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                  >
                    {uploading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
                    {uploading ? 'Uploading…' : 'Upload image'}
                  </Button>
                </div>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleUpload(f)
                }}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="dg-url">Product link</Label>
              <Input
                id="dg-url"
                type="url"
                value={form.product_url}
                onChange={(e) => set('product_url', e.target.value)}
                placeholder="https://…"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 items-end">
              <div className="space-y-2">
                <Label htmlFor="dg-sort">Display order</Label>
                <Input
                  id="dg-sort"
                  type="number"
                  step="1"
                  value={form.sort_order}
                  onChange={(e) => set('sort_order', e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2 pb-2">
                <Switch id="dg-active" checked={form.is_active} onCheckedChange={(v) => set('is_active', v)} />
                <Label htmlFor="dg-active">Visible to users</Label>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button type="submit" className="flex-1" disabled={saving || uploading}>
                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {editing ? 'Save changes' : 'Add gift'}
              </Button>
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)} disabled={saving}>
                Cancel
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      {/* Delete confirm */}
      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && !deleteBusy && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.name_en}”?</AlertDialogTitle>
            <AlertDialogDescription>
              It will no longer be suggested to users. Items users already added to their wishlists stay as they are.
              This cannot be undone — use the eye icon instead if you only want to hide it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                confirmDelete()
              }}
              disabled={deleteBusy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteBusy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
