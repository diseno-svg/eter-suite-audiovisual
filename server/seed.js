import { ESTADOS } from '../shared/constants.js';
import { ITINERARIO_OFICIAL } from '../shared/itinerario.js';

// Eventos reales del itinerario oficial (corte = solo fecha; sin Shot List por ahora).
export const seedTareas = () => ITINERARIO_OFICIAL.map((e, i) => ({
  id: i + 1, sede: e.sede, curso: e.curso, titulo: e.titulo || '', publicista: e.publicista, corte: e.fecha,
  estado: ESTADOS.PENDIENTE, ref: '', feedback: '', shots: [],
}));
export const seedPiezas = () => [
  { id: 1, arc: 'ARC-2E2E2E2E2E', titulo: 'PPA · Valencia (Fast-Track)', dia: 1, hora: '19:00',
    copy: '¿Y si tu oficina fuera a 10.000 pies? Reserva tu cupo de PPA hoy.', tags: '#IDEA #Aviación #PPA', publicado: null },
];
export const REFS = [
  ['ARC-7F3A19C0D2', 'Reel despegue cinematográfico', 'PPA'], ['ARC-1B22E0AA45', 'Día en cabina TDC', 'TDC'],
  ['ARC-90CC11D3E7', 'Taller OMA 656 – hook mecánico', 'TMA'], ['ARC-C0FFEE1234', 'Despacho en acción', 'DDV'],
  ['ARC-BEEF000099', 'Bistró – plato del día', 'BISTRO'],
];
