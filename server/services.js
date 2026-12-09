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

const HASHTAGS_CURSO = {
  PPA: '#PilotoPrivado #VuelaConIDEA #AviaciónVenezuela',
  PCA: '#PilotoComercial #CarreraAeronáutica #IDEA',
  TMA: '#MantenimientoAeronáutico #OMA656 #HangarIDEA',
  TDC: '#TripulanteDeCabina #Sobrecargo #AviaciónComercial',
  DDV: '#DespachadorDeVuelo #OperacionesAéreas #IDEA',
  RPA: '#PilotoDeDrones #RPA #TecnologíaAérea',
  ING: '#InglésAeronáutico #OACI #Aviación',
  CIA: '#CentroDeInstrucción #Aeronáutica #IDEA',
};

export async function mentorGuion({ curso = 'PPA', sede = '', tema = '', formato = 'Reel' } = {}) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const sedeTxt = sede ? ` en sede ${sede}` : '';
  const fmt = ['Historia', 'Feed', 'Carrusel', 'Reel'].includes(formato) ? formato : 'Reel';

  if (apiKey) {
    try {
      const model = (process.env.GEMINI_VISION_MODEL || 'gemini-2.5-flash').trim();
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const prompt = `Eres copywriter senior de IDEA (Instituto de Especialidades Aeronáuticas, Venezuela).
Genera un JSON estricto (sin markdown) para una pieza formato "${fmt}" del curso "${curso}"${sedeTxt}${tema ? ` (tema: ${tema})` : ''}:
{"hook":"gancho 0-3s persuasivo","cuerpo":"cuerpo breve adaptado a ${fmt}","cta":"llamado a la acción a WhatsApp","hashtags":"#IDEA #Aviación ... (5 hashtags)"}`;
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.6, responseMimeType: 'application/json' } }),
      });
      if (r.ok) {
        const d = await r.json();
        const raw = d?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const g = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim());
        const caption = `${g.hook}\n\n${g.cuerpo}\n\n${g.cta}`;
        return { hook: g.hook, cuerpo: g.cuerpo, cta: g.cta, caption, hashtags: g.hashtags || `#IDEA #Aviación #${curso}`, formato: fmt, motor: `gemini (${model})` };
      }
    } catch { /* fallback determinista abajo */ }
  }

  const hookPorFmt = {
    Historia: `✈️ ¿Listo para despegar en ${curso}${sedeTxt}? Desliza y aparta tu cupo hoy.`,
    Feed: `Tu futuro en la aviación comienza hoy con ${curso}${sedeTxt}.`,
    Carrusel: `Desliza 👉 3 razones para formarte en ${curso}${sedeTxt} con IDEA.`,
    Reel: `¿Y si tu oficina fuera a 10.000 pies? Descubre ${curso}${sedeTxt}.`,
  };
  const hook = hookPorFmt[fmt] || hookPorFmt.Reel;
  const cuerpo = `Así se vive la formación práctica de ${curso}${sedeTxt} en IDEA: instructores activos, flota real y disciplina aeronáutica desde el día uno${tema ? ' — ' + tema : ''}.`;
  const cta = `Escríbenos por WhatsApp y solicita información de inscripciones para ${curso}${sedeTxt} hoy mismo.`;
  const sedeTag = sede ? ` #IDEA${String(sede).replace(/[^A-Za-z0-9]/g, '')}` : '';
  const hashtags = `#IDEA #Aviación ${HASHTAGS_CURSO[curso] || `#${curso}`}${sedeTag}`.trim();
  return { hook, cuerpo, cta, caption: `${hook}\n\n${cuerpo}\n\n${cta}`, hashtags, formato: fmt, motor: 'plantilla-mentor' };
}

export async function higgsfieldGenerate({ prompt, modelo }) {
  if (LIVE) throw new Error('live: Higgsfield API');
  const estilo = 'volumetric lighting, cinematic color grade, official IDEA aircraft and uniforms';
  return { job_id: 'HF-' + crypto.randomBytes(2).toString('hex'), estado: 'en_cola', modelo, prompt_final: `${prompt}. ${estilo}` };
}


