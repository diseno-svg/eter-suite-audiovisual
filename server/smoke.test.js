// Prueba end-to-end de la API: node server/smoke.test.js (Node >= 18)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ESTADOS } from '../shared/constants.js';
import { mp4, jpg } from './fixtures.js';

// Datos aislados: el test nunca toca el db.json real.
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'eter-test-'));
process.env.DATA_DIR = DATA_DIR;
const { app } = await import('./index.js');

const srv = app.listen(0);
const base = `http://localhost:${srv.address().port}`;
const call = async (m, p, body, tok, form) => {
  const r = await fetch(base + p, { method: m, headers: { ...(tok ? { Authorization: 'Bearer ' + tok } : {}), ...(form ? {} : { 'Content-Type': 'application/json' }) }, body: form || (body ? JSON.stringify(body) : undefined) });
  return { s: r.status, j: await r.json().catch(() => null) };
};
try {
  const bad = await call('POST', '/api/auth/login', { sede: 'Valencia', pin: '0000' });
  assert.equal(bad.s, 401);
  const pub = (await call('POST', '/api/auth/login', { email: 'carlos.mendoza@gmail.com' })).j;
  const cco = (await call('POST', '/api/auth/login', { sede: 'CCO', pin: '1234' })).j;
  assert.ok(pub.token && cco.token);

  const mine = (await call('GET', '/api/tareas', null, pub.token)).j;
  assert.ok(mine.every((t) => t.sede === 'Valencia'), 'visión túnel');
  assert.equal((await call('POST', '/api/mentor/guion', { curso: 'PPA' }, pub.token)).s, 403, 'publicista sin IA');

  const t = mine.find((x) => x.estado === ESTADOS.PENDIENTE);
  const form = new FormData();
  form.append('tarea_id', t.id);
  form.append('files', new Blob([Buffer.from('video-demo')]), 'crudo.mp4');
  const up = await call('POST', '/api/repositorio/upload', null, pub.token, form);
  assert.equal(up.s, 201);
  const arc = up.j.docs[0].arc;
  assert.match(arc, /^ARC-[0-9A-F]{10}$/);

  // Carga libre (sin tarea) y dedupe por SHA-256
  const mk = (extra, name = 'otro.mp4', body = 'video-demo') => { const f = new FormData(); Object.entries(extra).forEach(([k, v]) => f.append(k, v)); f.append('files', new Blob([Buffer.from(body)]), name); return f; };
  const libre = await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'GENERAL', tipo: 'Video', nota: 'x' }));
  assert.equal(libre.s, 201);
  assert.equal(libre.j.docs[0].duplicado, undefined);
  assert.equal(libre.j.docs[0].seccion, 'crudo', 'sin tarea = Flujo B (crudo)');
  assert.notEqual(libre.j.docs[0].arc, arc, 'mismo contenido pero otra sección → otro documento');
  assert.match(libre.j.docs[0].nombre_final, /^VLN_INSTITUCIONAL_VIDEO-CRUDO_/);
  assert.equal(libre.j.docs[0].estado_produccion, 'crudo_puro');
  const libre2 = await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'GENERAL', tipo: 'Video' }));
  assert.equal(libre2.j.docs[0].arc, libre.j.docs[0].arc, 'mismo contenido en la misma sección → mismo ARC');
  assert.equal(libre2.j.docs[0].duplicado, true);
  assert.equal((await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'XXX' }))).s, 400);

  // ---- Enrutamiento y rebautizo estricto ----
  const RAIZ = '30. DISEÑO/30.2.13 Contenido Audiovisual Publicitario/01_Pautas_Sedes_2026_2027';
  const d0 = up.j.docs[0];
  assert.match(d0.nombre_final, /^VLN_CIA_VIDEO-FINAL_\d{8}_[A-Z2-9]{5}\.mp4$/, 'Flujo A: entrega de pauta = FINAL');
  assert.equal(d0.ruta, `${RAIZ}/Valencia/02_Material_Terminado_Studio/Entregas_Sede`);
  assert.equal(d0.seccion, 'entrega');
  assert.equal(d0.nombre_original_origen, 'crudo.mp4');
  assert.equal(d0.estado_produccion, 'producido_sede');
  assert.equal(d0.vigencia_uso, 'activo_publicidad');
  assert.equal(d0.estrellas_calidad, null);
  assert.ok(fs.existsSync(path.join(DATA_DIR, 'storage', ...d0.ruta.split('/'), d0.nombre_final)), 'archivo físico en su carpeta');

  const foto = await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'GENERAL', tipo: 'Foto' }, 'IMG_0001 (1).JPEG', 'foto-demo'));
  assert.equal(foto.s, 201);
  assert.match(foto.j.docs[0].nombre_final, /^VLN_INSTITUCIONAL_FOTO-CRUDO_\d{8}_[A-Z2-9]{5}\.jpg$/);
  assert.equal(foto.j.docs[0].ruta, `${RAIZ}/Valencia/01_Crudo_Bruto/Fotos/Institucional`);
  assert.equal(foto.j.docs[0].nombre_original_origen, 'IMG_0001 (1).JPEG');
  const trav = await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'TMA' }, '../../escape.mp4', 'trav'));
  assert.equal(trav.j.docs[0].nombre_original_origen, 'escape.mp4', 'sin rutas en el nombre');
  assert.equal(trav.j.docs[0].ruta, `${RAIZ}/Valencia/01_Crudo_Bruto/Videos/TMA`);
  assert.equal((await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'TMA', tipo: 'Video' }, 'a.jpg', 'x1'))).s, 400, 'tipo declarado ≠ real');
  assert.equal((await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'TMA' }, 'a.exe', 'x2'))).s, 400, 'formato no permitido');

  // ---- Terminados de Studio ----
  const term = (extra, tok, name = 'final.mp4', body = 'final-demo') => { const f = new FormData(); Object.entries(extra).forEach(([k, v]) => f.append(k, v)); f.append('file', new Blob([Buffer.from(body)]), name); return call('POST', '/api/studio/terminado', null, tok, f); };
  const baseT = { sede: 'San Cristóbal', curso: 'ING', destino: 'Organico_Redes', estrellas: 4, confirmado_cco: 'true' };
  assert.equal((await term({ sede: 'San Cristóbal', curso: 'ING', destino: 'Organico_Redes', estrellas: 4 }, cco.token)).s, 400, 'RT-66: bloqueado sin confirmado_cco');
  assert.equal((await term(baseT, pub.token)).s, 403, 'publicista no aprueba terminados');
  const ok = await term(baseT, cco.token);
  assert.equal(ok.s, 201);
  const dt = ok.j.doc;
  assert.match(dt.nombre_final, /^SCI_ING_VIDEO-FINAL_\d{8}_[A-Z2-9]{5}\.mp4$/);
  assert.equal(dt.ruta, `${RAIZ}/San Cristobal/02_Material_Terminado_Studio/Organico_Redes`);
  assert.equal(dt.estado_produccion, 'producido_limpio');
  assert.equal(dt.estrellas_calidad, 4);
  assert.equal(ok.j.pieza.arc, dt.arc);
  assert.equal((await term({ ...baseT, destino: 'Otro' }, cco.token, 'f2.mp4', 'c2')).s, 400);
  assert.equal((await term({ ...baseT, estrellas: 9 }, cco.token, 'f3.mp4', 'c3')).s, 400);
  assert.equal((await call('POST', `/api/repositorio/${d0.arc}/estrellas`, { estrellas: 5 }, cco.token)).j.estrellas_calidad, 5);
  assert.equal((await call('POST', `/api/repositorio/${d0.arc}/estrellas`, { estrellas: 5 }, pub.token)).s, 403, 'publicista no califica');
  assert.equal((await call('POST', `/api/repositorio/${d0.arc}/estrellas`, { estrellas: 0 }, cco.token)).s, 400);

  // ---- Aprobar (entrega o crudo) para Meta Ads / Orgánico (con candado RT-66) ----
  assert.equal((await call('POST', '/api/studio/aprobar', { arc: d0.arc, destino: 'Pauta_Meta_Ads', confirmado_cco: true }, pub.token)).s, 403);
  const sinRT66 = await call('POST', '/api/studio/aprobar', { arc: d0.arc, destino: 'Pauta_Meta_Ads' }, cco.token);
  assert.equal(sinRT66.s, 400, 'RT-66 exige confirmación humana explícita');
  assert.equal(sinRT66.j.norma, 'RT-66');
  const ap = await call('POST', '/api/studio/aprobar', { arc: d0.arc, destino: 'Pauta_Meta_Ads', confirmado_cco: true }, cco.token);
  assert.equal(ap.s, 201);
  assert.equal(ap.j.doc.ruta, `${RAIZ}/Valencia/02_Material_Terminado_Studio/Pauta_Meta_Ads`);
  assert.match(ap.j.doc.nombre_final, /^VLN_CIA_VIDEO-FINAL_\d{8}_[A-Z2-9]{5}\.mp4$/);
  assert.equal(ap.j.doc.estado_produccion, 'producido_limpio');
  assert.equal(ap.j.doc.origen_arc, d0.arc);
  assert.equal(ap.j.doc.estrellas_calidad, 5, 'hereda las estrellas del origen');
  assert.ok(ap.j.pieza.copy && ap.j.pieza.copy !== 'Copy pendiente.', 'auto-genera caption al enviar al Publicador');
  assert.ok(ap.j.pieza.hook && ap.j.pieza.formato === 'Reel', 'auto-genera hook y formato');
  assert.equal((await call('POST', '/api/studio/aprobar', { arc: d0.arc, destino: 'Pauta_Meta_Ads', confirmado_cco: true }, cco.token)).j.doc.duplicado, true, 'no se aprueba dos veces al mismo destino');
  assert.equal((await call('POST', '/api/studio/aprobar', { arc: d0.arc, destino: 'Organico_Redes', confirmado_cco: true }, cco.token)).s, 201, 'sí a otro destino');
  assert.equal((await call('POST', '/api/studio/aprobar', { arc: d0.arc, destino: 'Otro', confirmado_cco: true }, cco.token)).s, 400);
  const crudoDoc = (await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'PPA', tipo: 'Video' }, 'b.mp4', 'crudo-unico'))).j.docs[0];
  assert.equal((await call('POST', '/api/studio/aprobar', { arc: crudoDoc.arc, destino: 'Organico_Redes', confirmado_cco: true }, cco.token)).s, 400, 'sin estrellas no se aprueba');
  const apc = await call('POST', '/api/studio/aprobar', { arc: crudoDoc.arc, destino: 'Organico_Redes', estrellas: 3, confirmado_cco: true }, cco.token);
  assert.equal(apc.s, 201);
  assert.equal(apc.j.doc.origen_seccion, 'crudo');
  const vis = (await call('GET', '/api/entregas', null, pub.token)).j;
  assert.ok(vis.every((d) => d.seccion !== 'terminado'), 'el publicista no ve el material terminado de Studio');

  // ---- Previsualización: ticket temporal para <video>/<img> ----
  const tk = (await call('POST', `/api/repositorio/${d0.arc}/ticket`, null, cco.token)).j;
  assert.match(tk.url, new RegExp(`^/doc/${d0.arc}\\?t=[0-9a-f]{32}$`));
  assert.equal(tk.tipo, 'Videos');
  const full = await fetch(base + tk.url);
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'video/mp4');
  const rango = await fetch(base + tk.url, { headers: { Range: 'bytes=0-3' } });
  assert.equal(rango.status, 206, 'soporta Range para buscar dentro del video');
  assert.equal((await fetch(base + `/doc/${d0.arc}`)).status, 401, 'sin ticket ni sesión');
  assert.equal((await fetch(base + `/doc/${d0.arc}?t=${'0'.repeat(32)}`)).status, 401, 'ticket inventado');
  const otra = (await call('POST', '/api/repositorio/upload', null, cco.token, mk({ curso: 'PPA', sede: 'Caracas' }, 'z.mp4', 'otra-sede'))).j.docs[0];
  assert.equal((await call('POST', `/api/repositorio/${otra.arc}/ticket`, null, pub.token)).s, 404, 'publicista no previsualiza otra sede');
  const tk2 = (await call('POST', `/api/repositorio/${otra.arc}/ticket`, null, cco.token)).j;
  assert.equal((await fetch(base + tk.url.replace(d0.arc, otra.arc))).status, 401, 'el ticket sirve solo para su documento');
  assert.equal((await fetch(base + tk2.url)).status, 200);

  // Códigos oficiales por sede (carga libre de CCO)
  const codigos = { Maracaibo: 'MAR', Margarita: 'PMV', 'San Cristóbal': 'SCI', Barquisimeto: 'BRM', Charallave: 'CHL', Caracas: 'CCS', Valencia: 'VLN', CCO: 'CCO' };
  let n = 0;
  for (const [sede, cod] of Object.entries(codigos)) {
    const r = await call('POST', '/api/repositorio/upload', null, cco.token, mk({ curso: 'PPA', sede }, 'c.mp4', 'cod-' + ++n));
    assert.match(r.j.docs[0].nombre_final, new RegExp(`^${cod}_PPA_VIDEO-CRUDO_`), sede);
  }

  const tras = (await call('GET', '/api/tareas', null, pub.token)).j.find((x) => x.id === t.id);
  assert.equal(tras.estado, ESTADOS.APROBADO, 'material final entregado directo');
  assert.ok(tras.arcs.includes(arc));
  const ent = (await call('GET', '/api/entregas', null, pub.token)).j;
  assert.ok(ent.length && ent.every((d) => d.sede === 'Valencia'), 'historial solo de su sede');
  assert.equal((await call('POST', '/api/airtable/tarea-status', { tarea_id: t.id, estado: ESTADOS.APROBADO }, pub.token)).s, 403, 'publicista no aprueba');
  assert.equal((await call('POST', '/api/airtable/tarea-status', { tarea_id: t.id, estado: ESTADOS.CORREGIR }, cco.token)).s, 400, 'feedback obligatorio');
  assert.equal((await call('POST', '/api/airtable/tarea-status', { tarea_id: t.id, estado: ESTADOS.APROBADO }, cco.token)).s, 200);

  assert.equal((await call('POST', '/api/mentor/guion', { curso: 'PPA' }, cco.token)).s, 200);
  assert.equal((await call('POST', '/api/higgsfield/generate', { prompt: 'Boeing al amanecer', modelo: 'Kling' }, cco.token)).s, 200);
  const pz = await call('POST', '/api/piezas', { titulo: 'x', dia: 0, hora: '18:00', copy: 'c', tags: '#t' }, cco.token);
  assert.equal((await call('POST', `/api/piezas/${pz.j.id}/publicado`, null, cco.token)).j.publicado.por, 'CCO Central');
  // ---- Gestor de tareas de CCO ----
  assert.equal(cco.user.nombre, 'CCO Central');
  assert.equal(cco.user.cargo, 'CCO Central (Todas las Sedes)');
  const nueva = await call('POST', '/api/tareas', { sede: 'Maracaibo', curso: 'RPA', corte: '2026-12-20', titulo: 'Drones en pista', shots: ['a', 'b', 'c'] }, cco.token);
  assert.equal(nueva.s, 201, 'CCO elige la sede destino');
  assert.equal(nueva.j.sede, 'Maracaibo');
  assert.equal((await call('POST', '/api/tareas', { sede: 'Marte', curso: 'RPA', corte: '2026-12-20', shots: ['a', 'b', 'c'] }, cco.token)).s, 400);
  assert.equal((await call('POST', '/api/tareas', { sede: 'Maracaibo', curso: 'RPA', corte: '2026-12-20', shots: ['a'] }, cco.token)).s, 400);
  assert.equal((await call('POST', '/api/tareas', { sede: 'CCO', curso: 'ESPECIAL', corte: '2026-12-24', shots: ['a', 'b', 'c'] }, cco.token)).s, 201, 'sede nacional CCO');
  const sinGuion = await call('POST', '/api/tareas', { sede: 'Valencia', curso: 'PPA', corte: '2026-12-05', shots: [] }, cco.token);
  assert.equal(sinGuion.s, 201, 'Shot List es opcional');
  assert.ok((await call('GET', '/api/tareas', null, pub.token)).j.some((x) => x.id === sinGuion.j.id), 'la tarea aparece en el itinerario de su sede');
  assert.equal((await call('POST', '/api/tareas', { sede: 'Valencia', curso: 'PPA', shots: [] }, cco.token)).s, 400, 'sin fecha no se crea (no saldría en el itinerario)');
  assert.equal((await call('PATCH', `/api/tareas/${nueva.j.id}`, { titulo: 'x' }, pub.token)).s, 403);
  const ed = await call('PATCH', `/api/tareas/${nueva.j.id}`, { titulo: 'Drones al amanecer', curso: 'TMA', corte: '2026-12-21 08:30', shots: ['uno', 'dos', 'tres', 'cuatro'], sede: 'Caracas' }, cco.token);
  assert.equal(ed.s, 200);
  assert.deepEqual([ed.j.titulo, ed.j.curso, ed.j.corte, ed.j.shots.length, ed.j.sede], ['Drones al amanecer', 'TMA', '2026-12-21 08:30', 4, 'Caracas']);
  assert.equal((await call('PATCH', `/api/tareas/${nueva.j.id}`, { corte: 'mañana' }, cco.token)).s, 400);
  assert.equal((await call('PATCH', `/api/tareas/${nueva.j.id}`, { shots: ['uno', 'dos'] }, cco.token)).s, 400);
  assert.equal((await call('PATCH', `/api/tareas/${nueva.j.id}`, { shots: [] }, cco.token)).s, 200, 'se puede dejar sin Shot List al editar');
  assert.equal((await call('POST', '/api/airtable/tarea-status', { tarea_id: nueva.j.id, estado: ESTADOS.EN_PROGRESO }, cco.token)).j.estado, ESTADOS.EN_PROGRESO);
  assert.equal((await call('POST', '/api/airtable/tarea-status', { tarea_id: nueva.j.id, estado: ESTADOS.RECHAZADO }, cco.token)).s, 400, 'Rechazado exige motivo');
  assert.equal((await call('POST', '/api/airtable/tarea-status', { tarea_id: nueva.j.id, estado: ESTADOS.RECHAZADO, feedback: 'sin permisos de vuelo' }, cco.token)).j.feedback, 'sin permisos de vuelo');
  assert.equal((await call('POST', '/api/airtable/tarea-status', { tarea_id: nueva.j.id, estado: ESTADOS.APROBADO }, cco.token)).j.feedback, '');
  assert.equal((await call('DELETE', `/api/tareas/${nueva.j.id}`, null, pub.token)).s, 403);
  assert.equal((await call('DELETE', `/api/tareas/${nueva.j.id}`, null, cco.token)).s, 200);
  assert.equal((await call('DELETE', `/api/tareas/${nueva.j.id}`, null, cco.token)).s, 404);
  assert.ok(!(await call('GET', '/api/tareas', null, cco.token)).j.some((x) => x.id === nueva.j.id));

  // ---- Dictamen técnico y aprobación en un clic ----
  const subir = async (buf, name, curso = 'PPA') => (await call('POST', '/api/repositorio/upload', null, cco.token, mk({ curso, sede: 'Valencia' }, name, buf))).j.docs[0];
  const analiza = async (arc) => (await call('POST', '/api/studio/analizar', { arc }, cco.token));
  const vertical = await subir(mp4({ ancho: 1080, alto: 1920, relleno: 11e6, sal: 1 }), 'v.mp4');
  const horiz = await subir(mp4({ ancho: 1920, alto: 1080, relleno: 11e6, sal: 2 }), 'h.mp4', 'TMA');
  const girado = await subir(mp4({ ancho: 1920, alto: 1080, giro: true, relleno: 11e6, sal: 3 }), 'g.mov');
  const flojo = await subir(mp4({ ancho: 1080, alto: 1920, relleno: 1000, sal: 4 }), 'f.mp4');
  const fotoH = await subir(jpg({ ancho: 4000, alto: 3000, sal: 1 }), 'h.jpg');
  const fotoV = await subir(jpg({ ancho: 3000, alto: 4000, sal: 2 }), 'v.jpg');
  assert.equal((await call('POST', '/api/studio/analizar', { arc: vertical.arc }, pub.token)).s, 403);
  const aV = (await analiza(vertical.arc)).j;
  assert.deepEqual([aV.formato.ancho, aV.formato.alto, aV.formato.orientacion, aV.formato.resolucion], [1080, 1920, 'vertical', '1080p']);
  assert.ok(Math.abs(aV.formato.duracion_s - 10) < 0.01);
  assert.equal(aV.estrellas_sugeridas, 4);
  assert.equal(aV.destino_sugerido, 'Pauta_Meta_Ads', 'vertical y ≥ 4★ → Meta Ads');
  assert.ok(['vertical', '9x16', '1080p', 'sede-valencia', 'curso-ppa', 'video'].every((e) => aV.etiquetas.includes(e)), 'etiquetas');
  assert.equal(aV.reconocimiento_visual, null, 'no se finge reconocimiento visual');
  const aH = (await analiza(horiz.arc)).j;
  assert.deepEqual([aH.formato.orientacion, aH.estrellas_sugeridas, aH.destino_sugerido], ['horizontal', 4, 'Organico_Redes']);
  assert.equal((await analiza(girado.arc)).j.formato.orientacion, 'vertical', 'respeta la rotación del video de celular');
  const aF = (await analiza(flojo.arc)).j;
  assert.deepEqual([aF.estrellas_sugeridas, aF.destino_sugerido], [3, 'Organico_Redes'], 'bitrate bajo resta una estrella');
  const aFH = (await analiza(fotoH.arc)).j;
  assert.deepEqual([aFH.formato.orientacion, aFH.estrellas_sugeridas, aFH.destino_sugerido], ['horizontal', 5, 'Organico_Redes']);
  assert.deepEqual([(await analiza(fotoV.arc)).j.estrellas_sugeridas, (await analiza(fotoV.arc)).j.destino_sugerido], [5, 'Pauta_Meta_Ads']);
  const sinDatos = (await analiza(libre.j.docs[0].arc)).j;
  assert.equal(sinDatos.estrellas_sugeridas, null);
  assert.equal((await call('POST', '/api/studio/aprobar-dictamen', { arc: libre.j.docs[0].arc, confirmado_cco: true }, cco.token)).s, 400, 'sin datos ni calificación no se aprueba solo');

  assert.equal((await call('POST', '/api/studio/aprobar-dictamen', { arc: vertical.arc, confirmado_cco: true }, pub.token)).s, 403);
  assert.equal((await call('POST', '/api/studio/aprobar-dictamen', { arc: vertical.arc }, cco.token)).s, 400, 'RT-66 bloquea aprobar-dictamen sin confirmación');
  const dict = await call('POST', '/api/studio/aprobar-dictamen', { arc: vertical.arc, confirmado_cco: true }, cco.token);
  assert.equal(dict.s, 201);
  assert.equal(dict.j.dictamen.destino, 'Pauta_Meta_Ads');
  assert.equal(dict.j.doc.ruta, `${RAIZ}/Valencia/02_Material_Terminado_Studio/Pauta_Meta_Ads`);
  assert.equal(dict.j.doc.dictamen_ia, true);
  assert.ok(dict.j.doc.etiquetas.includes('9x16'), 'las etiquetas viajan al terminado');
  const srcV = (await call('GET', '/api/entregas', null, cco.token)).j.find((d) => d.arc === vertical.arc);
  assert.deepEqual([srcV.estrellas_calidad, srcV.estrellas_origen], [4, 'ia']);
  // La calificación humana manda sobre la sugerida, y el destino se recalcula con ella.
  await call('POST', `/api/repositorio/${flojo.arc}/estrellas`, { estrellas: 5 }, cco.token);
  const dict2 = await call('POST', '/api/studio/aprobar-dictamen', { arc: flojo.arc, confirmado_cco: true }, cco.token);
  assert.deepEqual([dict2.j.dictamen.estrellas, dict2.j.dictamen.destino], [5, 'Pauta_Meta_Ads']);
  const dict3 = await call('POST', '/api/studio/aprobar-dictamen', { arc: horiz.arc, confirmado_cco: true }, cco.token);
  assert.equal(dict3.j.doc.ruta, `${RAIZ}/Valencia/02_Material_Terminado_Studio/Organico_Redes`, 'B-roll horizontal → orgánico');

  // Álbum público para alumnos: formatos (JPG/PNG/MP4/Original), ZIP masivo, aislamiento y revocación.
  const sharp = (await import('sharp')).default;
  const realPng = await sharp({ create: { width: 16, height: 16, channels: 3, background: { r: 11, g: 25, b: 44 } } }).png().toBuffer();
  const upPng = await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'TDC' }, 'grado.png', realPng));
  assert.equal(upPng.s, 201);
  const pngArc = upPng.j.docs[0].arc;

  const alb = await call('POST', '/api/albumes', { titulo: 'Grado Valencia TDC', arcs: [arc, pngArc] }, pub.token);
  assert.equal(alb.s, 201);
  assert.ok(alb.j.url.startsWith('/album/'));
  const pubAlb = await call('GET', `/api/public/album/${alb.j.codigo}`);
  assert.equal(pubAlb.s, 200);
  assert.equal(pubAlb.j.archivos.length, 2);
  assert.ok(pubAlb.j.zip_universal_url.includes('modo=universal'));
  assert.ok(pubAlb.j.zip_original_url.includes('modo=original'));
  const vidItem = pubAlb.j.archivos.find((x) => x.arc === arc);
  const imgItem = pubAlb.j.archivos.find((x) => x.arc === pngArc);
  assert.deepEqual(vidItem.formatos.map((f) => f.id), ['mp4', 'original']);
  assert.deepEqual(imgItem.formatos.map((f) => f.id), ['jpg', 'png', 'original']);

  // Transcodificación real PNG -> JPG
  const dlJpg = await fetch(base + imgItem.formatos.find((f) => f.id === 'jpg').url);
  assert.equal(dlJpg.status, 200);
  assert.ok((dlJpg.headers.get('content-type') || '').includes('image/jpeg'));
  assert.ok((dlJpg.headers.get('content-disposition') || '').includes('.jpg'));
  const jpgBuf = Buffer.from(await dlJpg.arrayBuffer());
  assert.deepEqual([jpgBuf[0], jpgBuf[1]], [0xff, 0xd8], 'PNG transcodificado a JPEG válido');

  // Descarga original PNG
  const dlOrig = await fetch(base + imgItem.formatos.find((f) => f.id === 'original').url);
  assert.equal(dlOrig.status, 200);
  assert.ok((dlOrig.headers.get('content-type') || '').includes('image/png'));

  // Descarga masiva ZIP (universal y originales)
  for (const zUrl of [pubAlb.j.zip_universal_url, pubAlb.j.zip_original_url]) {
    const zRes = await fetch(base + zUrl);
    assert.equal(zRes.status, 200);
    assert.ok((zRes.headers.get('content-type') || '').includes('application/zip'));
    assert.ok((zRes.headers.get('content-disposition') || '').includes('.zip'));
    const zBuf = Buffer.from(await zRes.arrayBuffer());
    assert.deepEqual([zBuf[0], zBuf[1]], [0x50, 0x4b], 'ZIP válido (PK)');
  }

  assert.equal((await fetch(base + `/api/public/album/${alb.j.codigo}/archivo/${horiz.arc}`)).status, 404, 'no expone archivos fuera del álbum');
  assert.equal((await call('DELETE', `/api/albumes/${alb.j.codigo}`, null, pub.token)).s, 200);
  assert.equal((await call('GET', `/api/public/album/${alb.j.codigo}`)).s, 404);

  // ---- Retoque IA Antes/Después + Candado RT-66 + Selector de Formato y Caption IA en Publicador ----
  const piezasAntes = (await call('GET', '/api/piezas', null, cco.token)).j.length;
  const ret = await call('POST', '/api/studio/retocar', { arc: pngArc, instruccion: 'mejorar iluminación y limpiar fondo' }, cco.token);
  assert.equal(ret.s, 201);
  assert.ok(ret.j.preview_antes_url && ret.j.preview_despues_url);
  const imgDesp = await fetch(base + ret.j.preview_despues_url);
  assert.equal(imgDesp.status, 200);
  const despBuf = Buffer.from(await imgDesp.arrayBuffer());
  assert.deepEqual([despBuf[0], despBuf[1]], [0xff, 0xd8], 'imagen retocada JPEG válida');
  assert.equal((await call('GET', '/api/piezas', null, cco.token)).j.length, piezasAntes, 'RT-66: retocar NO envía al Publicador automáticamente');
  const apRet = await call('POST', '/api/studio/aprobar', { arc: pngArc, destino: 'Organico_Redes', estrellas: 5, formato: 'Carrusel', retocado_id: ret.j.id, confirmado_cco: true }, cco.token);
  assert.equal(apRet.s, 201);
  assert.equal(apRet.j.doc.retocado_ia, true);
  assert.equal(apRet.j.pieza.formato, 'Carrusel');
  assert.equal(apRet.j.pieza.confirmado_rt66, true);
  assert.ok(apRet.j.pieza.copy.includes('TDC'));
  const patchFmt = await call('PATCH', `/api/piezas/${apRet.j.pieza.id}`, { formato: 'Historia' }, cco.token);
  assert.equal(patchFmt.s, 200);
  assert.equal(patchFmt.j.formato, 'Historia');
  const regen = await call('POST', `/api/piezas/${apRet.j.pieza.id}/regenerar-caption`, { formato: 'Feed' }, cco.token);
  assert.equal(regen.s, 200);
  assert.equal(regen.j.pieza.formato, 'Feed');
  assert.ok(regen.j.pieza.copy.length > 20);

  // ---- Fase 2: Studio PRO (Higgsfield 403 a publicista) + Meta Ads Draft (PAUSED) + Publicación Redes (RT-66) ----
  assert.equal((await call('POST', '/api/studio/pro/higgsfield', { prompt: 'Cessna al amanecer', curso: 'PPA', aspecto: '9:16', duracion: '5s' }, pub.token)).s, 403, 'Studio PRO bloqueado 403 a publicistas de sede');
  const proClip = await call('POST', '/api/studio/pro/higgsfield', { prompt: 'Cessna 172XP despegando en Barquisimeto', curso: 'PPA', aeronave: 'Cessna 172XP', aspecto: '9:16', movimiento: 'Tracking Despegue', duracion: '5s', sede: 'Barquisimeto' }, cco.token);
  assert.equal(proClip.s, 201);
  assert.equal(proClip.j.doc.ruta, `${RAIZ}/Barquisimeto/02_Material_Terminado_Studio/Studio_PRO_Higgsfield`);
  assert.match(proClip.j.doc.arc, /^ARC-/);
  assert.equal((await fetch(base + proClip.j.preview_url)).status, 200);
  assert.equal((await call('POST', '/api/studio/pro/enviar-publicador', { arc: proClip.j.doc.arc }, cco.token)).s, 400, 'RT-66 bloquea enviar clip PRO sin confirmación');
  const proPub = await call('POST', '/api/studio/pro/enviar-publicador', { arc: proClip.j.doc.arc, confirmado_cco: true }, cco.token);
  assert.equal(proPub.s, 201);
  const proPiezaId = proPub.j.pieza.id;

  // Meta Ads Draft SIEMPRE PAUSED + RT-66
  assert.equal((await call('POST', '/api/publicador/meta-ads-draft', { pieza_id: proPiezaId, campana: 'Campaña madre' }, cco.token)).s, 400, 'RT-66 bloquea borrador Meta Ads sin confirmación');
  const draftRes = await call('POST', '/api/publicador/meta-ads-draft', { pieza_id: proPiezaId, campana: 'Campaña Interacción madre', confirmado_rt66: true }, cco.token);
  assert.equal(draftRes.s, 201);
  assert.equal(draftRes.j.draft.status, 'PAUSED', 'Meta Ads draft SIEMPRE en PAUSED');
  assert.equal(draftRes.j.draft.ad_account, 'act_687880222743630');

  // Publicación en IG/FB: bloqueo 400 sin RT-66 y publicación autorizada con bitácora
  const sinPubRT66 = await call('POST', '/api/publicador/meta-publish', { pieza_id: proPiezaId, canal: 'Instagram Historia' }, cco.token);
  assert.equal(sinPubRT66.s, 400, 'RT-66 bloquea publicación sin confirmación');
  assert.equal(sinPubRT66.j.norma, 'RT-66');
  const pubRes = await call('POST', '/api/publicador/meta-publish', { pieza_id: proPiezaId, canal: 'Instagram Historia', confirmado_rt66: true }, cco.token);
  assert.equal(pubRes.s, 201);
  assert.equal(pubRes.j.publicacion.canal, 'Instagram Historia');
  assert.equal(pubRes.j.publicacion.autorizado_por, 'CCO Central');
  assert.ok(pubRes.j.publicacion.publish_id);

  // ---- Subida mixta + práctica conjunta (etiquetas) + lotes ----
  const realPng2 = await sharp({ create: { width: 8, height: 8, channels: 3, background: { r: 1, g: 2, b: 3 } } }).png().toBuffer();
  const mixto = new FormData();
  mixto.append('curso', 'DDV'); mixto.append('cursos_extra', 'TDC,DDV,TMA'); mixto.append('nota', 'Práctica conjunta TDC y DDV');
  mixto.append('files', new Blob([Buffer.from('foto-reflex-1')]), 'DSC_0001.jpg');
  mixto.append('files', new Blob([Buffer.from('clip-mixto-1')]), 'clip.mp4');
  mixto.append('files', new Blob([realPng2]), 'captura.png');
  const rMix = await call('POST', '/api/repositorio/upload', null, pub.token, mixto);
  assert.equal(rMix.s, 201, 'fotos y videos en la misma petición (sin tipo)');
  assert.equal(rMix.j.docs.length, 3);
  assert.deepEqual(rMix.j.docs.map((d) => d.tipo_archivo).sort(), ['Fotos', 'Fotos', 'Videos']);
  assert.ok(rMix.j.docs.every((d) => d.curso === 'DDV' && d.ruta.includes('/DDV')), 'una sola carpeta: la del curso principal');
  assert.ok(rMix.j.docs.every((d) => JSON.stringify(d.cursos_etiquetas) === JSON.stringify(['TDC', 'TMA'])), 'etiquetas sin el principal ni repetidos');
  const badTag = new FormData(); badTag.append('curso', 'DDV'); badTag.append('cursos_extra', 'XYZ'); badTag.append('files', new Blob([Buffer.from('x')]), 'a.jpg');
  assert.equal((await call('POST', '/api/repositorio/upload', null, pub.token, badTag)).s, 400, 'etiqueta de curso inválida');
  const muchos = new FormData(); muchos.append('curso', 'DDV');
  for (let k = 0; k < 31; k++) muchos.append('files', new Blob([Buffer.from('m' + k)]), `m${k}.jpg`);
  const rMuchos = await call('POST', '/api/repositorio/upload', null, pub.token, muchos);
  assert.equal(rMuchos.s, 400, 'más de 30 archivos por petición: error JSON claro, no HTML');
  assert.ok(String(rMuchos.j.error).includes('bloques'));
  const lote = new FormData(); lote.append('curso', 'DDV');
  for (let k = 0; k < 25; k++) lote.append('files', new Blob([Buffer.from('lote-' + k)]), `L${k}.jpg`);
  assert.equal((await call('POST', '/api/repositorio/upload', null, pub.token, lote)).j.docs.length, 25, 'lote grande (25) sube completo');
  const dupTag = new FormData(); dupTag.append('curso', 'DDV'); dupTag.append('cursos_extra', 'PPA');
  dupTag.append('files', new Blob([Buffer.from('foto-reflex-1')]), 'DSC_0001.jpg');
  const rDup = await call('POST', '/api/repositorio/upload', null, pub.token, dupTag);
  assert.equal(rDup.j.docs[0].duplicado, true);
  assert.deepEqual(rDup.j.docs[0].cursos_etiquetas, ['TDC', 'TMA', 'PPA'], 'archivo duplicado: se suman etiquetas sin duplicar');
  assert.equal(fs.readdirSync(path.join(DATA_DIR, 'tmp_uploads')).length, 0, 'los temporales de subida se borran');

  // ---- Subida directa (URL firmada · mock GCS): PUT simple, resumable con reanudación y validaciones ----
  const sol = (b, tok = pub.token) => call('POST', '/api/repositorio/ingesta/signed-url', b, tok);
  assert.equal((await sol({ filename: 'x.exe', contentType: 'application/x', byteSize: 10, curso: 'TMA' })).s, 400, 'formato no permitido ni para pedir URL');
  assert.equal((await sol({ filename: 'v.mp4', contentType: 'video/mp4', byteSize: 6 * 1024 ** 3, resumable: true, curso: 'TMA' })).s, 400, 'más de 5 GB');
  assert.equal((await sol({ filename: 'v.mp4', contentType: 'video/mp4', byteSize: 600 * 1024 ** 2, curso: 'TMA' })).s, 400, 'más de 500 MB exige resumable');
  assert.equal((await sol({ filename: 'v.mp4', contentType: 'video/mp4', byteSize: 10, curso: 'TMA', sede: 'Caracas' }, pub.token)).s, 201, 'publicista: la sede se toma de su perfil');
  // PUT simple
  const bufS = Buffer.from('video-pesado-simple-'.repeat(40));
  const sS = (await sol({ filename: 'pesado.mp4', contentType: 'video/mp4', byteSize: bufS.length, curso: 'TMA' })).j;
  assert.equal(sS.modo, 'put_directo');
  assert.equal((await fetch(base + sS.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: bufS })).status, 403, 'Content-Type distinto al firmado');
  assert.equal((await fetch(base + sS.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: bufS })).status, 200);
  const cS = await call('POST', '/api/repositorio/ingesta/confirmar', { uploadSessionId: sS.uploadSessionId, nombreOriginal: 'pesado.mp4', contentType: 'video/mp4', byteSize: bufS.length, cursoCodigo: 'TMA', cursos_extra: 'PPA' }, pub.token);
  assert.equal(cS.s, 201);
  assert.match(cS.j.docs[0].nombre_final, /^VLN_TMA_VIDEO-CRUDO_\d{8}_[A-Z2-9]{5}\.mp4$/);
  assert.deepEqual(cS.j.docs[0].cursos_etiquetas, ['PPA']);
  // Resumable en 3 bloques con corte y reanudación
  const bufR = Buffer.alloc(600 * 1024, 7); const CH = 256 * 1024;
  const sR = (await sol({ filename: 'master.mov', contentType: 'video/quicktime', byteSize: bufR.length, resumable: true, curso: 'DDV' })).j;
  assert.equal(sR.modo, 'resumable');
  const putR = (ini, fin) => fetch(base + sR.sessionUri, { method: 'PUT', headers: { 'Content-Range': `bytes ${ini}-${fin - 1}/${bufR.length}` }, body: bufR.subarray(ini, fin) });
  const r1 = await putR(0, CH);
  assert.equal(r1.status, 308); assert.equal(r1.headers.get('range'), `bytes=0-${CH - 1}`);
  const rSalto = await putR(2 * CH, bufR.length); // el cliente "perdió" un bloque: la bóveda indica dónde reanudar
  assert.equal(rSalto.status, 308); assert.equal(rSalto.headers.get('range'), `bytes=0-${CH - 1}`);
  const estado = await fetch(base + sR.sessionUri, { method: 'PUT', headers: { 'Content-Range': `bytes */${bufR.length}` } });
  assert.equal(estado.status, 308); assert.equal(estado.headers.get('range'), `bytes=0-${CH - 1}`);
  assert.equal((await putR(CH, 2 * CH)).status, 308);
  assert.equal((await call('POST', '/api/repositorio/ingesta/confirmar', { uploadSessionId: sR.uploadSessionId, nombreOriginal: 'master.mov', contentType: 'video/quicktime', byteSize: bufR.length, cursoCodigo: 'DDV' }, pub.token)).s, 400, 'confirmar con subida incompleta');
  assert.equal((await putR(2 * CH, bufR.length)).status, 200);
  const cR = await call('POST', '/api/repositorio/ingesta/confirmar', { uploadSessionId: sR.uploadSessionId, nombreOriginal: 'master.mov', contentType: 'video/quicktime', byteSize: bufR.length, cursoCodigo: 'DDV' }, pub.token);
  assert.equal(cR.s, 201);
  assert.equal(cR.j.docs[0].bytes, bufR.length);
  assert.equal((await call('POST', '/api/repositorio/ingesta/confirmar', { uploadSessionId: sR.uploadSessionId }, pub.token)).s, 404, 'la sesión no se reutiliza');
  assert.equal(fs.readdirSync(path.join(DATA_DIR, 'tmp_uploads')).length, 1, 'solo queda la sesión abandonada a propósito (vence y se limpia sola); las confirmadas no dejan temporales');

  // ---- Nombre descriptivo + álbum automático en subida + álbum de contenido publicado en redes ----
  const upDesc1 = await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'TDC', evento_tipo: 'Graduación', album_titulo: 'Graduación TDC Valencia' }, 'acto1.jpg', jpg({ ancho: 800, alto: 600, sal: 11 })));
  assert.equal(upDesc1.s, 201);
  assert.match(upDesc1.j.docs[0].nombre_final, /^VLN_TDC_GRADUACION_FOTO-CRUDO_\d{8}_[A-Z2-9]{5}\.jpg$/);
  assert.ok(upDesc1.j.album?.codigo, 'crea álbum automático en la subida');
  const upDesc2 = await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'TDC', evento_tipo: 'Graduación', album_codigo: upDesc1.j.album.codigo }, 'acto2.jpg', jpg({ ancho: 800, alto: 600, sal: 12 })));
  assert.equal(upDesc2.s, 201);
  assert.equal(upDesc2.j.album.total, 2, 'segundo lote se suma al mismo álbum');
  const upRaw = await call('POST', '/api/repositorio/upload', null, pub.token, mk({ curso: 'TDC', evento_tipo: 'Graduación' }, 'DSC_2295.NEF', Buffer.from('nikon-raw-mock')));
  assert.equal(upRaw.s, 201);
  assert.match(upRaw.j.docs[0].nombre_final, /^VLN_TDC_GRADUACION_RAW-CRUDO_\d{8}_[A-Z2-9]{5}\.nef$/);
  const edAlb = await call('PATCH', `/api/albumes/${upDesc1.j.album.codigo}`, { titulo: 'Graduación TDC Valencia 2026', agregar_arcs: [upRaw.j.docs[0].arc] }, pub.token);
  assert.equal(edAlb.s, 200);
  assert.equal(edAlb.j.titulo, 'Graduación TDC Valencia 2026');
  assert.equal(edAlb.j.total, 3);
  assert.ok(edAlb.j.rutas.some((r) => r.includes('01_Crudo_Bruto/Fotos/TDC')), 'devuelve la ruta física donde están guardados');

  const albsCco = (await call('GET', '/api/albumes', null, cco.token)).j;
  const albRedes = albsCco.find((a) => a.codigo === 'REDES-SOCIALES-IDEA');
  assert.ok(albRedes, 'existe el álbum institucional de contenido publicado en redes');
  assert.ok(albRedes.arcs.length >= 1, 'contiene las piezas publicadas en redes');

  const saved = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'db.json'), 'utf8'));
  assert.equal(saved.tareas.find((x) => x.id === t.id).estado, ESTADOS.APROBADO, 'persistido en db.json');
  assert.ok(saved.docs.some((d) => d.arc === arc), 'documento persistido');
  console.log('✅ Smoke test OK');
} catch (e) { console.error('❌', e); process.exitCode = 1; } finally { srv.close(); }




