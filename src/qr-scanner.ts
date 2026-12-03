import jsQR from 'jsqr';
import { ParsedScanResult, parseDecodedQrPayload } from './qr-payloads';

/**
 * Decodes a QR code directly from an ImageData pixel buffer locally via jsQR.
 */
export function decodeQrFromImageData(imageData: ImageData): ParsedScanResult | null {
  const code = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  if (!code || !code.data) return null;
  return parseDecodedQrPayload(code.data);
}

/**
 * Decodes a QR code from any local image File or Blob completely client-side.
 */
export async function decodeQrFromFile(file: Blob): Promise<ParsedScanResult | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not load image file.'));
      el.src = url;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(1, img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height);
    return decodeQrFromImageData(data);
  } finally {
    URL.revokeObjectURL(url);
  }
}
