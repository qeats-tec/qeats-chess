import JSZip from 'jszip';
import { loadFullStockfishWasm } from './loadFullWasm';

const EXTENSION_TEXT_FILES = [
  'manifest.json',
  'background.js',
  'content.js',
  'offscreen.html',
  'offscreen.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'chess-lite.js',
];

const EXTENSION_BINARY_FILES = [
  'icons/icon16.png',
  'icons/icon48.png',
  'icons/icon128.png',
];

const LITE_ENGINE_FILES = [
  { src: '/engine/stockfish-19-lite-single.js', dest: 'engine/stockfish-19-lite-single.js', binary: false },
  { src: '/engine/stockfish-19-lite-single.wasm', dest: 'engine/stockfish-19-lite-single.wasm', binary: true },
];

export async function downloadExtensionZip(liteOnly = false): Promise<void> {
  const zip = new JSZip();

  const tasks: Promise<void>[] = [
    ...EXTENSION_TEXT_FILES.map(async (relPath) => {
      const res = await fetch(`/extension/${relPath}`);
      if (!res.ok) throw new Error(`${relPath} alınamadı (${res.status})`);
      zip.file(relPath, await res.text());
    }),
    ...EXTENSION_BINARY_FILES.map(async (relPath) => {
      const res = await fetch(`/extension/${relPath}`);
      if (!res.ok) throw new Error(`${relPath} alınamadı (${res.status})`);
      zip.file(relPath, await res.arrayBuffer());
    }),
    ...LITE_ENGINE_FILES.map(async (item) => {
      const res = await fetch(item.src);
      if (!res.ok) throw new Error(`${item.dest} alınamadı (${res.status})`);
      if (item.binary) {
        zip.file(item.dest, await res.arrayBuffer());
      } else {
        zip.file(item.dest, await res.text());
      }
    }),
  ];

  if (!liteOnly) {
    tasks.push(
      (async () => {
        const jsRes = await fetch('/engine/stockfish-19-single.js');
        if (!jsRes.ok) throw new Error(`engine/stockfish-19-single.js alınamadı (${jsRes.status})`);
        zip.file('engine/stockfish-19-single.js', await jsRes.text());

        const wasmBytes = await loadFullStockfishWasm();
        zip.file('engine/stockfish-19-single.wasm', wasmBytes);
      })()
    );
  }

  await Promise.all(tasks);

  // STORE avoids freezing the browser tab when packing the 95MB WASM binary
  const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = liteOnly
    ? 'HamlePusula-Chrome-Uzantisi-Lite.zip'
    : 'HamlePusula-Chrome-Uzantisi-TamGuc.zip';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
