/**
 * The sound of a firework burst, made with the Web Audio API rather than loaded from a file, so there is
 * nothing to download and the page still works opened from the disk. Each bang is three layers:
 *   - a low thump: a sine wave sliding down in pitch
 *   - the boom: a burst of noise through a filter that closes, so it goes from bright to dull
 *   - the crackle: dozens of tiny, high clicks scattered over the next second, as the sparks burn out
 *
 * Browsers only let a page make sound after the player has clicked, tapped or pressed a key, so the audio
 * starts on the first of those. Until then bang() is silent.
 */
export class FireworkSound {
  private static readonly VOLUME = 0.5;
  private static readonly CRACKLES = 40;

  private context: AudioContext | null = null;
  private output: GainNode | null = null;
  /** One second of white noise, shared by every bang: the raw material for the boom and the crackle. */
  private noise: AudioBuffer | null = null;

  constructor() {
    const unlock = () => this.unlock();
    for (const type of ["pointerdown", "keydown"]) addEventListener(type, unlock, { capture: true });
  }

  /** One firework bang. Each sounds a little different: a random pitch, and random crackles. */
  bang(): void {
    const context = this.context;
    if (!context || !this.output || context.state !== "running") return;
    const now = context.currentTime;
    const pitch = 0.8 + Math.random() * 0.4;
    this.thump(now, pitch);
    this.boom(now, pitch);
    for (let i = 0; i < FireworkSound.CRACKLES; i++) {
      // Most crackles come soon after the bang, fewer later, as the sparks die out.
      this.crackle(now + 0.15 + Math.pow(Math.random(), 1.6) * 1.1);
    }
  }

  /** Creates the audio (or wakes it up again) during a click or key press, when the browser allows it. */
  private unlock(): void {
    if (!this.context) {
      this.context = new AudioContext();
      this.output = this.context.createGain();
      this.output.gain.value = FireworkSound.VOLUME;
      this.output.connect(this.context.destination);
      this.noise = this.makeNoise(this.context);
    }
    if (this.context.state === "suspended") void this.context.resume();
  }

  private makeNoise(context: AudioContext): AudioBuffer {
    const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    return buffer;
  }

  private thump(at: number, pitch: number): void {
    const context = this.context!;
    const oscillator = context.createOscillator();
    oscillator.frequency.setValueAtTime(140 * pitch, at);
    oscillator.frequency.exponentialRampToValueAtTime(40, at + 0.35);
    const gain = this.envelope(at, 0.9, 0.4);
    oscillator.connect(gain);
    oscillator.start(at);
    oscillator.stop(at + 0.45);
  }

  private boom(at: number, pitch: number): void {
    const context = this.context!;
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2500 * pitch, at);
    filter.frequency.exponentialRampToValueAtTime(150, at + 0.7);
    const gain = this.envelope(at, 0.8, 0.8);
    filter.connect(gain);
    this.playNoise(at, 0.9, filter);
  }

  private crackle(at: number): void {
    const context = this.context!;
    const filter = context.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 2500 + Math.random() * 3000;
    const gain = this.envelope(at, 0.15 + Math.random() * 0.35, 0.02 + Math.random() * 0.03);
    filter.connect(gain);
    this.playNoise(at, 0.06, filter);
  }

  /** A gain node, connected to the output, that jumps to `peak` at `at` and dies away over `length` seconds. */
  private envelope(at: number, peak: number, length: number): GainNode {
    const gain = this.context!.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    gain.connect(this.output!);
    return gain;
  }

  /** Plays `seconds` of noise, from a random place in the noise buffer, into `into`. */
  private playNoise(at: number, seconds: number, into: AudioNode): void {
    const source = this.context!.createBufferSource();
    source.buffer = this.noise;
    source.connect(into);
    source.start(at, Math.random() * (1 - seconds), seconds);
  }
}
