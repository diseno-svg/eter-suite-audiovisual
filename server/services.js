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
export async function repositorioUpload({ buffer, originalname, mimetype, seccion = 'crudo', sede, curso, destino, descripcion = '', estrellas = null, campos = {} }) {
  if (LIVE) throw new Error('live: conectar gcs_archive / gcs_save_attachment de ÉTER');
  const sha = crypto.createHash('sha256').update(buffer).digest('hex');
  const clave = `${seccion}:${destino || ''}:${sha}`;
  if (index.has(clave)) return { ...docs.get(index.get(clave)), duplicado: true };

  const ocupado = new Set(db.docs.map((d) => `${d.ruta}/${d.nombre_final}`));
  const plan = planArchivo({ sede, curso, originalname, seccion, destino, descripcion, existe: (n, c) => ocupado.has(`${c}/${n}`) });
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

/** Generación B-Roll cinematográfico en ÉTER Studio PRO (Higgsfield API si HIGGSFIELD_API_KEY existe; mock limpio en local). */
export async function higgsfieldGeneratePro({ prompt, curso = 'PPA', aeronave = 'Cessna 172XP', aspecto = '9:16', movimiento = 'Paneo Hangar', duracion = '5s', modelo = 'Kling' }) {
  const estilo = `volumetric lighting, cinematic color grade, official IDEA navy uniforms, ${aeronave}, camera: ${movimiento}, aspect ${aspecto}, duration ${duracion}`;
  const promptFinal = `${String(prompt || '').trim()}. ${estilo}`;
  const apiKey = (process.env.HIGGSFIELD_API_KEY || '').trim();
  const baseUrl = (process.env.HIGGSFIELD_BASE_URL || 'https://api.higgsfield.ai').replace(/\/$/, '');

  if (apiKey) {
    try {
      const r = await fetch(`${baseUrl}/higgsfield-ai/video/generate`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ prompt: promptFinal, aspect_ratio: aspecto, duration: Number(String(duracion).replace(/\D/g, '')) || 5, camera_motion: movimiento, model: modelo }),
      });
      if (r.ok) {
        const j = await r.json().catch(() => ({}));
        return {
          job_id: j.request_id || j.job_id || ('HF-LIVE-' + crypto.randomBytes(3).toString('hex').toUpperCase()),
          estado: j.status || 'completado',
          motor: 'higgsfield-cloud-api',
          modelo, curso, aeronave, aspecto, movimiento, duracion,
          prompt_final: promptFinal,
          video_url: j.video_url || j.output_url || null,
        };
      }
    } catch { /* fallback mock controlado abajo */ }
  }

  return {
    job_id: 'HF-PRO-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
    estado: 'completado',
    motor: 'higgsfield-pro-mock',
    modelo, curso, aeronave, aspecto, movimiento, duracion,
    prompt_final: promptFinal,
    video_url: null,
  };
}

/** Creación de borrador en Meta Ads SIEMPRE en estado PAUSED (cero gasto automático). */
export const CAMPANAS_META_IDEA = [
  'Campaña Interacción madre',
  'Campaña madre',
  'Retargeting - Público Tibio',
  'TDC · Nacional · Leads',
];
export const META_AD_ACCOUNT = 'act_687880222743630';
export const CTA_WHATSAPP_OFICIAL = '+58 414-5698885';

export async function metaAdsCreateDraft({ pieza, campana, cta_whatsapp = CTA_WHATSAPP_OFICIAL }) {
  const token = (process.env.META_ACCESS_TOKEN || '').trim();
  const status = 'PAUSED'; // Invariante absoluta: jamás ACTIVE
  if (token) {
    try {
      const base = 'https://graph.facebook.com/v25.0';
      const cr = await fetch(`${base}/${META_AD_ACCOUNT}/adcreatives`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          access_token: token,
          name: `BORRADOR · ${pieza.titulo} · ${pieza.arc}`,
          object_story_spec: {
            page_id: process.env.META_PAGE_ID || '139839936080465',
            link_data: {
              message: `${pieza.copy}\n\n${pieza.tags || ''}`.trim(),
              link: `https://wa.me/${String(cta_whatsapp).replace(/\D/g, '')}`,
              call_to_action: { type: 'WHATSAPP_MESSAGE', value: { link: `https://wa.me/${String(cta_whatsapp).replace(/\D/g, '')}` } },
            },
          },
        }),
      });
      if (cr.ok) {
        const crJ = await cr.json();
        return {
          ok: true, mode: 'live', ad_account: META_AD_ACCOUNT, campana,
          status, creative_id: crJ.id, ad_id: `PENDING-ADSET-${crJ.id}`, cta_whatsapp,
        };
      }
    } catch { /* fallback mock controlado abajo */ }
  }
  return {
    ok: true,
    mode: 'mock',
    ad_account: META_AD_ACCOUNT,
    campana,
    status,
    creative_id: 'CR-MOCK-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
    ad_id: 'AD-MOCK-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
    cta_whatsapp,
  };
}

export const CANALES_META_PUBLISH = ['Instagram Historia', 'Instagram Feed', 'Facebook Feed', 'Facebook Historia'];

export async function metaPublishSocial({ pieza, canal }) {
  const pageToken = (process.env.META_PAGE_TOKEN || '').trim();
  const igUserId = (process.env.IG_USER_ID || '17841402027393505').trim();
  const pageId = (process.env.META_PAGE_ID || '139839936080465').trim();
  const ahora = new Date().toISOString();

  if (pageToken) {
    try {
      const base = 'https://graph.facebook.com/v25.0';
      const isIG = canal.startsWith('Instagram');
      const endpoint = isIG ? `${base}/${igUserId}/media` : `${base}/${pageId}/feed`;
      const payload = isIG
        ? { access_token: pageToken, caption: `${pieza.copy}\n\n${pieza.tags || ''}`.trim(), media_type: canal.includes('Historia') ? 'STORIES' : 'REELS' }
        : { access_token: pageToken, message: `${pieza.copy}\n\n${pieza.tags || ''}`.trim() };
      const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (r.ok) {
        const j = await r.json();
        return { ok: true, mode: 'live', canal, publish_id: j.id || ('LIVE-' + crypto.randomBytes(3).toString('hex').toUpperCase()), publicado_en: ahora };
      }
    } catch { /* fallback mock controlado abajo */ }
  }

  return {
    ok: true,
    mode: 'mock',
    canal,
    publish_id: 'PUB-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
    publicado_en: ahora,
  };
}


