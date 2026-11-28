'use client'

import { useState, useEffect, useRef } from "react";
import React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { ImageIcon, ExternalLink, DollarSign, Loader2, Upload, X, AlertCircle, Gift, Sparkles, ChevronDown, ChevronUp, Check } from "lucide-react";
import { 
  addWishlistItem, 
  updateWishlistItem, 
  type WishlistItem 
} from "@/lib/actions/wishlist";
import { optimizeProductImage, validateImageFile } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/lib/contexts/LanguageContext";
import { getDefaultGifts, type DefaultGift } from "@/lib/actions/default-gifts";

interface AddItemFormProps {
  item?: WishlistItem;
  onItemAdded?: () => void;
  onClose?: () => void;
}

export function AddItemForm({ item, onItemAdded, onClose }: AddItemFormProps) {
  const { t, language } = useLanguage()
  const [formData, setFormData] = useState({
    title: '',
    product_url: '',
    image_url: '',
    price: '',
    quantity: '1',
    description: '',
    is_public: true
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Suggested (default) gifts — only offered when adding a new item
  const [defaultGifts, setDefaultGifts] = useState<DefaultGift[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsLoaded, setSuggestionsLoaded] = useState(false);
  const [selectedGiftId, setSelectedGiftId] = useState<string | null>(null);

  const giftName = (g: DefaultGift) => (language === 'ar' && g.name_ar ? g.name_ar : g.name_en);
  const giftDescription = (g: DefaultGift) =>
    (language === 'ar' ? g.description_ar || g.description_en : g.description_en || g.description_ar) || '';

  // Always fetch fresh when opened so admin edits show up immediately
  const toggleSuggestions = async () => {
    const next = !suggestionsOpen;
    setSuggestionsOpen(next);
    if (next) {
      setSuggestionsLoading(true);
      try {
        setDefaultGifts(await getDefaultGifts());
      } catch {
        setDefaultGifts([]);
      } finally {
        setSuggestionsLoading(false);
        setSuggestionsLoaded(true);
      }
    }
  };

  const applyDefaultGift = (g: DefaultGift) => {
    // Site-relative images need the full origin so emails etc. can load them
    const image =
      g.image_url && g.image_url.startsWith('/') && typeof window !== 'undefined'
        ? `${window.location.origin}${g.image_url}`
        : g.image_url || '';
    setFormData(prev => ({
      ...prev,
      title: giftName(g),
      description: giftDescription(g),
      price: String(g.price),
      quantity: String(g.quantity || 1),
      image_url: image,
      product_url: g.product_url || '',
    }));
    setUploadedImage(image || null);
    setUploadError(null);
    setError(null);
    setSelectedGiftId(g.id);
    setSuggestionsOpen(false);
  };

  // Initialize form with item data if editing
  useEffect(() => {
    if (item) {
      setFormData({
        title: item.title || '',
        product_url: item.product_url || '',
        image_url: item.image_url || '',
        price: (item.price ?? 0).toString(),
        quantity: String(item.quantity ?? 1),
        description: item.description || '',
        is_public: item.is_public
      });
      // Set uploaded image preview if editing
      if (item.image_url) {
        setUploadedImage(item.image_url);
      }
    }
  }, [item]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const formDataObj = new FormData();
      formDataObj.append('title', formData.title);
      formDataObj.append('product_url', formData.product_url);
      formDataObj.append('image_url', formData.image_url);
      formDataObj.append('price', formData.price);
      formDataObj.append('quantity', formData.quantity || '1');
      formDataObj.append('description', formData.description);
      formDataObj.append('is_public', formData.is_public.toString());

      if (item) {
        // Update existing item
        await updateWishlistItem(item.id, formDataObj);
      } else {
        // Add new item
        await addWishlistItem(formDataObj);
      }

      // Reset form if adding new item
      if (!item) {
        setSelectedGiftId(null);
        setUploadedImage(null);
        setFormData({
          title: '',
          product_url: '',
          image_url: '',
          price: '',
          quantity: '1',
          description: '',
          is_public: true
        });
      }

      onItemAdded?.();
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save item');
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (field: string, value: string | boolean) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (error) setError(null);
  };

  const handleFileUpload = async (file: File) => {
    if (!file) return

    // Validate file
    const validation = validateImageFile(file)
    if (!validation.valid) {
      setUploadError(validation.error || 'Invalid file')
      return
    }

    setIsUploading(true)
    setUploadError(null)

    try {
      let fileToUpload = file
      try {
        fileToUpload = await optimizeProductImage(file)
      } catch (optimizationError) {
        console.warn('Product image optimization failed, using original:', optimizationError)
        if (file.size > 4 * 1024 * 1024) {
          setUploadError('Could not compress this image. Please use a JPEG or PNG under 4MB.')
          return
        }
      }

      const payload = new FormData()
      payload.append('file', fileToUpload)

      const response = await fetch('/api/upload/product-image', {
        method: 'POST',
        body: payload,
      })

      const result = await response.json().catch(() => ({})) as { publicUrl?: string; error?: string }

      if (!response.ok || !result.publicUrl) {
        if (response.status === 413) {
          setUploadError('Image is too large for upload. Please use a smaller JPEG or PNG.')
        } else {
          setUploadError(result.error || 'Upload failed. Please try again.')
        }
        return
      }

      setUploadedImage(result.publicUrl)
      setFormData(prev => ({ ...prev, image_url: result.publicUrl || '' }))
      setUploadError(null)
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to upload image'
      setUploadError(errorMessage)
    } finally {
      setIsUploading(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
    }
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    
    const files = e.dataTransfer.files
    if (files.length > 0) {
      handleFileUpload(files[0])
    }
  }

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      handleFileUpload(file)
    }
  }

  const clearImage = () => {
    setUploadedImage(null)
    setFormData(prev => ({ ...prev, image_url: '' }))
    setUploadError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  };

  return (
    <div className="max-h-[80vh] overflow-y-auto px-2">
      <form onSubmit={handleSubmit} className="space-y-6 py-4">
        {/* Suggested gifts picker (new items only) */}
        {!item && (
          <div className="rounded-lg border border-dashed border-primary/40 bg-primary/5">
            <button
              type="button"
              onClick={toggleSuggestions}
              className="w-full flex items-center justify-between gap-2 p-3 text-start"
              aria-expanded={suggestionsOpen}
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                <Sparkles className="h-4 w-4 text-primary" />
                {t('dash.suggestedTitle')}
              </span>
              {suggestionsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {suggestionsOpen && (
              <div className="px-3 pb-3">
                <p className="text-xs text-muted-foreground mb-3">{t('dash.suggestedHint')}</p>
                {suggestionsLoading ? (
                  <div className="flex justify-center py-6">
                    <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                  </div>
                ) : suggestionsLoaded && defaultGifts.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-2">{t('dash.suggestedEmpty')}</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {defaultGifts.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => applyDefaultGift(g)}
                        className={cn(
                          "relative flex flex-col overflow-hidden rounded-md border bg-background text-start transition hover:border-primary hover:shadow-sm",
                          selectedGiftId === g.id && "border-primary ring-1 ring-primary"
                        )}
                      >
                        {g.image_url ? (
                          <img src={g.image_url} alt="" className="h-20 w-full object-cover" loading="lazy" />
                        ) : (
                          <div className="h-20 w-full bg-muted flex items-center justify-center">
                            <Gift className="h-6 w-6 text-muted-foreground" />
                          </div>
                        )}
                        <div className="p-2">
                          <p className="text-xs font-medium leading-snug line-clamp-2">{giftName(g)}</p>
                          <p className="text-xs text-primary font-semibold mt-0.5">${Number(g.price).toFixed(0)}</p>
                        </div>
                        {selectedGiftId === g.id && (
                          <span className="absolute top-1 end-1 rounded-full bg-primary p-0.5 text-primary-foreground">
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!suggestionsOpen && selectedGiftId && (
              <p className="px-3 pb-3 -mt-1 text-xs text-muted-foreground">{t('dash.suggestedSelected')}</p>
            )}
          </div>
        )}

        {/* Preview Card */}
        {(formData.title || formData.image_url) && (
          <Card className="bg-muted/50">
            <CardContent className="p-0">
              <div className="flex gap-3">
                {formData.image_url ? (
                  <img 
                    src={formData.image_url} 
                    alt={formData.title || "Preview"} 
                    className="w-16 h-16 object-cover rounded-lg"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <div className="w-16 h-16 bg-gray-100 rounded-lg flex items-center justify-center">
                    <ImageIcon className="h-6 w-6 text-gray-400" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <h4 className="font-medium text-sm truncate">
                    {formData.title || "Item title will appear here"}
                  </h4>
                  {formData.price && (
                    <p className="text-sm font-medium text-purple-600">
                      ${formData.price}
                      {Number(formData.quantity) > 1 && (
                        <span className="text-muted-foreground font-normal"> × {formData.quantity}</span>
                      )}
                    </p>
                  )}
                  {formData.description && (
                    <p className="text-xs text-gray-600 mt-1 line-clamp-2">{formData.description}</p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Error Message */}
        {error && (
          <div className="p-3 text-sm text-destructive bg-destructive/10 rounded-md">
            {error}
          </div>
        )}

        {/* Form Fields */}
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="title">{t('dash.itemTitle')}</Label>
            <Input
              id="title"
              value={formData.title}
              onChange={(e) => handleChange('title', e.target.value)}
              placeholder="e.g. Sony WH-1000XM5 Headphones"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="price">{t('dash.price')}</Label>
            <div className="relative">
              <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="price"
                type="number"
                step="0.01"
                min="0"
                value={formData.price}
                onChange={(e) => handleChange('price', e.target.value)}
                placeholder="299.99"
                className="pl-10"
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="quantity">{t('dash.quantity')}</Label>
            <Input
              id="quantity"
              type="number"
              inputMode="numeric"
              step="1"
              min="1"
              max="999"
              value={formData.quantity}
              onChange={(e) => handleChange('quantity', e.target.value)}
              placeholder="1"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="product_url">{t('dash.productLink')}</Label>
            <div className="relative">
              <ExternalLink className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="product_url"
                type="url"
                value={formData.product_url}
                onChange={(e) => handleChange('product_url', e.target.value)}
                placeholder="https://amazon.com/..."
                className="pl-10"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="image_upload">{t('dash.productImage')}</Label>
            
            {/* Image Preview */}
            {uploadedImage && (
              <div className="relative w-full h-48 rounded-lg overflow-hidden border border-gray-200">
                <img 
                  src={uploadedImage} 
                  alt="Product preview" 
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="absolute top-2 right-2 h-8 w-8 rounded-full bg-white/90 hover:bg-white"
                  onClick={clearImage}
                  disabled={isUploading}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}

            {/* Upload Area */}
            {!uploadedImage && (
              <div
                className={cn(
                  "border-2 border-dashed rounded-lg p-6 text-center transition-colors",
                  isDragging ? "border-primary bg-primary/5" : "border-muted-foreground/25",
                  "hover:border-primary hover:bg-primary/5"
                )}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                {isUploading ? (
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    <p className="text-sm text-muted-foreground">Uploading image...</p>
                  </div>
                ) : (
                  <>
                    <Upload className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                    <p className="text-sm font-medium mb-1">Drop your image here</p>
                    <p className="text-xs text-muted-foreground mb-3">
                      or click to browse your files
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploading}
                    >
                      <ImageIcon className="h-4 w-4 mr-2" />
                      Choose Image
                    </Button>
                    <p className="text-xs text-muted-foreground mt-2">
                      JPG, PNG, GIF, WebP - Max 5MB
                    </p>
                  </>
                )}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,.jpg,.jpeg,.png,.gif,.webp"
              onChange={handleFileInputChange}
              className="hidden"
              disabled={isUploading}
            />

            {uploadError && (
              <div className="flex items-center gap-2 text-destructive text-sm p-2 bg-destructive/10 rounded-md">
                <AlertCircle className="h-4 w-4" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">{t('dash.itemDesc')}</Label>
            <Textarea
              id="description"
              value={formData.description}
              onChange={(e) => handleChange('description', e.target.value)}
              placeholder="Any specific details, preferences, or additional information..."
              rows={3}
            />
          </div>

          <div className="flex items-center space-x-2">
            <Switch
              id="is_public"
              checked={formData.is_public}
              onCheckedChange={(checked) => handleChange('is_public', checked)}
            />
            <Label htmlFor="is_public">{t('dash.makePublic')}</Label>
          </div>
        </div>

        <div className="flex gap-2 pt-4">
          <Button type="submit" className="flex-1" disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {item ? t('dash.updateItem') : t('dash.addToWishlist')}
          </Button>
          {!item && (
            <Button 
              type="button" 
              variant="outline" 
              onClick={() => {
                setSelectedGiftId(null);
                setUploadedImage(null);
                setFormData({
                title: '',
                product_url: '',
                image_url: '',
                price: '',
                quantity: '1',
                description: '',
                is_public: true
              })}}
              disabled={loading}
            >
              {t('dash.clear')}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
} 