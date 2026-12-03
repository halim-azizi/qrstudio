import { describe, expect, it } from 'vitest';
import {
  DEFAULT_QR_FORM_DATA,
  buildQrPayload,
  parseDecodedQrPayload,
} from './qr-payloads';
import { DEFAULT_QR_STYLE, assessQrContrast, renderQrSvg } from './qr-renderer';

describe('QRStudio payload builders & parsers', () => {
  it('normalizes URL payloads and rejects empty values', () => {
    const ok = buildQrPayload({ ...DEFAULT_QR_FORM_DATA, type: 'url', url: 'halim-azizi.github.io' });
    expect(ok.payload).toBe('https://halim-azizi.github.io');
    expect(ok.error).toBeUndefined();

    const empty = buildQrPayload({ ...DEFAULT_QR_FORM_DATA, type: 'url', url: '   ' });
    expect(empty.payload).toBe('');
    expect(empty.error).toBeTruthy();
  });

  it('escapes Wi-Fi SSID and password characters cleanly and round-trips through parser', () => {
    const built = buildQrPayload({
      ...DEFAULT_QR_FORM_DATA,
      type: 'wifi',
      wifiSsid: 'Office;Main:5G',
      wifiPassword: 'P@ss;word\\1',
      wifiEncryption: 'WPA',
      wifiHidden: true,
    });
    expect(built.payload).toBe('WIFI:T:WPA;S:Office\\;Main\\:5G;P:P@ss\\;word\\\\1;H:true;;');

    const parsed = parseDecodedQrPayload(built.payload);
    expect(parsed.kind).toBe('wifi');
    expect(parsed.wifi?.ssid).toBe('Office;Main:5G');
    expect(parsed.wifi?.password).toBe('P@ss;word\\1');
    expect(parsed.wifi?.hidden).toBe(true);
  });

  it('builds standard vCard 3.0 and parses contact name', () => {
    const built = buildQrPayload({
      ...DEFAULT_QR_FORM_DATA,
      type: 'vcard',
      vcardFirstName: 'Halim',
      vcardLastName: 'Azizi',
      vcardOrg: 'OpenEdit',
      vcardPhone: '+389 72 652 113',
      vcardEmail: 'halim@example.com',
    });
    expect(built.payload).toContain('BEGIN:VCARD');
    expect(built.payload).toContain('FN:Halim Azizi');
    expect(built.payload).toContain('TEL;TYPE=CELL:+38972652113');

    const parsed = parseDecodedQrPayload(built.payload);
    expect(parsed.kind).toBe('vcard');
    expect(parsed.vcardName).toBe('Halim Azizi');
  });

  it('builds WhatsApp and Email links and never marks javascript: URLs as safe links', () => {
    const wa = buildQrPayload({
      ...DEFAULT_QR_FORM_DATA,
      type: 'whatsapp',
      whatsappPhone: '+389 72 652 113',
      whatsappMessage: 'Hello!',
    });
    expect(wa.payload).toBe('https://wa.me/38972652113?text=Hello!');

    const unsafe = parseDecodedQrPayload('javascript:alert(1)');
    expect(unsafe.kind).toBe('text');
    expect(unsafe.safeHref).toBeUndefined();
  });
});

describe('QRStudio SVG renderer & contrast assessment', () => {
  it('renders standalone vector SVG with custom styles, gradient, logo knockout, and caption', () => {
    const svg = renderQrSvg('https://halim-azizi.github.io/qrstudio/', {
      ...DEFAULT_QR_STYLE,
      moduleStyle: 'dots',
      eyeStyle: 'circle',
      fgGradientEnabled: true,
      fgColor: '#0284c7',
      fgColorEnd: '#6366f1',
      logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      frameText: 'SCAN ME',
    });

    expect(svg).toContain('<svg ');
    expect(svg).toContain('<linearGradient id="qrFgGrad"');
    expect(svg).toContain('<circle ');
    expect(svg).toContain('<image href="data:image/png;base64,iVBORw0KGgo="');
    expect(svg).toContain('SCAN ME');
  });

  it('assesses contrast ratio accurately and flags low-contrast or inverted colors', () => {
    const good = assessQrContrast({ ...DEFAULT_QR_STYLE, fgColor: '#0f172a', bgColor: '#ffffff' });
    expect(good.status).toBe('excellent');
    expect(good.ratio).toBeGreaterThan(10);

    const low = assessQrContrast({ ...DEFAULT_QR_STYLE, fgColor: '#cbd5e1', bgColor: '#ffffff' });
    expect(low.status).toBe('warning');

    const inverted = assessQrContrast({ ...DEFAULT_QR_STYLE, fgColor: '#ffffff', bgColor: '#0f172a' });
    expect(inverted.status).toBe('warning');
  });
});
