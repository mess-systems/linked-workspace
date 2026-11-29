// SPDX-License-Identifier: AGPL-3.0-only
/** Collab display name + color stored in this browser (anonymous guests have no login). */

export const DISPLAY_NAME_STORAGE_KEY = 'linked-workspace.collab-display-name';
export const DISPLAY_COLOR_STORAGE_KEY = 'linked-workspace.collab-display-color';
export const DISPLAY_NAME_CHANGED_EVENT = 'linked-workspace:display-name-changed';
export const DISPLAY_COLOR_CHANGED_EVENT = 'linked-workspace:display-color-changed';
export const DISPLAY_NAME_EDIT_EVENT = 'linked-workspace:edit-display-name';

/** Collaborator colours — mess.systems brand primitives only (light values). */
export const USER_COLORS = [
  '#0B5CAD',
  '#E5482D',
  '#E3A548',
  '#2E7D5B',
  '#818B98',
  '#B5341A',
  '#59636E',
] as const;

const MAX_LEN = 32;

let memoryName: string | null = null;
let memoryColor: string | null = null;

export function sanitizeDisplayName(raw: string): string | null {
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, MAX_LEN);
}

export function sanitizeDisplayColor(raw: string): string | null {
  const v = raw.trim().toLowerCase();
  const short = /^#([0-9a-f]{3})$/.exec(v);
  if (short?.[1]) {
    const [r, g, b] = short[1];
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  return null;
}

export function generateGuestName(): string {
  return 'User-' + Math.random().toString(36).slice(2, 6).toUpperCase();
}

function storageGet(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function storageSet(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    /* private mode / tests */
  }
}

function readStoredName(): string | null {
  const fromLs = sanitizeDisplayName(storageGet(DISPLAY_NAME_STORAGE_KEY) ?? '');
  if (fromLs) return fromLs;
  return memoryName ? sanitizeDisplayName(memoryName) : null;
}

function writeStoredName(name: string): void {
  memoryName = name;
  storageSet(DISPLAY_NAME_STORAGE_KEY, name);
}

function readStoredColor(): string | null {
  const fromLs = sanitizeDisplayColor(storageGet(DISPLAY_COLOR_STORAGE_KEY) ?? '');
  if (fromLs) return fromLs;
  return memoryColor ? sanitizeDisplayColor(memoryColor) : null;
}

function writeStoredColor(color: string): void {
  memoryColor = color;
  storageSet(DISPLAY_COLOR_STORAGE_KEY, color);
}

function pickGuestColor(): string {
  return USER_COLORS[Math.floor(Math.random() * USER_COLORS.length)]!;
}

export function getDisplayName(): string {
  const existing = readStoredName();
  if (existing) return existing;
  const generated = generateGuestName();
  writeStoredName(generated);
  return generated;
}

export function getDisplayColor(): string {
  const existing = readStoredColor();
  if (existing) return existing;
  const generated = pickGuestColor();
  writeStoredColor(generated);
  return generated;
}

function emit(name: string, detail?: string): void {
  const target = globalThis as typeof globalThis & {
    dispatchEvent?: (event: Event) => boolean;
    CustomEvent?: typeof CustomEvent;
    Event?: typeof Event;
  };
  if (typeof target.dispatchEvent !== 'function') return;
  try {
    if (detail !== undefined && typeof target.CustomEvent === 'function') {
      target.dispatchEvent(new target.CustomEvent(name, { detail }));
      return;
    }
    if (typeof target.Event === 'function') {
      target.dispatchEvent(new target.Event(name));
    }
  } catch {
    /* node tests */
  }
}

export function setDisplayName(raw: string): string {
  const next = sanitizeDisplayName(raw);
  if (!next) return getDisplayName();
  writeStoredName(next);
  emit(DISPLAY_NAME_CHANGED_EVENT, next);
  return next;
}

export function setDisplayColor(raw: string): string {
  const next = sanitizeDisplayColor(raw);
  if (!next) return getDisplayColor();
  writeStoredColor(next);
  emit(DISPLAY_COLOR_CHANGED_EVENT, next);
  return next;
}

export function onDisplayNameChange(fn: (name: string) => void): () => void {
  const handler = (ev: Event): void => {
    const detail = (ev as CustomEvent<string>).detail;
    if (typeof detail === 'string' && detail.length > 0) fn(detail);
  };
  globalThis.addEventListener(DISPLAY_NAME_CHANGED_EVENT, handler);
  return () => globalThis.removeEventListener(DISPLAY_NAME_CHANGED_EVENT, handler);
}

export function onDisplayColorChange(fn: (color: string) => void): () => void {
  const handler = (ev: Event): void => {
    const detail = (ev as CustomEvent<string>).detail;
    if (typeof detail === 'string' && detail.length > 0) fn(detail);
  };
  globalThis.addEventListener(DISPLAY_COLOR_CHANGED_EVENT, handler);
  return () => globalThis.removeEventListener(DISPLAY_COLOR_CHANGED_EVENT, handler);
}

export function requestDisplayNameEdit(): void {
  emit(DISPLAY_NAME_EDIT_EVENT);
}
