/** Team marks as path data so UI (inline SVG) and liveries (canvas Path2D) share one source. */
export interface LogoDef { viewBox: [number, number]; paths: { d: string; fill: 'primary' | 'secondary' | 'accent' | 'mono' }[] }
export const LOGOS: Record<string, LogoDef> = {
  // a V cut with a ruler: one blade, one measured offset
  valdren: { viewBox: [100, 100], paths: [
    { d: 'M2 12H33L64.5 90H34z', fill: 'primary' },
    { d: 'M98 12H70L63.1 29H91.1z', fill: 'accent' },
    { d: 'M88.7 35H60.7L54.5 50.4 68.5 85z', fill: 'primary' },
  ] },
  // midnight sun resting on the water
  solveig: { viewBox: [100, 100], paths: [
    { d: 'M8 50a42 42 0 0 1 84 0z', fill: 'primary' },
    { d: 'M4 57H70V66H4z', fill: 'primary' },
    { d: 'M30 73H96V82H30z', fill: 'primary' },
    { d: 'M22 89H60V98H22z', fill: 'primary' },
  ] },
  // two pen strokes and a drop of gold
  aurelio: { viewBox: [100, 100], paths: [
    { d: 'M63 3C52 40 32 70 2 94H28C48 76 60 50 64 20z', fill: 'primary' },
    { d: 'M69 20C68 34 66.5 44 63.5 54 66 70 72 84 80 94H98C82 76 72 50 69 20z', fill: 'primary' },
    { d: 'M56.5 69 66.5 81 56.5 93 46.5 81z', fill: 'accent' },
  ] },
  // dancheong petals, one already facing tomorrow
  mirae: { viewBox: [100, 100], paths: [
    { d: 'M4 48V4A44 44 0 0 1 48 48z', fill: 'primary' },
    { d: 'M4 52H48V96A44 44 0 0 1 4 52z', fill: 'primary' },
    { d: 'M96 52V96H52A44 44 0 0 1 96 52z', fill: 'primary' },
    { d: 'M52 48A44 44 0 0 1 96 4V48z', fill: 'accent' },
  ] },
  // double eclipse
  noctis: { viewBox: [100, 100], paths: [
    { d: 'M61 3A47.5 47.5 0 1 0 97 62 43 43 0 1 1 61 3z', fill: 'secondary' },
    { d: 'M71 21A29 29 0 1 0 92 50 24.5 24.5 0 1 1 71 21z', fill: 'accent' },
  ] },
  // hovering falcon
  kestrel: { viewBox: [100, 100], paths: [
    { d: 'M50 30 58 44 98 8C96 36 82 56 61 64L70 92 50 78 30 92 39 64C18 56 4 36 2 8L42 44z', fill: 'primary' },
    { d: 'M50 6 58 20 50 34 42 20z', fill: 'secondary' },
  ] },
  // a set wave about to break
  tidewater: { viewBox: [100, 100], paths: [
    { d: 'M2 76C24 74 28 54 36 38 45 20 62 10 80 14 92 17 98 27 97 38 91 30 82 28 75 33 63 41 66 62 98 64V76z', fill: 'primary' },
    { d: 'M2 83H98V93H2z', fill: 'primary' },
  ] },
  // R in three cuts of cloth
  ravenne: { viewBox: [100, 100], paths: [
    { d: 'M8 6H27V94H8z', fill: 'primary' },
    { d: 'M34 6H52A24 24 0 0 1 52 54H34z', fill: 'primary' },
    { d: 'M34 60H46C70 60 88 74 92 94H70C52 94 38 80 34 60z', fill: 'accent' },
  ] },
  // G as an open carbon ring with one live bond
  graphen: { viewBox: [100, 100], paths: [
    { d: 'M82 21.5 50 3 9.3 26.5V73.5L50 97 90.7 73.5V64H72.5L50 77 26.6 63.5V36.5L50 23 73.4 36.5z', fill: 'primary' },
    { d: 'M52 46H90.7V58H52z', fill: 'accent' },
  ] },
  // Z whose diagonal is a road to the horizon
  zuri: { viewBox: [100, 100], paths: [
    { d: 'M6 6H96L84 24H6z', fill: 'primary' },
    { d: 'M64 30H79L46 72H5z', fill: 'secondary' },
    { d: 'M4 78H94V96H4z', fill: 'primary' },
  ] },
  // five start lights set as an italic F, the front one already leaving
  series: { viewBox: [100, 100], paths: [
    { d: 'M14.3 17a12.6 12.6 0 1 0 25.2 0a12.6 12.6 0 1 0 -25.2 0z', fill: 'primary' },
    { d: 'M7.4 50a12.6 12.6 0 1 0 25.2 0a12.6 12.6 0 1 0 -25.2 0z', fill: 'primary' },
    { d: 'M39.4 50a12.6 12.6 0 1 0 25.2 0a12.6 12.6 0 1 0 -25.2 0z', fill: 'primary' },
    { d: 'M0.5 83a12.6 12.6 0 1 0 25.2 0a12.6 12.6 0 1 0 -25.2 0z', fill: 'primary' },
    { d: 'M58.9 4.4H85.4A12.6 12.6 0 0 1 85.4 29.6H58.9A12.6 12.6 0 0 1 58.9 4.4z', fill: 'accent' },
  ] },
};
/** Inline SVG string. mono = draw every path in one colour. */
export function logoSvg(teamId: string, colors: { primary: string; secondary: string; accent: string }, mono?: string): string {
  const l = LOGOS[teamId] ?? { viewBox: [100, 100] as [number, number], paths: [{ d: 'M10 80 50 15l40 65H66L50 53 34 80z', fill: 'primary' as const }] };
  return `<svg viewBox="0 0 ${l.viewBox[0]} ${l.viewBox[1]}" aria-hidden="true">${l.paths.map((p) => `<path d="${p.d}" fill="${mono ?? (p.fill === 'mono' ? 'currentColor' : colors[p.fill])}"/>`).join('')}</svg>`;
}
export function drawLogo(ctx: CanvasRenderingContext2D, teamId: string, x: number, y: number, size: number, colors: { primary: string; secondary: string; accent: string }, mono?: string) {
  const l = LOGOS[teamId]; if (!l) return;
  const k = size / Math.max(l.viewBox[0], l.viewBox[1]);
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  for (const p of l.paths) { ctx.fillStyle = mono ?? (p.fill === 'mono' ? '#fff' : colors[p.fill]); ctx.fill(new Path2D(p.d)); }
  ctx.restore();
}
