/**
 * Universal file export utilities for Web (Desktop & Mobile) and Capacitor Android WebView.
 * - Real pure-JS PDF 1.4 generator (embeds JPEG directly via /DCTDecode — zero popups, zero window.print freezes)
 * - Chunked Android native Downloads bridge (window.TeachMeDownload) for PNG, PDF, and large video recordings
 */

interface AndroidDownloadBridge {
  beginSaveFile(fileName: string, mimeType: string): string;
  appendSaveFileChunk(transferId: string, base64Chunk: string): boolean;
  finishSaveFile(transferId: string): boolean;
  cancelSaveFile(transferId: string): void;
}

declare global {
  interface Window {
    TeachMeDownload?: AndroidDownloadBridge;
  }
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  const header = commaIdx >= 0 ? dataUrl.slice(0, commaIdx) : '';
  const data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const mimeMatch = /data:([^;]+)/.exec(header);
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

/**
 * Generates a valid single-page PDF 1.4 Blob containing a JPEG image scaled to fit A4 (landscape or portrait).
 * Pure JavaScript, zero external dependencies, works offline on Android WebView & all browsers.
 */
export function jpegBytesToPdfBlob(jpegBytes: Uint8Array, imgWidth: number, imgHeight: number): Blob {
  const w = Math.max(1, Math.round(imgWidth));
  const h = Math.max(1, Math.round(imgHeight));
  const isLandscape = w >= h;
  // A4 in PDF points (72 dpi): 595.28 x 841.89
  const pageW = isLandscape ? 842 : 595;
  const pageH = isLandscape ? 595 : 842;
  const margin = 24;
  const availW = pageW - margin * 2;
  const availH = pageH - margin * 2;
  const scale = Math.min(availW / w, availH / h);
  const drawW = Number((w * scale).toFixed(2));
  const drawH = Number((h * scale).toFixed(2));
  const drawX = Number(((pageW - drawW) / 2).toFixed(2));
  const drawY = Number(((pageH - drawH) / 2).toFixed(2));

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // object 0 is free
  let byteLen = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteLen += b.length;
  };
  const pushBytes = (b: Uint8Array) => {
    chunks.push(b);
    byteLen += b.length;
  };
  const beginObj = (id: number) => {
    offsets[id] = byteLen;
    pushStr(`${id} 0 obj\n`);
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  // 1: Catalog
  beginObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  beginObj(2);
  pushStr('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Page
  beginObj(3);
  pushStr(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
      `/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // 4: Image XObject (raw JPEG via /DCTDecode)
  beginObj(4);
  pushStr(
    `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  // 5: Page Content Stream
  const contentStream = `q\n${drawW} 0 0 ${drawH} ${drawX} ${drawY} cm\n/Im0 Do\nQ\n`;
  beginObj(5);
  pushStr(`<< /Length ${contentStream.length} >>\nstream\n${contentStream}endstream\nendobj\n`);

  // Cross-reference table
  const xrefPos = byteLen;
  pushStr(`xref\n0 6\n0000000000 65535 f \n`);
  for (let i = 1; i <= 5; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}

/**
 * Converts a PNG/image Data URL into a real single-page PDF Blob.
 */
export async function imageDataUrlToPdfBlob(dataUrl: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = Math.max(1, img.naturalWidth || img.width);
        const h = Math.max(1, img.naturalHeight || img.height);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
        const commaIdx = jpegDataUrl.indexOf(',');
        const b64 = commaIdx >= 0 ? jpegDataUrl.slice(commaIdx + 1) : jpegDataUrl;
        const bin = atob(b64);
        const jpegBytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          jpegBytes[i] = bin.charCodeAt(i);
        }
        resolve(jpegBytesToPdfBlob(jpegBytes, w, h));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export interface SaveFileResult {
  ok: boolean;
  method: 'android-native' | 'web-share' | 'browser-download' | 'cancelled' | 'error';
}

/**
 * Saves any Blob (PNG, PDF, WebM/MP4 recording) reliably across:
 * 1. Capacitor Android WebView (chunked native MediaStore.Downloads writer)
 * 2. Mobile Web browsers (Web Share API Level 2 with file support)
 * 3. Desktop Web browsers (Blob URL anchor download)
 */
export async function saveBlobToDevice(
  blob: Blob,
  fileName: string,
  mimeType?: string
): Promise<SaveFileResult> {
  const safeMime = mimeType || blob.type || 'application/octet-stream';

  // 1. Native Android Capacitor WebView bridge (chunked so even 100MB+ recordings never OOM)
  const bridge = typeof window !== 'undefined' ? window.TeachMeDownload : undefined;
  if (bridge && typeof bridge.beginSaveFile === 'function') {
    const transferId = bridge.beginSaveFile(fileName, safeMime);
    if (!transferId) {
      return { ok: false, method: 'error' };
    }
    try {
      const CHUNK_SIZE = 384 * 1024; // 384 KB binary -> ~512 KB base64 per Binder call
      for (let offset = 0; offset < blob.size; offset += CHUNK_SIZE) {
        const slice = blob.slice(offset, Math.min(offset + CHUNK_SIZE, blob.size));
        const buf = await slice.arrayBuffer();
        const b64 = uint8ToBase64(new Uint8Array(buf));
        const appended = bridge.appendSaveFileChunk(transferId, b64);
        if (!appended) {
          bridge.cancelSaveFile(transferId);
          return { ok: false, method: 'error' };
        }
      }
      const finished = bridge.finishSaveFile(transferId);
      return { ok: finished, method: finished ? 'android-native' : 'error' };
    } catch {
      try {
        bridge.cancelSaveFile(transferId);
      } catch {
        // ignore
      }
      return { ok: false, method: 'error' };
    }
  }

  // 2. Mobile browser Web Share API (lets iOS Safari / Android Chrome save to Files/Gallery cleanly)
  const isTouchMobile =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  if (isTouchMobile && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], fileName, { type: safeMime });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: fileName });
        return { ok: true, method: 'web-share' };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { ok: false, method: 'cancelled' };
      }
      // Fall through to standard anchor download
    }
  }

  // 3. Desktop & standard browser download via Blob URL
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return { ok: true, method: 'browser-download' };
  } catch {
    return { ok: false, method: 'error' };
  }
}
