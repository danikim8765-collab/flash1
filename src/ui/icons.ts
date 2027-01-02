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
  close: w('<path d="M5 5l14 14M19 5L5 19"/>'),
  account: w('<circle cx="12" cy="7.5" r="4"/><path d="M4 21v-1a8 6 0 0 1 16 0v1"/>'),
  notes: w('<path d="M4 3h16v18H4zM8 8h8M8 12h8M8 16h4"/>'),
  flag: w('<path d="M5 21V4h14l-3 4.5 3 4.5H5"/>'),
  uturn: w('<path d="M7 20V10a5 5 0 0 1 10 0v5M13.5 12l3.5 3.5L20.5 12"/>'),
  radio: w('<path d="M4 10v4M8 6.5v11M12 9v6M16 4v16M20 9.5v5"/>'),
  check: w('<path d="M4.5 12.5l5 5 10-11"/>'),
  wrench: w('<path d="M14.5 6.5a4.5 4.5 0 0 0 5 6L11 21l-4-4 8.5-8.5"/>'),
  bolt: `<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5 2 5 13.5h5.5L9 22l9-12h-5.8z"/></svg>`,
  chequer: `<svg class="ico" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 4h5v5H2zM12 4h5v5h-5zM7 9h5v5H7zM17 9h5v5h-5zM2 14h5v5H2zM12 14h5v5h-5z"/></svg>`,
  /** the currency: a coin with the slant of the lettering cut into it */
  point: `<svg class="ico currency-point" viewBox="0 0 24 24"><path fill="#53e8ff" stroke="#168da9" d="M12 1 23 12 12 23 1 12Z"/><path fill="#082338" d="M11 5h5l-3 5h4l-7 9 1-6H7Z"/></svg>`,
  coin: `<svg class="ico currency-gold" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" d="M12 1.6a10.4 10.4 0 1 1 0 20.8 10.4 10.4 0 0 1 0-20.8zM10.1 6h8l-1 3h-5l-.7 2h4.3l-.9 2.8h-4.4L9 18H5.700z"/></svg>`,
  pad: w('<path d="M7.5 7h9a5 5 0 0 1 4.9 6l-.8 3.6a2.4 2.4 0 0 1-4.2 1L15 16H9l-1.4 1.6a2.4 2.4 0 0 1-4.2-1L2.6 13a5 5 0 0 1 4.9-6zM8 10v3M6.5 11.5h3M15.5 11.5h2"/>'),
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

