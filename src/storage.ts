import { QrFormData } from './qr-payloads';
import { QrStyleOptions } from './qr-renderer';

export interface SavedQrPreset {
  id: string;
  label: string;
  payload: string;
  createdAt: number;
  form: QrFormData;
  style: QrStyleOptions;
}

const STORAGE_KEY = 'qrstudio.saved.v1';
const THEME_KEY = 'qrstudio.theme.v1';

export function loadSavedPresets(): SavedQrPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedQrPreset[]) : [];
  } catch {
    return [];
  }
}

export function savePresetToStorage(preset: SavedQrPreset): SavedQrPreset[] {
  const existing = loadSavedPresets();
  const next = [preset, ...existing.filter((p) => p.id !== preset.id)].slice(0, 40);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors gracefully
  }
  return next;
}

export function deletePresetFromStorage(id: string): SavedQrPreset[] {
  const next = loadSavedPresets().filter((p) => p.id !== id);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function clearAllPresetsFromStorage(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function loadThemePreference(): 'dark' | 'light' {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch {
    // ignore
  }
  return 'dark';
}

export function saveThemePreference(theme: 'dark' | 'light'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}
