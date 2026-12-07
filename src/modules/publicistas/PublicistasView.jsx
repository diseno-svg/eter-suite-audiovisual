import React, { useEffect, useState, useCallback } from 'react';
import { api } from '../../api.js';
import Itinerario, { entregado, semanaInicial, resumenSemana, rangoSemana } from './Itinerario.jsx';
import Progreso from '../../shared/Progreso.jsx';
import Entregas from './Entregas.jsx';
import Pautas from './Pautas.jsx';
import SubirModal from './SubirModal.jsx';
import { cursoLabel } from '../../../shared/constants.js';

const MENU = [['itinerario', '📅', 'Itinerario & Calendario'], ['entregas', '🗂️', 'Mis Entregas a El Repositorio'], ['pautas', '📋', 'Pautas de Cobertura']];
const FRASES = ['La pasión por volar se transmite en cada toma', 'Cada imagen es una huella de nuestra excelencia aeronáutica', 'Disciplina en tierra, precisión en el aire'];

const saludo = () => { const h = new Date().getHours(); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches'; };

export default function PublicistasView({ user, onLogout, embedded = false, soloLectura = false, sedeVista, semana: semanaProp, onSemana }) {
  const verSede = sedeVista === undefined ? undefined : sedeVista; // '' = todas (torre de control)
  const etiquetaSede = verSede === '' ? 'todas las sedes' : user.sede;
  const [sec, setSec] = useState('itinerario');
  const [eventos, setEventos] = useState([]);
  const [entregas, setEntregas] = useState([]);
  const [det, setDet] = useState(null);
  const [subir, setSubir] = useState(null); // null | {} | evento
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(false);
  const [tick, setTick] = useState(0);
  const load = useCallback(() => { api.tareas(verSede).then(setEventos); api.entregas(verSede).then(setEntregas); setTick((t) => t + 1); }, [verSede]);
  useEffect(() => { load(); }, [load]);

  const [delta, setDelta] = useState(null);
  const offset = semanaProp ?? delta ?? semanaInicial(eventos);
  const setOffset = onSemana || setDelta;
  const res = resumenSemana(eventos, offset);
  const semana = eventos;
  const frase = FRASES[new Date().getDate() % FRASES.length];

  return (
    <div className={`shell ${embedded ? 'embedded' : ''}`}>
      <aside className="side">
        <div className="logo"><span className="iso">✈</span><div><b>ÉTER</b><small>Portal de Corresponsales</small></div></div>
        <nav>{MENU.map(([k, i, l]) => (
          <button key={k} className={sec === k ? 'act' : ''} onClick={() => setSec(k)}><span>{i}</span>{l}</button>))}</nav>
        <div className="side-foot">Centro de Control Operativo (CCO)<br />Mercadeo y Publicidad</div>
      </aside>

      <div className="content">
        <header className="bar-top">
          <input className="search" placeholder="🔎 Buscar eventos, cursos o fechas…" value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="chip"><i className="dot" /> {verSede === '' ? 'Todas las sedes' : 'Sede ' + user.sede} · En línea</span>
          {!soloLectura && <button className="gold" onClick={() => setSubir({})}>+ Subir Material a El Repositorio</button>}
          {!soloLectura && <div className="umenu">
            <button onClick={() => setMenu(!menu)}>👤 {user.nombre} ▾</button>
            {menu && <div className="drop-menu"><button onClick={onLogout}>Cerrar sesión</button></div>}
          </div>}
          <div className="prog-strip">
            <div className="prog-txt"><b>{res.pct}% Cumplido</b> · {res.hechos} de {res.total} entregas <span className="mut">· semana {rangoSemana(offset)}</span></div>
            <Progreso pct={res.pct} />
          </div>
        </header>
        {embedded && <div className="row" style={{ padding: '10px 22px 0' }}>{MENU.map(([k, i, l]) => (
          <button key={k} className={sec === k ? 'gold' : ''} onClick={() => setSec(k)}>{i} {l}</button>))}</div>}

        <main className="body">
          <section className="hero">
            <div>
              <h1>¡{saludo()}, equipo de {etiquetaSede}!</h1>
              <p>Listos para capturar la excelencia aeronáutica de esta semana ✈️</p>
              <em>«{frase}»</em>
            </div>
            <div className="stats">
              <div><b>{semana.length}</b><span>Eventos programados</span></div>
              <div><b>{semana.filter(entregado).length}</b><span>Cubiertos</span></div>
              <div><b>{entregas.length}</b><span>Archivos en El Repositorio</span></div>
            </div>
          </section>

          {sec === 'itinerario' && <Itinerario eventos={eventos} onEvento={setDet} filtro={q} offset={offset} setOffset={setOffset} />}
          {sec === 'entregas' && <Entregas refresh={tick} filtro={q} sede={verSede} />}
          {sec === 'pautas' && <Pautas />}
        </main>
      </div>

      {det && <div className="ov" onClick={() => setDet(null)}><div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="row"><h2 style={{ margin: 0 }}>{det.titulo || cursoLabel(det.curso)}</h2>
          <span className={`pill ${entregado(det) ? 'a' : 'p'}`}>{entregado(det) ? 'Entregado' : 'Pendiente'}</span>
          <button style={{ marginLeft: 'auto' }} onClick={() => setDet(null)}>✕</button></div>
        <p className="mut">📅 {det.corte || 'Fecha por definir'} · Sede {det.sede}{det.publicista ? ` · ${det.publicista}` : ''}</p>
        {det.shots?.length > 0 && <><b>Qué cubrir</b><ul>{det.shots.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
        {(det.arcs || []).map((a) => <div key={a} className="mut">📎 {a}</div>)}
        {!soloLectura && <button className="gold big" style={{ width: '100%', marginTop: 14 }} onClick={() => { setSubir(det); setDet(null); }}>+ Subir Cobertura a El Repositorio</button>}
      </div></div>}

      {subir && <SubirModal evento={subir.id ? subir : null} onClose={() => setSubir(null)} onDone={load} />}
    </div>
  );
}


