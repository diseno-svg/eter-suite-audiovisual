// Prueba de reinicio: sube un archivo, reinicia el servidor y verifica que la entrega sigue ahí.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eter-restart-'));
const PORT = 3999, base = `http://localhost:${PORT}`;
const arrancar = async () => {
  const p = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, DATA_DIR, PORT }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { try { await fetch(base + '/api/referencias'); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  return p;
};
const login = async (b) => (await (await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json()).token;
let srv = await arrancar();
try {
  let tok = await login({ sede: 'Valencia', pin: '2222' });
  const tareas = await (await fetch(base + '/api/tareas', { headers: { Authorization: 'Bearer ' + tok } })).json();
  const f = new FormData(); f.append('tarea_id', tareas[0].id); f.append('files', new Blob(['persistencia']), 'p.mp4');
  const up = await (await fetch(base + '/api/repositorio/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + tok }, body: f })).json();
  const arc = up.docs[0].arc;
  srv.kill(); await new Promise((r) => setTimeout(r, 500));
  srv = await arrancar();
  tok = await login({ sede: 'Valencia', pin: '2222' });
  const ent = await (await fetch(base + '/api/entregas', { headers: { Authorization: 'Bearer ' + tok } })).json();
  assert.ok(ent.some((d) => d.arc === arc), 'la entrega sobrevive al reinicio');
  const t2 = (await (await fetch(base + '/api/tareas', { headers: { Authorization: 'Bearer ' + tok } })).json()).find((x) => x.id === tareas[0].id);
  assert.ok(t2.arcs.includes(arc));
  console.log('✅ Persistencia tras reinicio OK:', arc);
} catch (e) { console.error('❌', e); process.exitCode = 1; } finally { srv.kill(); }
