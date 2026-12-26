/** Team marks as path data so UI (inline SVG) and liveries (canvas Path2D) share one source. */
export interface LogoDef { viewBox: [number, number]; paths: { d: string; fill: 'primary' | 'secondary' | 'accent' | 'mono' }[] }
export const LOGOS: Record<string, LogoDef> = {};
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
