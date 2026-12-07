import React from 'react';

import { cursoLabel } from '../../../shared/constants.js';
const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const fechaDe = (t) => {
  if (!t.corte) return null;
  const m = String(t.corte).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null;
};
const lunesDe = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const mismoDia = (a, b) => a.toDateString() === b.toDateString();
export const entregado = (t) => !!t.arcs?.length;

export function semanaDe(eventos, offset) {
  const base = lunesDe(new Date());
  base.setDate(base.getDate() + offset * 7);
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(base); d.setDate(base.getDate() + i); return d; })
    .map((d) => ({ d, eventos: eventos.filter((e) => fechaDe(e) && mismoDia(fechaDe(e), d)) }));
}

/** Semana inicial: la actual; si no tiene eventos, la próxima que los tenga. */
export function semanaInicial(eventos) {
  for (let o = 0; o < 12; o++) if (semanaDe(eventos, o).some((s) => s.eventos.length)) return o;
  return 0;
}
/** Cumplimiento de una semana: total, entregados, %, y si hay pendientes vencidos. */
export function resumenSemana(eventos, offset) {
  const ev = semanaDe(eventos, offset).flatMap((s) => s.eventos);
  const hechos = ev.filter(entregado).length;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const vencidos = ev.filter((e) => !entregado(e) && fechaDe(e) < hoy).length;
  return { total: ev.length, hechos, pct: ev.length ? Math.round((hechos / ev.length) * 100) : 0, vencidos };
}
export function rangoSemana(offset) {
  const s = semanaDe([], offset);
  return `${s[0].d.getDate()} ${MESES[s[0].d.getMonth()]} – ${s[6].d.getDate()} ${MESES[s[6].d.getMonth()]}`;
}

export default function Itinerario({ eventos, onEvento, filtro, offset, setOffset }) {
  const setDelta = setOffset;  const sem = semanaDe(eventos, offset);
  const q = filtro.trim().toLowerCase();
  const hoy = new Date();
  const rango = `${sem[0].d.getDate()} ${MESES[sem[0].d.getMonth()]} – ${sem[6].d.getDate()} ${MESES[sem[6].d.getMonth()]}`;
  const coincide = (e) => !q || [e.curso, e.titulo, e.publicista, e.corte, ...(e.shots || [])].join(' ').toLowerCase().includes(q);

  return (
    <>
      <div className="row" style={{ margin: '18px 0 10px' }}>
        <h3 style={{ margin: 0 }}>Itinerario semanal · {rango}</h3>
        <div style={{ marginLeft: 'auto' }} className="row">
          <button onClick={() => setDelta(offset - 1)}>‹ Anterior</button>
          <button onClick={() => setDelta(0)}>Esta semana</button>
          <button onClick={() => setDelta(offset + 1)}>Siguiente ›</button>
        </div>
      </div>
      <div className="cal">{sem.map(({ d, eventos: ev }, i) => (
        <div key={i} className={`day ${mismoDia(d, hoy) ? 'today' : ''}`}>
          <h4>{DIAS[i]} <span>{d.getDate()} {MESES[d.getMonth()]}</span></h4>
          {ev.filter(coincide).map((e) => (
            <div key={e.id} className="it" onClick={() => onEvento(e)}>
              <b>{cursoLabel(e.curso)}</b><div className="mut">{e.titulo || e.publicista}</div>
              <span className={`pill ${entregado(e) ? 'a' : 'p'}`}>{entregado(e) ? 'Entregado' : 'Pendiente'}</span>
            </div>))}
          {!ev.filter(coincide).length && <div className="mut empty">{i === 6 ? 'Solo historias' : 'Sin actividades'}</div>}
        </div>))}
      </div>
    </>
  );
}


