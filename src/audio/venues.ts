import { CIRCUITS } from '../track/circuits';

/** One foreground preview. The clips already contain the attack and natural tail. */
export class VenueSounds {
  private readonly cache = new Map<string, Promise<AudioBuffer>>();
  private current?: AudioBufferSourceNode;
  private fade?: GainNode;
  private revision = 0;

  constructor(private ctx: AudioContext, private output: GainNode, private load = async (id: string) => {
    const response = await fetch(import.meta.env.BASE_URL + 'venues/' + id + '.mp3');
    if (!response.ok) throw new Error('Missing venue ' + id);
    return ctx.decodeAudioData(await response.arrayBuffer());
  }) {}

  play(id: string | null) {
    const revision = ++this.revision;
    if (this.current && this.fade) {
      const t = this.ctx.currentTime;
      this.fade.gain.setTargetAtTime(0, t, 0.024);
      this.current.stop(t + 0.13);
      this.current = this.fade = undefined;
    }
    if (!id || !CIRCUITS.some(c => c.id === id)) return;
    let clip = this.cache.get(id);
    if (!clip) {
      clip = this.load(id);
      this.cache.set(id, clip);
      void clip.catch(() => this.cache.delete(id));
    }
    // Give the move click a head start and coalesce fast repeats even on cache hits.
    void Promise.all([clip, new Promise(r => setTimeout(r, 65))]).then(([buffer]) => {
      if (revision !== this.revision) return;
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
