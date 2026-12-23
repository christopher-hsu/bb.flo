/**
 * Crisp minimal inline SVG icons (Lucide-inspired, zero external dependencies).
 */

const base = (body, cls = 'icon') =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const icons = {
  today: () =>
    base(`<circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>`),
  calendar: () =>
    base(`<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/>`),
  history: () =>
    base(`<path d="M4 19.5h16M7 16v-4.5M12 16V7M17 16v-7.5"/>`),
  math: () =>
    base(`<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 7.5h8M8.5 12h1.5M14 12h1.5M8.5 16h1.5M14 16h1.5"/>`),
  arrowRight: () =>
    base(`<path d="M5 12h14M13 6l6 6-6 6"/>`),
  settings: () =>
    base(`<path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>`),
  drop: () =>
    base(`<path d="M12 2.8S6 9.6 6 14a6 6 0 0 0 12 0c0-4.4-6-11.2-6-11.2Z"/>`),
  dropFilled: () =>
    `<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5S5.5 9.6 5.5 14a6.5 6.5 0 0 0 13 0c0-4.4-6.5-11.5-6.5-11.5Z"/></svg>`,
  plus: () => base(`<path d="M12 5v14M5 12h14"/>`),
  close: () => base(`<path d="M18 6 6 18M6 6l12 12"/>`),
  chevronLeft: () => base(`<path d="m15 18-6-6 6-6"/>`),
  chevronRight: () => base(`<path d="m9 18 6-6-6-6"/>`),
  check: () => base(`<path d="m5 12.5 4.2 4.2L19 7"/>`),
  heart: () =>
    base(`<path d="M19.5 12.6 12 20l-7.5-7.4A4.9 4.9 0 0 1 11.4 5.7l.6.6.6-.6a4.9 4.9 0 0 1 6.9 6.9Z"/>`),
  leaf: () =>
    base(`<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>`),
  sparkle: () =>
    base(`<path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9L12 3Z"/>`),
  upload: () =>
    base(`<path d="M12 16V4M7.5 8.5 12 4l4.5 4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>`),
  download: () =>
    base(`<path d="M12 4v12M7.5 11.5 12 16l4.5-4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>`),
  copy: () =>
    base(`<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>`),
  lock: () =>
    base(`<rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>`),
  shareBox: () =>
    base(`<path d="M12 3v12M8 7l4-4 4 4M5 13v5a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-5"/>`),
  thermometer: () =>
    base(`<path d="M14 14.8V5a2 2 0 1 0-4 0v9.8a4 4 0 1 0 4 0Z"/>`),
  info: () =>
    base(`<circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/>`),
  trash: () =>
    base(`<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/>`),
  edit: () =>
    base(`<path d="M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z"/>`),
};
