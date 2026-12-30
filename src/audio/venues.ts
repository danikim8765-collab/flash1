import { CIRCUITS } from '../track/circuits';

/** One foreground preview. Each clip has its own soft onset and natural tail. */
export class VenueSounds {
  private readonly cache = new Map<string, Promise<AudioBuffer>>();
  private current?: AudioBufferSourceNode;
  private fade?: GainNode;
  private revision = 0;
  private quietAt = 0;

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
      // Bring the old voice to zero before the next one, even across a cancelled request.
      this.quietAt = t + 0.008;
      this.fade.gain.setValueAtTime(this.fade.gain.value, t);
      this.fade.gain.linearRampToValueAtTime(0, this.quietAt);
      this.current.stop(this.quietAt);
      this.current = this.fade = undefined;
    }
    if (!id || !CIRCUITS.some(c => c.id === id)) return;
    const requested = this.ctx.currentTime;
    // Skip a late network response once its navigation event has passed.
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
      source.start(Math.max(this.ctx.currentTime, this.quietAt));
      this.current = source;
      this.fade = fade;
    }).catch(() => { /* An unavailable preview must never interrupt navigation. */ });
  }
}
