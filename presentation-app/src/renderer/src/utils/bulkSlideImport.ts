import type { BlankSlide, MediaAsset } from '@shared/types'

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
})

/**
 * Compares two filenames or labels naturally so "slide1", "slide2", "slide10"
 * order properly rather than lexicographically ("slide1", "slide10", "slide2").
 */
export function naturalCompareStrings(a: string, b: string): number {
  return naturalCollator.compare(a, b)
}

/**
 * Returns a new array of MediaAssets sorted naturally by original filename
 * (falling back to displayName).
 */
export function sortMediaAssetsNaturally(assets: MediaAsset[]): MediaAsset[] {
  return [...assets].sort((a, b) =>
    naturalCompareStrings(a.originalFilename || a.displayName, b.originalFilename || b.displayName)
  )
}

export interface ImageSlideBuildOptions {
  fit: 'contain' | 'cover'
  backgroundColor: string
}

/**
 * Builds one editable BlankSlide per image asset using the image as a full-slide background.
 * Designed generically so future PDF-to-slides rasterizers producing MediaAsset[] can reuse it.
 */
export function buildSlidesFromImageAssets(
  assets: MediaAsset[],
  options: ImageSlideBuildOptions
): BlankSlide[] {
  return assets
    .filter((asset) => asset.kind === 'image')
    .map((asset) => ({
      id: crypto.randomUUID(),
      type: 'blank',
      label: asset.displayName || asset.originalFilename || 'Slide',
      background: {
        type: 'image',
        color: options.backgroundColor || '#000000',
        imageAssetId: asset.id,
        fit: options.fit,
        imageOpacity: 100,
        overlay: {
          enabled: false,
          color: '#000000',
          opacity: 0
        }
      }
    }))
}
