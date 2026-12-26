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
