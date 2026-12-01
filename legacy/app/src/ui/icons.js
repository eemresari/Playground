// icons.js — satır içi çizgi ikonlar (currentColor). Sabit kaynak; kullanıcı girdisi içermez.
const svg = (d, fill = false) =>
  `<svg width="16" height="16" viewBox="0 0 24 24" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'}>${d}</svg>`;

export const icons = {
  brand: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="7" r="3"/><path d="M7 21v-5a5 5 0 0 1 10 0v5"/><path d="M19 6l2-1M20 10h2M19 14l2 1"/></svg>`,
  monitor: svg('<rect x="3" y="5" width="18" height="12" rx="1.5"/><path d="M8 21h8M12 17v4"/>'),
  panel: svg('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M15 4v16"/>'),
  play: svg('<path d="M7 4.5v15l12-7.5z"/>', true),
  reset: svg('<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/>'),
  freeze: svg('<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  expand: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
};
