import QRCode from 'qrcode';

export type QrModuleStyle = 'square' | 'rounded' | 'dots' | 'diamond';
export type QrEyeStyle = 'square' | 'rounded' | 'circle';
export type QrErrorCorrection = 'L' | 'M' | 'Q' | 'H';

export interface QrStyleOptions {
  moduleStyle: QrModuleStyle;
  eyeStyle: QrEyeStyle;
  fgColor: string;
  fgGradientEnabled: boolean;
  fgColorEnd: string;
  bgColor: string;
  bgTransparent: boolean;
  margin: number;
  errorCorrection: QrErrorCorrection;
  exportSize: number;
  logoDataUrl: string | null;
  logoScale: number;
  frameText: string;
}

export const DEFAULT_QR_STYLE: QrStyleOptions = {
  moduleStyle: 'rounded',
  eyeStyle: 'rounded',
  fgColor: '#0f172a',
  fgGradientEnabled: false,
  fgColorEnd: '#2563eb',
  bgColor: '#ffffff',
  bgTransparent: false,
  margin: 4,
  errorCorrection: 'M',
  exportSize: 1024,
  logoDataUrl: null,
  logoScale: 0.22,
  frameText: '',
};

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export interface ContrastAssessment {
  ratio: number;
  status: 'excellent' | 'ok' | 'warning';
  message: string;
}

export function assessQrContrast(style: QrStyleOptions): ContrastAssessment {
  if (style.bgTransparent) {
    return {
      ratio: 7,
      status: 'ok',
      message: 'Transparent background — ensure you place the QR on a contrasting surface.',
    };
  }
  const lFg = relativeLuminance(style.fgColor);
  const lBg = relativeLuminance(style.bgColor);
  const lighter = Math.max(lFg, lBg);
  const darker = Math.min(lFg, lBg);
  const ratio = Math.round(((lighter + 0.05) / (darker + 0.05)) * 10) / 10;

  if (lFg > lBg) {
    return {
      ratio,
      status: 'warning',
      message: `Light modules on dark background (${ratio}:1). Some older scanners prefer dark modules on light backgrounds.`,
    };
  }
  if (ratio < 3.5) {
    return {
      ratio,
      status: 'warning',
      message: `Low contrast (${ratio}:1). Increase contrast to at least 4.5:1 for reliable scanning.`,
    };
  }
  if (ratio < 7) {
    return {
      ratio,
      status: 'ok',
      message: `Good scannability (${ratio}:1 contrast).`,
    };
  }
  return {
    ratio,
    status: 'excellent',
    message: `Excellent scannability (${ratio}:1 contrast).`,
  };
}

