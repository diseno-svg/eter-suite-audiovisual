import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { ZipArchive } from 'archiver';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { SEDES, CURSOS, ESTADOS, ROLES } from '../shared/constants.js';
import * as svc from './services.js';
import { seedTareas, seedPiezas, REFS } from './seed.js';
import { PUBLICISTA_SEDE } from '../shared/itinerario.js';
import { db, save, DATA_DIR } from './store.js';
import { planArchivo, normCurso, ErrorRepo } from './repositorio.js';
import { analizarDoc, analizarVisualLive, destinoPara } from './analisis.js';
import { prepararDescarga, formatoUniversalDe, esVideoDoc, extDe, retocarImagenIA } from './media.js';

const app = express();
app.use(cors());
app.use(express.json());
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 ** 3 } });

// ---- Estado persistente (db.json; reemplazar por Cloud SQL / Airtable en live) ----
const claveEv = (t) => `${t.corte}|${t.curso}|${t.sede}|${t.titulo || ''}`;
const semilla = seedTareas();
let tareas;
if (db.tareas) {
  // Conserva lo guardado (estados, entregas); añade eventos nuevos del itinerario y refresca nombres.
  tareas = db.tareas;
  const porClave = new Map(tareas.map((t) => [claveEv(t), t]));
  let maxId = Math.max(0, ...tareas.map((t) => t.id));
  for (const s of semilla) {
    const ex = porClave.get(claveEv(s));
    if (ex) { if (ex.publicista) ex.publicista = s.publicista; } else tareas.push({ ...s, id: ++maxId });
  }
} else tareas = semilla;
const piezas = db.piezas || seedPiezas();
const pinsDemo = Object.fromEntries(SEDES.map((s, i) => [s, String(1111 * ((i % 9) + 1)).slice(0, 4)])); // demo
const pins = { ...pinsDemo, ...(db.pins || {}) };
const emailsSede = { 'carlos.mendoza@gmail.com': { nombre: 'Michelle Marín', sede: 'Valencia' } };
const sessions = new Map();
const intentos = new Map();
const CCO_PIN = process.env.CCO_PIN || '1234';
const audit = db.audit;
const albumes = Array.isArray(db.albumes) ? db.albumes : [];
let seq = Math.max(db.seq || 100, ...piezas.map((p) => p.id), ...tareas.map((t) => t.id));
const persist = () => { Object.assign(db, { tareas, piezas, albumes, pins, seq, audit }); save(); };
persist();

const newSession = (data) => { const t = crypto.randomBytes(16).toString('hex'); sessions.set(t, data); return t; };
const auth = (roles) => (req, res, next) => {
  const s = sessions.get((req.headers.authorization || '').replace('Bearer ', ''));
  if (!s) return res.status(401).json({ error: 'No autenticado' });
  if (roles && !roles.includes(s.rol)) return res.status(403).json({ error: 'Sin permiso' });
  req.user = s; next();
};

// ---- Auth ----
app.post('/api/auth/login', (req, res) => {
  const { sede, pin, email } = req.body || {};
  const key = email || sede;
  const n = intentos.get(key) || 0;
  if (n >= 5) return res.status(429).json({ error: 'Demasiados intentos. Pide a CCO rotar el PIN.' });
  let user;
  if (email) user = emailsSede[String(email).toLowerCase()] && { ...emailsSede[String(email).toLowerCase()], rol: ROLES.PUBLICISTA };
  else if (sede === 'CCO' && pin === CCO_PIN) user = { nombre: 'CCO Central', sede: 'Todas las Sedes', cargo: 'CCO Central (Todas las Sedes)', rol: ROLES.CCO };
  else if (SEDES.includes(sede) && pins[sede] === pin) user = { nombre: PUBLICISTA_SEDE[sede] || `Publicista ${sede}`, sede, rol: ROLES.PUBLICISTA };
  if (!user) { intentos.set(key, n + 1); return res.status(401).json({ error: 'Credenciales inválidas' }); }
  intentos.delete(key);
  res.json({ token: newSession(user), user });
});
app.post('/api/admin/pin', auth([ROLES.CCO]), (req, res) => {
  const { sede, pin } = req.body;
  if (!SEDES.includes(sede) || !/^\d{4}$/.test(pin)) return res.status(400).json({ error: 'sede/pin inválidos' });
  pins[sede] = pin; intentos.delete(sede); persist(); res.json({ ok: true });
});

// ---- Tareas (visión túnel: publicista solo ve su sede) ----
app.get('/api/tareas', auth(), (req, res) => {
  const sede = req.user.rol === ROLES.PUBLICISTA ? req.user.sede : req.query.sede;
  res.json(tareas.filter((t) => !sede || t.sede === sede));
});
const SEDES_TAREA = [...SEDES, 'CCO']; // CCO = eventos nacionales (p. ej. Video de Navidad)
const FECHA_OK = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2})?$/;
/** Valida y normaliza los campos editables de una tarea; devuelve { error } o { datos }. */
function validarTarea(b, { parcial }) {
  const d = {};
  if (!parcial || b.sede !== undefined) { if (!SEDES_TAREA.includes(b.sede)) return { error: 'Sede inválida' }; d.sede = b.sede; }
  if (!parcial || b.curso !== undefined) { if (!CURSOS.includes(b.curso)) return { error: 'Curso inválido' }; d.curso = b.curso; }
  if (b.titulo !== undefined) d.titulo = String(b.titulo).trim().slice(0, 100);
  if (!parcial && !b.corte) return { error: 'La fecha de entrega es obligatoria (sin fecha la tarea no aparece en el itinerario)' };
  if (b.corte !== undefined) {
    if (b.corte && !FECHA_OK.test(b.corte)) return { error: 'Fecha inválida (AAAA-MM-DD)' };
    d.corte = String(b.corte).replace('T', ' ');
  }
  if (!parcial || b.shots !== undefined) {
    const shots = Array.isArray(b.shots) ? b.shots.map((s) => String(s).trim()).filter(Boolean) : null;
    // Shot List opcional: vacío, o entre 3 y 5 planos (los eventos del itinerario real no traen guion).
    if (!shots || shots.length > 5 || (shots.length > 0 && shots.length < 3)) return { error: 'Shot List: déjalo vacío o escribe de 3 a 5 planos' };
    d.shots = shots;
  }
  if (b.ref !== undefined) d.ref = String(b.ref);
  return { datos: d };
}
app.post('/api/tareas', auth([ROLES.CCO]), (req, res) => {
  const v = validarTarea(req.body, { parcial: false });
  if (v.error) return res.status(400).json({ error: v.error });
  const t = { id: ++seq, titulo: '', corte: '', ref: '', ...v.datos, estado: ESTADOS.PENDIENTE, feedback: '' };
  tareas.push(t);
  audit.push({ ts: new Date().toISOString(), user: req.user.nombre, tarea_id: t.id, accion: 'tarea_creada' });
  persist(); res.status(201).json(t);
});
app.patch('/api/tareas/:id', auth([ROLES.CCO]), (req, res) => {
  const t = tareas.find((x) => x.id === Number(req.params.id));
  if (!t) return res.status(404).json({ error: 'Tarea no existe' });
  const v = validarTarea(req.body, { parcial: true });
  if (v.error) return res.status(400).json({ error: v.error });
  Object.assign(t, v.datos);
  audit.push({ ts: new Date().toISOString(), user: req.user.nombre, tarea_id: t.id, accion: 'tarea_editada', campos: Object.keys(v.datos) });
  persist(); res.json(t);
});
// Elimina la tarea del itinerario. Los archivos ya subidos NO se borran: siguen en El Repositorio.
app.delete('/api/tareas/:id', auth([ROLES.CCO]), (req, res) => {
  const i = tareas.findIndex((x) => x.id === Number(req.params.id));
  if (i < 0) return res.status(404).json({ error: 'Tarea no existe' });
  const [t] = tareas.splice(i, 1);
  audit.push({ ts: new Date().toISOString(), user: req.user.nombre, tarea_id: t.id, accion: 'tarea_eliminada', detalle: `${t.curso} · ${t.sede} · ${t.corte}`, arcs: t.arcs || [] });
  persist(); res.json({ ok: true, arcs_conservados: t.arcs || [] });
});

