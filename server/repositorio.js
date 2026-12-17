// Reglas de enrutamiento y rebautizo de El Repositorio (lógica pura, sin I/O).
import crypto from 'node:crypto';
import path from 'node:path';

export const RAIZ_PAUTAS = '30. DISEÑO/30.2.13 Contenido Audiovisual Publicitario/01_Pautas_Sedes_2026_2027';

// Nombre de la sede en la carpeta (sin tildes) y código de 3 letras para el nombre de archivo.
export const SEDE_CARPETA = {
  Valencia: 'Valencia', Maracaibo: 'Maracaibo', Barquisimeto: 'Barquisimeto', Charallave: 'Charallave',
  Caracas: 'Caracas', 'San Cristóbal': 'San Cristobal', Margarita: 'Margarita', CCO: 'Barquisimeto',
};
export const COD_SEDE = {
  Valencia: 'VLN', Maracaibo: 'MAR', Barquisimeto: 'BRM', Charallave: 'CHL',
  Caracas: 'CCS', 'San Cristóbal': 'SCI', Margarita: 'PMV', CCO: 'CCO',
};
export const CURSOS_REPO = ['TMA', 'PPA', 'PCA', 'TDC', 'DDV', 'RPA', 'ING', 'CIA', 'Institucional'];
export const DESTINOS = ['Pauta_Meta_Ads', 'Organico_Redes', 'Studio_PRO_Higgsfield'];
const ALIAS = { GENERAL: 'Institucional', ESPECIAL: 'Institucional', INSTITUCIONAL: 'Institucional' };

/** Devuelve el curso canónico del catálogo del Repositorio, o null si no existe. */
export function normCurso(c) {
  if (!c) return null;
  const up = String(c).trim().toUpperCase();
  return ALIAS[up] || CURSOS_REPO.find((x) => x.toUpperCase() === up) || null;
}

/** Nombre original saneado: sin rutas, sin caracteres de control ni reservados. Solo se guarda como metadato. */
export function sanitizarNombre(n) {
  const base = path.posix.basename(String(n ?? '').replace(/\\/g, '/'));
  // eslint-disable-next-line no-control-regex
  return base.normalize('NFC').replace(/[\u0000-\u001f<>:"|?*]/g, '').trim().slice(0, 200) || 'sin_nombre';
}

/** Tipo y extensión canónica a partir del archivo (nunca de lo que diga el cliente). */
export function infoArchivo(nombre) {
  const m = /\.([A-Za-z0-9]+)$/.exec(nombre);
  const e = (m ? m[1] : '').toLowerCase();
  if (e === 'mp4' || e === 'mov') return { ext: e, tipo: 'Videos', token: 'VIDEO' };
  if (e === 'jpg' || e === 'jpeg') return { ext: 'jpg', tipo: 'Fotos', token: 'FOTO' };
  if (e === 'png' || e === 'heic' || e === 'heif') return { ext: e, tipo: 'Fotos', token: 'FOTO' };
  if (['nef', 'cr2', 'cr3', 'arw', 'dng'].includes(e)) return { ext: e, tipo: 'Fotos', token: 'RAW' };
  return null;
}

export const fechaYMD = (d = new Date()) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I para evitar confusiones
export const shortId = () => Array.from({ length: 5 }, () => ALFABETO[crypto.randomInt(ALFABETO.length)]).join('');

/**
 * Calcula carpeta y nombre final de un archivo.
 * seccion: 'crudo' → 01_Crudo_Bruto/{Videos|Fotos}/{curso}   (Flujo B: material bruto de apoyo)
 *          'entrega' → 02_Material_Terminado_Studio/Entregas_Sede (Flujo A: pieza final de la sede)
 *          'terminado' → 02_Material_Terminado_Studio/{destino}   (aprobado en Studio)
 * existe(nombreFinal, carpeta) evita colisiones de SHORT_ID.
 */
const slugDescripcion = (txt) => String(txt || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 28);

export function planArchivo({ sede, curso, originalname, seccion = 'crudo', destino, descripcion = '', existe = () => false, fecha = new Date() }) {
  const carpetaSede = SEDE_CARPETA[sede];
  if (!carpetaSede) throw new ErrorRepo(`Sede sin carpeta en El Repositorio: ${sede}`);
  const c = normCurso(curso);
  if (!c) throw new ErrorRepo(`Curso inválido: ${curso}`);
  const original = sanitizarNombre(originalname);
  const info = infoArchivo(original);
  if (!info) throw new ErrorRepo(`Formato no permitido (${original}). Solo .mp4, .mov, .jpg, .png, .heic o RAW (.nef, .cr2, .cr3, .arw, .dng)`);

  let carpeta;
  if (seccion === 'crudo') carpeta = `${RAIZ_PAUTAS}/${carpetaSede}/01_Crudo_Bruto/${info.tipo}/${c}`;
  else if (seccion === 'entrega') carpeta = `${RAIZ_PAUTAS}/${carpetaSede}/02_Material_Terminado_Studio/Entregas_Sede`;
  else if (seccion === 'terminado') {
    if (!DESTINOS.includes(destino)) throw new ErrorRepo(`Destino inválido: ${destino}`);
    carpeta = `${RAIZ_PAUTAS}/${carpetaSede}/02_Material_Terminado_Studio/${destino}`;
  } else throw new ErrorRepo('Sección inválida');

  const sufijo = seccion === 'crudo' ? 'CRUDO' : 'FINAL';
  const desc = slugDescripcion(descripcion);
  const mid = desc ? `${desc}_${info.token}-${sufijo}` : `${info.token}-${sufijo}`;
  let nombre;
  do nombre = `${COD_SEDE[sede]}_${c.toUpperCase()}_${mid}_${fechaYMD(fecha)}_${shortId()}.${info.ext}`;
  while (existe(nombre, carpeta));
  return { carpeta, nombre, original, tipo_archivo: info.tipo, curso: c, estado_produccion: { crudo: 'crudo_puro', entrega: 'producido_sede', terminado: 'producido_limpio' }[seccion] };
}

export class ErrorRepo extends Error {}