/** Pictures that stand where other programs put sentences: solid shapes in the colour of the text, one part in signal red. */
const p = (box: string, b: string) => `<svg class="pic" viewBox="0 0 ${box}" fill="currentColor" aria-hidden="true">${b}</svg>`;
export const PIC = {
  wheel: p('64 64', '<path fill-rule="evenodd" d="M32 4a28 28 0 1 1 0 56a28 28 0 0 1 0-56zM32 11.5a20.5 20.5 0 0 0-19.7 14.8c7.5-1.6 12-3.3 14.5-3.3h10.4c2.5 0 7 1.7 14.5 3.3A20.5 20.5 0 0 0 32 11.5zM11.6 33.5a20.5 20.5 0 0 0 15.2 18.3c.2-6-1-10.5-3.5-13.3-2.5-2.8-7-4.3-11.7-5zM52.4 33.5c-4.7.7-9.2 2.2-11.7 5-2.5 2.8-3.7 7.3-3.5 13.3a20.5 20.5 0 0 0 15.2-18.3z"/><path fill="var(--signal)" d="M28.5 4.2a28 28 0 0 1 7 0v7.6a20.5 20.5 0 0 0-7 0z"/><circle cx="32" cy="32" r="4.2" fill="var(--signal)"/>'),
  brake: p('64 64', '<path fill-rule="evenodd" d="M30 6a26 26 0 1 1 0 52a26 26 0 0 1 0-52zM30 21.5a10.5 10.5 0 1 0 0 21a10.5 10.5 0 0 0 0-21zM34.5 48.9m-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0zM21.3 47.2m-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0zM13.1 36.5m-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0zM14.8 23.2m-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0zM25.5 15.1m-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0zM38.8 16.8m-2.6 0a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0z"/><path fill="var(--signal)" stroke="var(--pic, #0b0d11)" stroke-width="3" d="M43 9.5c9 3.5 17 12 17 22.5s-8 19-17 22.5l-5.5-11.5c4-2.5 6.5-6.5 6.5-11s-2.5-8.5-6.5-11z"/>'),
  gas: p('64 64', '<path fill-rule="evenodd" d="M24 4h16a5 5 0 0 1 5 5v38a5 5 0 0 1-5 5H24a5 5 0 0 1-5-5V9a5 5 0 0 1 5-5zM25 11v4h14v-4zM25 19v4h14v-4zM25 27v4h14v-4zM25 35v4h14v-4z"/><path d="M27 55h10v6H27z"/>'),
  gate: p('64 64', '<path fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" d="M12 12v40M32 12v40M52 12v40M12 32h40"/><circle cx="52" cy="13" r="10" fill="var(--signal)"/>'),
  cone: p('64 64', '<path d="M28 6h8l4 12H24zM21.5 26h21l3.6 11H17.9zM15.3 45h33.4L51 52H13z"/><path fill="var(--signal)" d="M24 18h16l2.5 8h-21zM17.9 37h28.2l2.6 8H15.3z"/><path d="M6 53h52v6H6z"/>'),
  cup: p('64 64', '<path fill-rule="evenodd" d="M17 6h30v5h11v7c0 8-5 13-13 14-2 5-5 8-9 9v7h9v9H19v-9h9v-7c-4-1-7-4-9-9C11 31 6 26 6 18v-7h11zM17 16h-6v2c0 4 2 7 6.5 8.5C17.2 24 17 21 17 16zM47 16c0 5-.2 8-.5 10.5C51 25 53 22 53 18v-2z"/><path fill="var(--signal)" d="M32 12l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>'),
  watch: p('64 64', '<path fill-rule="evenodd" d="M25 2h14v6h-4v4.2a24 24 0 1 1-6 0V8h-4zM32 18a18 18 0 1 0 .01 0z"/><path d="M49.5 11.5l5 5-4 4-5-5z"/><path fill="var(--signal)" d="M29 23h6v14h-6z"/><circle cx="32" cy="36" r="4.5" fill="var(--signal)"/>'),
  /** a wheel gun with its socket forward */
  gun: p('64 64', '<path d="M16 14h28l4 5v12l-4 5H32l5 22H23l-6-22h-1z"/><path fill="var(--signal)" d="M50 20h11v10H50z"/><path d="M4 18h9v14H4z"/>'),
  /** two banks of a V6 with the turbo between them */
  engine: p('64 64', '<path d="M6 17l15-9 9 15-15 9zM58 17L43 8l-9 15 15 9zM18 36l12-7h4l12 7v13H18z"/><path d="M12 52h40v6H12z"/><circle cx="32" cy="17" r="6.5" fill="var(--signal)"/>'),
  tyre: p('64 64', '<path fill-rule="evenodd" d="M32 3a29 29 0 1 1 0 58a29 29 0 0 1 0-58zM32 17a15 15 0 1 0 0 30a15 15 0 0 0 0-30z"/><path fill="none" stroke="var(--signal)" stroke-width="3.6" d="M12 32a20 20 0 0 1 13-18.700M52 32a20 20 0 0 1-13 18.700"/><circle cx="32" cy="32" r="5"/>'),
  rim: p('64 64', '<path fill-rule="evenodd" d="M32 4a28 28 0 1 1 0 56a28 28 0 0 1 0-56zM32 10a22 22 0 1 0 0 44a22 22 0 0 0 0-44z"/><path d="M29.500 9h5l1.500 17h-8zM29.500 55h5l1.500-17h-8zM10.800 22.500l2.500-4.300 15.500 7-4 6.900zM53.200 41.500l-2.500 4.300-15.500-7 4-6.900zM10.800 41.500l2.500 4.300 15.500-7-4-6.900zM53.200 22.500l-2.500-4.300-15.500 7 4 6.900z"/><circle cx="32" cy="32" r="6.500" fill="var(--signal)"/>'),
  spray: p('64 64', '<path d="M18 26h24v32a3 3 0 0 1-3 3H21a3 3 0 0 1-3-3zM21 23c0-6 4-9 9-9s9 3 9 9zM25 5h10v7H25z"/><g fill="var(--signal)"><circle cx="43" cy="8" r="2.800"/><circle cx="51" cy="5" r="2.800"/><circle cx="51" cy="12" r="2.800"/><circle cx="59" cy="3" r="2.800"/><circle cx="59" cy="9" r="2.800"/><circle cx="59" cy="15" r="2.800"/></g>'),
  help: p('64 64', '<path d="M32 5C20 5 12 13 12 24h10c0-6 4-10 10-10s10 4 10 9c0 4-2 6-7 10-6 4-8 8-8 14h10c0-4 2-6 6-9 6-5 9-9 9-15C52 12 44 5 32 5z"/><circle fill="var(--signal)" cx="32" cy="55" r="6"/>'),
  sliders: p('64 64', '<path d="M6 13h52v5H6zM6 30h52v5H6zM6 47h52v5H6z"/><g fill="var(--signal)"><circle cx="42" cy="15.5" r="8"/><circle cx="20" cy="32.5" r="8"/><circle cx="46" cy="49.5" r="8"/></g>'),
  pad: p('64 64', '<path fill-rule="evenodd" d="M19 15h26c8 0 13 5 15 13l3 14c1 6-2 10-7 10-3 0-5-1-7-4l-5-6H20l-5 6c-2 3-4 4-7 4-5 0-8-4-7-10l3-14c2-8 7-13 15-13zM17 22v4h-4v5h4v4h5v-4h4v-5h-4v-4z"/><g fill="var(--signal)"><circle cx="44" cy="24" r="3.4"/><circle cx="50" cy="30" r="3.4"/></g>'),
};
/** a driver's helmet from the side, in their own two colours */
export const helmet = (a: string, b: string) => p('72 64', `<path fill="${a}" d="M36 5c17 0 29 11 30 27 .5 8-1 15-4 21-1 3-3 5-7 5H27c-5 0-8-1-11-4L8 46c-3-3-4-6-4-11C4 17 18 5 36 5z"/><path fill="${b}" d="M36 5c9 0 16 3 21 8L18 13c5-5 11-8 18-8z"/><path fill="#0b0d11" d="M5 28c.5-2 1-4 2-6h33c4 0 6 2 6 5v7c0 4-2 6-6 6H5c-.7-2-1-3.5-1-5 0-2.5.3-5 1-7z"/><path fill="${b}" d="M8 46l4 4h52l1.5-5H8z"/><path fill="rgba(255,255,255,.32)" d="M9 25h25l-4 4H8z"/>`);

