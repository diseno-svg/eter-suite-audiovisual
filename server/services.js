// Adaptadores. MODE=mock: locales. MODE=live: TODO conectar a funciones reales de ÉTER.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { db, save, DATA_DIR } from './store.js';
import { planArchivo } from './repositorio.js';

export const STORAGE = path.join(DATA_DIR, 'storage');
export const LIVE = process.env.MODE === 'live';
const index = new Map(); // sha256 -> arc (dedupe)
const docs = new Map(); // arc -> metadatos
for (const d of db.docs) { index.set(`${d.seccion || 'crudo'}:${d.destino || ''}:${d.sha256}`, d.arc); docs.set(d.arc, d); }

export const newArc = () => 'ARC-' + crypto.randomBytes(5).toString('hex').toUpperCase();

/**
 * Equivale a gcs_archive: sha256 (dedupe), enrutamiento por carpeta, rebautizo estricto,
 * código ARC y fila arc_documentos con metadatos.
 * seccion: 'crudo' | 'terminado'. El nombre original solo se conserva como metadato.
 */
export async function repositorioUpload({ buffer, originalname, mimetype, seccion = 'crudo', sede, curso, destino, estrellas = null, campos = {} }) {
  if (LIVE) throw new Error('live: conectar gcs_archive / gcs_save_attachment de ÉTER');
  const sha = crypto.createHash('sha256').update(buffer).digest('hex');
  const clave = `${seccion}:${destino || ''}:${sha}`;
  if (index.has(clave)) return { ...docs.get(index.get(clave)), duplicado: true };

  const ocupado = new Set(db.docs.map((d) => `${d.ruta}/${d.nombre_final}`));
  const plan = planArchivo({ sede, curso, originalname, seccion, destino, existe: (n, c) => ocupado.has(`${c}/${n}`) });
  const arc = newArc();
  const dir = path.join(STORAGE, ...plan.carpeta.split('/'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, plan.nombre), buffer);
  const doc = {
    arc, sha256: sha, mimetype, bytes: buffer.length,
    nombre_final: plan.nombre, archivo: plan.nombre, nombre_original_origen: plan.original,
    ruta: plan.carpeta, gcs: `gs://idea-repositorio/${plan.carpeta}/${plan.nombre}`, url: `/doc/${arc}`,
    seccion, tipo_archivo: plan.tipo_archivo, sede, curso: plan.curso, destino: destino || null,
    estado_produccion: plan.estado_produccion, estrellas_calidad: estrellas, vigencia_uso: 'activo_publicidad',
    fecha_ingesta: new Date().toISOString(), ...campos,
  };
  index.set(clave, arc); docs.set(arc, doc);
  db.docs.push(doc); save();
  return doc;
}
export const getDoc = (arc) => docs.get(arc);
export const listDocs = (sede, { incluirTerminados = true } = {}) =>
  [...docs.values()].filter((d) => (!sede || d.sede === sede) && (incluirTerminados || d.seccion !== 'terminado')).reverse();
export function setEstrellas(arc, n, origen = 'humano') {
  const d = docs.get(arc);
  if (!d) return null;
  d.estrellas_calidad = n; d.estrellas_origen = origen; save();
  return d;
}
/** Guarda el dictamen técnico y sus etiquetas en el documento. */
export function setAnalisis(arc, analisis) {
  const d = docs.get(arc);
  if (!d) return null;
  d.analisis_ia = analisis; d.etiquetas = analisis.etiquetas; save();
  return d;
}
/** Ruta física del archivo (soporta documentos antiguos guardados sin carpeta). */
export function rutaFisica(arc) {
  const d = docs.get(arc);
  if (!d) return null;
  if (d.ruta && d.nombre_final) return path.join(STORAGE, ...d.ruta.split('/'), d.nombre_final);
  const legacy = fs.existsSync(STORAGE) ? fs.readdirSync(STORAGE).find((f) => f.startsWith(arc)) : null;
  return legacy ? path.join(STORAGE, legacy) : null;
}
export async function airtableTareaStatus(payload) {
  if (LIVE) throw new Error('live: PATCH a Base 5555 con AIRTABLE_API_KEY');
  return { ok: true, airtable: 'mock', ...payload };
}

export async function mentorGuion({ curso, tema }) {
  if (LIVE) throw new Error('live: Gemini via MENTOR IA');
  return {
    hook: `¿Y si tu oficina fuera a 10.000 pies? (${curso})`,
    cuerpo: `Así se vive ${curso} en IDEA: práctica real desde el día uno${tema ? ' — ' + tema : ''}.`,
    cta: `Escríbenos por WhatsApp y reserva tu cupo de ${curso} hoy.`,
  };
}

export async function higgsfieldGenerate({ prompt, modelo }) {
  if (LIVE) throw new Error('live: Higgsfield API');
  const estilo = 'volumetric lighting, cinematic color grade, official IDEA aircraft and uniforms';
  return { job_id: 'HF-' + crypto.randomBytes(2).toString('hex'), estado: 'en_cola', modelo, prompt_final: `${prompt}. ${estilo}` };
}


