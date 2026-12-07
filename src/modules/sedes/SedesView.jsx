import React, { useEffect, useState, useCallback } from 'react';
import { api } from '../../api.js';
import { SEDES, CURSOS, ESTADOS, ESTADOS_GESTOR, cursoLabel } from '../../../shared/constants.js';

const SEDES_TAREA = [...SEDES, 'CCO'];
const etiquetaSede = (s) => (s === 'CCO' ? 'CCO Nacional' : s);
const PILL = { [ESTADOS.PENDIENTE]: 'p', [ESTADOS.EN_PROGRESO]: 'r', [ESTADOS.EN_REVISION]: 'r', [ESTADOS.APROBADO]: 'a', [ESTADOS.RECHAZADO]: 'c', [ESTADOS.CORREGIR]: 'c' };
const soloFecha = (c) => String(c || '').slice(0, 10);

function Modal({ titulo, onClose, children }) {
  return (
    <div className="ov" onClick={onClose}><div className="modal" onClick={(e) => e.stopPropagation()}>
      <div className="row"><h2 style={{ margin: 0 }}>{titulo}</h2><button style={{ marginLeft: 'auto' }} onClick={onClose}>✕</button></div>
      {children}
    </div></div>
  );
}

/** Formulario común de tarea (crear / editar). */
function FormTarea({ inicial, refs, onGuardar, etiqueta, onCancel }) {
  const [f, setF] = useState({ ...inicial, shots: (inicial.shots || []).join('\n') });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const guardar = async () => {
    setBusy(true); setErr('');
    try {
      await onGuardar({ ...f, shots: f.shots.split('\n').map((s) => s.trim()).filter(Boolean) });
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <label className="l">Sede destino</label>
      <select value={f.sede} onChange={set('sede')}>{SEDES_TAREA.map((s) => <option key={s} value={s}>{etiquetaSede(s)}</option>)}</select>
      <label className="l">Curso</label>
      <select value={f.curso} onChange={set('curso')}>{CURSOS.map((c) => <option key={c} value={c}>{cursoLabel(c)}</option>)}</select>
      <label className="l">Título (opcional)</label>
      <input maxLength={100} value={f.titulo || ''} onChange={set('titulo')} placeholder="Ej. Video de Navidad" />
      <label className="l">Fecha de entrega (obligatoria)</label>
      <input type="date" value={soloFecha(f.corte)} onChange={(e) => setF({ ...f, corte: e.target.value + String(f.corte || '').slice(10) })} />
      <label className="l">Shot List (opcional: un plano por línea, de 3 a 5)</label>
      <textarea rows={5} value={f.shots} onChange={set('shots')} />
      {refs && <>
        <label className="l">Video de referencia (El Repositorio)</label>
        <select value={f.ref || ''} onChange={set('ref')}><option value="">Sin referencia</option>{refs.map((r) => <option key={r[0]} value={r[0]}>{r[0]} · {r[1]}</option>)}</select></>}
      {err && <div className="err">{err}</div>}
      <div className="row" style={{ marginTop: 8 }}>
        <button className="gold" disabled={busy} onClick={guardar}>{etiqueta}</button>
        {onCancel && <button onClick={onCancel}>Cancelar</button>}
      </div>
    </>
  );
}

function Validar({ t, onDone }) {
  const [fb, setFb] = useState('');
  const [err, setErr] = useState('');
  const run = async (estado) => {
    try { setErr(''); await api.status(t.id, estado, { feedback: fb }); onDone(); } catch (e) { setErr(e.message); }
  };
  return (
    <div className="card"><b>{cursoLabel(t.curso)}</b> <span className="tag">{etiquetaSede(t.sede)}</span>
      {(t.arcs || []).map((a) => <div key={a}><a href={`/doc/${a}`} target="_blank" rel="noreferrer">▶ {a}</a></div>)}
      <textarea rows={2} value={fb} onChange={(e) => setFb(e.target.value)} placeholder="Motivo (obligatorio al rechazar)" />
      <div className="row">
        <button className="green" onClick={() => run(ESTADOS.APROBADO)}>[ Aprobar y Enviar a Studio ]</button>
        <button className="red" onClick={() => run(ESTADOS.RECHAZADO)}>[ Rechazar ]</button>
      </div>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

export default function SedesView() {
  const [sede, setSede] = useState(''); // '' = todas las sedes
  const [tareas, setTareas] = useState([]);
  const [refs, setRefs] = useState([]);
  const [editando, setEditando] = useState(null);
  const [moviendo, setMoviendo] = useState(null);
  const [msg, setMsg] = useState('');
  const [nonce, setNonce] = useState(0);
  const load = useCallback(() => api.tareas().then(setTareas), []);
  useEffect(() => { load(); api.referencias().then(setRefs); }, [load]);

  const lst = tareas.filter((t) => !sede || t.sede === sede).sort((a, b) => String(a.corte).localeCompare(String(b.corte)));
  const enRevision = lst.filter((t) => t.estado === ESTADOS.EN_REVISION);
  const pend = (s) => tareas.filter((t) => t.sede === s && t.estado === ESTADOS.EN_REVISION).length;

  const eliminar = async (t) => {
    const aviso = `¿Eliminar la tarea "${t.titulo || cursoLabel(t.curso)}" de ${etiquetaSede(t.sede)} (${soloFecha(t.corte) || 'sin fecha'})?` +
      (t.arcs?.length ? `\n\nLos ${t.arcs.length} archivo(s) ya entregados NO se borran: siguen en El Repositorio.` : '') + '\n\nEsta acción no se puede deshacer.';
    if (!window.confirm(aviso)) return;
    try { await api.eliminarTarea(t.id); setMsg(`🗑️ Tarea eliminada: ${cursoLabel(t.curso)} · ${etiquetaSede(t.sede)}`); load(); } catch (e) { setMsg('⚠ ' + e.message); }
  };

  return (
    <>
      <h2>Supervisión de Sedes · CCO Central</h2>
      <div className="card row">
        <button className={sede === '' ? 'gold' : ''} onClick={() => setSede('')}>Todas las sedes ({tareas.length})</button>
        {SEDES_TAREA.map((s) => <button key={s} className={s === sede ? 'gold' : ''} onClick={() => setSede(s)}>{etiquetaSede(s)}{pend(s) ? ` 🔵${pend(s)}` : ''}</button>)}
      </div>
      {msg && <div className="err">{msg}</div>}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))' }}>
        <div className="card"><h3>➕ Nueva tarea</h3>
          <FormTarea key={`${sede}-${nonce}`} inicial={{ sede: sede || 'Valencia', curso: 'PPA', titulo: '', corte: '', shots: [], ref: refs[0]?.[0] || '' }}
            refs={refs} etiqueta="Crear y asignar"
            onGuardar={async (d) => { await api.crearTarea(d); setMsg(`✅ Tarea creada: ${cursoLabel(d.curso)} · ${etiquetaSede(d.sede)} · ${d.corte}. Ya aparece en su itinerario.`); setNonce((n) => n + 1); load(); }} />
        </div>
        <div>
          <h3>Validación ({enRevision.length})</h3>
          {enRevision.map((t) => <Validar key={t.id} t={t} onDone={load} />)}
          {!enRevision.length && <p className="mut">Nada por validar.</p>}
          <h3>Tareas ({lst.length})</h3>
          {lst.map((t) => (
            <div key={t.id} className="card tarea">
              <div className="row">
                <b>{t.titulo || cursoLabel(t.curso)}</b>
                <span className={`pill ${PILL[t.estado] || ''}`}>{t.estado}</span>
              </div>
              <div className="mut">{t.titulo && `${cursoLabel(t.curso)} · `}{etiquetaSede(t.sede)} · 📅 {soloFecha(t.corte) || 'sin fecha'}{t.publicista ? ` · ${t.publicista}` : ''}{t.arcs?.length ? ` · 📎 ${t.arcs.length}` : ''}</div>
              {t.feedback && <div className="mut">💬 {t.feedback}</div>}
              <div className="row acciones">
                <button title="Editar" onClick={() => setEditando(t)}>✏️ Editar</button>
                <button title="Cambiar estado" onClick={() => setMoviendo(t)}>🔄 Estado</button>
                <button title="Eliminar" className="peligro" onClick={() => eliminar(t)}>🗑️ Eliminar</button>
              </div>
            </div>))}
          {!lst.length && <p className="mut">Sin tareas para esta selección.</p>}
        </div>
      </div>

      {editando && <Modal titulo={`Editar tarea · ${cursoLabel(editando.curso)}`} onClose={() => setEditando(null)}>
        <FormTarea inicial={editando} etiqueta="Guardar cambios" onCancel={() => setEditando(null)}
          onGuardar={async (d) => {
            await api.editarTarea(editando.id, { sede: d.sede, curso: d.curso, titulo: d.titulo, corte: d.corte, shots: d.shots });
            setEditando(null); setMsg('✏️ Tarea actualizada'); load();
          }} />
      </Modal>}

      {moviendo && <MoverEstado t={moviendo} onClose={() => setMoviendo(null)} onDone={(m) => { setMoviendo(null); setMsg(m); load(); }} />}
    </>
  );
}

function MoverEstado({ t, onClose, onDone }) {
  const actual = ESTADOS_GESTOR.find((k) => ESTADOS[k] === t.estado);
  const [estado, setEstado] = useState(actual || 'PENDIENTE');
  const [motivo, setMotivo] = useState(t.feedback || '');
  const [err, setErr] = useState('');
  const aplicar = async () => {
    try { setErr(''); await api.status(t.id, ESTADOS[estado], { feedback: motivo }); onDone(`🔄 Estado actualizado: ${ESTADOS[estado]}`); } catch (e) { setErr(e.message); }
  };
  return (
    <Modal titulo={`Cambiar estado · ${cursoLabel(t.curso)} · ${etiquetaSede(t.sede)}`} onClose={onClose}>
      {!actual && <p className="mut">Estado actual: {t.estado}</p>}
      <div className="seg" style={{ flexWrap: 'wrap' }}>
        {ESTADOS_GESTOR.map((k) => <button key={k} className={estado === k ? 'on' : ''} onClick={() => setEstado(k)}>{ESTADOS[k]}</button>)}
      </div>
      {estado === 'RECHAZADO' && <textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Motivo del rechazo (obligatorio)" />}
      {err && <div className="err">{err}</div>}
      <button className="gold" style={{ marginTop: 10 }} onClick={aplicar}>Aplicar</button>
    </Modal>
  );
}

