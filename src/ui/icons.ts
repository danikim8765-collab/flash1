/** Line icons drawn for this game, 24x24, stroke = currentColor. */
const w = (b: string, extra = '') => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square" ${extra}aria-hidden="true">${b}</svg>`;
const cloud = 'M6.5 16.5a4 4 0 0 1 .3-8 5.4 5.4 0 0 1 10.3 1.2 3.4 3.4 0 0 1 .2 6.8z';
export const ICON = {
  sun: w('<circle cx="12" cy="12" r="4.4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
  moon: w('<path d="M19.5 14.5A8 8 0 1 1 10 4.2a6.4 6.4 0 0 0 9.5 10.3z"/>'),
  cloud: w(`<path d="${cloud}"/>`),
  drizzle: w('<path d="M6.5 13.5a4 4 0 0 1 .3-8 5.4 5.4 0 0 1 10.3 1.2 3.4 3.4 0 0 1 .2 6.8zM9 17.5l-.7 2.2M15 17.5l-.7 2.2"/>'),
  rain: w('<path d="M6.5 12.5a4 4 0 0 1 .3-8 5.4 5.4 0 0 1 10.3 1.2 3.4 3.4 0 0 1 .2 6.8zM7.8 16l-1.5 5M12.4 16l-1.5 5M17 16l-1.5 5"/>'),
  storm: w('<path d="M6.5 11.5a4 4 0 0 1 .3-8 5.4 5.4 0 0 1 10.3 1.2 3.4 3.4 0 0 1 .2 6.8zM6.6 14.5l-2.2 7M19.6 14.5l-2.2 7M13 13l-3 5h4l-2.6 4"/>'),
  left: w('<path d="M15 5l-7 7 7 7"/>'), right: w('<path d="M9 5l7 7-7 7"/>'),
  flag: w('<path d="M5 21V4h14l-3 4.5 3 4.5H5"/>'),
  uturn: w('<path d="M7 20V10a5 5 0 0 1 10 0v5M13.5 12l3.5 3.5L20.5 12"/>'),
  radio: w('<path d="M4 10v4M8 6.5v11M12 9v6M16 4v16M20 9.5v5"/>'),
  check: w('<path d="M4.5 12.5l5 5 10-11"/>'),
  wrench: w('<path d="M14.5 6.5a4.5 4.5 0 0 0 5 6L11 21l-4-4 8.5-8.5"/>'),
  bolt: `<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 2 5 13.5h5.5L9 22l9-12h-5.8z"/></svg>`,
  chequer: `<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 4h5v5H2zM12 4h5v5h-5zM7 9h5v5H7zM17 9h5v5h-5zM2 14h5v5H2zM12 14h5v5h-5z"/></svg>`,
  pad: w('<path d="M7.5 7h9a5 5 0 0 1 4.9 6l-.8 3.6a2.4 2.4 0 0 1-4.2 1L15 16H9l-1.4 1.6a2.4 2.4 0 0 1-4.2-1L2.600 13a5 5 0 0 1 4.900-6zM8 10v3M6.500 11.500h3M15.500 11.500h2"/>'),
};
export type IconName = keyof typeof ICON;
export function skyIcon(rain: number, cloud: number, night: boolean): IconName {
  return rain > 0.72 ? 'storm' : rain > 0.3 ? 'rain' : rain > 0.05 ? 'drizzle' : cloud > 0.62 ? 'cloud' : night ? 'moon' : 'sun';
}

/** a mouse with one part lit: a button, the whole of it moving, or the scroll wheel turning */
export const mouseArt = (part: 'left' | 'right' | 'move' | 'up' | 'down') => {
  const x = part === 'move' ? 11 : 1, w = part === 'move' ? 36 : part === 'up' || part === 'down' ? 27 : 16;
  const lit = part === 'left' ? `<path d="M${x} 9a7 7 0 0 1 7-7v8h-7z" fill="currentColor"/>` : part === 'right' ? `<path d="M${x + 14} 9a7 7 0 0 0-7-7v8h7z" fill="currentColor"/>`
    : part === 'move' ? '<path d="M6.5 7 1.5 12l5 5M29.5 7l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2.2"/>'
      : `<path d="${part === 'up' ? 'M18.5 13l3.5-4 3.5 4' : 'M18.5 11l3.5 4 3.5-4'}" fill="none" stroke="currentColor" stroke-width="2.2"/>`;
  return `<svg viewBox="0 0 ${w} 24" class="mse" aria-hidden="true"><rect x="${x}" y="2" width="14" height="20" rx="7" fill="none" stroke="currentColor" stroke-width="1.8"/>${lit}<path d="M${x + 7} ${part === 'up' || part === 'down' ? '5.5v5' : '2v8'}" stroke="currentColor" stroke-width="${part === 'up' || part === 'down' ? 3 : 1.6}"/></svg>`;
};
/** a racing steering wheel, flat at the bottom, with a mark that shows where straight ahead is */
export const WHEEL = '<svg viewBox="0 0 128 84" aria-hidden="true"><path d="M30 8h68c4 0 8 2 11 5l9 11c4 5 6 11 5 17l-4 23c-1 7-6 12-12 12-7 0-11-5-12-11l-2-9H35l-2 9c-1 6-5 11-12 11-6 0-11-5-12-12L5 41c-1-6 1-12 5-17l9-11c3-3 7-5 11-5z" fill="#0b0d11" stroke="#0b0d11" stroke-width="7" stroke-linejoin="round"/><path d="M19 13l-9 11c-4 5-6 11-5 17l4 23c1 7 6 12 12 12 7 0 11-5 12-11l4-26-6-26c-5 0-9-3-12 0zM109 13l9 11c4 5 6 11 5 17l-4 23c-1 7-6 12-12 12-7 0-11-5-12-11l-4-26 6-26c5 0 9-3 12 0z" fill="#f4f2ec"/><path d="M33 10h62l-2 46H35z" fill="#2a313c"/><rect x="45" y="17" width="38" height="17" rx="2" fill="#0b0d11"/><path d="M49 22h30" stroke="#38d27a" stroke-width="3" stroke-dasharray="3 2.4"/><circle cx="45" cy="45" r="4" fill="#ff3d14"/><circle cx="58" cy="45" r="3" fill="#8a94a3"/><circle cx="70" cy="45" r="3" fill="#8a94a3"/><circle cx="83" cy="45" r="4" fill="#38b6ff"/><path d="M58 1h12v11H58z" fill="#ff3d14"/></svg>';
