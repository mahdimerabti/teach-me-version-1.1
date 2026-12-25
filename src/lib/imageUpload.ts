/**
 * Client-side image compression for avatars & profile banners before uploading
 * to Supabase Storage. Shrinks multi-megabyte phone photos to ~15-30 KB WebP
 * (or JPEG fallback) so lists and cards load instantaneously.
 */
export interface CompressedImageResult {
  blob: Blob;
  contentType: string;
  ext: string;
}

export async function compressImageForUpload(
  file: File,
  options: { maxSize?: number; quality?: number } = {}
): Promise<CompressedImageResult> {
  const maxSize = options.maxSize ?? 320;
  const quality = options.quality ?? 0.82;

  // Preserve GIFs untouched so animations aren't lost
  if (file.type === 'image/gif') {
    return { blob: file, contentType: file.type, ext: 'gif' };
  }

  let width = 0;
  let height = 0;
  let drawSource: CanvasImageSource | null = null;
  let cleanup: (() => void) | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      drawSource = bitmap;
      cleanup = () => bitmap.close();
    } else {
      const objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to decode image'));
        el.src = objectUrl;
      });
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
      drawSource = img;
      cleanup = () => URL.revokeObjectURL(objectUrl);
    }

    if (!width || !height || !drawSource) {
      throw new Error('Empty image dimensions');
    }

    const scale = Math.min(1, maxSize / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drawSource, 0, 0, targetW, targetH);

    const toBlob = (mime: string) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, quality));

    // Prefer WebP; fall back to JPEG if WebP isn't supported by the browser
    let blob = await toBlob('image/webp');
    let contentType = 'image/webp';
    let ext = 'webp';

    if (!blob || blob.type !== 'image/webp') {
      blob = await toBlob('image/jpeg');
      contentType = 'image/jpeg';
      ext = 'jpg';
    }

    if (!blob || (scale === 1 && blob.size >= file.size)) {
      const origExt =
        file.type === 'image/png'
          ? 'png'
          : file.type === 'image/webp'
            ? 'webp'
            : 'jpg';
      return { blob: file, contentType: file.type || 'image/jpeg', ext: origExt };
    }

    return { blob, contentType, ext };
  } catch {
    const origExt =
      file.type === 'image/png'
        ? 'png'
        : file.type === 'image/webp'
          ? 'webp'
          : 'jpg';
    return { blob: file, contentType: file.type || 'image/jpeg', ext: origExt };
  } finally {
    cleanup?.();
  }
}
