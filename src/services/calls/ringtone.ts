/** A generated ring, so there is no audio file to download. Browsers stay
 * silent until you have interacted with the page at least once. */
let stop: (() => void) | null = null;

export function ring(incoming: boolean) {
  silence();
  const context = new AudioContext();
  const beep = () => {
    for (const [offset, frequency] of incoming ? [[0, 660], [0.25, 880]] : [[0, 440]]) {
      const tone = context.createOscillator();
      const volume = context.createGain();
      const at = context.currentTime + offset;
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(incoming ? 0.2 : 0.05, at + 0.03);
      volume.gain.linearRampToValueAtTime(0, at + (incoming ? 0.22 : 0.8));
      tone.connect(volume).connect(context.destination);
      tone.start(at);
      tone.stop(at + 1);
    }
    if (incoming) navigator.vibrate?.([300, 150, 300]);
  };
  context.resume().catch(() => {});
  beep();
  const timer = setInterval(beep, incoming ? 1800 : 3000);
  stop = () => {
    clearInterval(timer);
    navigator.vibrate?.(0);
    context.close().catch(() => {});
  };
}

export function silence() {
  stop?.();
  stop = null;
}
