// Análisis técnico de archivos del Repositorio para sugerir calificación, etiquetas y destino.
// MODO MOCK/HEURÍSTICO: lee metadatos reales del archivo (resolución, orientación, duración, bitrate).
// NO reconoce contenido visual (aeronaves YV, aulas, hangares, uniformes) ni mide nitidez/luz:
// eso requiere el motor live (Gemini Vision) — ver analizarVisualLive().
import fs from 'node:fs';
import { destinoPara } from '../shared/reglas.js';

export const MOTOR = 'heuristico-metadatos';

/* ---------- Lectura de metadatos ---------- */
/** JPEG: busca el marcador SOFn y devuelve { ancho, alto }. */
export function dimsJpeg(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let p = 2;
  while (p + 9 < buf.length) {
    if (buf[p] !== 0xff) { p++; continue; }
    const m = buf[p + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { p += 2; continue; }
    const len = buf.readUInt16BE(p + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { alto: buf.readUInt16BE(p + 5), ancho: buf.readUInt16BE(p + 7) };
    }
    p += 2 + len;
  }
  return null;
}

function cajas(buf, ini, fin) {
  const out = [];
  let pos = ini;
  while (pos + 8 <= fin) {
    let size = buf.readUInt32BE(pos); let hdr = 8;
    const type = buf.toString('latin1', pos + 4, pos + 8);
    if (size === 1) { size = Number(buf.readBigUInt64BE(pos + 8)); hdr = 16; } else if (size === 0) size = fin - pos;
    if (size < hdr || pos + size > fin) break;
    out.push({ type, ini: pos + hdr, fin: pos + size });
    pos += size;
  }
  return out;
}

/** Lee moov de un MP4/MOV sin cargar el archivo completo. Devuelve { ancho, alto, duracion_s } (campos null si no hay). */
export function infoMp4(ruta) {
  const fd = fs.openSync(ruta, 'r');
  try {
    const total = fs.fstatSync(fd).size;
    let pos = 0; let moov = null;
    const h = Buffer.alloc(16);
    while (pos + 8 <= total) {
      fs.readSync(fd, h, 0, 16, pos);
      let size = h.readUInt32BE(0); let hdr = 8;
      const type = h.toString('latin1', 4, 8);
      if (size === 1) { size = Number(h.readBigUInt64BE(8)); hdr = 16; } else if (size === 0) size = total - pos;
      if (size < hdr) break;
      if (type === 'moov') {
        const len = Math.min(size - hdr, 64 * 1024 * 1024);
        moov = Buffer.alloc(len); fs.readSync(fd, moov, 0, len, pos + hdr);
        break;
      }
      pos += size;
    }
    if (!moov) return { ancho: null, alto: null, duracion_s: null };
    let duracion_s = null; let dims = null;
    for (const c of cajas(moov, 0, moov.length)) {
      if (c.type === 'mvhd') {
        const v = moov[c.ini];
        const ts = moov.readUInt32BE(c.ini + (v === 1 ? 20 : 12));
        const dur = v === 1 ? Number(moov.readBigUInt64BE(c.ini + 24)) : moov.readUInt32BE(c.ini + 16);
        if (ts) duracion_s = dur / ts;
      } else if (c.type === 'trak') {
        for (const t of cajas(moov, c.ini, c.fin)) {
          if (t.type !== 'tkhd' || dims) continue;
          const v = moov[t.ini];
          const o = v === 1 ? { m: 52, w: 88 } : { m: 40, w: 76 };
          let ancho = moov.readUInt32BE(t.ini + o.w) / 65536; let alto = moov.readUInt32BE(t.ini + o.w + 4) / 65536;
          if (!ancho || !alto) continue; // pista de audio
          const a = moov.readInt32BE(t.ini + o.m); const b = moov.readInt32BE(t.ini + o.m + 4);
          if (Math.abs(b) > Math.abs(a)) [ancho, alto] = [alto, ancho]; // video girado 90°/270° (celulares)
          dims = { ancho: Math.round(ancho), alto: Math.round(alto) };
        }
      }
    }
    return { ancho: dims?.ancho ?? null, alto: dims?.alto ?? null, duracion_s };
  } finally { fs.closeSync(fd); }
}

/* ---------- Reglas de dictamen ---------- */
export const orientacionDe = (ancho, alto) => (!ancho || !alto ? null : alto > ancho * 1.05 ? 'vertical' : ancho > alto * 1.05 ? 'horizontal' : 'cuadrado');
export const nombreResolucion = (ancho, alto) => {
  if (!ancho || !alto) return null;
  const lado = Math.max(ancho, alto);
  return lado >= 3800 ? '4K' : lado >= 2500 ? '2K' : lado >= 1900 ? '1080p' : lado >= 1200 ? '720p' : 'SD';
};

/** Estrellas por calidad técnica: megapíxeles (-1 si el video va a bitrate muy bajo). Devuelve null si no hay datos. */
export function estrellasTecnicas({ ancho, alto, mbps }) {
  if (!ancho || !alto) return { estrellas: null, razones: ['No se pudo leer la resolución del archivo: califica manualmente.'] };
  const mp = (ancho * alto) / 1e6;
  let n = mp >= 8 ? 5 : mp >= 2 ? 4 : mp >= 0.9 ? 3 : mp >= 0.3 ? 2 : 1;
  const razones = [`${ancho}×${alto} (${mp.toFixed(1)} MP) → ${n}★ por resolución`];
  if (mbps != null && mbps < 2) { n = Math.max(1, n - 1); razones.push(`Bitrate bajo (${mbps.toFixed(1)} Mbps): −1★ por compresión`); }
  else if (mbps != null) razones.push(`Bitrate ${mbps.toFixed(1)} Mbps`);
  return { estrellas: n, razones };
}

export { destinoPara };

const TEMAS_CURSO = {
  TMA: ['mantenimiento', 'hangar', 'oma656'], PPA: ['piloto-privado', 'aeronave'], PCA: ['piloto-comercial', 'aeronave'],
  TDC: ['tripulante-de-cabina', 'cabina'], DDV: ['despacho-de-vuelo'], RPA: ['drones', 'rpa'], ING: ['ingles-tecnico'],
  CIA: ['cia'], Institucional: ['institucional'],
};

/** Dictamen técnico de un documento del Repositorio. */
export function analizarDoc(doc, rutaFisica) {
  const esFoto = doc.tipo_archivo === 'Fotos';
  let dims = { ancho: null, alto: null, duracion_s: null };
  try {
    if (rutaFisica && fs.existsSync(rutaFisica)) dims = esFoto ? { ...(dimsJpeg(fs.readFileSync(rutaFisica)) || {}), duracion_s: null } : infoMp4(rutaFisica);
  } catch { /* archivo ilegible: se dictamina sin datos */ }
  const bytes = doc.bytes || 0;
  const mbps = !esFoto && dims.duracion_s > 0 ? (bytes * 8) / dims.duracion_s / 1e6 : null;
  const orientacion = orientacionDe(dims.ancho, dims.alto);
  const { estrellas, razones } = estrellasTecnicas({ ...dims, mbps });
  const destino = estrellas == null ? 'Organico_Redes' : destinoPara(estrellas, orientacion);
  const res = nombreResolucion(dims.ancho, dims.alto);
  const etiquetas = [...new Set([
    doc.sede && `sede-${String(doc.sede).toLowerCase().replace(/\s+/g, '-')}`,
    doc.curso && `curso-${String(doc.curso).toLowerCase()}`,
    ...(TEMAS_CURSO[doc.curso] || []),
    esFoto ? 'foto' : 'video',
    doc.seccion === 'entrega' ? 'entrega-de-pauta' : 'b-roll',
    orientacion, orientacion === 'vertical' ? '9x16' : null, res && res.toLowerCase(),
  ].filter(Boolean))];
  razones.push(destino === 'Pauta_Meta_Ads' ? 'Vertical y ≥ 4★ → Pauta Meta Ads' : estrellas == null ? 'Sin datos técnicos → Orgánico / banco' : orientacion === 'vertical' ? 'Calidad < 4★ → Orgánico / banco' : 'Formato no vertical → Orgánico / banco');
  return {
    motor: MOTOR, generado: new Date().toISOString(),
    formato: { ...dims, orientacion, resolucion: res, bytes, mbps },
    estrellas_sugeridas: estrellas, razones, etiquetas, destino_sugerido: destino,
    reconocimiento_visual: null,
    aviso: 'Dictamen técnico (resolución, orientación, bitrate) y contexto del curso. No reconoce aeronaves, aulas, hangares ni uniformes, ni evalúa nitidez o luz: requiere el motor live (Gemini Vision).',
  };
}

/** Punto de integración del motor visual real. */
export async function analizarVisualLive() {
  throw new Error('live: conectar Gemini Vision (frames del video / imagen) para reconocimiento visual');
}

