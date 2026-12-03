export type QrPayloadType =
  | 'url'
  | 'wifi'
  | 'vcard'
  | 'text'
  | 'email'
  | 'whatsapp'
  | 'sms'
  | 'phone'
  | 'geo';

export interface QrFormData {
  type: QrPayloadType;
  url: string;
  wifiSsid: string;
  wifiPassword: string;
  wifiEncryption: 'WPA' | 'WEP' | 'nopass';
  wifiHidden: boolean;
  vcardFirstName: string;
  vcardLastName: string;
  vcardOrg: string;
  vcardTitle: string;
  vcardPhone: string;
  vcardEmail: string;
  vcardUrl: string;
  vcardAddress: string;
  text: string;
  emailTo: string;
  emailSubject: string;
  emailBody: string;
  whatsappPhone: string;
  whatsappMessage: string;
  smsPhone: string;
  smsMessage: string;
  phoneNumber: string;
  geoLat: string;
  geoLng: string;
}

export const DEFAULT_QR_FORM_DATA: QrFormData = {
  type: 'url',
  url: 'https://halim-azizi.github.io/',
  wifiSsid: '',
  wifiPassword: '',
  wifiEncryption: 'WPA',
  wifiHidden: false,
  vcardFirstName: '',
  vcardLastName: '',
  vcardOrg: '',
  vcardTitle: '',
  vcardPhone: '',
  vcardEmail: '',
  vcardUrl: '',
  vcardAddress: '',
  text: '',
  emailTo: '',
  emailSubject: '',
  emailBody: '',
  whatsappPhone: '',
  whatsappMessage: '',
  smsPhone: '',
  smsMessage: '',
  phoneNumber: '',
  geoLat: '42.0097',
  geoLng: '20.9716',
};

