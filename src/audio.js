const ReplayAudio = (() => {
  const original = "original";
  const randomKey = "random";
  const fixedProfile = Object.freeze({
    wavGain: 0.55,
    sineGain: 0.17,
    pattern: Object.freeze([Object.freeze({ offset: 0, scale: 1 })]),
  });
  const randomProfile = Object.freeze({
    // +5.53 dB over 0.55 for WAV (peak ~0.273 / -11.3 dBFS), +5.49 dB over 0.17 for 740 Hz sine (peak 0.32 / -9.9 dBFS)
    wavGain: 1.04,
    sineGain: 0.32,
    // Rhythmic 2+2 phrase spanning ~1.60-1.73 s across all 21 clips with >= 190 ms clean silence between hits
    pattern: Object.freeze([
      Object.freeze({ offset: 0, scale: 0.92 }),
      Object.freeze({ offset: 0.36, scale: 1 }),
      Object.freeze({ offset: 1.12, scale: 0.96 }),
      Object.freeze({ offset: 1.56, scale: 1 }),
    ]),
  });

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

  function profileFor(randomMode) {
    return randomMode ? randomProfile : fixedProfile;
  }

  function bufferPeak(buffer) {
    let peak = 0;
    const channels = buffer.numberOfChannels || 1;
    for (let ch = 0; ch < channels; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < data.length; i++) {
        const value = Math.abs(data[i]);
        if (value > peak) peak = value;
      }
    }
    return peak;
  }

  function create(win) {
    const AudioContext = win.AudioContext ?? win.webkitAudioContext;
    const buffers = new Map();
    let context;
    let activeSources = [];
    let activeMaster = null;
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
      const master = activeMaster;
      activeMaster = null;
      const sources = activeSources;
      activeSources = [];
      if (master && context) {
        try {
          const t = context.currentTime;
          master.gain.cancelScheduledValues(t);
          master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), t);
          master.gain.linearRampToValueAtTime(0.0001, t + 0.01);
        } catch { /* 已关闭。 */ }
      }
      for (const source of sources) {
        try { source.stop(context ? context.currentTime + 0.012 : 0); } catch { /* 已播放完毕。 */ }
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

    async function play(clip, preview, allowed, options = {}) {
      stop();
      const request = generation;
      if (!await unlock()) return false;
      if (context?.state !== "running" || request !== generation || !allowed()) return false;
      const profile = profileFor(Boolean(options?.random));
      try {
        const buffer = clip.id === original ? null : await decode(clip);
        if (request !== generation || context.state !== "running" || !allowed()) return false;
        const now = context.currentTime + 0.005;
        const master = context.createGain();
        master.gain.setValueAtTime(1, now);
        master.connect(context.destination);
        const sources = [];
        const rawPeak = buffer ? Math.max(bufferPeak(buffer), 0.001) : 1;
        const maxSafeWavGain = 0.92 / rawPeak;

        for (const hit of profile.pattern) {
          const startAt = now + hit.offset;
          const gain = context.createGain();
          if (clip.id === original) {
            const tone = context.createOscillator();
            const peakGain = Math.min(0.92, profile.sineGain * hit.scale);
            tone.type = "sine";
            tone.frequency.setValueAtTime(740, startAt);
            gain.gain.setValueAtTime(0.001, startAt);
            gain.gain.exponentialRampToValueAtTime(peakGain, startAt + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.16);
            tone.connect(gain).connect(master);
            tone.start(startAt);
            tone.stop(startAt + 0.17);
            sources.push(tone);
            tone.onended = () => {
              tone.disconnect();
              gain.disconnect();
              const idx = activeSources.indexOf(tone);
              if (idx >= 0) activeSources.splice(idx, 1);
              if (!activeSources.length && activeMaster === master) {
                master.disconnect();
                activeMaster = null;
              }
            };
          } else {
            const source = context.createBufferSource();
            source.buffer = buffer;
            const targetGain = Math.min(profile.wavGain * hit.scale, maxSafeWavGain);
            const dur = buffer.duration;
            const fadeIn = Math.min(0.004, dur * 0.15);
            const fadeOut = Math.min(0.006, dur * 0.2);
            gain.gain.setValueAtTime(0.0001, startAt);
            gain.gain.linearRampToValueAtTime(targetGain, startAt + fadeIn);
            if (dur > fadeIn + fadeOut) {
              gain.gain.setValueAtTime(targetGain, startAt + dur - fadeOut);
              gain.gain.linearRampToValueAtTime(0.0001, startAt + dur);
            }
            source.connect(gain).connect(master);
            source.start(startAt);
            sources.push(source);
            source.onended = () => {
              source.disconnect();
              gain.disconnect();
              const idx = activeSources.indexOf(source);
              if (idx >= 0) activeSources.splice(idx, 1);
              if (!activeSources.length && activeMaster === master) {
                master.disconnect();
                activeMaster = null;
              }
            };
          }
        }
        activeMaster = master;
        activeSources = sources;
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

  return { restore, choose, create, clips: () => ReplayClips, allClips, fixedProfile, randomProfile, profileFor };
})();
