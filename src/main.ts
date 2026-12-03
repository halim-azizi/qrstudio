import './styles.css';
import {
  DEFAULT_QR_FORM_DATA,
  ParsedScanResult,
  QrFormData,
  QrPayloadType,
  buildQrPayload,
} from './qr-payloads';
import {
  DEFAULT_QR_STYLE,
  QrErrorCorrection,
  QrEyeStyle,
  QrModuleStyle,
  QrStyleOptions,
  assessQrContrast,
  renderQrSvg,
  renderQrToCanvas,
} from './qr-renderer';
import { decodeQrFromFile, decodeQrFromImageData } from './qr-scanner';
import {
  SavedQrPreset,
  clearAllPresetsFromStorage,
  deletePresetFromStorage,
  loadSavedPresets,
  loadThemePreference,
  savePresetToStorage,
  saveThemePreference,
} from './storage';

type ActiveTab = 'create' | 'scan' | 'saved';

interface AppState {
  tab: ActiveTab;
  theme: 'dark' | 'light';
  form: QrFormData;
  style: QrStyleOptions;
  saved: SavedQrPreset[];
  scanResult: ParsedScanResult | null;
  scanError: string | null;
  cameraActive: boolean;
  toast: string | null;
}

const COLOR_PRESETS: { name: string; fg: string; fgEnd: string; grad: boolean; bg: string }[] = [
  { name: 'Classic Ink', fg: '#0f172a', fgEnd: '#0f172a', grad: false, bg: '#ffffff' },
  { name: 'Ocean Blue', fg: '#0284c7', fgEnd: '#4f46e5', grad: true, bg: '#ffffff' },
  { name: 'Emerald', fg: '#047857', fgEnd: '#0d9488', grad: true, bg: '#ffffff' },
  { name: 'Crimson', fg: '#be123c', fgEnd: '#7c3aed', grad: true, bg: '#ffffff' },
  { name: 'Warm Slate', fg: '#1e293b', fgEnd: '#334155', grad: false, bg: '#f8fafc' },
];

const TYPE_ITEMS: { id: QrPayloadType; label: string }[] = [
  { id: 'url', label: 'Website URL' },
  { id: 'wifi', label: 'Wi-Fi' },
  { id: 'vcard', label: 'vCard' },
  { id: 'text', label: 'Text' },
  { id: 'email', label: 'Email' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'sms', label: 'SMS' },
  { id: 'phone', label: 'Phone' },
  { id: 'geo', label: 'Location' },
];

const state: AppState = {
  tab: 'create',
  theme: loadThemePreference(),
  form: { ...DEFAULT_QR_FORM_DATA },
  style: { ...DEFAULT_QR_STYLE },
  saved: loadSavedPresets(),
  scanResult: null,
  scanError: null,
  cameraActive: false,
  toast: null,
};

let toastTimer: number | null = null;
let cameraStream: MediaStream | null = null;
let cameraTimer: number | null = null;

function applyTheme(): void {
  document.documentElement.setAttribute('data-theme', state.theme);
}

function showToast(msg: string): void {
  state.toast = msg;
  renderToastOnly();
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    state.toast = null;
    renderToastOnly();
  }, 2600);
}