// ---- Contratos de integración ----
// Subida de Repositorio: a disco temporal (no a RAM) para no tumbar el contenedor con lotes pesados.
const UPLOAD_TMP = path.join(DATA_DIR, 'tmp_uploads');
fs.mkdirSync(UPLOAD_TMP, { recursive: true });
const MAX_ARCHIVOS_POR_PETICION = 30;
const uploadDisk = multer({
  storage: multer.diskStorage({
    destination: (_q, _f, cb) => cb(null, UPLOAD_TMP),
    filename: (_q, f, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(f.originalname || '').toLowerCase()}`),
  }),
  limits: { fileSize: 4 * 1024 ** 3, files: MAX_ARCHIVOS_POR_PETICION },
});
const limpiarTmp = (files) => { for (const f of files || []) { try { if (f.path) fs.unlinkSync(f.path); } catch { /* ya borrado */ } } };
const subidaRepo = (req, res, next) => uploadDisk.array('files', MAX_ARCHIVOS_POR_PETICION)(req, res, (err) => {
  if (!err) return next();
  const lim = err instanceof multer.MulterError;
  res.status(lim ? 400 : 500).json({ error: lim ? `Demasiados archivos en una sola petición (máx. ${MAX_ARCHIVOS_POR_PETICION}). La app sube por bloques automáticamente.` : err.message });
});
/** Cursos extra (etiquetas) de una práctica conjunta: acepta "TDC,DDV" o JSON. El principal se excluye y se validan contra el catálogo. */
function parseCursosExtra(raw, principal) {
  let lista = [];
  if (Array.isArray(raw)) lista = raw;
  else if (typeof raw === 'string' && raw.trim()) {
    try { const j = JSON.parse(raw); lista = Array.isArray(j) ? j : String(raw).split(','); } catch { lista = raw.split(','); }
  }
  const p = normCurso(principal);
  const out = [];
  for (const c of lista) {
    const n = normCurso(String(c).trim());
    if (!n) throw new ErrorRepo(`Curso inválido en etiquetas: ${c}`);
    if (n !== p && !out.includes(n)) out.push(n);
  }
  return out;
}
app.post('/api/repositorio/upload', auth(), subidaRepo, async (req, res) => {
  try { await procesarSubida(req, res, req.files || []); } finally { limpiarTmp(req.files); }
});
/** Registro común en El Repositorio (subida por bloques y subida directa confirmada). files: [{ path, originalname, mimetype }] */
async function procesarSubida(req, res, files) {
  try {
    // Con tarea_id: entrega de una tarea. Sin él: carga libre (curso obligatorio; Institucional = General).
    let t = tareas.find((x) => x.id === Number(req.body.tarea_id));
    if (req.body.tarea_id && !t) return res.status(404).json({ error: 'Tarea no existe' });
    if (!t) {
      if (!normCurso(req.body.curso)) return res.status(400).json({ error: 'Curso inválido' });
      const sedeLibre = req.user.rol === ROLES.CCO ? req.body.sede : req.user.sede;
      t = { id: 0, sede: sedeLibre, curso: req.body.curso };
    }
    if (req.user.rol === ROLES.PUBLICISTA && t.sede !== req.user.sede) return res.status(403).json({ error: 'Otra sede' });
    if (!files?.length) return res.status(400).json({ error: 'Sin archivos' });
    const cursosExtra = parseCursosExtra(req.body.cursos_extra, t.curso);
    const eventoTipo = String(req.body.evento_tipo || '').trim().slice(0, 60);
    const nota = String(req.body.nota || '').trim().slice(0, 300);
    const descripcion = eventoTipo || String(req.body.album_titulo || '').trim();
    // Flujo A (con tarea): pieza final de la sede → Entregas_Sede. Flujo B (sin tarea): crudo/B-roll → 01_Crudo_Bruto.
    const seccion = t.id ? 'entrega' : 'crudo';
    // Validar TODO antes de escribir nada (ruta, formato, curso, tipo declarado vs. real). Fotos y videos pueden venir mezclados.
    for (const f of files) {
      const plan = planArchivo({ sede: t.sede, curso: t.curso, originalname: f.originalname, seccion, descripcion });
      const declarado = { Video: 'Videos', Foto: 'Fotos' }[req.body.tipo];
      if (declarado && declarado !== plan.tipo_archivo) return res.status(400).json({ error: `"${plan.original}" no es ${req.body.tipo}` });
    }
    const docs = [];
    for (const f of files) {
      const d = await svc.repositorioUpload({
        buffer: fs.readFileSync(f.path), originalname: f.originalname, mimetype: f.mimetype, seccion, sede: t.sede, curso: t.curso, descripcion,
        campos: { creador: req.user.nombre, tarea_id: t.id || null, nota, evento_tipo: eventoTipo, cursos_etiquetas: cursosExtra },
      });
      if (d.duplicado && cursosExtra.length) { // mismo contenido ya archivado: se suman las etiquetas, sin duplicar el archivo
        const orig = svc.getDoc(d.arc);
        if (orig) { orig.cursos_etiquetas = [...new Set([...(orig.cursos_etiquetas || []), ...cursosExtra])]; d.cursos_etiquetas = orig.cursos_etiquetas; }
      }
      docs.push(d);
    }
    // Material final: si está ligado a un evento, queda registrado y entregado directo (sin ciclo de rechazo).
    if (t.id) {
      t.arcs = [...new Set([...(t.arcs || []), ...docs.map((d) => d.arc)])];
      t.estado = ESTADOS.APROBADO; t.feedback = '';
      try { await svc.airtableTareaStatus({ tarea_id: t.id, estado: t.estado, arc: t.arcs }); } catch (e) { console.error(e.message); }
    }
    let album = null;
    const albumTitulo = String(req.body.album_titulo || '').trim().slice(0, 100);
    const albumCodigo = String(req.body.album_codigo || '').trim();
    if (albumCodigo || albumTitulo) {
      album = vincularAlbumSubida({
        codigo: albumCodigo,
        titulo: albumTitulo,
        sede: t.sede,
        curso: [t.curso, ...cursosExtra].join('+'),
        arcs: docs.map((d) => d.arc),
        creador: req.user.nombre,
      });
    }
    persist();
    res.status(201).json({ docs, ...(album ? { album: { codigo: album.codigo, titulo: album.titulo, total: album.arcs.length, url: `/album/${album.codigo}` } } : {}) });
  } catch (e) { res.status(e instanceof ErrorRepo ? 400 : 500).json({ error: e.message }); }
}

// ---- Subida directa (archivos pesados): URL firmada → PUT/resumable a la bóveda → confirmar en El Repositorio ----
// Contrato según ?p=1300943 / IT-SIS-10: solicitar URL firmada, subir sin pasar por Cloud Run (límite 32 MB), notificar al terminar.
// Aquí se simula GCS (mock). En live, Pedro reemplaza solicitud-de-URL por el helper real de ÉTER (large-uploads.js / signed-url v4).
const MAX_PUT_SIMPLE = 500 * 1024 ** 2;
const MAX_RESUMABLE = 5 * 1024 ** 3;
const directas = new Map(); // uploadSessionId -> sesión
const limpiarDirectas = () => {
  for (const [id, s] of directas) if (s.exp < Date.now()) { try { fs.unlinkSync(s.path); } catch { /* ya no existe */ } directas.delete(id); }
};
setInterval(limpiarDirectas, 10 * 60 * 1000).unref(); // sesiones abandonadas: se borran al vencer
app.post('/api/repositorio/ingesta/signed-url', auth(), (req, res) => {
  try {
    if (svc.LIVE) return res.status(501).json({ error: 'live: conectar el helper de URL firmada v4 de ÉTER (large-uploads.js / IT-SIS-10).' });
    limpiarDirectas();
    const { filename, contentType, byteSize, resumable, tarea_id, curso, sede } = req.body || {};
    const size = Number(byteSize);
    if (!filename || !contentType || !Number.isFinite(size) || size <= 0) return res.status(400).json({ error: 'filename, contentType y byteSize son obligatorios.' });
    if (size > MAX_RESUMABLE) return res.status(400).json({ error: 'Archivo mayor a 5 GB: no permitido.' });
    if (size > MAX_PUT_SIMPLE && resumable !== true) return res.status(400).json({ error: 'Más de 500 MB exige subida reanudable (resumable: true).' });
    let t = tareas.find((x) => x.id === Number(tarea_id));
    if (tarea_id && !t) return res.status(404).json({ error: 'Tarea no existe' });
    if (!t) {
      if (!normCurso(curso)) return res.status(400).json({ error: 'Curso inválido' });
      t = { id: 0, sede: req.user.rol === ROLES.CCO ? sede : req.user.sede, curso };
    }
    if (req.user.rol === ROLES.PUBLICISTA && t.sede !== req.user.sede) return res.status(403).json({ error: 'Otra sede' });
    planArchivo({ sede: t.sede, curso: t.curso, originalname: filename, seccion: t.id ? 'entrega' : 'crudo' }); // valida formato/ruta antes de dar permiso
    const id = 'sess_' + crypto.randomBytes(8).toString('hex');
    const ruta = path.join(UPLOAD_TMP, `direct-${id}.part`);
    fs.writeFileSync(ruta, Buffer.alloc(0));
    directas.set(id, { id, path: ruta, user: req.user.nombre, filename, contentType, byteSize: size, resumable: resumable === true, recibido: 0, exp: Date.now() + (resumable === true ? 1800 : 900) * 1000 });
    const url = `/api/mock-gcs/${id}`;
    res.status(201).json(resumable === true
      ? { uploadSessionId: id, sessionUri: url, modo: 'resumable', expiresInSeconds: 1800 }
      : { uploadSessionId: id, uploadUrl: url, modo: 'put_directo', expiresInSeconds: 900 });
  } catch (e) { res.status(e instanceof ErrorRepo ? 400 : 500).json({ error: e.message }); }
});

// Simula el endpoint de GCS (la "firma" es el id de sesión; no usa cabecera de usuario, igual que una URL firmada real).
app.put('/api/mock-gcs/:id', express.raw({ type: () => true, limit: '64mb' }), (req, res) => {
  const s = directas.get(req.params.id);
  if (!s || s.exp < Date.now()) return res.status(403).json({ error: 'URL firmada vencida o inválida' });
  const cr = String(req.headers['content-range'] || '');
  const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!s.resumable) { // PUT simple: todo el archivo en un bloque
    if (String(req.headers['content-type'] || '').split(';')[0] !== s.contentType) return res.status(403).json({ error: 'Content-Type distinto al firmado' });
    fs.writeFileSync(s.path, body); s.recibido = body.length;
    return res.status(200).end();
  }
  const consulta = /^bytes \*\/(\d+|\*)$/.exec(cr);
  if (consulta || !body.length) { // consulta de estado para reanudar
    return s.recibido >= s.byteSize ? res.status(200).end() : (s.recibido ? res.set('Range', `bytes=0-${s.recibido - 1}`) : res).status(308).end();
  }
  const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(cr);
  if (!m || Number(m[3]) !== s.byteSize) return res.status(400).json({ error: 'Content-Range inválido' });
  if (Number(m[1]) !== s.recibido) { // GCS responde con lo que realmente tiene para que el cliente reanude desde ahí
    return (s.recibido ? res.set('Range', `bytes=0-${s.recibido - 1}`) : res).status(308).end();
  }
  fs.appendFileSync(s.path, body); s.recibido += body.length;
  if (s.recibido >= s.byteSize) return res.status(200).end();
  return res.set('Range', `bytes=0-${s.recibido - 1}`).status(308).end();
});

app.post('/api/repositorio/ingesta/confirmar', auth(), async (req, res) => {
  const { uploadSessionId, nombreOriginal, contentType, byteSize, cursoCodigo, cursos_extra, nota, evento_tipo, album_titulo, album_codigo, tarea_id, sede } = req.body || {};
  const s = directas.get(uploadSessionId);
  if (!s || s.user !== req.user.nombre) return res.status(404).json({ error: 'Sesión de subida no encontrada o vencida.' });
  const real = fs.existsSync(s.path) ? fs.statSync(s.path).size : 0;
  if (real !== s.byteSize || (byteSize != null && Number(byteSize) !== real)) return res.status(400).json({ error: `Subida incompleta: ${real} de ${s.byteSize} bytes recibidos.` });
  req.body = { tarea_id, curso: cursoCodigo, sede, nota, cursos_extra, evento_tipo, album_titulo, album_codigo };
  const file = { path: s.path, originalname: nombreOriginal || s.filename, mimetype: contentType || s.contentType };
  try { await procesarSubida(req, res, [file]); }
  finally { directas.delete(s.id); limpiarTmp([file]); }
});

// ---- Studio: pieza terminada aprobada → 02_Material_Terminado_Studio/{destino} ----
const FORMATOS_PUBLICADOR = ['Historia', 'Feed', 'Carrusel', 'Reel'];
const rt66Ok = (val) => val === true || val === 'true' || val === '1';

/** Registra la pieza en el Publicador (una sola vez por documento), auto-genera caption/hook/hashtags y deja rastro en bitácora. */
async function registrarPieza(doc, { usuario, titulo, copy, tags, sede, destino, formato, retocado = false }) {
  const existente = piezas.find((p) => p.arc === doc.arc);
  if (existente) return existente;
  const fmtDefault = FORMATOS_PUBLICADOR.includes(formato) ? formato : (esVideoDoc(doc) ? 'Reel' : 'Feed');
  let finalCopy = String(copy || '').trim();
  let finalTags = String(tags || '').trim();
  let hook = '';
  if (!finalCopy || !finalTags) {
    try {
      const g = await svc.mentorGuion({ curso: doc.curso, sede, formato: fmtDefault });
      hook = g.hook || '';
      if (!finalCopy) finalCopy = g.caption || `${g.hook}\n\n${g.cuerpo}\n\n${g.cta}`;
      if (!finalTags) finalTags = g.hashtags || `#IDEA #Aviación #${doc.curso}`;
    } catch {
      if (!finalCopy) finalCopy = 'Copy pendiente.';
      if (!finalTags) finalTags = `#IDEA #Aviación #${doc.curso}`;
    }
  }
  const p = {
    id: ++seq, arc: doc.arc, titulo: titulo || `${doc.curso} · ${sede}`, dia: 0, hora: '18:30',
    formato: fmtDefault, hook, copy: finalCopy, tags: finalTags,
    curso: doc.curso, destino, sede, retocado: !!retocado, confirmado_rt66: true, publicado: null,
  };
  piezas.push(p);
  audit.push({ ts: new Date().toISOString(), user: usuario, pieza: doc.arc, accion: 'terminado_aprobado_rt66', destino, formato: fmtDefault, retocado: !!retocado });
  persist();
  return p;
}
app.post('/api/studio/terminado', auth([ROLES.CCO]), upload.single('file'), async (req, res) => {
  try {
    if (!rt66Ok(req.body.confirmado_cco)) {
      return res.status(400).json({ error: 'Confirmación humana obligatoria (RT-66): confirma explícitamente en Studio antes de enviar al Publicador.', norma: 'RT-66' });
    }
    const { sede, curso, destino, titulo, copy, tags, formato } = req.body;
    const estrellas = Number(req.body.estrellas);
    if (!req.file) return res.status(400).json({ error: 'Falta el archivo terminado' });
    if (!Number.isInteger(estrellas) || estrellas < 1 || estrellas > 5) return res.status(400).json({ error: 'Estrellas de calidad: 1 a 5' });
    const doc = await svc.repositorioUpload({
      buffer: req.file.buffer, originalname: req.file.originalname, mimetype: req.file.mimetype, seccion: 'terminado',
      sede, curso, destino, estrellas, campos: { creador: req.user.nombre, aprobado_por: req.user.nombre },
    });
    const r = await registrarPieza(doc, { usuario: req.user.nombre, titulo, copy, tags, sede, destino, formato });
    res.status(201).json({ doc, pieza: r });
  } catch (e) { res.status(e instanceof ErrorRepo ? 400 : 500).json({ error: e.message }); }
});

// Retoque visual IA (Antes / Después) — NO envía al Publicador hasta confirmación humana RT-66.
const retocados = new Map(); // id -> { id, origen_arc, ruta, mimetype, nombre, motor, instruccion, resumen, ticket, exp }
app.post('/api/studio/retocar', auth([ROLES.CCO]), async (req, res) => {
  try {
    const src = svc.getDoc(req.body.arc);
    if (!src || src.seccion === 'terminado') return res.status(404).json({ error: 'Documento no válido para retoque' });
    const fisica = svc.rutaFisica(src.arc);
    if (!fisica || !fs.existsSync(fisica)) return res.status(404).json({ error: 'Archivo origen no encontrado en disco' });
    const ret = await retocarImagenIA(fisica, src, req.body.instruccion || '');
    const tAntes = crypto.randomBytes(16).toString('hex');
    tickets.set(tAntes, { arc: src.arc, exp: Date.now() + 30 * 60 * 1000 });
    const tDesp = crypto.randomBytes(16).toString('hex');
    const item = { ...ret, origen_arc: src.arc, ticket: tDesp, exp: Date.now() + 60 * 60 * 1000 };
    retocados.set(ret.id, item);
    audit.push({ ts: new Date().toISOString(), user: req.user.nombre, accion: 'studio_retoque_ia', arc: src.arc, retocado_id: ret.id, motor: ret.motor });
    persist();
    res.status(201).json({
      id: ret.id,
      origen_arc: src.arc,
      motor: ret.motor,
      instruccion: ret.instruccion,
      resumen: ret.resumen,
      tipo: esVideoDoc(src) ? 'Videos' : 'Fotos',
      preview_antes_url: `/doc/${src.arc}?t=${tAntes}`,
      preview_despues_url: `/api/studio/retocado/${encodeURIComponent(ret.id)}?t=${tDesp}`,
    });
  } catch (e) { res.status(500).json({ error: 'Error al retocar con IA: ' + e.message }); }
});

app.get('/api/studio/retocado/:id', (req, res, next) => {
  const item = retocados.get(req.params.id);
  if (item && item.exp > Date.now() && String(req.query.t || '') === item.ticket) return next();
  return auth([ROLES.CCO])(req, res, next);
}, (req, res) => {
  const item = retocados.get(req.params.id);
  if (!item || !item.ruta || !fs.existsSync(item.ruta)) return res.status(404).json({ error: 'Vista previa de retoque no disponible' });
  res.type(item.mimetype || 'image/jpeg');
  res.sendFile(item.ruta);
});

// Copia un documento del Repositorio (o su versión retocada IA) a 02_Material_Terminado_Studio/{destino} y lo registra como pieza.
async function aprobarDocumento(src, { destino, estrellas, usuario, titulo, copy, tags, formato, dictamen = false, retocado_id = null }) {
  const retItem = retocado_id ? retocados.get(retocado_id) : null;
  const usarRet = Boolean(retItem && retItem.origen_arc === src.arc && retItem.ruta && fs.existsSync(retItem.ruta));
  const fisica = usarRet ? retItem.ruta : svc.rutaFisica(src.arc);
  if (!fisica || !fs.existsSync(fisica)) throw new ErrorRepo('Archivo origen no encontrado en disco');
  const doc = await svc.repositorioUpload({
    buffer: fs.readFileSync(fisica),
    originalname: usarRet ? retItem.nombre : (src.nombre_original_origen || src.nombre_final),
    mimetype: usarRet ? retItem.mimetype : src.mimetype,
    seccion: 'terminado', sede: src.sede, curso: src.curso, destino, estrellas,
    campos: {
      creador: src.creador, aprobado_por: usuario, origen_arc: src.arc, origen_seccion: src.seccion,
      etiquetas: src.etiquetas || [], dictamen_ia: dictamen, retocado_ia: usarRet,
      retoque_instruccion: usarRet ? retItem.instruccion : null,
    },
  });
  if (src.estrellas_calidad == null) svc.setEstrellas(src.arc, estrellas, dictamen ? 'ia' : 'humano');
  const pieza = await registrarPieza(doc, {
    usuario, titulo, copy, formato, retocado: usarRet,
    tags: tags || (src.etiquetas?.length ? src.etiquetas.map((e) => `#${e}`).join(' ') : undefined),
    sede: src.sede, destino,
  });
  return { doc, pieza };
}
const estrellasValidas = (n) => Number.isInteger(n) && n >= 1 && n <= 5;

// Aprobar para Meta Ads u Orgánico una entrega de pauta o un crudo ya en El Repositorio (exige RT-66).
app.post('/api/studio/aprobar', auth([ROLES.CCO]), async (req, res) => {
  try {
    if (!rt66Ok(req.body.confirmado_cco)) {
      return res.status(400).json({ error: 'Confirmación humana obligatoria (RT-66): confirma explícitamente en Studio antes de enviar al Publicador.', norma: 'RT-66' });
    }
    const { arc, destino, titulo, copy, tags, formato, retocado_id } = req.body;
    const src = svc.getDoc(arc);
    if (!src || src.seccion === 'terminado') return res.status(404).json({ error: 'Documento origen no válido' });
    const estrellas = Number(req.body.estrellas ?? src.estrellas_calidad);
    if (!estrellasValidas(estrellas)) return res.status(400).json({ error: 'Califica de 1 a 5 estrellas antes de aprobar' });
    res.status(201).json(await aprobarDocumento(src, { destino, estrellas, usuario: req.user.nombre, titulo, copy, tags, formato, retocado_id }));
  } catch (e) { res.status(e instanceof ErrorRepo ? 400 : 500).json({ error: e.message }); }
});

// Dictamen IA (usa Gemini Vision si GEMINI_API_KEY está configurado; si no, heurístico técnico).
app.post('/api/studio/analizar', auth([ROLES.CCO]), async (req, res) => {
  const src = svc.getDoc(req.body.arc);
  if (!src || src.seccion === 'terminado') return res.status(404).json({ error: 'Documento no válido' });
  const ruta = svc.rutaFisica(src.arc);
  const a = process.env.GEMINI_API_KEY ? await analizarVisualLive(src, ruta) : analizarDoc(src, ruta);
  svc.setAnalisis(src.arc, a);
  res.json(a);
});

// Aprobar dictamen IA con confirmación humana explícita (RT-66): calificación humana si existe (si no, la sugerida) → destino óptimo → aprobado.
app.post('/api/studio/aprobar-dictamen', auth([ROLES.CCO]), async (req, res) => {
  try {
    if (!rt66Ok(req.body.confirmado_cco)) {
      return res.status(400).json({ error: 'Confirmación humana obligatoria (RT-66): confirma explícitamente en Studio antes de enviar al Publicador.', norma: 'RT-66' });
    }
    const src = svc.getDoc(req.body.arc);
    if (!src || src.seccion === 'terminado') return res.status(404).json({ error: 'Documento origen no válido' });
    const ruta = svc.rutaFisica(src.arc);
    const a = src.analisis_ia || (process.env.GEMINI_API_KEY ? await analizarVisualLive(src, ruta) : analizarDoc(src, ruta));
    svc.setAnalisis(src.arc, a);
    const estrellas = src.estrellas_calidad ?? a.estrellas_sugeridas;
    if (!estrellasValidas(estrellas)) return res.status(400).json({ error: 'El dictamen no pudo sugerir calificación: califica manualmente.' });
    const destino = destinoPara(estrellas, a.formato.orientacion);
    const r = await aprobarDocumento(svc.getDoc(src.arc), {
      destino, estrellas, usuario: req.user.nombre,
      titulo: req.body.titulo, copy: req.body.copy, formato: req.body.formato,
      dictamen: true, retocado_id: req.body.retocado_id || null,
    });
    res.status(201).json({ ...r, dictamen: { estrellas, destino, razones: a.razones } });
  } catch (e) { res.status(e instanceof ErrorRepo ? 400 : 500).json({ error: e.message }); }
});
// Calidad del material (1-5), asignada por CCO.
app.post('/api/repositorio/:arc/estrellas', auth([ROLES.CCO]), (req, res) => {
  const n = Number(req.body.estrellas);
  if (!Number.isInteger(n) || n < 1 || n > 5) return res.status(400).json({ error: 'Estrellas: 1 a 5' });
  const d = svc.setEstrellas(req.params.arc, n);
  d ? res.json(d) : res.status(404).json({ error: 'No existe' });
});

app.post('/api/airtable/tarea-status', auth(), async (req, res) => {
  const { tarea_id, estado, feedback, arc } = req.body;
  const t = tareas.find((x) => x.id === Number(tarea_id));
  if (!t) return res.status(404).json({ error: 'Tarea no existe' });
  if (!Object.values(ESTADOS).includes(estado)) return res.status(400).json({ error: 'Estado inválido' });
  const esPub = req.user.rol === ROLES.PUBLICISTA;
  if (esPub && (t.sede !== req.user.sede || estado !== ESTADOS.EN_REVISION)) return res.status(403).json({ error: 'Transición no permitida' });
  if ([ESTADOS.CORREGIR, ESTADOS.RECHAZADO].includes(estado) && !feedback?.trim()) return res.status(400).json({ error: 'Indica el motivo (feedback obligatorio)' });
  t.estado = estado;
  t.feedback = [ESTADOS.CORREGIR, ESTADOS.RECHAZADO].includes(estado) ? feedback : '';
  if (arc) t.arcs = [...(t.arcs || []), ...[].concat(arc)];
  try { await svc.airtableTareaStatus({ tarea_id: t.id, estado, arc }); } catch (e) { return res.status(502).json({ error: e.message }); }
  audit.push({ ts: new Date().toISOString(), user: req.user.nombre, tarea_id: t.id, estado });
  persist();
  res.json(t);
});

app.post('/api/mentor/guion', auth([ROLES.CCO]), async (req, res) => {
  try { res.json(await svc.mentorGuion(req.body)); } catch (e) { res.status(502).json({ error: e.message }); }
});
app.post('/api/higgsfield/generate', auth([ROLES.CCO]), async (req, res) => {
  if (!req.body.prompt?.trim()) return res.status(400).json({ error: 'prompt requerido' });
  try { res.json(await svc.higgsfieldGenerate(req.body)); } catch (e) { res.status(502).json({ error: e.message }); }
});

// ---- ÉTER Studio PRO (Higgsfield · exclusivo CCO/Dirección, 403 para publicistas de sede) ----
const ASPECTOS_PRO = ['9:16', '4:5', '16:9'];
const DURACIONES_PRO = ['5s', '10s'];
app.post('/api/studio/pro/higgsfield', auth([ROLES.CCO]), async (req, res) => {
  try {
    const { prompt, curso = 'PPA', aeronave = 'Cessna 172XP', aspecto = '9:16', movimiento = 'Paneo Hangar', duracion = '5s', modelo = 'Kling', sede = 'Barquisimeto' } = req.body || {};
    if (!String(prompt || '').trim()) return res.status(400).json({ error: 'Prompt visual requerido para Studio PRO.' });
    if (!ASPECTOS_PRO.includes(aspecto)) return res.status(400).json({ error: 'Relación de aspecto inválida (9:16, 4:5 o 16:9).' });
    if (!DURACIONES_PRO.includes(duracion)) return res.status(400).json({ error: 'Duración inválida (5s o 10s).' });

    const job = await svc.higgsfieldGeneratePro({ prompt, curso, aeronave, aspecto, movimiento, duracion, modelo });
    const mockMp4 = Buffer.from(`HIGGSFIELD-PRO-CLIP|${job.job_id}|${curso}|${aspecto}|${duracion}|${Date.now()}`);
    const doc = await svc.repositorioUpload({
      buffer: mockMp4,
      originalname: `higgsfield_pro_${curso.toLowerCase()}_${job.job_id}.mp4`,
      mimetype: 'video/mp4',
      seccion: 'terminado',
      sede: SEDES.includes(sede) ? sede : 'Barquisimeto',
      curso,
      destino: 'Studio_PRO_Higgsfield',
      estrellas: 5,
      campos: {
        creador: req.user.nombre,
        studio_pro: true,
        higgsfield_job_id: job.job_id,
        higgsfield_motor: job.motor,
        aeronave, aspecto, movimiento, duracion,
        prompt_final: job.prompt_final,
      },
    });
    const tPrev = crypto.randomBytes(16).toString('hex');
    tickets.set(tPrev, { arc: doc.arc, exp: Date.now() + 60 * 60 * 1000 });
    audit.push({ ts: new Date().toISOString(), user: req.user.nombre, accion: 'studio_pro_higgsfield', arc: doc.arc, job_id: job.job_id, motor: job.motor });
    persist();
    res.status(201).json({ job, doc, preview_url: `/doc/${doc.arc}?t=${tPrev}` });
  } catch (e) { res.status(e instanceof ErrorRepo ? 400 : 500).json({ error: e.message }); }
});

app.post('/api/studio/pro/enviar-publicador', auth([ROLES.CCO]), async (req, res) => {
  try {
    if (!rt66Ok(req.body?.confirmado_cco)) {
      return res.status(400).json({ error: 'Confirmación humana obligatoria (RT-66): confirma explícitamente antes de enviar al Publicador.', norma: 'RT-66' });
    }
    const { arc, titulo, copy, formato = 'Reel' } = req.body || {};
    const doc = svc.getDoc(arc);
    if (!doc || !doc.studio_pro) return res.status(404).json({ error: 'Clip de Studio PRO no encontrado.' });
    const pieza = await registrarPieza(doc, {
      usuario: req.user.nombre,
      titulo: titulo || `🎬 PRO Higgsfield · ${doc.curso} (${doc.aeronave || 'Flota IDEA'})`,
      copy,
      sede: doc.sede,
      destino: 'Pauta_Meta_Ads',
      formato,
      retocado: true,
    });
    res.status(201).json({ doc, pieza });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---- Publicador · Borrador en Meta Ads (SIEMPRE PAUSED · exige RT-66) ----
app.post('/api/publicador/meta-ads-draft', auth([ROLES.CCO]), async (req, res) => {
  try {
    if (!rt66Ok(req.body?.confirmado_rt66)) {
      return res.status(400).json({ error: 'Confirmación humana obligatoria (RT-66): autoriza explícitamente antes de crear el borrador en Meta Ads.', norma: 'RT-66' });
    }
    const { pieza_id, campana, cta_whatsapp } = req.body || {};
    const p = piezas.find((x) => x.id === Number(pieza_id));
    if (!p) return res.status(404).json({ error: 'Pieza no encontrada en el Publicador.' });
    if (!campana || !String(campana).trim()) return res.status(400).json({ error: 'Selecciona la campaña/conjunto destino.' });
    const draft = await svc.metaAdsCreateDraft({ pieza: p, campana: String(campana).trim(), cta_whatsapp: cta_whatsapp || svc.CTA_WHATSAPP_OFICIAL });
    p.meta_ads_draft = { ...draft, autorizado_por: req.user.nombre, fecha: new Date().toISOString() };
    audit.push({ ts: p.meta_ads_draft.fecha, user: req.user.nombre, accion: 'meta_ads_draft_paused', pieza: p.arc, campana: p.meta_ads_draft.campana, ad_id: draft.ad_id, status: 'PAUSED' });
    persist();
    res.status(201).json({ pieza: p, draft: p.meta_ads_draft });
  } catch (e) { res.status(502).json({ error: e.message }); }
});

// ---- Publicador · Publicación en Instagram / Facebook con autorización RT-66 ----
app.post('/api/publicador/meta-publish', auth([ROLES.CCO]), async (req, res) => {
  try {
    if (!rt66Ok(req.body?.confirmado_rt66)) {
      return res.status(400).json({ error: 'Confirmación humana obligatoria (RT-66): confirma arte, uniforme y copy antes de publicar.', norma: 'RT-66' });
    }
    const { pieza_id, canal } = req.body || {};
    const p = piezas.find((x) => x.id === Number(pieza_id));
    if (!p) return res.status(404).json({ error: 'Pieza no encontrada en el Publicador.' });
    if (!svc.CANALES_META_PUBLISH.includes(canal)) return res.status(400).json({ error: 'Canal inválido (Instagram Historia, Instagram Feed, Facebook Feed o Facebook Historia).' });
    const pub = await svc.metaPublishSocial({ pieza: p, canal });
    const registro = { ...pub, autorizado_por: req.user.nombre };
    p.publicaciones_redes = [...(p.publicaciones_redes || []), registro];
    if (!p.publicado) p.publicado = { por: req.user.nombre, fecha: pub.publicado_en, canal };
    agregarAAlbumRedes(p.arc, { usuario: req.user.nombre });
    audit.push({ ts: pub.publicado_en, user: req.user.nombre, accion: 'meta_publish_rt66', pieza: p.arc, canal, publish_id: pub.publish_id });
    persist();
    res.status(201).json({ pieza: p, publicacion: registro });
  } catch (e) { res.status(502).json({ error: e.message }); }
});

// ---- Piezas finales / publicador manual ----
app.get('/api/piezas', auth([ROLES.CCO]), (_q, res) => res.json(piezas));
app.post('/api/piezas', auth([ROLES.CCO]), (req, res) => {
  const p = { id: ++seq, arc: svc.newArc(), ...req.body, publicado: null };
  piezas.push(p); persist(); res.status(201).json(p);
});
app.patch('/api/piezas/:id', auth([ROLES.CCO]), (req, res) => {
  const p = piezas.find((x) => x.id === Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'No existe' });
  if (req.body.formato !== undefined) {
    if (!FORMATOS_PUBLICADOR.includes(req.body.formato)) return res.status(400).json({ error: 'Formato inválido (Historia, Feed, Carrusel o Reel)' });
    p.formato = req.body.formato;
  }
  if (req.body.copy !== undefined) p.copy = String(req.body.copy);
  if (req.body.tags !== undefined) p.tags = String(req.body.tags);
  if (req.body.hook !== undefined) p.hook = String(req.body.hook);
  if (req.body.hora !== undefined) p.hora = String(req.body.hora);
  if (req.body.dia !== undefined && Number.isInteger(Number(req.body.dia))) p.dia = Number(req.body.dia);
  persist();
  res.json(p);
});
app.post('/api/piezas/:id/regenerar-caption', auth([ROLES.CCO]), async (req, res) => {
  const p = piezas.find((x) => x.id === Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'No existe' });
  const fmt = FORMATOS_PUBLICADOR.includes(req.body?.formato) ? req.body.formato : (p.formato || 'Reel');
  try {
    const g = await svc.mentorGuion({ curso: p.curso || 'PPA', sede: p.sede || '', formato: fmt, tema: req.body?.tema || '' });
    p.formato = fmt;
    p.hook = g.hook || '';
    p.copy = g.caption || `${g.hook}\n\n${g.cuerpo}\n\n${g.cta}`;
    p.tags = g.hashtags || p.tags;
    persist();
    res.json({ pieza: p, guion: g });
  } catch (e) { res.status(502).json({ error: e.message }); }
});
app.post('/api/piezas/:id/publicado', auth([ROLES.CCO]), (req, res) => {
  const p = piezas.find((x) => x.id === Number(req.params.id));
  if (!p) return res.status(404).json({ error: 'No existe' });
  if (!p.publicado) p.publicado = { por: req.user.nombre, fecha: new Date().toISOString() };
  agregarAAlbumRedes(p.arc, { usuario: req.user.nombre });
  audit.push({ ts: p.publicado.fecha, user: req.user.nombre, pieza: p.arc, accion: 'publicado' });
  persist();
  res.json(p);
});
app.get('/api/entregas', auth(), (req, res) => {
  const pub = req.user.rol === ROLES.PUBLICISTA;
  res.json(svc.listDocs(pub ? req.user.sede : req.query.sede, { incluirTerminados: !pub }));
});
app.get('/api/referencias', auth(), (_q, res) => res.json(REFS));
app.get('/api/audit', auth([ROLES.CCO]), (_q, res) => res.json(audit));

// Visor de documentos /doc/ARC-... (mock del Repositorio). <video>/<img> no pueden enviar cabeceras,
// por eso se acepta un ticket temporal (?t=) emitido a un usuario autenticado para ese documento.
const tickets = new Map(); // token -> { arc, exp }
app.post('/api/repositorio/:arc/ticket', auth(), (req, res) => {
  const d = svc.getDoc(req.params.arc);
  if (!d || (req.user.rol === ROLES.PUBLICISTA && (d.sede !== req.user.sede || d.seccion === 'terminado'))) return res.status(404).json({ error: 'No encontrado' });
  for (const [k, v] of tickets) if (v.exp < Date.now()) tickets.delete(k);
  const t = crypto.randomBytes(16).toString('hex');
  tickets.set(t, { arc: d.arc, exp: Date.now() + 30 * 60 * 1000 });
  res.json({ url: `/doc/${d.arc}?t=${t}`, tipo: d.tipo_archivo, mimetype: d.mimetype, nombre: d.nombre_final || d.archivo });
});
const conTicketOAuth = (req, res, next) => {
  const t = tickets.get(String(req.query.t || ''));
  if (t && t.exp > Date.now() && t.arc === req.params.arc) return next();
  return auth()(req, res, next);
};
const MIME = {
  '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.heic': 'image/heic', '.heif': 'image/heif',
  '.nef': 'image/x-nikon-nef', '.cr2': 'image/x-canon-cr2', '.cr3': 'image/x-canon-cr3', '.arw': 'image/x-sony-arw', '.dng': 'image/x-adobe-dng',
};
app.get('/doc/:arc', conTicketOAuth, (req, res) => {
  const f = svc.rutaFisica(req.params.arc);
  if (!f || !fs.existsSync(f)) return res.status(404).json({ error: 'No encontrado' });
  res.type(MIME[path.extname(f).toLowerCase()] || 'application/octet-stream');
  res.sendFile(f); // soporta Range → el reproductor puede buscar dentro del video
});

// ---- Álbumes públicos para alumnos (solo lectura, sin login, sin exponer ÉTER) ----
const SEDE_COD = { Valencia: 'VLN', Maracaibo: 'MAR', Barquisimeto: 'BRM', Charallave: 'CHL', Caracas: 'CCS', 'San Cristóbal': 'SCI', Margarita: 'PMV', CCO: 'CCO' };
const albumVigente = (a) => a && a.activo !== false && (!a.expira_en || new Date(a.expira_en).getTime() > Date.now());

function vincularAlbumSubida({ codigo, titulo, sede, curso, arcs, creador }) {
  const ids = [...new Set((arcs || []).filter(Boolean))];
  let a = codigo ? albumes.find((x) => x.codigo === codigo && albumVigente(x)) : null;
  if (a) {
    a.arcs = [...new Set([...(a.arcs || []), ...ids])];
    return a;
  }
  const fecha = new Date().toISOString().slice(0, 10);
  const cod = `${SEDE_COD[sede] || 'IDEA'}-${String(curso || 'GEN').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8)}-${fecha.replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  a = {
    codigo: cod,
    titulo: String(titulo || `${curso} · ${sede}`).trim().slice(0, 100),
    sede, curso, fecha, arcs: ids,
    creado_por: creador,
    creado_en: new Date().toISOString(),
    expira_en: new Date(Date.now() + 30 * 86400 * 1000).toISOString(),
    activo: true,
  };
  albumes.push(a);
  audit.push({ ts: a.creado_en, user: creador, accion: 'album_subida_creado', codigo: cod, archivos: ids.length });
  return a;
}

function agregarAAlbumRedes(arc, { usuario }) {
  if (!arc || !svc.getDoc(arc)) return null;
  const CODIGO = 'REDES-SOCIALES-IDEA';
  let a = albumes.find((x) => x.codigo === CODIGO);
  if (!a) {
    a = {
      codigo: CODIGO,
      titulo: 'Contenido Publicado en Redes Sociales',
      tipo: 'redes_sociales',
      sede: 'CCO',
      curso: 'Institucional',
      fecha: new Date().toISOString().slice(0, 10),
      arcs: [],
      creado_por: usuario || 'CCO',
      creado_en: new Date().toISOString(),
      expira_en: null,
      activo: true,
    };
    albumes.push(a);
  }
  if (!a.arcs.includes(arc)) a.arcs.push(arc);
  a.activo = true;
  return a;
}

app.get('/api/albumes', auth(), (req, res) => {
  const esPub = req.user.rol === ROLES.PUBLICISTA;
  const lista = albumes
    .filter((a) => albumVigente(a) && (!esPub || a.sede === req.user.sede))
    .map((a) => {
      const docs = (a.arcs || []).map((id) => svc.getDoc(id)).filter(Boolean);
      const rutas = [...new Set(docs.map((d) => d.ruta).filter(Boolean))];
      return { ...a, total: a.arcs?.length || 0, rutas, url: `/album/${a.codigo}` };
    })
    .sort((a, b) => b.total - a.total || (b.creado_en || '').localeCompare(a.creado_en || ''));
  res.json(lista);
});

app.patch('/api/albumes/:codigo', auth(), (req, res) => {
  const a = albumes.find((x) => x.codigo === req.params.codigo && albumVigente(x));
  if (!a) return res.status(404).json({ error: 'Álbum no encontrado' });
  const esPub = req.user.rol === ROLES.PUBLICISTA;
  if (esPub && a.sede !== req.user.sede) return res.status(403).json({ error: 'Sin permiso' });
  const { titulo, agregar_arcs, quitar_arcs } = req.body || {};
  if (titulo !== undefined) {
    const t = String(titulo).trim().slice(0, 100);
    if (!t) return res.status(400).json({ error: 'El título no puede quedar vacío' });
    a.titulo = t;
  }
  if (Array.isArray(agregar_arcs) && agregar_arcs.length) {
    const validos = agregar_arcs
      .map((id) => svc.getDoc(String(id || '').trim()))
      .filter((d) => d && (!esPub || (d.sede === req.user.sede && d.seccion !== 'terminado')))
      .map((d) => d.arc);
    a.arcs = [...new Set([...(a.arcs || []), ...validos])];
  }
  if (Array.isArray(quitar_arcs) && quitar_arcs.length) {
    const quitar = new Set(quitar_arcs.map((x) => String(x || '').trim()));
    a.arcs = (a.arcs || []).filter((id) => !quitar.has(id));
  }
  audit.push({ ts: new Date().toISOString(), user: req.user.nombre, accion: 'album_editado', codigo: a.codigo, total: a.arcs.length });
  persist();
  const rutas = [...new Set(a.arcs.map((id) => svc.getDoc(id)?.ruta).filter(Boolean))];
  res.json({ ...a, total: a.arcs.length, rutas, url: `/album/${a.codigo}` });
});

app.post('/api/albumes', auth(), (req, res) => {
  const { titulo, arcs, dias_vigencia = 30 } = req.body || {};
  const ids = [...new Set((Array.isArray(arcs) ? arcs : []).map((x) => String(x || '').trim()).filter(Boolean))];
  if (!ids.length) return res.status(400).json({ error: 'Selecciona al menos un archivo para el álbum de alumnos.' });
  const esPub = req.user.rol === ROLES.PUBLICISTA;
  const docs = ids.map((id) => svc.getDoc(id)).filter((d) => d && (!esPub || (d.sede === req.user.sede && d.seccion !== 'terminado')));
  if (docs.length !== ids.length) return res.status(404).json({ error: 'Uno o más archivos no existen o no pertenecen a tu sede.' });

  const sede = docs[0].sede || req.user.sede || 'IDEA';
  const curso = docs[0].curso || 'Institucional';
  const fecha = new Date().toISOString().slice(0, 10);
  const dias = Math.min(180, Math.max(1, Number(dias_vigencia) || 30));
  const codigo = `${SEDE_COD[sede] || 'IDEA'}-${String(curso).replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 8)}-${fecha.replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const album = {
    codigo,
    titulo: String(titulo || `${curso} · ${sede}`).trim().slice(0, 100),
    sede,
    curso,
    fecha,
    arcs: ids,
    creado_por: req.user.nombre,
    creado_en: new Date().toISOString(),
    expira_en: new Date(Date.now() + dias * 86400 * 1000).toISOString(),
    activo: true,
  };
  albumes.push(album);
  audit.push({ ts: album.creado_en, user: req.user.nombre, accion: 'album_alumnos_creado', codigo, archivos: ids.length });
  persist();
  res.status(201).json({ ...album, url: `/album/${codigo}` });
});

app.delete('/api/albumes/:codigo', auth(), (req, res) => {
  const a = albumes.find((x) => x.codigo === req.params.codigo);
  if (!a) return res.status(404).json({ error: 'Álbum no encontrado' });
  if (req.user.rol === ROLES.PUBLICISTA && a.sede !== req.user.sede) return res.status(403).json({ error: 'Sin permiso' });
  a.activo = false;
  audit.push({ ts: new Date().toISOString(), user: req.user.nombre, accion: 'album_alumnos_revocado', codigo: a.codigo });
  persist();
  res.json({ ok: true });
});

app.get('/api/public/album/:codigo', (req, res) => {
  const a = albumes.find((x) => x.codigo === req.params.codigo);
  if (!albumVigente(a)) return res.status(404).json({ error: 'Este enlace de álbum no existe o ha expirado.' });
  const encCod = encodeURIComponent(a.codigo);
  const archivos = a.arcs.map((arc) => svc.getDoc(arc)).filter(Boolean).map((d) => {
    const video = esVideoDoc(d);
    const ext = extDe(d.nombre_final || d.archivo) || (video ? 'mp4' : 'jpg');
    const encArc = encodeURIComponent(d.arc);
    const baseArc = `/api/public/album/${encCod}/archivo/${encArc}`;
    const previewFmt = !video && (ext === 'heic' || ext === 'heif') ? '?formato=jpg' : '';
    const formatos = video
      ? [
          { id: 'mp4', label: 'Descargar en MP4 (.mp4 - H.264)', url: `${baseArc}?dl=1&formato=mp4` },
          { id: 'original', label: `Descargar original (.${ext} / alta fidelidad)`, url: `${baseArc}?dl=1&formato=original` },
        ]
      : [
          { id: 'jpg', label: 'Descargar en JPG (.jpg)', url: `${baseArc}?dl=1&formato=jpg` },
          { id: 'png', label: 'Descargar en PNG (.png)', url: `${baseArc}?dl=1&formato=png` },
          { id: 'original', label: `Descargar archivo original (.${ext})`, url: `${baseArc}?dl=1&formato=original` },
        ];
    return {
      arc: d.arc,
      nombre: d.nombre_final || d.archivo,
      ext_original: ext,
      tipo: video ? 'Videos' : 'Fotos',
      mimetype: d.mimetype || 'application/octet-stream',
      bytes: d.bytes || 0,
      url: `${baseArc}${previewFmt}`,
      download_url: formatos[0].url,
      formatos,
    };
  });
  res.json({
    codigo: a.codigo,
    titulo: a.titulo,
    sede: a.sede,
    curso: a.curso,
    fecha: a.fecha,
    expira_en: a.expira_en,
    zip_universal_url: `/api/public/album/${encCod}/zip?modo=universal`,
    zip_original_url: `/api/public/album/${encCod}/zip?modo=original`,
    archivos,
  });
});

app.get('/api/public/album/:codigo/archivo/:arc', async (req, res) => {
  const a = albumes.find((x) => x.codigo === req.params.codigo);
  if (!albumVigente(a) || !a.arcs.includes(req.params.arc)) return res.status(404).json({ error: 'Archivo no disponible en este álbum.' });
  const d = svc.getDoc(req.params.arc);
  const f = svc.rutaFisica(req.params.arc);
  if (!d || !f || !fs.existsSync(f)) return res.status(404).json({ error: 'Archivo no encontrado' });
  try {
    const formato = String(req.query.formato || (req.query.dl === '1' ? formatoUniversalDe(d) : 'original')).toLowerCase();
    const out = await prepararDescarga(f, d, formato);
    res.type(out.mimetype);
    if (req.query.dl === '1') {
      const safeName = String(out.nombre || d.arc).replace(/["\r\n]/g, '_');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }
    res.sendFile(out.ruta);
  } catch (e) {
    res.status(500).json({ error: 'No se pudo preparar la descarga: ' + e.message });
  }
});

app.get('/api/public/album/:codigo/zip', async (req, res) => {
  const a = albumes.find((x) => x.codigo === req.params.codigo);
  if (!albumVigente(a)) return res.status(404).json({ error: 'Este enlace de álbum no existe o ha expirado.' });
  const modo = String(req.query.modo || 'universal').toLowerCase() === 'original' ? 'original' : 'universal';
  const items = [];
  for (const arc of a.arcs) {
    const d = svc.getDoc(arc);
    const f = svc.rutaFisica(arc);
    if (!d || !f || !fs.existsSync(f)) continue;
    const fmt = modo === 'universal' ? formatoUniversalDe(d) : 'original';
    items.push(await prepararDescarga(f, d, fmt));
  }
  if (!items.length) return res.status(404).json({ error: 'El álbum no tiene archivos descargables.' });

  const zipName = `${a.codigo}_${modo === 'universal' ? 'JPG_MP4' : 'ORIGINALES'}.zip`.replace(/["\r\n]/g, '_');
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);
  const archive = new ZipArchive({ zlib: { level: 5 } });
  archive.on('error', (err) => { if (!res.headersSent) res.status(500).json({ error: err.message }); else res.end(); });
  archive.pipe(res);
  const usados = new Set();
  for (const it of items) {
    let nombre = it.nombre;
    let k = 2;
    while (usados.has(nombre)) {
      const ext = extDe(it.nombre);
      const base = it.nombre.replace(/\.[^.]+$/, '');
      nombre = ext ? `${base}_${k}.${ext}` : `${base}_${k}`;
      k++;
    }
    usados.add(nombre);
    archive.file(it.ruta, { name: nombre });
  }
  await archive.finalize();
});

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, '..', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_q, res) => res.sendFile(path.join(dist, 'index.html')));
}

export { app, pins };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3001;
  app.listen(port, () => console.log(`ÉTER API (${process.env.MODE || 'mock'}) en :${port}`));
}


