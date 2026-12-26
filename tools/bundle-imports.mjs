import esbuild from "esbuild";
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8");
const pdf = "node_modules/pdfjs-dist";

function files(folder, allowed) {
  const path = `${pdf}/${folder}`;
  return Object.fromEntries(readdirSync(path).sort().filter(name => allowed.test(name))
    .map(name => [name, readFileSync(`${path}/${name}`).toString("base64")]));
}

const embedded = {
  cmaps: files("cmaps", /\.bcmap$/i),
  fonts: files("standard_fonts", /\.(pfb|ttf)$/i),
  wasm: files("wasm", /\.wasm$/i),
};
const vendored = {
  name: "replay-document-resources",
  setup(build) {
    build.onResolve({ filter: /^replay-embedded-pdf-data$/ }, args => ({ path: args.path, namespace: "replay-local" }));
    build.onLoad({ filter: /.*/, namespace: "replay-local" }, () => ({
      contents: Object.entries(embedded).map(([name, values]) => `export const ${name} = ${JSON.stringify(values)};`).join("\n"),
      loader: "js",
    }));
    build.onResolve({ filter: /^(node:|@napi-rs\/canvas$)/ }, args => ({ path: args.path, namespace: "replay-browser-only" }));
    build.onLoad({ filter: /.*/, namespace: "replay-browser-only" }, () => ({ contents: "export default {};", loader: "js" }));
  },
};

await esbuild.build({
  entryPoints: ["src/import-libs.mjs"],
  outfile: ".build-cache/import-libs.js",
  bundle: true,
  globalName: "ReplayImportLibs",
  platform: "browser",
  format: "iife",
  target: ["chrome110", "safari16.4"],
  define: { process: "undefined", "import.meta.url": '""' },
  legalComments: "inline",
  charset: "utf8",
  minify: true,
  plugins: [vendored],
});

const licenses = [
  ["PDF.js 5.4.624", `${pdf}/LICENSE`, "https://github.com/mozilla/pdf.js"],
  ["PDF.js embedded Adobe CMaps", `${pdf}/cmaps/LICENSE`, "https://github.com/adobe-type-tools/cmap-resources"],
  ["PDF.js embedded Foxit fonts", `${pdf}/standard_fonts/LICENSE_FOXIT`, "https://github.com/mozilla/pdf.js/tree/master/external/standard_fonts"],
  ["PDF.js embedded Liberation fonts", `${pdf}/standard_fonts/LICENSE_LIBERATION`, "https://github.com/liberation-fonts/liberation-fonts"],
  ...readdirSync(`${pdf}/wasm`).filter(name => name.startsWith("LICENSE")).sort()
    .map(name => [`PDF.js WASM · ${name}`, `${pdf}/wasm/${name}`, "https://github.com/mozilla/pdf.js"]),
  ["fflate 0.8.2", "node_modules/fflate/LICENSE", "https://github.com/101arrowz/fflate"],
  ["parse5 7.3.0", "node_modules/parse5/LICENSE", "https://github.com/inikulin/parse5"],
  ["entities", "node_modules/entities/LICENSE", "https://github.com/fb55/entities"],
];
mkdirSync(".build-cache", { recursive: true });
writeFileSync(".build-cache/document-licenses.md",
  "# 文档预览依赖与授权\n\n" +
  licenses.map(([name, path, url]) => [
    "## " + name, "", url, "", "```text",
    read(path).trim().split(/\r?\n/).map(line => line.trimEnd()).join("\n"),
    "```", "",
  ].join("\n")).join("\n"));
