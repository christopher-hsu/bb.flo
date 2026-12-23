/**
 * Local-first IndexedDB persistence (with localStorage fallback) + JSON Backup/Restore + CSV/Share helpers.
 * Zero network calls. All data lives exclusively on the user's device.
 */

import { validDate, validRecord } from './pregnancy.js';
import { BIRTH_CONTROL_METHODS, DEFAULT_SETTINGS } from './cycle.js';
import { getTodayISO, validPressure } from './utils.js';

const DB_NAME = 'bb_flo_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const STATE_KEY = 'bb_flo_state';
const LS_FALLBACK_KEY = 'bb_flo_state_v1';

export const APP_VERSION = '1.5.2';
export const BACKUP_SCHEMA_VERSION = 1;

function defaultState() {
  return {
    logs: {},
    settings: { ...DEFAULT_SETTINGS },
  };
}

let dbPromise = null;
let lastRevision = 0;

function openDB() {
  if (dbPromise) return dbPromise;
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const already = await navigator.storage.persisted();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore on browsers that don't support StorageManager
  }
  return false;
}

export async function isStoragePersisted() {
  try {
    if (navigator.storage && typeof navigator.storage.persisted === 'function') {
      return await navigator.storage.persisted();
    }
  } catch {
    // Ignore
  }
  return false;
}

function normalizeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;
  const settings = { ...base.settings, ...(raw.settings || {}) };
  if (!Array.isArray(settings.excludedCycleStarts)) {
    settings.excludedCycleStarts = [];
  }
  if (!validRecord(settings.pregnancy) || settings.pregnancy.ended) settings.pregnancy = null;
  settings.pregnancies = Array.isArray(settings.pregnancies)
    ? settings.pregnancies.filter(p => validRecord(p) && p.ended) : [];
  if (!validDate(settings.birthControlStopped)) settings.birthControlStopped = null;
  if (!BIRTH_CONTROL_METHODS.includes(settings.birthControlMethod)) settings.birthControlMethod = '';
  if (!validDate(settings.ttcStart)) settings.ttcStart = null;
  const logs = raw.logs && typeof raw.logs === 'object' ? { ...raw.logs } : {};
  return { logs, settings };
}

// Keep the two local copies ordered even if a reload interrupts an IndexedDB write.
// Legacy copies have no revision, so IndexedDB still wins a tie.
export function newestState(primary, mirror) {
  const revision = copy => Number.isSafeInteger(copy?.revision) ? copy.revision : 0;
  if (!mirror?.logs || !mirror?.settings) return primary;
  return !primary || revision(mirror) > revision(primary) ? mirror : primary;
}

export async function loadState() {
  const db = await openDB();
  let primary = null;
  if (db) {
    primary = await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(STATE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = tx.onabort = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  let mirror;
  try {
    mirror = JSON.parse(localStorage.getItem(LS_FALLBACK_KEY));
  } catch {
    // A blocked or unreadable mirror must not mask the main copy.
  }
  const latest = newestState(primary, mirror);
  if (!latest) return defaultState();
  if (Number.isSafeInteger(latest.revision)) lastRevision = latest.revision;
  return normalizeState(latest);
}

// Remove only bb.flo's two copies. A reload then follows the first-run setup path.
export async function eraseAppData() {
  const db = await openDB();
  if (!db && typeof indexedDB !== 'undefined') throw new Error('Database unavailable');
  // Clear the fallback first so it cannot restore old logs on startup.
  localStorage.removeItem(LS_FALLBACK_KEY);
  if (!db) return;
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore(STORE_NAME).delete(STATE_KEY);
  });
}

export class StorageWriteError extends Error {}

export async function saveState(state) {
  const clean = normalizeState(state);
  lastRevision = Math.max(Date.now(), lastRevision + 1);
  const snapshot = {...clean, revision:lastRevision};
  let mirrored = false;

  // Mirror compact copy to localStorage as extra safety net
  try {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(snapshot));
    mirrored = true;
  } catch {
    // Quota or private browsing
  }

  const db = await openDB();
  const stored = db && await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(snapshot, STATE_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
  if (!mirrored && !stored) throw new StorageWriteError();
  return clean;
}

export function cleanLogEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const cleaned = {};
  if (validPressure(entry.bp)) cleaned.bp = entry.bp;
  if (entry.vitamin === true) cleaned.vitamin = true;
  if (typeof entry.doctor === 'string' && entry.doctor.trim()) cleaned.doctor = entry.doctor.trim().slice(0, 2000);
  if (typeof entry.weight === 'string' && entry.weight.trim()) cleaned.weight = entry.weight.trim().slice(0, 24);
  if (entry.flow) cleaned.flow = entry.flow;
  if (entry.mucus) cleaned.mucus = entry.mucus;
  if (entry.intimacy) cleaned.intimacy = entry.intimacy;
  if (Array.isArray(entry.symptoms) && entry.symptoms.length > 0) {
    cleaned.symptoms = [...new Set(entry.symptoms)];
  }
  if (Array.isArray(entry.moods) && entry.moods.length > 0) {
    cleaned.moods = [...new Set(entry.moods)];
  }
  if (entry.lhTest) cleaned.lhTest = entry.lhTest;
  if (entry.pregnancyTest) cleaned.pregnancyTest = entry.pregnancyTest;
  if (entry.bbt !== undefined && entry.bbt !== null && entry.bbt !== '') {
    const num = Number(entry.bbt);
    if (!Number.isNaN(num) && num >= 30 && num <= 110) {
      cleaned.bbt = num;
      if (['C','F'].includes(entry.bbtUnit)) cleaned.bbtUnit = entry.bbtUnit;
    }
  }
  if (typeof entry.note === 'string' && entry.note.trim().length > 0) {
    cleaned.note = entry.note.trim().slice(0, 1000);
  }
  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

