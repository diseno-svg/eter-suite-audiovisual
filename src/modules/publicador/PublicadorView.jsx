import React, { useEffect, useState } from 'react';
import { api } from '../../api.js';

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const FORMATOS = ['Historia', 'Feed', 'Carrusel', 'Reel'];

export default function PublicadorView() {
  const [piezas, setPiezas] = useState([]);
  const [selId, setSelId] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api.piezas().then(setPiezas);
  useEffect(() => { load(); }, []);
  const p = piezas.find((x) => x.id === selId);

  const cambiarFormato = async (fmt) => {
    if (!p) return;
    setBusy(true); setMsg('');
    try {
      const upd = await api.editarPieza(p.id, { formato: fmt });
      setPiezas((prev) => prev.map((x) => (x.id === p.id ? upd : x)));
      setMsg(`📐 Formato actualizado a ${fmt}.`);
    } catch (e) { setMsg('⚠ ' + e.message); }
    finally { setBusy(false); }
  };

  const regenerarCaption = async () => {
    if (!p) return;
    setBusy(true); setMsg('');
    try {
      const r = await api.regenerarCaption(p.id, { formato: p.formato || 'Reel' });
      setPiezas((prev) => prev.map((x) => (x.id === p.id ? r.pieza : x)));
      setMsg(`✨ Caption, hook y hashtags regenerados para formato ${r.pieza.formato} (${r.guion.motor}).`);
    } catch (e) { setMsg('⚠ ' + e.message); }
    finally { setBusy(false); }
  };

  const guardarEdicion = async (campo, valor) => {
    if (!p) return;
    setPiezas((prev) => prev.map((x) => (x.id === p.id ? { ...x, [campo]: valor } : x)));
    try { await api.editarPieza(p.id, { [campo]: valor }); } catch { /* noop */ }
  };

  const copiar = () => {
    navigator.clipboard?.writeText(`${p.copy}\n\n${p.tags}`);
    setMsg('📋 Copy y hashtags copiados al portapapeles.');
    window.open(`/doc/${p.arc}`, '_blank');
  };
  const marcar = async () => { await api.marcarPublicado(p.id); load(); };

  return (
    <>
      <h2>El Publicador · Despacho manual</h2>
      <p className="mut">Modo borrador y descarga manual (sin publicación automática en Meta Ads): selecciona el formato, revisa el Caption IA, descarga y marca como publicado.</p>
      {msg && <div className="card" style={{ marginBottom: 10, padding: '8px 12px' }}>{msg}</div>}
      <div className="cal">{DIAS.map((d, i) => (
        <div key={d}><h3>{d}</h3>
          {piezas.filter((x) => x.dia === i).map((x) => (
            <div key={x.id} className={`card ${selId === x.id ? 'sel' : ''}`} style={{ cursor: 'pointer' }} onClick={() => setSelId(x.id)}>
              <b>{x.titulo}</b>
              <div className="mut">🕒 {x.hora} · <span className="tag">{x.formato || 'Reel'}</span>{x.retocado ? ' ✨' : ''}</div>
              <span className="tag">{x.publicado ? '✅ Publicado' : 'Por publicar'}</span>
            </div>))}
        </div>))}</div>

      {p && (
        <div className="card" style={{ marginTop: 14 }}>
          <div className="row" style={{ alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>{p.titulo} · {p.arc}</h3>
            {p.retocado && <span className="tag" style={{ marginLeft: 8 }}>✨ Retocada IA</span>}
            {p.confirmado_rt66 && <span className="tag" style={{ marginLeft: 'auto' }}>🔒 Aprobado RT-66</span>}
          </div>

          <div style={{ marginTop: 12 }}>
            <label className="l">Formato de salida</label>
            <div className="seg" style={{ marginTop: 4 }}>
              {FORMATOS.map((f) => (
                <button key={f} type="button" disabled={busy} className={(p.formato || 'Reel') === f ? 'on' : ''} onClick={() => cambiarFormato(f)}>
                  {f}
                </button>
              ))}
            </div>
          </div>

          {p.hook && (
            <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 8, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <b>🎯 Hook sugerido ({p.formato || 'Reel'}):</b> {p.hook}
            </div>
          )}

          <div style={{ marginTop: 10 }}>
            <div className="row" style={{ alignItems: 'center', marginBottom: 4 }}>
              <label className="l" style={{ margin: 0 }}>Caption persuasivo (auto-generado por IA)</label>
              <button style={{ marginLeft: 'auto' }} disabled={busy} onClick={regenerarCaption}>
                {busy ? '⏳ Generando…' : '✨ Regenerar Caption IA'}
              </button>
            </div>
            <textarea rows={5} value={p.copy || ''} onChange={(e) => guardarEdicion('copy', e.target.value)} style={{ width: '100%' }} />
          </div>

          <div style={{ marginTop: 8 }}>
            <label className="l">Hashtags</label>
            <input value={p.tags || ''} onChange={(e) => guardarEdicion('tags', e.target.value)} style={{ width: '100%' }} />
          </div>

          <p className="mut" style={{ marginTop: 8 }}><b>Hora recomendada:</b> {DIAS[p.dia] || 'Lun'} {p.hora} · <b>Destino:</b> {p.destino || 'Orgánico'}</p>

          <div className="row" style={{ marginTop: 10, alignItems: 'center' }}>
            <button className="gold" onClick={copiar}>[ 📋 Copiar Copy y Descargar Video ]</button>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={!!p.publicado} disabled={!!p.publicado} onChange={marcar} />
              [ Marcar como Publicado ]
            </label>
          </div>
          {p.publicado && <p className="mut">Marcado por {p.publicado.por} · {new Date(p.publicado.fecha).toLocaleString()}</p>}
        </div>
      )}
    </>
  );
}
