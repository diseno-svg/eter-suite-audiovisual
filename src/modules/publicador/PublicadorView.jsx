import React, { useEffect, useState } from 'react';
import { api } from '../../api.js';

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export default function PublicadorView() {
  const [piezas, setPiezas] = useState([]);
  const [selId, setSelId] = useState(null);
  const load = () => api.piezas().then(setPiezas);
  useEffect(() => { load(); }, []);
  const p = piezas.find((x) => x.id === selId);
  const copiar = () => { navigator.clipboard?.writeText(`${p.copy}\n\n${p.tags}`); window.open(`/doc/${p.arc}`, '_blank'); };
  const marcar = async () => { await api.marcarPublicado(p.id); load(); };
  return (
    <>
      <h2>El Publicador · Despacho manual</h2>
      <p className="mut">Sin APIs de redes: se descarga, se publica a mano y se marca.</p>
      <div className="cal">{DIAS.map((d, i) => (
        <div key={d}><h3>{d}</h3>
          {piezas.filter((x) => x.dia === i).map((x) => (
            <div key={x.id} className="card" style={{ cursor: 'pointer' }} onClick={() => setSelId(x.id)}>
              <b>{x.titulo}</b><div className="mut">🕒 {x.hora}</div>
              <span className="tag">{x.publicado ? '✅ Publicado' : 'Por publicar'}</span></div>))}
        </div>))}</div>
      {p && <div className="card"><h3>{p.titulo} · {p.arc}</h3>
        <p><b>Copy:</b> {p.copy}</p><p><b>Hashtags:</b> {p.tags}</p><p><b>Hora recomendada:</b> {DIAS[p.dia]} {p.hora}</p>
        <div className="row"><button className="gold" onClick={copiar}>[ 📋 Copiar Copy y Descargar Video ]</button>
          <label><input type="checkbox" checked={!!p.publicado} disabled={!!p.publicado} onChange={marcar} /> [ Marcar como Publicado ]</label></div>
        {p.publicado && <p className="mut">Marcado por {p.publicado.por} · {new Date(p.publicado.fecha).toLocaleString()}</p>}
      </div>}
    </>
  );
}
