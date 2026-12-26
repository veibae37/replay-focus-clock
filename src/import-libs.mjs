import { getDocument, PDFWorker } from "pdfjs-dist/legacy/build/pdf.mjs";
import { WorkerMessageHandler } from "pdfjs-dist/legacy/build/pdf.worker.mjs";
import { unzipSync } from "fflate";
import { parse } from "parse5";
import { cmaps, fonts, wasm } from "replay-embedded-pdf-data";

export { unzipSync };
export const parseHtml = parse;

function binary(table, name) {
  if (!Object.hasOwn(table, name)) throw new Error("PDF resource not bundled: " + name);
  return Uint8Array.from(atob(table[name]), character => character.charCodeAt(0));
}

class ReplayCMapReader {
  async fetch({ name }) {
    return { cMapData: binary(cmaps, name + ".bcmap"), isCompressed: true, compressionType: 1 };
  }
}

class ReplayFontReader {
  async fetch({ filename }) { return binary(fonts, filename); }
}

class ReplayWasmReader {
  async fetch({ filename }) { return binary(wasm, filename); }
}

export function openPdf(bytes, ownerDocument = document) {
  const channel = new MessageChannel();
  WorkerMessageHandler.initializeFromPort(channel.port1);
  channel.port1.start();
  channel.port2.start();
  const worker = new PDFWorker({ port: channel.port2, verbosity: 0 });
  const task = getDocument({
    data: new Uint8Array(bytes).slice(),
    ownerDocument, worker, verbosity: 0,
    enableXfa: false, isEvalSupported: false, useWorkerFetch: false,
    useSystemFonts: true, maxImageSize: 52000000, canvasMaxAreaInBytes: 160000000,
    isOffscreenCanvasSupported: false, isImageDecoderSupported: false,
    CMapReaderFactory: ReplayCMapReader, StandardFontDataFactory: ReplayFontReader, WasmFactory: ReplayWasmReader,
  });
  let closing;
  return {
    promise: task.promise,
    close() {
      closing ??= task.destroy().finally(() => {
        worker.destroy();
        channel.port1.close();
        channel.port2.close();
      }).catch(() => {});
      return closing;
    },
  };
}
