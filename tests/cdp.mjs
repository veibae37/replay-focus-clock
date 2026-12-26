import { readFile, writeFile } from "node:fs/promises";

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export async function wait(check, label, attempts = 80) {
  for (let i = 0; i < attempts; i++) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      if (i === attempts - 1) throw error;
    }
    await sleep(100);
  }
  throw Error(label);
}
export async function connect(profile) {
  const address = await wait(async () => {
    const [port] = (await readFile(profile + "/DevToolsActivePort", "utf8")).split(/\r?\n/);
    return (await (await fetch("http://127.0.0.1:" + port + "/json/version")).json()).webSocketDebuggerUrl;
  }, "无法连接隔离的测试进程", 150);
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener("message", event => {
    const result = JSON.parse(event.data);
    const callback = pending.get(result.id);
    if (callback) callback(result);
  });
  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timeout = setTimeout(() => { pending.delete(id); reject(Error(method + " 超时")); }, 7500);
      pending.set(id, reply => {
        clearTimeout(timeout);
        pending.delete(id);
        if (reply.error) reject(Error(method + ": " + reply.error.message));
        else resolve(reply.result);
      });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  return { send, close: () => socket.close() };
}

export async function attach(browser, targetId) {
  const { sessionId } = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  await send("Page.enable");
  async function js(expression) {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw Error(result.description ?? exceptionDetails.text);
    return result.value;
  }
  async function click(selector, touch = false) {
    const point = await js(`(() => {
      const element = document.querySelector(${JSON.stringify(selector)});
      element.scrollIntoView({ block: "center" });
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) throw Error("控件不可见 " + ${JSON.stringify(selector)});
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    })()`);
    if (touch) {
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 });
    }
  }
  const getText = selector => js(`document.querySelector(${JSON.stringify(selector)}).textContent`);
  const fill = (selector, value) => js(`void (document.querySelector(${JSON.stringify(selector)}).value = ${JSON.stringify(value)})`);
  const select = (selector, value) => js(`(() => {
    const node = document.querySelector(${JSON.stringify(selector)});
    node.value = ${JSON.stringify(value)};
    node.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  const screenshot = async path => {
    const result = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    await writeFile(path, Buffer.from(result.data, "base64"));
  };
  async function fileInput(selector, files) {
    const { root } = await send("DOM.getDocument");
    const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector });
    await send("DOM.setFileInputFiles", { nodeId, files });
  }
  return { targetId, send, js, click, getText, fill, select, screenshot, fileInput };
}

export const watchAudio = `
  globalThis.testSounds = [];
  const gainPeaks = new WeakMap();
  const trackGain = (param, val) => {
    const prev = gainPeaks.get(param) ?? 0;
    if (val > prev) gainPeaks.set(param, val);
  };
  const origSetVal = AudioParam.prototype.setValueAtTime;
  const parameterValues = new WeakMap();
  AudioParam.prototype.setValueAtTime = function (value, at) {
    parameterValues.set(this, value);
    trackGain(this, value);
    return origSetVal.call(this, value, at);
  };
  const origLinRamp = AudioParam.prototype.linearRampToValueAtTime;
  AudioParam.prototype.linearRampToValueAtTime = function (value, at) {
    trackGain(this, value);
    return origLinRamp.call(this, value, at);
  };
  const origExpRamp = AudioParam.prototype.exponentialRampToValueAtTime;
  AudioParam.prototype.exponentialRampToValueAtTime = function (value, at) {
    trackGain(this, value);
    return origExpRamp.call(this, value, at);
  };
  const nodeGain = new WeakMap();
  const origConnect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (dest && dest.gain && typeof dest.gain.setValueAtTime === "function") nodeGain.set(this, dest.gain);
    return origConnect.call(this, dest, ...rest);
  };
  const startSound = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when = 0, ...args) {
    const buffer = this.buffer;
    const data = buffer.getChannelData(0);
    let signature = 0;
    let rawPeak = 0;
    for (let i = 0; i < data.length; i++) {
      const a = Math.abs(data[i]);
      if (a > rawPeak) rawPeak = a;
      if (i % 5 === 0) signature += data[i] * (i + 1);
    }
    const gParam = nodeGain.get(this);
    const gainPeak = (gParam && (gainPeaks.get(gParam) || gParam.value)) || 1;
    testSounds.push({
      kind: "wav",
      length: data.length,
      rate: buffer.sampleRate,
      duration: buffer.duration,
      when,
      rawPeak,
      gainPeak,
      outPeak: rawPeak * gainPeak,
      signature,
    });
    return startSound.call(this, when, ...args);
  };
  const startTone = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (when = 0, ...args) {
    const gParam = nodeGain.get(this);
    const gainPeak = (gParam && (gainPeaks.get(gParam) || gParam.value)) || 0.17;
    testSounds.push({
      kind: "sine",
      type: this.type,
      frequency: parameterValues.get(this.frequency) ?? this.frequency.value,
      duration: 0.17,
      when,
      gainPeak,
      outPeak: gainPeak,
    });
    return startTone.call(this, when, ...args);
  };
`;
