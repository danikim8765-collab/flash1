import { makeJobs } from './synth/jobs';

const post = postMessage as unknown as (m: unknown, transfer?: Transferable[]) => void;
const t0 = performance.now();
for (const job of makeJobs()) {
  const r = job();
  for (const s of Array.isArray(r) ? r : [r]) {
    // copies, because later jobs may still read a sample they share
    const data = s.data.map((c) => c.slice());
    post({ sample: { ...s, data } }, data.map((c) => c.buffer));
  }
}
post({ done: performance.now() - t0 });