export function createBackupPayload(state) {
  return {
    app: 'bb.flo',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    settings: state.settings,
    logs: state.logs,
  };
}

// Compare the readable contents, ignoring file order and export/reminder times.
export function compareBackup(payload, current) {
  const canonical = value => JSON.stringify(value, (k,v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(key => [key,v[key]])) : v);
  const preferences = settings => {
    const {lastBackupAt, backupClockStartAt, backupBannerDismissedAt, ...rest} = settings;
    return rest;
  };
  const dates = Object.keys(payload.logs).sort();
  const overlap = dates.filter(d => current.logs[d]);
  const different = overlap.filter(d => canonical(payload.logs[d]) !== canonical(current.logs[d])).length;
  const missing = Object.keys(current.logs).length - overlap.length;
  const extra = dates.length - overlap.length;
  const settingsMatch = canonical(preferences(payload.settings)) === canonical(preferences(current.settings));
  return {first:dates[0], last:dates.at(-1), different, missing, extra, settingsMatch};
}

export function validateBackupJSON(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }

  if (!data || typeof data !== 'object') {
    return { ok: false, error: 'Backup file format was not recognized.' };
  }

  if (data.app !== 'bb.flo' || (data.schemaVersion != null && data.schemaVersion !== BACKUP_SCHEMA_VERSION)) {
    return { ok:false, error:'Choose a supported bb.flo JSON backup.' };
  }
  const rawLogs = data.logs;
  if (!rawLogs || typeof rawLogs !== 'object' || Array.isArray(rawLogs)) {
    return { ok: false, error: 'No cycle log entries were found in this file.' };
  }

  const validLogs = {};
  for (const [key, val] of Object.entries(rawLogs)) {
    const cleaned = cleanLogEntry(val);
    if (!validDate(key) || !cleaned || Object.keys(val).some(field => !Object.hasOwn(cleaned,field)) ||
        ['flow','mucus','intimacy','lhTest','pregnancyTest'].some(k => val[k] != null && typeof val[k] !== 'string') ||
        ['symptoms','moods'].some(k => val[k] && !val[k].every(v => typeof v === 'string'))) {
      return { ok:false, error:'A log entry is unreadable. Try another backup. No data changed.' };
    }
    validLogs[key] = cleaned;
  }

  const validSettings = data.settings;
  if (!validSettings || typeof validSettings !== 'object' || Array.isArray(validSettings) ||
      (validSettings.birthControlStopped && !validDate(validSettings.birthControlStopped)) ||
      (validSettings.ttcStart && !validDate(validSettings.ttcStart)) ||
      (validSettings.pregnancy && (!validRecord(validSettings.pregnancy) || validSettings.pregnancy.ended)) ||
      (validSettings.pregnancies && (!Array.isArray(validSettings.pregnancies) ||
        validSettings.pregnancies.some(p => !validRecord(p) || !p.ended))) ||
      ['defaultCycleLength','defaultPeriodLength','lutealLength'].some(k =>
        k in validSettings && !Number.isFinite(validSettings[k]))) {
    return { ok:false, error:'Some settings are unreadable. Try another backup. No data changed.' };
  }
  return {
    ok: true,
    payload: {
      app: data.app || 'bb.flo',
      exportedAt: data.exportedAt || null,
      logs: validLogs,
      settings: normalizeState({ settings: validSettings }).settings,
      logCount: Object.keys(validLogs).length,
    },
  };
}

/**
 * Share a file via the native iPhone Share Sheet (Save to Files / iCloud Drive / AirDrop).
 * Falls back cleanly to a standard browser download if sharing files isn't supported.
 */
export async function shareOrDownloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const file =
    typeof File !== 'undefined' ? new File([blob], filename, { type: mimeType }) : null;

  if (
    file &&
    typeof navigator.canShare === 'function' &&
    typeof navigator.share === 'function'
  ) {
    try {
      if (navigator.canShare({ files: [file] })) {
        // Pass ONLY `files` — including `title` makes iOS Share Sheet treat it as 2 items!
        await navigator.share({ files: [file] });
        return { method: 'share' };
      }
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return { method: 'cancelled' };
      }
      // Fall through to anchor download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
  return { method: 'download' };
}

export function getBackupFilename(ext = 'json') {
  return `bb-flo-backup-${getTodayISO()}.${ext}`;
}
