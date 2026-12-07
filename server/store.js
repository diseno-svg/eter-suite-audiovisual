// Persistencia local en archivo JSON (escritura atómica). Sobrevive a reinicios y apagados.
// Sustituible por SQLite / Cloud SQL sin tocar el resto del servidor.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR || path.join(root, 'data');
const FILE = path.join(DATA_DIR, 'db.json');

export const db = { tareas: null, piezas: null, docs: [], albumes: [], seq: 100, pins: null, audit: [] };

try {
  if (fs.existsSync(FILE)) Object.assign(db, JSON.parse(fs.readFileSync(FILE, 'utf8')));
} catch (e) {
  // Archivo corrupto: se conserva copia y se arranca limpio en vez de perder datos en silencio.
  fs.copyFileSync(FILE, FILE + '.corrupto-' + Date.now());
  console.error('db.json ilegible, copia guardada:', e.message);
}

export function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
  // Respaldo rotativo diario
  const bak = path.join(DATA_DIR, `backup-${new Date().toISOString().slice(0, 10)}.json`);
  if (!fs.existsSync(bak)) fs.copyFileSync(FILE, bak);
}