function renderToastOnly(): void {
  const existing = document.getElementById('qs-toast-el');
  if (!state.toast) {
    existing?.remove();
    return;
  }
  if (existing) {
    existing.textContent = state.toast;
    return;
  }
  const el = document.createElement('div');
  el.id = 'qs-toast-el';
  el.className = 'qs-toast';
  el.setAttribute('role', 'status');
  el.textContent = state.toast;
  document.body.appendChild(el);
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stopCamera(): void {
  if (cameraTimer !== null) {
    window.clearInterval(cameraTimer);
    cameraTimer = null;
  }
  if (cameraStream) {
    cameraStream.getTracks().forEach((t) => t.stop());
    cameraStream = null;
  }
  state.cameraActive = false;
}

function renderPayloadForm(): string {
  const f = state.form;
  switch (f.type) {
    case 'url':
      return `
        <div class="qs-form-grid">
          <div class="qs-field qs-field--full">
            <label for="f-url">Destination URL (Permanent — Never Expires)</label>
            <input id="f-url" data-field="url" type="url" class="qs-input" placeholder="https://example.com" value="${escHtml(f.url)}" />
          </div>
        </div>`;
    case 'wifi':
      return `
        <div class="qs-form-grid">
          <div class="qs-field">
            <label for="f-wifi-ssid">Network Name (SSID)</label>
            <input id="f-wifi-ssid" data-field="wifiSsid" type="text" class="qs-input" placeholder="Home_WiFi_5G" value="${escHtml(f.wifiSsid)}" />
          </div>
          <div class="qs-field">
            <label for="f-wifi-enc">Security</label>
            <select id="f-wifi-enc" data-field="wifiEncryption" class="qs-select">
              <option value="WPA" ${f.wifiEncryption === 'WPA' ? 'selected' : ''}>WPA / WPA2 / WPA3</option>
              <option value="WEP" ${f.wifiEncryption === 'WEP' ? 'selected' : ''}>WEP</option>
              <option value="nopass" ${f.wifiEncryption === 'nopass' ? 'selected' : ''}>No Password (Open)</option>
            </select>
          </div>
          <div class="qs-field qs-field--full">
            <label for="f-wifi-pass">Password</label>
            <input id="f-wifi-pass" data-field="wifiPassword" type="text" class="qs-input" placeholder="Enter Wi-Fi password" value="${escHtml(f.wifiPassword)}" ${f.wifiEncryption === 'nopass' ? 'disabled' : ''} />
          </div>
          <div class="qs-field qs-field--full">
            <label class="qs-check-row">
              <input type="checkbox" data-checkbox="wifiHidden" ${f.wifiHidden ? 'checked' : ''} />
              Hidden network (SSID not broadcast)
            </label>
          </div>
        </div>`;
    case 'vcard':
      return `
        <div class="qs-form-grid">
          <div class="qs-field">
            <label for="f-vc-fn">First Name</label>
            <input id="f-vc-fn" data-field="vcardFirstName" type="text" class="qs-input" placeholder="Halim" value="${escHtml(f.vcardFirstName)}" />
          </div>
          <div class="qs-field">
            <label for="f-vc-ln">Last Name</label>
            <input id="f-vc-ln" data-field="vcardLastName" type="text" class="qs-input" placeholder="Azizi" value="${escHtml(f.vcardLastName)}" />
          </div>
          <div class="qs-field">
            <label for="f-vc-org">Company / Organization</label>
            <input id="f-vc-org" data-field="vcardOrg" type="text" class="qs-input" placeholder="Company Inc." value="${escHtml(f.vcardOrg)}" />
          </div>
          <div class="qs-field">
            <label for="f-vc-title">Job Title</label>
            <input id="f-vc-title" data-field="vcardTitle" type="text" class="qs-input" placeholder="Senior Software Engineer" value="${escHtml(f.vcardTitle)}" />
          </div>
          <div class="qs-field">
            <label for="f-vc-phone">Phone</label>
            <input id="f-vc-phone" data-field="vcardPhone" type="tel" class="qs-input" placeholder="+389 72 000 000" value="${escHtml(f.vcardPhone)}" />
          </div>
          <div class="qs-field">
            <label for="f-vc-email">Email</label>
            <input id="f-vc-email" data-field="vcardEmail" type="email" class="qs-input" placeholder="name@domain.com" value="${escHtml(f.vcardEmail)}" />
          </div>
          <div class="qs-field qs-field--full">
            <label for="f-vc-url">Website</label>
            <input id="f-vc-url" data-field="vcardUrl" type="url" class="qs-input" placeholder="https://halim-azizi.github.io" value="${escHtml(f.vcardUrl)}" />
          </div>
          <div class="qs-field qs-field--full">
            <label for="f-vc-addr">Address</label>
            <input id="f-vc-addr" data-field="vcardAddress" type="text" class="qs-input" placeholder="City, Country" value="${escHtml(f.vcardAddress)}" />
          </div>
        </div>`;
    case 'text':
      return `
        <div class="qs-form-grid">
          <div class="qs-field qs-field--full">
            <label for="f-text">Plain Text</label>
            <textarea id="f-text" data-field="text" class="qs-textarea" placeholder="Type any text, code, or note...">${escHtml(f.text)}</textarea>
          </div>
        </div>`;
    case 'email':
      return `
        <div class="qs-form-grid">
          <div class="qs-field qs-field--full">
            <label for="f-email-to">Recipient Email</label>
            <input id="f-email-to" data-field="emailTo" type="email" class="qs-input" placeholder="hello@example.com" value="${escHtml(f.emailTo)}" />
          </div>
          <div class="qs-field qs-field--full">
            <label for="f-email-sub">Subject (optional)</label>
            <input id="f-email-sub" data-field="emailSubject" type="text" class="qs-input" placeholder="Project inquiry" value="${escHtml(f.emailSubject)}" />
          </div>
          <div class="qs-field qs-field--full">
            <label for="f-email-body">Message (optional)</label>
            <textarea id="f-email-body" data-field="emailBody" class="qs-textarea" placeholder="Write your message...">${escHtml(f.emailBody)}</textarea>
          </div>
        </div>`;
    case 'whatsapp':
      return `
        <div class="qs-form-grid">
          <div class="qs-field qs-field--full">
            <label for="f-wa-phone">Phone Number (with country code, no spaces needed)</label>
            <input id="f-wa-phone" data-field="whatsappPhone" type="tel" class="qs-input" placeholder="+38972652113" value="${escHtml(f.whatsappPhone)}" />
          </div>
          <div class="qs-field qs-field--full">
            <label for="f-wa-msg">Pre-filled Message (optional)</label>
            <textarea id="f-wa-msg" data-field="whatsappMessage" class="qs-textarea" placeholder="Hi! I scanned your QR code...">${escHtml(f.whatsappMessage)}</textarea>
          </div>
        </div>`;
    case 'sms':
      return `
        <div class="qs-form-grid">
          <div class="qs-field qs-field--full">
            <label for="f-sms-phone">Phone Number</label>
            <input id="f-sms-phone" data-field="smsPhone" type="tel" class="qs-input" placeholder="+1 555 0100" value="${escHtml(f.smsPhone)}" />
          </div>
          <div class="qs-field qs-field--full">
            <label for="f-sms-msg">SMS Body</label>
            <textarea id="f-sms-msg" data-field="smsMessage" class="qs-textarea" placeholder="Text message content...">${escHtml(f.smsMessage)}</textarea>
          </div>
        </div>`;
    case 'phone':
      return `
        <div class="qs-form-grid">
          <div class="qs-field qs-field--full">
            <label for="f-phone">Phone Number</label>
            <input id="f-phone" data-field="phoneNumber" type="tel" class="qs-input" placeholder="+389 72 652 113" value="${escHtml(f.phoneNumber)}" />
          </div>
        </div>`;
    case 'geo':
      return `
        <div class="qs-form-grid">
          <div class="qs-field">
            <label for="f-lat">Latitude</label>
            <input id="f-lat" data-field="geoLat" type="text" class="qs-input" placeholder="42.0097" value="${escHtml(f.geoLat)}" />
          </div>
          <div class="qs-field">
            <label for="f-lng">Longitude</label>
            <input id="f-lng" data-field="geoLng" type="text" class="qs-input" placeholder="20.9716" value="${escHtml(f.geoLng)}" />
          </div>
        </div>`;
  }
}

function updateLivePreviewOnly(): void {
  const stage = document.getElementById('qs-preview-stage');
  const contrastEl = document.getElementById('qs-contrast-bar');
  const metaEl = document.getElementById('qs-meta-row');
  if (!stage || !contrastEl || !metaEl) return;

  const built = buildQrPayload(state.form);
  const contrast = assessQrContrast(state.style);

  contrastEl.className = `qs-contrast-bar ${contrast.status}`;
  contrastEl.textContent = contrast.message;

  const byteLen = new TextEncoder().encode(built.payload).length;
  const effEc = state.style.logoDataUrl ? 'H (30% · logo)' : state.style.errorCorrection;
  metaEl.innerHTML = `<span>${byteLen} bytes · ECC ${effEc}</span><span>Direct static QR · Never expires</span>`;

  const exportBtns = document.querySelectorAll<HTMLButtonElement>('[data-export-action]');
  exportBtns.forEach((b) => {
    b.disabled = !built.payload;
  });

  if (!built.payload) {
    stage.innerHTML = `<div class="qs-preview-empty">${escHtml(built.error ?? 'Enter content on the left to generate your permanent QR code.')}</div>`;
    return;
  }

  try {
    stage.innerHTML = renderQrSvg(built.payload, state.style);
  } catch (err) {
    stage.innerHTML = `<div class="qs-preview-empty">Unable to encode payload: ${escHtml(err instanceof Error ? err.message : 'Content too long')}</div>`;
  }
}

function renderCreateView(): string {
  const s = state.style;
  return `
    <div class="qs-studio-grid">
      <div>
        <section class="qs-card" aria-label="QR Code Content">
          <h2 class="qs-section-title">1. Choose Content Type</h2>
          <div class="qs-type-grid" role="tablist">
            ${TYPE_ITEMS.map(
              (item) => `
              <button type="button" class="qs-type-pill ${state.form.type === item.id ? 'active' : ''}" data-type-select="${item.id}" role="tab" aria-selected="${state.form.type === item.id}">
                ${item.label}
              </button>`,
            ).join('')}
          </div>
          <div id="qs-payload-form">${renderPayloadForm()}</div>
        </section>

        <section class="qs-card" aria-label="Design and Branding">
          <h2 class="qs-section-title">
            <span>2. Customize Design &amp; Branding</span>
            <button type="button" class="qs-btn qs-btn--sm" id="qs-reset-style-btn">Reset Style</button>
          </h2>

          <div class="qs-form-grid">
            <div class="qs-field qs-field--full">
              <label>Quick Color Presets</label>
              <div class="qs-preset-swatches">
                ${COLOR_PRESETS.map(
                  (p, idx) => `
                  <button type="button" class="qs-swatch" data-color-preset="${idx}" title="${escHtml(p.name)}" aria-label="${escHtml(p.name)}" style="background: ${p.grad ? `linear-gradient(135deg, ${p.fg}, ${p.fgEnd})` : p.fg}"></button>`,
                ).join('')}
              </div>
            </div>

            <div class="qs-field">
              <label>Module Pattern</label>
              <div class="qs-chip-row">
                ${(['square', 'rounded', 'dots', 'diamond'] as QrModuleStyle[])
                  .map(
                    (m) =>
                      `<button type="button" class="qs-style-chip ${s.moduleStyle === m ? 'active' : ''}" data-module-style="${m}">${m[0].toUpperCase() + m.slice(1)}</button>`,
                  )
                  .join('')}
              </div>
            </div>

            <div class="qs-field">
              <label>Corner Eyes</label>
              <div class="qs-chip-row">
                ${(['square', 'rounded', 'circle'] as QrEyeStyle[])
                  .map(
                    (e) =>
                      `<button type="button" class="qs-style-chip ${s.eyeStyle === e ? 'active' : ''}" data-eye-style="${e}">${e[0].toUpperCase() + e.slice(1)}</button>`,
                  )
                  .join('')}
              </div>
            </div>

            <div class="qs-field">
              <label>Foreground Color</label>
              <div class="qs-inline-row">
                <input type="color" class="qs-color-input" data-style-color="fgColor" aria-label="Foreground color" value="${escHtml(s.fgColor)}" />
                <label class="qs-check-row">
                  <input type="checkbox" data-style-check="fgGradientEnabled" ${s.fgGradientEnabled ? 'checked' : ''} />
                  Gradient
                </label>
                ${
                  s.fgGradientEnabled
                    ? `<input type="color" class="qs-color-input" data-style-color="fgColorEnd" aria-label="Gradient end color" value="${escHtml(s.fgColorEnd)}" />`
                    : ''
                }
              </div>
            </div>

            <div class="qs-field">
              <label>Background Color</label>
              <div class="qs-inline-row">
                <input type="color" class="qs-color-input" data-style-color="bgColor" aria-label="Background color" value="${escHtml(s.bgColor)}" ${s.bgTransparent ? 'disabled' : ''} />
                <label class="qs-check-row">
                  <input type="checkbox" data-style-check="bgTransparent" ${s.bgTransparent ? 'checked' : ''} />
                  Transparent
                </label>
              </div>
            </div>

            <div class="qs-field qs-field--full">
              <label for="s-frame">Bottom Frame Label (optional)</label>
              <input id="s-frame" type="text" class="qs-input" data-style-text="frameText" maxlength="36" placeholder="e.g. SCAN ME · JOIN WI-FI" value="${escHtml(s.frameText)}" />
            </div>

            <div class="qs-field qs-field--full">
              <label>Center Logo Overlay (local PNG, JPG, or SVG)</label>
              <div class="qs-inline-row">
                <button type="button" class="qs-btn qs-btn--sm" id="qs-upload-logo-btn">Upload Logo</button>
                <input type="file" id="qs-logo-input" class="sr-only" accept="image/png,image/jpeg,image/webp,image/svg+xml" />
                ${
                  s.logoDataUrl
                    ? `<button type="button" class="qs-btn qs-btn--sm qs-btn--danger" id="qs-remove-logo-btn">Remove Logo</button>
                       <label style="display:flex;align-items:center;gap:8px;font-size:12px;">
                         Size ${Math.round(s.logoScale * 100)}%
                         <input type="range" min="14" max="28" value="${Math.round(s.logoScale * 100)}" id="qs-logo-scale" />
                       </label>`
                    : `<span style="font-size:12px;color:var(--text-muted)">Auto-switches to High (30%) error correction</span>`
                }
              </div>
            </div>

            <div class="qs-field">
              <label for="s-ec">Error Correction</label>
              <select id="s-ec" class="qs-select" data-style-select="errorCorrection" ${s.logoDataUrl ? 'disabled' : ''}>
                <option value="L" ${s.errorCorrection === 'L' ? 'selected' : ''}>L — 7% (Compact)</option>
                <option value="M" ${s.errorCorrection === 'M' ? 'selected' : ''}>M — 15% (Standard)</option>
                <option value="Q" ${s.errorCorrection === 'Q' ? 'selected' : ''}>Q — 25% (Resilient)</option>
                <option value="H" ${s.errorCorrection === 'H' || s.logoDataUrl ? 'selected' : ''}>H — 30% (Best for Logos)</option>
              </select>
            </div>

            <div class="qs-field">
              <label for="s-size">PNG Export Resolution</label>
              <select id="s-size" class="qs-select" data-style-number="exportSize">
                <option value="512" ${s.exportSize === 512 ? 'selected' : ''}>512 × 512 px (Web)</option>
                <option value="1024" ${s.exportSize === 1024 ? 'selected' : ''}>1024 × 1024 px (HD)</option>
                <option value="2048" ${s.exportSize === 2048 ? 'selected' : ''}>2048 × 2048 px (Print)</option>
              </select>
            </div>

            <div class="qs-field qs-field--full">
              <label for="s-margin">Quiet Zone Margin (${s.margin} modules)</label>
              <input id="s-margin" type="range" min="1" max="8" value="${s.margin}" data-style-range="margin" />
            </div>
          </div>
        </section>
      </div>

      <aside class="qs-preview-sticky">
        <div class="qs-card">
          <h2 class="qs-section-title">Live Permanent QR Preview</h2>
          <div class="qs-preview-stage" id="qs-preview-stage" data-testid="qr-preview-stage"></div>
          <div class="qs-contrast-bar" id="qs-contrast-bar"></div>
          <div class="qs-meta-row" id="qs-meta-row"></div>

          <div class="qs-export-grid">
            <button type="button" class="qs-btn qs-btn--primary" data-export-action="png" data-testid="export-png-btn">
              Download PNG
            </button>
            <button type="button" class="qs-btn" data-export-action="svg" data-testid="export-svg-btn">
              Download SVG
            </button>
            <button type="button" class="qs-btn" data-export-action="copy" data-testid="copy-png-btn">
              Copy PNG
            </button>
            <button type="button" class="qs-btn" data-export-action="save" data-testid="save-preset-btn">
              Save to Library
            </button>
          </div>
        </div>
      </aside>
    </div>`;
}

function renderScanView(): string {
  const res = state.scanResult;
  return `
    <div class="qs-card">
      <h2 class="qs-section-title">Local QR Code Scanner (Zero Uploads)</h2>
      <div class="qs-scanner-grid">
        <div>
          <div class="qs-dropzone" id="qs-scan-dropzone" tabindex="0" role="button" aria-label="Upload or drop QR image to decode">
            <div style="font-size:15px;font-weight:700;margin-bottom:6px;">Drop QR Image or Click to Browse</div>
            <div style="font-size:13px;color:var(--text-muted);">Supports PNG, JPG, WebP, SVG — or press <strong>Ctrl+V</strong> to paste a screenshot</div>
            <input type="file" id="qs-scan-file-input" class="sr-only" accept="image/*" />
          </div>
        </div>

        <div>
          <div class="qs-camera-box">
            <video id="qs-camera-video" playsinline muted ${state.cameraActive ? '' : 'style="display:none"'}></video>
            ${
              state.cameraActive
                ? ''
                : `<div style="text-align:center;padding:20px;">
                     <div style="font-size:14px;font-weight:600;margin-bottom:10px;color:#e2e8f0;">Scan with Webcam</div>
                     <button type="button" class="qs-btn qs-btn--primary" id="qs-start-camera-btn">Start Camera</button>
                   </div>`
            }
          </div>
          ${
            state.cameraActive
              ? `<div style="margin-top:10px;text-align:right;">
                   <button type="button" class="qs-btn qs-btn--sm qs-btn--danger" id="qs-stop-camera-btn">Stop Camera</button>
                 </div>`
              : ''
          }
        </div>
      </div>

      ${
        state.scanError
          ? `<div class="qs-contrast-bar warning" style="margin-top:16px;" role="alert">${escHtml(state.scanError)}</div>`
          : ''
      }

      ${
        res
          ? `
        <div class="qs-scan-result" data-testid="scan-result-card">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <strong>Decoded ${res.kind.toUpperCase()} Payload</strong>
            <div class="qs-inline-row">
              <button type="button" class="qs-btn qs-btn--sm qs-btn--primary" id="qs-copy-scan-btn">Copy Payload</button>
              ${
                res.safeHref
                  ? `<a href="${escHtml(res.safeHref)}" target="_blank" rel="noopener noreferrer" class="qs-btn qs-btn--sm">Open Link ↗</a>`
                  : ''
              }
              ${
                res.kind === 'vcard'
                  ? `<button type="button" class="qs-btn qs-btn--sm" id="qs-download-vcf-btn">Download .vcf</button>`
                  : ''
              }
            </div>
          </div>
          ${
            res.wifi
              ? `<div style="margin-top:10px;font-size:13.5px;color:var(--text-secondary);">
                   <strong>SSID:</strong> ${escHtml(res.wifi.ssid)} &nbsp;·&nbsp;
                   <strong>Security:</strong> ${escHtml(res.wifi.encryption)} &nbsp;·&nbsp;
                   <strong>Password:</strong> <code>${escHtml(res.wifi.password || '(none)')}</code>
                 </div>`
              : ''
          }
          <pre class="qs-scan-raw" data-testid="scan-result-raw">${escHtml(res.raw)}</pre>
        </div>`
          : ''
      }
    </div>`;
}

function renderSavedView(): string {
  if (state.saved.length === 0) {
    return `
      <div class="qs-card" style="text-align:center;padding:48px 20px;">
        <h2 style="margin:0 0 8px;">No Saved QR Codes Yet</h2>
        <p style="color:var(--text-muted);margin:0 0 16px;">Click <strong>Save to Library</strong> in the Create tab to keep reusable presets (like Home Wi-Fi or your vCard) locally in your browser.</p>
        <button type="button" class="qs-btn qs-btn--primary" data-switch-tab="create">Create Your First QR</button>
      </div>`;
  }

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
      <h2 style="margin:0;font-size:18px;">Saved Local QR Library (${state.saved.length})</h2>
      <button type="button" class="qs-btn qs-btn--sm qs-btn--danger" id="qs-clear-saved-btn">Clear All Saved</button>
    </div>
    <div class="qs-saved-grid">
      ${state.saved
        .map((item) => {
          let svgHtml = '';
          try {
            svgHtml = renderQrSvg(item.payload, { ...item.style, exportSize: 220 });
          } catch {
            svgHtml = '';
          }
          return `
            <article class="qs-card qs-saved-card" data-saved-id="${escHtml(item.id)}">
              <div class="qs-saved-thumb">${svgHtml}</div>
              <div>
                <div style="font-weight:700;font-size:14.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escHtml(item.label)}</div>
                <div style="font-size:12px;color:var(--text-muted);">${item.form.type.toUpperCase()} · ${new Date(item.createdAt).toLocaleDateString()}</div>
              </div>
              <div class="qs-inline-row">
                <button type="button" class="qs-btn qs-btn--sm qs-btn--primary" style="flex:1" data-restore-saved="${escHtml(item.id)}">Open &amp; Edit</button>
                <button type="button" class="qs-btn qs-btn--sm qs-btn--danger" data-delete-saved="${escHtml(item.id)}">Delete</button>
              </div>
            </article>`;
        })
        .join('')}
    </div>`;
}

function renderApp(): void {
  const root = document.getElementById('app');
  if (!root) return;

  root.innerHTML = `
    <header class="qs-header">
      <div class="qs-header-inner">
        <a href="#top" class="qs-brand">
          <div class="qs-logo" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <rect x="3" y="3" width="7" height="7" rx="1.2"/>
              <rect x="14" y="3" width="7" height="7" rx="1.2"/>
              <rect x="3" y="14" width="7" height="7" rx="1.2"/>
              <path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14h1"/>
            </svg>
          </div>
          <div>
            <span class="qs-brand-title">QRStudio</span>
            <span class="qs-brand-sub">Permanent QR Generator &amp; Scanner</span>
          </div>
        </a>

        <nav class="qs-tabs" aria-label="QRStudio workspaces">
          <button type="button" class="qs-tab ${state.tab === 'create' ? 'active' : ''}" data-switch-tab="create" data-testid="tab-create">
            Create QR
          </button>
          <button type="button" class="qs-tab ${state.tab === 'scan' ? 'active' : ''}" data-switch-tab="scan" data-testid="tab-scan">
            Scan QR
          </button>
          <button type="button" class="qs-tab ${state.tab === 'saved' ? 'active' : ''}" data-switch-tab="saved" data-testid="tab-saved">
            Saved <span class="qs-tab-count">${state.saved.length}</span>
          </button>
        </nav>

        <div class="qs-header-actions">
          <button type="button" class="qs-btn qs-btn--icon" id="qs-theme-toggle" aria-label="Toggle dark and light theme" title="Toggle theme">
            ${state.theme === 'dark' ? '☀' : '☾'}
          </button>
          <a href="https://halim-azizi.github.io/#my-apps" class="qs-btn qs-btn--sm">← Portfolio</a>
        </div>
      </div>
    </header>

    <main class="qs-main">
      <div class="qs-privacy-strip">
        <div><strong>100% Local &amp; Permanent:</strong> Static QR codes never expire, never use redirect links, and never send your data to any server.</div>
        <div>Free &amp; Open Source · MIT</div>
      </div>

      ${state.tab === 'create' ? renderCreateView() : state.tab === 'scan' ? renderScanView() : renderSavedView()}
    </main>
  `;

  bindEvents();
  if (state.tab === 'create') {
    updateLivePreviewOnly();
  }
  renderToastOnly();
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function safeFileSlug(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'qrcode'
  );
}

async function handleExport(action: string): Promise<void> {
  const built = buildQrPayload(state.form);
  if (!built.payload) {
    showToast(built.error ?? 'Enter content first.');
    return;
  }

  const slug = safeFileSlug(built.label);

  if (action === 'svg') {
    const svg = renderQrSvg(built.payload, state.style);
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `qrstudio-${slug}.svg`);
    showToast('Downloaded crisp vector SVG.');
    return;
  }

  if (action === 'png' || action === 'copy') {
    const canvas = document.createElement('canvas');
    await renderQrToCanvas(canvas, built.payload, state.style, state.style.exportSize);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) {
      showToast('Could not generate PNG.');
      return;
    }
    if (action === 'png') {
      downloadBlob(blob, `qrstudio-${slug}-${state.style.exportSize}px.png`);
      showToast(`Downloaded ${state.style.exportSize}px PNG.`);
      return;
    }
    try {
      if (navigator.clipboard && 'write' in navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        showToast('Copied QR PNG to clipboard!');
      } else {
        showToast('Clipboard image copy not supported in this browser — use Download PNG.');
      }
    } catch {
      showToast('Clipboard permission denied — use Download PNG.');
    }
    return;
  }

  if (action === 'save') {
    const preset: SavedQrPreset = {
      id: `qr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: built.label || state.form.type.toUpperCase(),
      payload: built.payload,
      createdAt: Date.now(),
      form: { ...state.form },
      style: { ...state.style },
    };
    state.saved = savePresetToStorage(preset);
    renderApp();
    showToast(`Saved "${preset.label}" to local library.`);
  }
}

