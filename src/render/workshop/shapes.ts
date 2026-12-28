/** The shapes that are built from scratch, by the number of the part. No page and no graphics card needed, so a worker can do it. */
import { batteryGeometry, brakeGeometry, cornerGeometry } from './pieces';
import { unitGeometry } from './unit';

const BUILD: Record<string, (n: number) => ReturnType<typeof brakeGeometry>> = { engine: (n) => unitGeometry(n, true), brake: brakeGeometry, susp: cornerGeometry, battery: batteryGeometry };
export function shapeOf(id: string): Float32Array<ArrayBuffer> { const n = +id.slice(-1), g = BUILD[id.slice(0, -1)](n); return (g.attributes.position as unknown as { data: { array: Float32Array<ArrayBuffer> } }).data.array; }
