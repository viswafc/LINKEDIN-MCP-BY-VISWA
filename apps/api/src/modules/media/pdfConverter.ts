import { createCanvas } from "@napi-rs/canvas";
import { PDF_MAX_CONVERSION_PAGES, PDF_MAX_FILE_SIZE_BYTES } from "@linkedin-mcp/shared";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { AppError } from "../../core/errors.js";

const MAX_RENDER_DIMENSION_PX = 4096;
const DEFAULT_RENDER_SCALE = 2;

export interface ConvertedPdfPage {
  pageNumber: number;
  fileName: string;
  mimeType: "image/png";
  bytes: Uint8Array;
}

export function isPdfMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

/**
 * Safely converts a PDF buffer into ordered PNG page images without executing JS/eval or external fetches.
 */
export async function convertPdfToPngPages(params: {
  bytes: Uint8Array;
  fileName: string;
  maxPages?: number;
}): Promise<ConvertedPdfPage[]> {
  const { bytes, fileName } = params;
  const maxPages = Math.min(params.maxPages ?? PDF_MAX_CONVERSION_PAGES, PDF_MAX_CONVERSION_PAGES);

  if (bytes.byteLength === 0 || bytes.byteLength > PDF_MAX_FILE_SIZE_BYTES) {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: `PDF size (${bytes.byteLength} bytes) must be between 1 byte and ${PDF_MAX_FILE_SIZE_BYTES} bytes.`,
    });
  }

  if (!isPdfMagicBytes(bytes)) {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "Invalid PDF file signature; expected %PDF- header.",
    });
  }

  const baseName = fileName.replace(/\.pdf$/i, "") || "document";
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });

  const doc = await loadingTask.promise;
  try {
    const pageCount = doc.numPages;
    if (pageCount <= 0) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "PDF contains zero pages.",
      });
    }
    if (pageCount > maxPages) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: `PDF has ${pageCount} pages, which exceeds the maximum allowed ${maxPages} images per LinkedIn post.`,
      });
    }

    const pages: ConvertedPdfPage[] = [];
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      try {
        const baseViewport = page.getViewport({ scale: 1 });
        const maxSide = Math.max(baseViewport.width, baseViewport.height, 1);
        const safeScale = Math.min(DEFAULT_RENDER_SCALE, MAX_RENDER_DIMENSION_PX / maxSide);
        const viewport = page.getViewport({ scale: safeScale });
        const width = Math.max(1, Math.ceil(viewport.width));
        const height = Math.max(1, Math.ceil(viewport.height));
        const canvas = createCanvas(width, height);
        const context = canvas.getContext("2d");
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, width, height);

        await page.render({
          canvasContext: context as unknown as CanvasRenderingContext2D,
          viewport,
          canvas: canvas as unknown as never,
        }).promise;

        const pngBytes = new Uint8Array(canvas.toBuffer("image/png"));
        pages.push({
          pageNumber,
          fileName: `${baseName}-page-${pageNumber}.png`,
          mimeType: "image/png",
          bytes: pngBytes,
        });
      } finally {
        page.cleanup();
      }
    }
    return pages;
  } finally {
    await loadingTask.destroy();
  }
}