function escapeWifiField(val: string): string {
  return val.replace(/([\\;,:"])/g, '\\$1');
}

function escapeVcardField(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

function cleanPhone(raw: string): string {
  return raw.replace(/[^\d+]/g, '');
}

export function buildQrPayload(data: QrFormData): { payload: string; label: string; error?: string } {
  switch (data.type) {
    case 'url': {
      const trimmed = data.url.trim();
      if (!trimmed) return { payload: '', label: 'Website URL', error: 'Enter a website URL.' };
      const normalized = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
      return { payload: normalized, label: trimmed.replace(/^https?:\/\//i, '').slice(0, 40) };
    }
    case 'wifi': {
      const ssid = data.wifiSsid.trim();
      if (!ssid) return { payload: '', label: 'Wi-Fi', error: 'Enter the Wi-Fi network name (SSID).' };
      const enc = data.wifiEncryption;
      const pw = enc === 'nopass' ? '' : escapeWifiField(data.wifiPassword);
      const hidden = data.wifiHidden ? 'H:true;' : '';
      return {
        payload: `WIFI:T:${enc};S:${escapeWifiField(ssid)};P:${pw};${hidden};`,
        label: `Wi-Fi: ${ssid}`,
      };
    }
    case 'vcard': {
      const fn = `${data.vcardFirstName.trim()} ${data.vcardLastName.trim()}`.trim();
      if (!fn && !data.vcardOrg.trim()) {
        return { payload: '', label: 'Contact vCard', error: 'Enter at least a name or organization.' };
      }
      const lines = [
        'BEGIN:VCARD',
        'VERSION:3.0',
        `N:${escapeVcardField(data.vcardLastName.trim())};${escapeVcardField(data.vcardFirstName.trim())};;;`,
        `FN:${escapeVcardField(fn || data.vcardOrg.trim())}`,
      ];
      if (data.vcardOrg.trim()) lines.push(`ORG:${escapeVcardField(data.vcardOrg.trim())}`);
      if (data.vcardTitle.trim()) lines.push(`TITLE:${escapeVcardField(data.vcardTitle.trim())}`);
      if (data.vcardPhone.trim()) lines.push(`TEL;TYPE=CELL:${cleanPhone(data.vcardPhone)}`);
      if (data.vcardEmail.trim()) lines.push(`EMAIL:${data.vcardEmail.trim()}`);
      if (data.vcardUrl.trim()) lines.push(`URL:${data.vcardUrl.trim()}`);
      if (data.vcardAddress.trim()) lines.push(`ADR:;;${escapeVcardField(data.vcardAddress.trim())};;;;`);
      lines.push('END:VCARD');
      return { payload: lines.join('\r\n'), label: fn || data.vcardOrg.trim() };
    }
    case 'text': {
      const txt = data.text.trim();
      if (!txt) return { payload: '', label: 'Plain Text', error: 'Enter text to encode.' };
      return { payload: txt, label: txt.slice(0, 36) };
    }
    case 'email': {
      const to = data.emailTo.trim();
      if (!to) return { payload: '', label: 'Email', error: 'Enter a recipient email address.' };
      const params = new URLSearchParams();
      if (data.emailSubject.trim()) params.set('subject', data.emailSubject.trim());
      if (data.emailBody.trim()) params.set('body', data.emailBody.trim());
      const qs = params.toString();
      return { payload: `mailto:${to}${qs ? `?${qs}` : ''}`, label: to };
    }
    case 'whatsapp': {
      const digits = data.whatsappPhone.replace(/\D/g, '');
      if (!digits) return { payload: '', label: 'WhatsApp', error: 'Enter a phone number with country code.' };
      const msg = data.whatsappMessage.trim();
      const qs = msg ? `?text=${encodeURIComponent(msg)}` : '';
      return { payload: `https://wa.me/${digits}${qs}`, label: `WhatsApp +${digits}` };
    }
    case 'sms': {
      const phone = cleanPhone(data.smsPhone);
      if (!phone) return { payload: '', label: 'SMS', error: 'Enter a phone number.' };
      return { payload: `SMSTO:${phone}:${data.smsMessage.trim()}`, label: `SMS ${phone}` };
    }
    case 'phone': {
      const phone = cleanPhone(data.phoneNumber);
      if (!phone) return { payload: '', label: 'Phone', error: 'Enter a phone number.' };
      return { payload: `tel:${phone}`, label: phone };
    }
    case 'geo': {
      const lat = Number(data.geoLat);
      const lng = Number(data.geoLng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return { payload: '', label: 'Location', error: 'Enter valid latitude (-90..90) and longitude (-180..180).' };
      }
      return { payload: `geo:${lat},${lng}`, label: `${lat.toFixed(4)}, ${lng.toFixed(4)}` };
    }
  }
}

export interface ParsedScanResult {
  raw: string;
  kind: 'url' | 'wifi' | 'vcard' | 'email' | 'phone' | 'geo' | 'text';
  safeHref?: string;
  wifi?: { ssid: string; password: string; encryption: string; hidden: boolean };
  vcardName?: string;
}

function unescapeWifi(val: string): string {
  return val.replace(/\\([\\;,:"])/g, '$1');
}

export function parseDecodedQrPayload(raw: string): ParsedScanResult {
  const trimmed = raw.trim();

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return { raw: trimmed, kind: 'url', safeHref: parsed.toString() };
      }
    } catch {
      // fall through
    }
  }

  if (/^WIFI:/i.test(trimmed)) {
    const getField = (key: string): string => {
      const re = new RegExp(`${key}:((?:\\\\.|[^;])*)`, 'i');
      const m = trimmed.match(re);
      return m ? unescapeWifi(m[1]) : '';
    };
    return {
      raw: trimmed,
      kind: 'wifi',
      wifi: {
        ssid: getField('S'),
        password: getField('P'),
        encryption: getField('T') || 'nopass',
        hidden: getField('H').toLowerCase() === 'true',
      },
    };
  }

  if (/^BEGIN:VCARD/i.test(trimmed)) {
    const fnMatch = trimmed.match(/^FN:(.*)$/im);
    return {
      raw: trimmed,
      kind: 'vcard',
      vcardName: fnMatch ? fnMatch[1].trim() : 'Contact',
    };
  }

  if (/^mailto:/i.test(trimmed)) {
    return { raw: trimmed, kind: 'email', safeHref: trimmed };
  }

  if (/^tel:/i.test(trimmed)) {
    return { raw: trimmed, kind: 'phone', safeHref: trimmed };
  }

  if (/^geo:/i.test(trimmed)) {
    return { raw: trimmed, kind: 'geo' };
  }

  return { raw: trimmed, kind: 'text' };
}