function isFinderCell(row: number, col: number, count: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= count - 7;
  const inBottomLeft = row >= count - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function isInLogoClearZone(
  row: number,
  col: number,
  count: number,
  logoScale: number,
  hasLogo: boolean,
): boolean {
  if (!hasLogo) return false;
  const clearModules = Math.ceil(count * Math.min(0.32, Math.max(0.14, logoScale)) + 1.4);
  const half = clearModules / 2;
  const center = count / 2;
  return (
    row + 0.5 >= center - half &&
    row + 0.5 <= center + half &&
    col + 0.5 >= center - half &&
    col + 0.5 <= center + half
  );
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildQrMatrix(payload: string, errorCorrection: QrErrorCorrection) {
  const qr = QRCode.create(payload, { errorCorrectionLevel: errorCorrection });
  const count = qr.modules.size;
  const data = qr.modules.data;
  return {
    count,
    get: (row: number, col: number) => Boolean(data[row * count + col]),
  };
}

/**
 * Generates a clean, standalone, print-ready vector SVG string for the QR code.
 */
export function renderQrSvg(payload: string, style: QrStyleOptions): string {
  const effEc: QrErrorCorrection = style.logoDataUrl ? 'H' : style.errorCorrection;
  const matrix = buildQrMatrix(payload, effEc);
  const count = matrix.count;
  const margin = Math.max(1, Math.min(8, Math.round(style.margin)));
  const totalModules = count + margin * 2;
  const hasFrame = style.frameText.trim().length > 0;
  const frameExtra = hasFrame ? Math.max(3.6, totalModules * 0.12) : 0;

  const viewW = totalModules;
  const viewH = totalModules + frameExtra;
  const fillRef = style.fgGradientEnabled ? 'url(#qrFgGrad)' : style.fgColor;

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewW} ${viewH}" width="${style.exportSize}" height="${Math.round((style.exportSize * viewH) / viewW)}" shape-rendering="geometricPrecision">`,
  );

  if (style.fgGradientEnabled) {
    parts.push(
      `<defs><linearGradient id="qrFgGrad" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="${escapeXml(style.fgColor)}"/><stop offset="100%" stop-color="${escapeXml(style.fgColorEnd)}"/></linearGradient></defs>`,
    );
  }

  if (!style.bgTransparent) {
    parts.push(`<rect x="0" y="0" width="${viewW}" height="${viewH}" fill="${escapeXml(style.bgColor)}"/>`);
  }

  // Draw the 3 custom finder eyes
  const eyePositions: [number, number][] = [
    [margin, margin],
    [margin + count - 7, margin],
    [margin, margin + count - 7],
  ];

  for (const [ex, ey] of eyePositions) {
    if (style.eyeStyle === 'circle') {
      parts.push(
        `<circle cx="${ex + 3.5}" cy="${ey + 3.5}" r="3" fill="none" stroke="${fillRef}" stroke-width="1"/>`,
      );
      parts.push(`<circle cx="${ex + 3.5}" cy="${ey + 3.5}" r="1.5" fill="${fillRef}"/>`);
    } else if (style.eyeStyle === 'rounded') {
      parts.push(
        `<rect x="${ex + 0.5}" y="${ey + 0.5}" width="6" height="6" rx="1.4" ry="1.4" fill="none" stroke="${fillRef}" stroke-width="1"/>`,
      );
      parts.push(`<rect x="${ex + 2}" y="${ey + 2}" width="3" height="3" rx="0.7" ry="0.7" fill="${fillRef}"/>`);
    } else {
      parts.push(
        `<rect x="${ex + 0.5}" y="${ey + 0.5}" width="6" height="6" fill="none" stroke="${fillRef}" stroke-width="1"/>`,
      );
      parts.push(`<rect x="${ex + 2}" y="${ey + 2}" width="3" height="3" fill="${fillRef}"/>`);
    }
  }

  // Draw data modules
  const hasLogo = Boolean(style.logoDataUrl);
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (!matrix.get(r, c)) continue;
      if (isFinderCell(r, c, count)) continue;
      if (isInLogoClearZone(r, c, count, style.logoScale, hasLogo)) continue;

      const x = margin + c;
      const y = margin + r;

      if (style.moduleStyle === 'dots') {
        parts.push(`<circle cx="${x + 0.5}" cy="${y + 0.5}" r="0.43" fill="${fillRef}"/>`);
      } else if (style.moduleStyle === 'rounded') {
        parts.push(`<rect x="${x + 0.06}" y="${y + 0.06}" width="0.88" height="0.88" rx="0.28" ry="0.28" fill="${fillRef}"/>`);
      } else if (style.moduleStyle === 'diamond') {
        parts.push(
          `<polygon points="${x + 0.5},${y + 0.04} ${x + 0.96},${y + 0.5} ${x + 0.5},${y + 0.96} ${x + 0.04},${y + 0.5}" fill="${fillRef}"/>`,
        );
      } else {
        parts.push(`<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${fillRef}"/>`);
      }
    }
  }

  // Center logo overlay
  if (style.logoDataUrl) {
    const logoDim = count * Math.min(0.3, Math.max(0.14, style.logoScale));
    const lx = margin + (count - logoDim) / 2;
    const ly = margin + (count - logoDim) / 2;
    if (!style.bgTransparent) {
      parts.push(
        `<rect x="${lx - 0.35}" y="${ly - 0.35}" width="${logoDim + 0.7}" height="${logoDim + 0.7}" rx="0.7" fill="${escapeXml(style.bgColor)}"/>`,
      );
    }
    parts.push(
      `<image href="${escapeXml(style.logoDataUrl)}" x="${lx}" y="${ly}" width="${logoDim}" height="${logoDim}" preserveAspectRatio="xMidYMid meet"/>`,
    );
  }

  // Optional bottom caption frame
  if (hasFrame) {
    const textY = totalModules + frameExtra * 0.55;
    const fontSize = Math.max(1.6, totalModules * 0.062);
    parts.push(
      `<text x="${viewW / 2}" y="${textY}" text-anchor="middle" dominant-baseline="middle" font-family="Inter, system-ui, -apple-system, sans-serif" font-weight="800" letter-spacing="0.08em" font-size="${fontSize.toFixed(2)}" fill="${fillRef}">${escapeXml(style.frameText.trim().slice(0, 36))}</text>`,
    );
  }

  parts.push('</svg>');
  return parts.join('');
}

/**
 * Renders the styled QR SVG onto a crisp HTMLCanvasElement at the requested pixel width.
 */
export async function renderQrToCanvas(
  canvas: HTMLCanvasElement,
  payload: string,
  style: QrStyleOptions,
  targetWidthPx = style.exportSize,
): Promise<void> {
  const svg = renderQrSvg(payload, { ...style, exportSize: targetWidthPx });
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to rasterize QR SVG.'));
      el.src = url;
    });

    canvas.width = img.naturalWidth || targetWidthPx;
    canvas.height = img.naturalHeight || targetWidthPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(url);
  }
}
