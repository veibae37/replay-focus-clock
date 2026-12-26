const ReplayAudio = (() => {
  const original = "original";
  const randomKey = "random";

  const originalClip = Object.freeze({ id: original, label: "原版短音" });
  const allClips = () => [originalClip, ...ReplayClips];
  const isKnown = id => id === original || ReplayClips.some(clip => clip.id === id);

  function restore(saved) {
    const selection = saved?.selection;
    return {
      selection: isKnown(selection) ? selection : randomKey,
      last: isKnown(saved?.last) ? saved.last : null,
    };
  }

  function choose(state, random) {
    if (state.selection === original) return originalClip;
    if (state.selection !== randomKey) return ReplayClips.find(clip => clip.id === state.selection) ?? originalClip;
    const pool = allClips().filter(clip => clip.id !== state.last);
    return pool[Math.floor(random() * pool.length)];
  }

  function create(win) {
    const AudioContext = win.AudioContext ?? win.webkitAudioContext;
    const buffers = new Map();
    let context;
    let playing;
    let generation = 0;

    function unlock() {
      if (!AudioContext) return Promise.resolve(false);
      try {
        context ??= new AudioContext();
        if (context.state === "running") return Promise.resolve(true);
        return context.resume().then(() => context.state === "running", () => false);
      } catch {
        return Promise.resolve(false);
      }
    }

    function stop() {
      generation++;
      if (playing) {
        try { playing.stop(); } catch { /* 已播放完毕。 */ }
        playing = null;
      }
    }

    function decode(clip) {
      if (!buffers.has(clip.id)) {
        const bytes = Uint8Array.from(win.atob(clip.wav), character => character.charCodeAt(0));
        const pending = new Promise((resolve, reject) => context.decodeAudioData(bytes.buffer, resolve, reject));
        buffers.set(clip.id, pending);
        pending.catch(() => buffers.delete(clip.id));
      }
      return buffers.get(clip.id);
    }

    async function play(clip, preview, allowed) {
      stop();
      const request = generation;
      if (!await unlock()) return false;
      if (context?.state !== "running" || request !== generation || !allowed()) return false;
      const gain = context.createGain();
      const now = context.currentTime;
      try {
        if (clip.id === original) {
          const tone = context.createOscillator();
          tone.type = "sine";
          tone.frequency.setValueAtTime(740, now);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.exponentialRampToValueAtTime(0.17, now + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
          tone.connect(gain).connect(context.destination);
          playing = tone;
          tone.start(now);
          tone.stop(now + 0.17);
        } else {
          const buffer = await decode(clip);
          if (request !== generation || context.state !== "running" || !allowed()) return false;
          const source = context.createBufferSource();
          source.buffer = buffer;
          gain.gain.value = 0.55;
          source.connect(gain).connect(context.destination);
          playing = source;
          source.start();
        }
        const source = playing;
        source.onended = () => {
          source.disconnect();
          gain.disconnect();
          if (playing === source) playing = null;
        };
        return true;
      } catch {
        return false;
      }
    }

    function close() {
      stop();
      context?.close().catch(() => {});
    }

    return { unlock, play, stop, close };
  }

  return { restore, choose, create, clips: () => ReplayClips, allClips };
})();
