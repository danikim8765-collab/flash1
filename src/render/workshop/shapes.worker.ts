/** Works out the shapes of the parts while the garage goes on without a hitch. */
import { shapeOf } from './shapes';

self.onmessage = (e: MessageEvent<string>) => { const rows = shapeOf(e.data); (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage({ id: e.data, rows }, [rows.buffer]); };
