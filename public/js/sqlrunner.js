// Runs SQLite in the browser (sql.js, WebAssembly) on the practice databases,
// so a student's query can be executed and compared with the reference query.

let enginePromise = null;
const databases = new Map();

function engine() {
  enginePromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'vendor/sql-wasm.js';
    script.onload = () => window.initSqlJs({ locateFile: (f) => `vendor/${f}` }).then(resolve, reject);
    script.onerror = () => reject(new Error('Could not load the SQL engine.'));
    document.head.append(script);
  });
  return enginePromise;
}

async function gunzip(bytes) {
  // Some hosts decompress .gz transparently; only gunzip when the gzip magic number is there.
  if (!(bytes[0] === 0x1f && bytes[1] === 0x8b)) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function download(file) {
  const compressed = typeof DecompressionStream !== 'undefined';
  const res = await fetch(compressed ? `data/${file}.gz` : `data/${file}`);
  if (!res.ok) throw new Error(`Could not download ${file} (${res.status}).`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  return compressed ? gunzip(bytes) : bytes;
}

/** Open (and cache) a practice database by file name. */
export function openDb(file) {
  if (!databases.has(file)) {
    const p = Promise.all([engine(), download(file)]).then(([SQL, bytes]) => new SQL.Database(bytes));
    p.catch(() => databases.delete(file)); // allow a retry after a failed download
    databases.set(file, p);
  }
  return databases.get(file);
}

/** Run one statement and return { columns, rows }. Throws with SQLite's own message. */
export function runQuery(db, sql) {
  const res = db.exec(sql);
  if (!res.length) return { columns: [], rows: [] };
  const last = res[res.length - 1];
  return { columns: last.columns, rows: last.values };
}

/** Tables with their columns, for the schema panel. */
export function schemaOf(db) {
  const tables = runQuery(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").rows.map((r) => r[0]);
  return tables.map((name) => ({
    name,
    columns: runQuery(db, `PRAGMA table_info("${name.replace(/"/g, '""')}")`).rows.map((r) => ({ name: r[1], type: r[2] })),
  }));
}