/** the season's own picture on the start screen: the championship cup in gold facets in front of the five leaning bars */
export const TITLE_CUP = `<svg class="cup" viewBox="0 0 260 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
<g class="cup__bars">${[[139, 4], [153, 7], [170, 12], [192, 18], [221, 110]].map(([x, w]) => `<path d="M${x} -10h${w}l-52 240h${-w}z"/>`).join('')}</g>
<g transform="translate(166 24) scale(.93)">
<path fill="#c98a1c" d="M-46 18h-34c-4 40 12 62 46 66l-4-12c-20-4-30-18-30-42h23z"/><path fill="#94600f" d="M46 18h34c4 40-12 62-46 66l4-12c20-4 30-18 30-42H45z"/>
<path fill="#ffd45e" d="M-50 6H0v112c-28-6-50-44-50-112z"/><path fill="#d99a24" d="M50 6H0v112c28-6 50-44 50-112z"/>
<path fill="#fff0b8" d="M-38 6h15c0 48 6 78 17 104-20-16-32-50-32-104z"/><path fill="#b57816" d="M34 6h16c0 68-22 106-50 112 22-22 34-58 34-112z"/>
<path fill="#fff6d6" d="M-56 0H56v10H-56z"/><path fill="#ffc93c" d="M0 0h56v10H0z"/>
<path fill="#ffd45e" d="M-10 114H0v36h-18c6-10 8-22 8-36z"/><path fill="#b57816" d="M10 114H0v36h18c-6-10-8-22-8-36z"/>
<path fill="#fff0b8" d="M-26 146H0v10h-26z"/><path fill="#d99a24" d="M0 146h26v10H0z"/>
<path fill="#20262f" d="M-38 156H0v28h-46z"/><path fill="#12161c" d="M38 156H0v28h46z"/>
<path fill="#ff3d14" d="M0 28l7.6 15.6 17.2 2.4-12.5 12 3 17L0 66.9l-15.3 8.100 3-17-12.5-12 17.2-2.4z"/></g></svg>`;