async function handleScanFile(file: Blob): Promise<void> {
  state.scanError = null;
  try {
    const decoded = await decodeQrFromFile(file);
    if (!decoded) {
      state.scanResult = null;
      state.scanError = 'No QR code detected in that image. Try a clearer or closer image.';
    } else {
      state.scanResult = decoded;
      showToast(`Decoded ${decoded.kind.toUpperCase()} QR code!`);
    }
  } catch (err) {
    state.scanResult = null;
    state.scanError = err instanceof Error ? err.message : 'Unable to read image.';
  }
  renderApp();
}

async function startCameraScan(): Promise<void> {
  state.scanError = null;
  if (!navigator.mediaDevices?.getUserMedia) {
    state.scanError = 'Camera access is not available in this browser context.';
    renderApp();
    return;
  }
  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    });
    state.cameraActive = true;
    renderApp();

    const video = document.getElementById('qs-camera-video') as HTMLVideoElement | null;
    if (!video) return;
    video.srcObject = cameraStream;
    await video.play();

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    cameraTimer = window.setInterval(() => {
      if (!video.videoWidth || !video.videoHeight || !ctx) return;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const decoded = decodeQrFromImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
      if (decoded) {
        stopCamera();
        state.scanResult = decoded;
        renderApp();
        showToast(`Scanned ${decoded.kind.toUpperCase()} QR code!`);
      }
    }, 150);
  } catch (err) {
    stopCamera();
    state.scanError =
      err instanceof Error ? `Camera error: ${err.message}` : 'Camera permission was denied.';
    renderApp();
  }
}

