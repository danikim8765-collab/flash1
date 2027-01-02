/**
 * Which animation frames get a picture. The browser calls once per refresh of the screen: 60, 120, 144 times a second. The player has
 * asked for a number of pictures (settings: 프레임), and whatever goes beyond that only makes heat.
 *
 * Pictures come every nth refresh, never at odd intervals: on a 144 Hz screen "60" is every second refresh, 72 a second, because 60 would
 * mean two refreshes now and three then, and that is seen as a stutter. Never fewer than asked for, always fewer than twice as many.
 */
const WINDOW = 24;
export class Pacer {
  /** ms between two refreshes of the screen */
  refresh = 1000 / 60;
  /** the screen has been watched while nothing was drawn: `refresh` is its own pace and not that of a busy graphics card */
  sure = false;
  private seen = 0; private last = -1e9;
  /** animation frames since something was drawn */
  private calm = 0;
  private idle: number[] = []; private busy: number[] = [];
  constructor(public target = 60) {}

  /** call on every animation frame. Is it time for the next step? If so, tell with `took` whether a picture was drawn */
  due(now: number): boolean {
    const ms = now - this.seen, quiet = ++this.calm > 2, list = quiet ? this.idle : this.busy; this.seen = now;
    if (ms > 2 && ms < 60 && list.push(ms) >= WINDOW) { this.judge(list, quiet); list.length = 0; }
    return now - this.last >= this.gap - this.refresh / 2;
  }
  took(now: number, drawn: boolean): void { this.last = now; if (drawn) this.calm = 0; }

  /** ms from one picture to the next */
  get gap(): number { return this.refresh * Math.max(1, Math.floor(1000 / this.refresh / this.target + 0.06)); }
  /** pictures a second one can hope for here. A machine that is merely slow looks like a slow screen, so less than 60 counts only if it is certain (a tablet in low power mode) */
  get goal(): number { const hz = 1000 / this.refresh; return Math.min(this.target, this.sure ? hz : Math.max(60, hz)); }

  private judge(list: number[], quiet: boolean): void {
    // some calls come late, none come early: the short ones are the screen. Averaged, because some browsers round to whole milliseconds
    const s = [...list].sort((a, b) => a - b), low = s[WINDOW >> 2], near = s.filter((v) => v > low * 0.8 && v < low * 1.2), ms = near.reduce((a, b) => a + b, 0) / near.length;
    if (quiet && near.length > WINDOW * 0.8) { this.refresh = ms; this.sure = true; }
    else if (ms < this.refresh) this.refresh = ms;
  }
}
