// Constantes compartidas cliente/servidor (catálogo oficial IDEA).
export const SEDES = ['Barquisimeto', 'Valencia', 'Maracaibo', 'Caracas', 'Charallave', 'San Cristóbal', 'Margarita'];
export const CURSOS = ['PPA', 'PCA', 'TMA', 'TDC', 'DDV', 'RPO', 'RPA', 'ING', 'CIA', 'ESPECIAL', 'BISTRO', 'NAUTICA'];
export const CURSO_LABEL = { ING: 'Inglés', ESPECIAL: 'Especial' };
export const cursoLabel = (c) => CURSO_LABEL[c] || c;
// 4 estados oficiales (idénticos en Airtable).
export const ESTADOS = {
  PENDIENTE: '🟡 Pendiente',
  EN_REVISION: '🔵 En Revisión CCO',
  CORREGIR: '🔴 Corregir',
  APROBADO: '🟢 Aprobado CCO',
  // Estados de gestión de CCO (gestor de tareas de /mercadeo/sedes).
  EN_PROGRESO: '🟠 En Progreso',
  RECHAZADO: '⛔ Rechazado',
};
// Estados que CCO puede asignar a una tarea desde el gestor, en orden.
export const ESTADOS_GESTOR = ['PENDIENTE', 'EN_PROGRESO', 'APROBADO', 'RECHAZADO'];
export const ROLES = { PUBLICISTA: 'publicista_campo', CCO: 'cco' };