function bindEvents(): void {
  document.getElementById('qs-theme-toggle')?.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    saveThemePreference(state.theme);
    applyTheme();
    renderApp();
  });

  document.querySelectorAll<HTMLElement>('[data-switch-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-switch-tab') as ActiveTab;
      if (state.tab === 'scan' && next !== 'scan') stopCamera();
      state.tab = next;
      renderApp();
    });
  });

  // Content type selector
  document.querySelectorAll<HTMLElement>('[data-type-select]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.form.type = btn.getAttribute('data-type-select') as QrPayloadType;
      renderApp();
    });
  });

  // Live payload inputs (no full re-render on keystroke -> preserves cursor focus!)
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('[data-field]').forEach((el) => {
    const field = el.getAttribute('data-field') as keyof QrFormData;
    const handler = () => {
      (state.form as unknown as Record<string, unknown>)[field] = el.value;
      if (field === 'wifiEncryption') {
        renderApp();
      } else {
        updateLivePreviewOnly();
      }
    };
    el.addEventListener('input', handler);
    el.addEventListener('change', handler);
  });

  document.querySelectorAll<HTMLInputElement>('[data-checkbox]').forEach((el) => {
    const field = el.getAttribute('data-checkbox') as keyof QrFormData;
    el.addEventListener('change', () => {
      (state.form as unknown as Record<string, unknown>)[field] = el.checked;
      updateLivePreviewOnly();
    });
  });

  // Style buttons & controls
  document.getElementById('qs-reset-style-btn')?.addEventListener('click', () => {
    state.style = { ...DEFAULT_QR_STYLE };
    renderApp();
    showToast('Reset design to defaults.');
  });

  document.querySelectorAll<HTMLElement>('[data-color-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-color-preset'));
      const p = COLOR_PRESETS[idx];
      if (!p) return;
      state.style.fgColor = p.fg;
      state.style.fgColorEnd = p.fgEnd;
      state.style.fgGradientEnabled = p.grad;
      state.style.bgColor = p.bg;
      state.style.bgTransparent = false;
      renderApp();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-module-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.style.moduleStyle = btn.getAttribute('data-module-style') as QrModuleStyle;
      renderApp();
    });
  });

  document.querySelectorAll<HTMLElement>('[data-eye-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.style.eyeStyle = btn.getAttribute('data-eye-style') as QrEyeStyle;
      renderApp();
    });
  });

  document.querySelectorAll<HTMLInputElement>('[data-style-color]').forEach((el) => {
    const key = el.getAttribute('data-style-color') as 'fgColor' | 'fgColorEnd' | 'bgColor';
    el.addEventListener('input', () => {
      state.style[key] = el.value;
      updateLivePreviewOnly();
    });
  });

  document.querySelectorAll<HTMLInputElement>('[data-style-check]').forEach((el) => {
    const key = el.getAttribute('data-style-check') as 'fgGradientEnabled' | 'bgTransparent';
    el.addEventListener('change', () => {
      state.style[key] = el.checked;
      renderApp();
    });
  });

  document.querySelectorAll<HTMLInputElement>('[data-style-text]').forEach((el) => {
    el.addEventListener('input', () => {
      state.style.frameText = el.value;
      updateLivePreviewOnly();
    });
  });

  document.querySelectorAll<HTMLSelectElement>('[data-style-select]').forEach((el) => {
    el.addEventListener('change', () => {
      state.style.errorCorrection = el.value as QrErrorCorrection;
      updateLivePreviewOnly();
    });
  });

  document.querySelectorAll<HTMLSelectElement>('[data-style-number]').forEach((el) => {
    el.addEventListener('change', () => {
      state.style.exportSize = Number(el.value) || 1024;
      updateLivePreviewOnly();
    });
  });

  document.querySelectorAll<HTMLInputElement>('[data-style-range]').forEach((el) => {
    el.addEventListener('input', () => {
      state.style.margin = Number(el.value) || 4;
      const lbl = document.querySelector('label[for="s-margin"]');
      if (lbl) lbl.textContent = `Quiet Zone Margin (${state.style.margin} modules)`;
      updateLivePreviewOnly();
    });
  });

  // Logo upload
  const logoInput = document.getElementById('qs-logo-input') as HTMLInputElement | null;
  document.getElementById('qs-upload-logo-btn')?.addEventListener('click', () => logoInput?.click());
  logoInput?.addEventListener('change', () => {
    const file = logoInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.style.logoDataUrl = String(reader.result || '');
      state.style.errorCorrection = 'H';
      renderApp();
      showToast('Logo applied with High (30%) error correction.');
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('qs-remove-logo-btn')?.addEventListener('click', () => {
    state.style.logoDataUrl = null;
    renderApp();
  });

  document.getElementById('qs-logo-scale')?.addEventListener('input', (e) => {
    const val = Number((e.target as HTMLInputElement).value);
    state.style.logoScale = Math.max(0.14, Math.min(0.28, val / 100));
    updateLivePreviewOnly();
  });

  // Export actions
  document.querySelectorAll<HTMLElement>('[data-export-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      void handleExport(btn.getAttribute('data-export-action') || '');
    });
  });

  // Scanner bindings
  const dropzone = document.getElementById('qs-scan-dropzone');
  const scanFileInput = document.getElementById('qs-scan-file-input') as HTMLInputElement | null;
  dropzone?.addEventListener('click', () => scanFileInput?.click());
  dropzone?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      scanFileInput?.click();
    }
  });
  dropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragging');
  });
  dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('dragging'));
  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragging');
    const file = e.dataTransfer?.files?.[0];
    if (file) void handleScanFile(file);
  });
  scanFileInput?.addEventListener('change', () => {
    const file = scanFileInput.files?.[0];
    if (file) void handleScanFile(file);
  });

  document.getElementById('qs-start-camera-btn')?.addEventListener('click', () => void startCameraScan());
  document.getElementById('qs-stop-camera-btn')?.addEventListener('click', () => {
    stopCamera();
    renderApp();
  });

  document.getElementById('qs-copy-scan-btn')?.addEventListener('click', () => {
    if (!state.scanResult) return;
    void navigator.clipboard?.writeText(state.scanResult.raw).then(() => showToast('Copied decoded text!'));
  });

  document.getElementById('qs-download-vcf-btn')?.addEventListener('click', () => {
    if (!state.scanResult) return;
    downloadBlob(
      new Blob([state.scanResult.raw], { type: 'text/vcard;charset=utf-8' }),
      `${safeFileSlug(state.scanResult.vcardName || 'contact')}.vcf`,
    );
  });

  // Saved library actions
  document.getElementById('qs-clear-saved-btn')?.addEventListener('click', () => {
    clearAllPresetsFromStorage();
    state.saved = [];
    renderApp();
    showToast('Cleared saved library.');
  });

  document.querySelectorAll<HTMLElement>('[data-restore-saved]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-restore-saved');
      const item = state.saved.find((s) => s.id === id);
      if (!item) return;
      state.form = { ...item.form };
      state.style = { ...item.style };
      state.tab = 'create';
      renderApp();
      showToast(`Loaded "${item.label}".`);
    });
  });

  document.querySelectorAll<HTMLElement>('[data-delete-saved]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-delete-saved') || '';
      state.saved = deletePresetFromStorage(id);
      renderApp();
      showToast('Deleted preset.');
    });
  });
}

// Allow pasting QR image screenshots anywhere while on Scan tab
window.addEventListener('paste', (e: ClipboardEvent) => {
  if (state.tab !== 'scan') return;
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of Array.from(items)) {
    if (item.type.startsWith('image/')) {
      const blob = item.getAsFile();
      if (blob) {
        e.preventDefault();
        void handleScanFile(blob);
        break;
      }
    }
  }
});

applyTheme();
renderApp();
