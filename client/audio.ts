export class Audio {
  context?: AudioContext;
  volume = 0.45;
  unlock() {
    this.context ??= new AudioContext();
    void this.context.resume();
  }
  play(kind: string, pan = 0) {
    if (!this.context || this.context.state !== "running" || this.volume === 0)
      return;
    const c = this.context,
      o = c.createOscillator(),
      g = c.createGain(),
      p = c.createStereoPanner();
    const presets: Record<string, [number, number, OscillatorType]> = {
      step: [80, 0.06, "triangle"],
      ability: [420, 0.35, "sine"],
      capture: [180, 0.3, "sawtooth"],
      warning: [560, 0.22, "sine"],
      exposure: [800, 0.5, "sawtooth"],
      win: [660, 0.5, "triangle"],
      click: [300, 0.06, "sine"],
    };
    const [freq, duration, type] = presets[kind] ?? presets.click;
    o.type = type;
    o.frequency.setValueAtTime(freq, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(
      kind === "ability" ? 900 : freq * 0.55,
      c.currentTime + duration,
    );
    g.gain.setValueAtTime(
      this.volume * (kind === "step" ? 0.12 : 0.16),
      c.currentTime,
    );
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + duration);
    p.pan.value = Math.max(-1, Math.min(1, pan));
    o.connect(g);
    g.connect(p);
    p.connect(c.destination);
    o.start();
    o.stop(c.currentTime + duration);
    o.onended = () => {
      o.disconnect();
      g.disconnect();
      p.disconnect();
    };
  }
}
