import React, { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { SEDES } from '../../../shared/constants.js';
import PublicistasView from '../publicistas/PublicistasView.jsx';
import { semanaInicial, resumenSemana, rangoSemana } from '../publicistas/Itinerario.jsx';
import Progreso from '../../shared/Progreso.jsx';

const estadoSede = (r) => (!r.total ? 'na' : r.pct >= 100 ? 'ok' : r.vencidos ? 'late' : 'run');

/** Torre de control CCO: avance nacional y por sede; ver el portal de cualquier sede (solo lectura). */
export default function TorreView({ user }) {
  const [sede, setSede] = useState('');
  const [todos, setTodos] = useState([]);
  const [delta, setDelta] = useState(null);
  useEffect(() => {
    const cargar = () => api.tareas().then(setTodos).catch(() => {});
    cargar(); const id = setInterval(cargar, 15000); return () => clearInterval(id);
  }, []);
  const offset = delta ?? semanaInicial(todos);
  const nac = resumenSemana(todos, offset);
  const porSede = (s) => resumenSemana(todos.filter((t) => t.sede === s), offset);

  return (
    <>
      <h2>🗼 Torre de Control · CCO</h2>
      <div className="card">
        <div className="row">
          <b>Avance nacional · semana {rangoSemana(offset)}</b>
          <span className="mut" style={{ marginLeft: 'auto' }}>{nac.pct}% Cumplido · {nac.hechos} de {nac.total} entregas{nac.vencidos ? ` · ${nac.vencidos} vencidas` : ''}</span>
        </div>
        <Progreso pct={nac.pct} />
        <div className="sedes">
          <button className={`sede-btn ${sede === '' ? 'on' : ''}`} onClick={() => setSede('')}>
            <span>Todas las sedes</span><b>{nac.pct}%</b><Progreso pct={nac.pct} />
          </button>
          {SEDES.map((s) => { const r = porSede(s); const e = estadoSede(r); return (
            <button key={s} className={`sede-btn ${sede === s ? 'on' : ''} ${e}`} onClick={() => setSede(s)}
              title={r.total ? `${r.hechos} de ${r.total} entregas${r.vencidos ? ` · ${r.vencidos} vencidas` : ''}` : 'Sin asignaciones esta semana'}>
              <span><i className="sdot" />{s}</span><b>{r.total ? r.pct + '%' : '—'}</b><Progreso pct={r.pct} />
            </button>); })}
        </div>
        <div className="mut" style={{ marginTop: 8 }}>
          <i className="sdot ok" /> Al día &nbsp; <i className="sdot run" /> En curso &nbsp; <i className="sdot late" /> Con vencidas &nbsp; <i className="sdot na" /> Sin asignaciones
        </div>
      </div>
      <PublicistasView key={sede} embedded soloLectura sedeVista={sede} semana={offset} onSemana={setDelta}
        user={{ ...user, sede: sede || 'Todas' }} />
    </>
  );
}
