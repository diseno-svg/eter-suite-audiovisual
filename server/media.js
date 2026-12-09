// Conversión bajo demanda y caché en disco para descargas del Álbum de Alumnos (/album/:codigo).
// Imágenes: JPG (.jpg) / PNG (.png) / Original (.heic, .jpg, .png).
// Videos: MP4 H.264 (.mp4) / Original (.mov, .mp4).
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { DATA_DIR } from './store.js';

const execFileAsync = promisify(execFile);
const CACHE_DIR = path.join(DATA_DIR, 'cache_descargas');

const MIME_FMT = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  heif: 'image/heif',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
};

export const esVideoDoc = (d) =>
  d?.tipo_archivo === 'Videos' || /^video\//.test(d?.mimetype || '') || /\.(mp4|mov|webm)$/i.test(d?.nombre_final || d?.archivo || '');

export const extDe = (nombre) => {
  const m = /\.([A-Za-z0-9]+)$/.exec(String(nombre || ''));
  return m ? m[1].toLowerCase() : '';
};

export const cambiarExt = (nombre, nuevaExt) => {
  const base = String(nombre || 'archivo').replace(/\.[^.]+$/, '');
  return `${base}.${nuevaExt}`;
};

export const formatoUniversalDe = (doc) => (esVideoDoc(doc) ? 'mp4' : 'jpg');

async function correrFfmpeg(args) {
  await execFileAsync('ffmpeg', args, { timeout: 120000, maxBuffer: 4 * 1024 * 1024 });
}

/**
 * Devuelve { ruta, nombre, mimetype, transcodificado } listo para enviar o empaquetar en ZIP.
 * formato: 'original' | 'jpg' | 'png' | 'mp4'
 */
export async function prepararDescarga(rutaOrigen, doc, formatoSolicitado = 'original') {
  const nombreOrig = doc.nombre_final || doc.archivo || `${doc.arc}.${extDe(rutaOrigen) || 'bin'}`;
  const extOrig = extDe(nombreOrig) || extDe(rutaOrigen);
  const video = esVideoDoc(doc);
  const fmt = String(formatoSolicitado || 'original').toLowerCase();

  if (fmt === 'original' || !['jpg', 'png', 'mp4'].includes(fmt)) {
    return {
      ruta: rutaOrigen,
      nombre: nombreOrig,
      mimetype: MIME_FMT[extOrig] || doc.mimetype || 'application/octet-stream',
      transcodificado: false,
    };
  }

  // Si ya está en el formato destino (p. ej. .jpg pedido como jpg, .png como png, .mp4 como mp4)
  if ((fmt === 'jpg' && (extOrig === 'jpg' || extOrig === 'jpeg')) || (fmt === 'png' && extOrig === 'png') || (fmt === 'mp4' && extOrig === 'mp4')) {
    return {
      ruta: rutaOrigen,
      nombre: cambiarExt(nombreOrig, fmt),
      mimetype: MIME_FMT[fmt],
      transcodificado: false,
    };
  }

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, `${doc.arc}.${fmt}`);
  const nombreOut = cambiarExt(nombreOrig, fmt);

  if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 0) {
    return { ruta: cachePath, nombre: nombreOut, mimetype: MIME_FMT[fmt], transcodificado: true };
  }

  // Imágenes: sharp (y fallback a ffmpeg para HEIC si libheif no está compilado)
  if (!video && (fmt === 'jpg' || fmt === 'png')) {
    try {
      const pipe = sharp(rutaOrigen).rotate();
      if (fmt === 'jpg') await pipe.jpeg({ quality: 92, mozjpeg: true }).toFile(cachePath);
      else await pipe.png({ compressionLevel: 6 }).toFile(cachePath);
      return { ruta: cachePath, nombre: nombreOut, mimetype: MIME_FMT[fmt], transcodificado: true };
    } catch {
      try {
        await correrFfmpeg(['-y', '-i', rutaOrigen, '-frames:v', '1', cachePath]);
        if (fs.existsSync(cachePath) && fs.statSync(cachePath).size > 0) {
          return { ruta: cachePath, nombre: nombreOut, mimetype: MIME_FMT[fmt], transcodificado: true };
        }
      } catch {
        // Fallback seguro si el archivo no es decodificable (p. ej. fixture sintético de pruebas)
      }
    }
    return { ruta: rutaOrigen, nombre: nombreOrig, mimetype: MIME_FMT[extOrig] || doc.mimetype || 'application/octet-stream', transcodificado: false };
  }

  // Videos: transcodificación universal H.264 + AAC (.mp4) con faststart para Android/PC/WhatsApp
  if (video && fmt === 'mp4') {
    const tmpOut = `${cachePath}.tmp.mp4`;
    try {
      await correrFfmpeg([
        '-y', '-i', rutaOrigen,
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '23', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart',
        tmpOut,
      ]);
      if (fs.existsSync(tmpOut) && fs.statSync(tmpOut).size > 0) {
        fs.renameSync(tmpOut, cachePath);
        return { ruta: cachePath, nombre: nombreOut, mimetype: MIME_FMT.mp4, transcodificado: true };
      }
    } catch {
      try { if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut); } catch { /* noop */ }
    }
    return { ruta: rutaOrigen, nombre: nombreOrig, mimetype: MIME_FMT[extOrig] || doc.mimetype || 'video/mp4', transcodificado: false };
  }

  return { ruta: rutaOrigen, nombre: nombreOrig, mimetype: MIME_FMT[extOrig] || doc.mimetype || 'application/octet-stream', transcodificado: false };
}
