import { Rng } from '../core/math';

/** a season has at most this many rounds; with fewer circuits than MIN + 1 it goes to all of them */
export const MIN = 8, MAX = 10;
/**
 * The circuits of a year, in order. While there are few of them every one is on it and only the order moves a little. With more, a year
 * takes eight to ten: most of the last calendar stays, one or two go and the ones that have waited longest come in. New circuits need
 * nothing but their place in CIRCUITS.
 *   `past`: the calendars so far, the latest one last
 */
export function calendar(all: readonly string[], year: number, seed: number, past: readonly (readonly string[])[] = []): string[] {
  const rng = new Rng((seed ^ Math.imul(year, 0x9e3779b1)) >>> 0), r = () => rng.next(), last = (past[past.length - 1] ?? []).filter((id) => all.includes(id)), pick = <T,>(l: T[]) => l.splice(Math.floor(r() * l.length), 1)[0];
  let take: string[];
  if (all.length <= MIN) take = [...all];
  else {
    const want = Math.min(MAX, all.length - 1, MIN + Math.floor(r() * (MAX - MIN + 1)));
    // how many years ago a circuit was last seen: the ones never seen come first
    const since = (id: string) => { for (let i = past.length - 1; i >= 0; i--) if (past[i].includes(id)) return past.length - i; return 99; };
    take = last.length ? [...last] : all.slice(0, want);
    const waiting = all.filter((id) => !take.includes(id)).map((id) => ({ id, k: since(id) + r() * 0.9 })).sort((a, b) => b.k - a.k).map((q) => q.id), swaps = last.length ? Math.min(waiting.length, 1 + Math.floor(r() * 2)) : 0;
    while (take.length > want - swaps) pick(take);
    while (take.length < want && waiting.length) take.push(waiting.shift()!);
  }
  if (!last.length) return all.filter((id) => take.includes(id));
  // the tour keeps its shape: circuits stay where they were, new ones take the empty places, and one pair changes round
  const out: string[] = last.filter((id) => take.includes(id)); for (const id of take) if (!out.includes(id)) out.splice(Math.floor(r() * (out.length + 1)), 0, id);
  if (out.length > 2) { const i = Math.floor(r() * (out.length - 1)), j = r() < 0.5 ? i + 1 : (i + 2 + Math.floor(r() * (out.length - 2))) % out.length; [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
