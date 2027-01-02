/** Builds and lights the close-up car while the menus go on without a hitch. Keeps what it has made, like the page would. */
import { HeroParts, type Fit } from './index';

const parts = new HeroParts();
self.onmessage = (e: MessageEvent<{ fit: Fit; inside: boolean }>) => { (self as unknown as { postMessage(m: unknown): void }).postMessage([...parts.fit(e.data.fit, e.data.inside)]); };
