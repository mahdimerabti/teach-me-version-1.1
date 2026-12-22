/**
 * Lazy-loaded PDF-to-image importer for the Whiteboard.
 * Dynamically imports `pdfjs-dist` and its worker only when invoked so the main bundle stays 0 KB heavier.
 */

const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB
const DEFAULT_MAX_PAGES = 15;
const DEFAULT_MAX_WIDTH_PX = 1400;
const JPEG_QUALITY = 0.86;

export interface RenderedPdfPage {
  pageNumber: number;
  blob: Blob;
  file: File;
  width: number;
  height: number;
}

export interface PdfImportResult {
  pages: RenderedPdfPage[];
  totalPagesInPdf: number;
  truncated: boolean;
}

function sanitizeBaseName(fileName: string): string {
  const withoutExt = fileName.replace(/\.pdf$/i, '');
  const cleaned = withoutExt.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned || 'document';
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to encode PDF page as JPEG.'));
        }
      },
      'image/jpeg',
      quality
    );
  });
}

function hasPdfMagicHeader(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 5) return false;
  const bytes = new Uint8Array(buffer, 0, Math.min(1024, buffer.byteLength));
  // %PDF- may appear at byte 0 or after a small BOM/whitespace prefix
  for (let i = 0; i <= bytes.length - 5; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return true;
    }
  }
  return false;
}

export async function renderPdfFileToPageImages(
  pdfFile: File,
  options?: {
    maxPages?: number;
    maxWidthPx?: number;
    signal?: AbortSignal;
    onProgress?: (current: number, total: number) => void;
    onPageRendered?: (page: RenderedPdfPage, index: number, total: number) => void | Promise<void>;
  }
): Promise<PdfImportResult> {
  if (pdfFile.size <= 0) {
    throw new Error('The selected PDF file is empty.');
  }
  if (pdfFile.size > MAX_PDF_BYTES) {
    throw new Error('PDF file is too large (maximum supported size is 25 MB).');
  }

  const arrayBuffer = await pdfFile.arrayBuffer();
  const isPdfByMeta =
    pdfFile.type === 'application/pdf' || pdfFile.name.toLowerCase().endsWith('.pdf');
  const isPdf = isPdfByMeta || hasPdfMagicHeader(arrayBuffer);
  if (!isPdf) {
    throw new Error('Please select a valid PDF file (.pdf).');
  }

  const maxPages = Math.max(1, Math.floor(options?.maxPages ?? DEFAULT_MAX_PAGES));
  const maxWidthPx = Math.max(200, Math.floor(options?.maxWidthPx ?? DEFAULT_MAX_WIDTH_PX));
  const safeBaseName = sanitizeBaseName(pdfFile.name);

  const [pdfjs, workerModule] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default;

  if (options?.signal?.aborted) {
    throw new DOMException('PDF import cancelled', 'AbortError');
  }

  const loadingTask = pdfjs.getDocument({
    data: arrayBuffer,
  });

  try {
    const pdf = await loadingTask.promise;
    const totalPagesInPdf = pdf.numPages;
    const count = Math.min(totalPagesInPdf, maxPages);
    const truncated = totalPagesInPdf > count;
    const pages: RenderedPdfPage[] = [];

    for (let i = 1; i <= count; i++) {
      if (options?.signal?.aborted) {
        throw new DOMException('PDF import cancelled', 'AbortError');
      }
      const page = await pdf.getPage(i);
      const canvas = document.createElement('canvas');
      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const maxHeightPx = 2000;
        const scale = Math.max(
          0.25,
          Math.min(
            2.0,
            maxWidthPx / Math.max(1, baseViewport.width),
            maxHeightPx / Math.max(1, baseViewport.height)
          )
        );
        const viewport = page.getViewport({ scale });
        const width = Math.max(1, Math.round(viewport.width));
        const height = Math.max(1, Math.round(viewport.height));

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) {
          throw new Error('Failed to initialize 2D canvas for PDF rendering.');
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);

        await page.render({ canvas, viewport, background: '#FFFFFF' }).promise;

        const blob = await canvasToJpegBlob(canvas, JPEG_QUALITY);
        const file = new File([blob], `${safeBaseName}-page-${i}.jpg`, {
          type: 'image/jpeg',
        });

        const rendered: RenderedPdfPage = { pageNumber: i, blob, file, width, height };
        pages.push(rendered);
        options?.onProgress?.(i, count);
        if (options?.onPageRendered) {
          await options.onPageRendered(rendered, i - 1, count);
        }
      } finally {
        page.cleanup?.();
        canvas.width = 0;
        canvas.height = 0;
      }
    }

    return { pages, totalPagesInPdf, truncated };
  } finally {
    await loadingTask.destroy().catch(() => {});
  }
}
