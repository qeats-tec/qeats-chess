const FULL_WASM_PARTS = [
  '/engine/stockfish-19-single.wasm.0',
  '/engine/stockfish-19-single.wasm.1',
  '/engine/stockfish-19-single.wasm.2',
  '/engine/stockfish-19-single.wasm.3',
  '/engine/stockfish-19-single.wasm.4',
];

const TOTAL_EXPECTED_BYTES = 99169054;

let cachedBytes: Uint8Array | null = null;
let inflightPromise: Promise<Uint8Array> | null = null;

export async function loadFullStockfishWasm(
  onProgress?: (percent: number) => void
): Promise<Uint8Array> {
  if (cachedBytes) {
    onProgress?.(100);
    return cachedBytes;
  }
  if (inflightPromise) {
    return inflightPromise;
  }

  inflightPromise = (async () => {
    let loadedBytes = 0;
    const buffers = await Promise.all(
      FULL_WASM_PARTS.map(async (url) => {
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error(`${url} indirilemedi (HTTP ${res.status})`);
        }
        const buf = await res.arrayBuffer();
        loadedBytes += buf.byteLength;
        onProgress?.(Math.min(99, Math.round((loadedBytes / TOTAL_EXPECTED_BYTES) * 100)));
        return new Uint8Array(buf);
      })
    );

    const totalLen = buffers.reduce((sum, b) => sum + b.byteLength, 0);
    const merged = new Uint8Array(totalLen);
    let offset = 0;
    for (const part of buffers) {
      merged.set(part, offset);
      offset += part.byteLength;
    }

    cachedBytes = merged;
    onProgress?.(100);
    return merged;
  })();

  try {
    return await inflightPromise;
  } catch (err) {
    inflightPromise = null;
    throw err;
  }
}
