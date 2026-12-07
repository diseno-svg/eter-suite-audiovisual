import React, { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { etiquetaDoc } from '../../shared/etiquetas.js';

export default function Entregas({ refresh, filtro, sede }) {
  const [docs, setDocs] = useState([]);
  useEffect(() => { api.entregas(sede).then(setDocs); }, [refresh, sede]);
  const q = filtro.trim().toLowerCase();
  const vis = docs.filter((d) => !q || `${d.arc} ${d.archivo} ${d.nombre_final || ''} ${d.nombre_original_origen || ''} ${d.curso} ${d.nota || ''}`.toLowerCase().includes(q));
  return (
    <>
      <h3>Mis entregas a El Repositorio</h3>
      {!vis.length && <div className="card mut">Aún no hay entregas registradas.</div>}
      <div className="grid">{vis.map((d) => (
        <div key={d.arc} className="card hov">
          <code className="arc">{d.arc}</code>
          <span className={`etq ${etiquetaDoc(d).clase}`}>{etiquetaDoc(d).texto}</span>
          <div><b>{d.nombre_final || d.archivo}</b></div>
          {d.nombre_original_origen && <div className="mut">Original: {d.nombre_original_origen}</div>}
          <div className="mut">{d.sede} · {d.curso} · {d.tipo || 'Archivo'} · {(d.bytes / 1048576).toFixed(2)} MB</div>
          {d.nota && <div className="mut">📝 {d.nota}</div>}
        </div>))}
      </div>
    </>
  );
}
