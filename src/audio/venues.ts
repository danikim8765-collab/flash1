import { CIRCUITS } from '../track/circuits';

/** One foreground preview. The clips already contain the attack and natural tail. */
export class VenueSounds {
  private readonly cache = new Map<string, Promise<AudioBuffer>>();
  private current?: AudioBufferSourceNode;
  private fade?: GainNode;
  private revision = 0;

  constructor(private ctx: BaseAudioContext, private output: GainNode, private load = async (id: string) => {
    const response = await fetch(import.meta.env.BASE_URL + 'venues/' + id + '.mp3', { priority: 'low' });
    if (!response.ok) throw new Error('Missing venue ' + id);
    return ctx.decodeAudioData(await response.arrayBuffer());
  }) {}

  /** Warm the short clips after audio unlock, without holding up the menu. */
  preload() {
    return Promise.allSettled(CIRCUITS.map(({ id }) => this.clip(id)));
  }

  private clip(id: string) {
    let clip = this.cache.get(id);
    if (!clip) {
      clip = this.load(id);
      this.cache.set(id, clip);
      void clip.catch(() => this.cache.delete(id));
    }
    return clip;
  }

  play(id: string | null) {
    const revision = ++this.revision;
    if (this.current && this.fade) {
      const t = this.ctx.currentTime;
      this.fade.gain.setTargetAtTime(0, t, 0.012);
      this.current.stop(t + 0.07);
      this.current = this.fade = undefined;
    }
    if (!id || !CIRCUITS.some(c => c.id === id)) return;
    const requested = this.ctx.currentTime;
    // Cached clips start in the same turn as move/toggle. Never echo a late network hit.
    void this.clip(id).then(buffer => {
      if (revision !== this.revision || this.ctx.currentTime - requested > 0.05) return;
      const source = this.ctx.createBufferSource(), fade = this.ctx.createGain();
      source.buffer = buffer;
      fade.gain.value = 0.62;
      source.connect(fade);
      fade.connect(this.output);
      source.onended = () => {
        fade.disconnect();
        if (this.current === source) this.current = this.fade = undefined;
      };
      source.start();
      this.current = source;
      this.fade = fade;
    }).catch(() => { /* An unavailable preview must never interrupt navigation. */ });
  }
}
