import React, { useEffect, useState, useCallback } from 'react';
import { api } from '../../api.js';
import { etiquetaDoc } from '../../shared/etiquetas.js';
import { cursoLabel } from '../../../shared/constants.js';

export default function Entregas({ refresh, filtro, sede }) {
  const [docs, setDocs] = useState([]);
  const [albumes, setAlbumes] = useState([]);
  const [sel, setSel] = useState([]);
  const [titulo, setTitulo] = useState('');
  const [creado, setCreado] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const cargar = useCallback(() => {
    api.entregas(sede).then(setDocs);
    api.albumes().then(setAlbumes).catch(() => {});
  }, [sede]);

  useEffect(() => { cargar(); }, [cargar, refresh]);

  const q = filtro.trim().toLowerCase();
  const vis = docs.filter((d) => !q || `${d.arc} ${d.archivo} ${d.nombre_final || ''} ${d.nombre_original_origen || ''} ${d.curso} ${(d.cursos_etiquetas || []).join(' ')} ${d.nota || ''}`.toLowerCase().includes(q));

  const toggle = (arc) => setSel((prev) => (prev.includes(arc) ? prev.filter((x) => x !== arc) : [...prev, arc]));
  const linkAbs = (u) => `${location.origin}${u}`;

  const copiar = async (url) => {
    try { await navigator.clipboard?.writeText(url); setMsg('✅ Enlace para alumnos copiado al portapapeles.'); }
    catch { setMsg('Enlace listo: ' + url); }
  };

  const generarAlbum = async (arcsLista, tituloSug) => {
    if (!arcsLista.length) return;
    setBusy(true); setMsg('');
    try {
      const first = docs.find((d) => d.arc === arcsLista[0]);
      const nom = (tituloSug || titulo || (first ? `${cursoLabel(first.curso)} · ${first.sede}` : 'Álbum IDEA')).trim();
      const a = await api.crearAlbum({ titulo: nom, arcs: arcsLista });
      setCreado(a);
      setSel([]);
      setTitulo('');
      cargar();
      await copiar(linkAbs(a.url));
    } catch (e) { setMsg('⚠ ' + e.message); }
    finally { setBusy(false); }
  };

  const revocar = async (codigo) => {
    if (!window.confirm('¿Desactivar este enlace público para alumnos? Los archivos siguen guardados en El Repositorio.')) return;
    try { await api.revocarAlbum(codigo); if (creado?.codigo === codigo) setCreado(null); cargar(); setMsg('🔒 Enlace desactivado.'); }
    catch (e) { setMsg('⚠ ' + e.message); }
  };

  return (
    <>
      <div className="row" style={{ alignItems: 'center', marginBottom: 8 }}>
        <h3 style={{ margin: 0 }}>Mis entregas a El Repositorio</h3>
        {vis.length > 0 && (
          <div className="row" style={{ marginLeft: 'auto' }}>
            {sel.length > 0 && (
              <input
                style={{ width: 220 }}
                placeholder="Título del álbum (ej. Grado TDC)"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
              />
            )}
            <button
              className="gold"
              disabled={busy || !sel.length}
              onClick={() => generarAlbum(sel)}
              title="Marca uno o varios archivos abajo para crear un álbum compartible con alumnos"
            >
              🔗 Crear enlace para alumnos ({sel.length})
            </button>
          </div>
        )}
      </div>

      {msg && <div className="card" style={{ marginBottom: 10, padding: '8px 12px' }}>{msg}</div>}

      {creado && (
        <div className="card" style={{ marginBottom: 12, borderLeft: '4px solid #0B192C' }}>
          <div className="row" style={{ alignItems: 'center' }}>
            <b>🔗 Enlace listo para alumnos: {creado.titulo}</b>
            <button style={{ marginLeft: 'auto' }} onClick={() => copiar(linkAbs(creado.url))}>📋 Copiar enlace</button>
            <a href={creado.url} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
              <button className="gold">👁️ Abrir vista alumnos</button>
            </a>
          </div>
          <div className="mut" style={{ marginTop: 4, wordBreak: 'break-all' }}>{linkAbs(creado.url)}</div>
        </div>
      )}

      {!vis.length && <div className="card mut">Aún no hay entregas registradas.</div>}
      <div className="grid">{vis.map((d) => {
        const marcado = sel.includes(d.arc);
        return (
          <div key={d.arc} className={`card hov ${marcado ? 'sel' : ''}`}>
            <div className="row" style={{ alignItems: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={marcado} onChange={() => toggle(d.arc)} />
                <code className="arc">{d.arc}</code>
              </label>
              <span className={`etq ${etiquetaDoc(d).clase}`}>{etiquetaDoc(d).texto}</span>
            </div>
            <div><b>{d.nombre_final || d.archivo}</b></div>
            {d.nombre_original_origen && <div className="mut">Original: {d.nombre_original_origen}</div>}
            <div className="mut">{d.sede} · {cursoLabel(d.curso)}{(d.cursos_etiquetas || []).length ? ` + ${d.cursos_etiquetas.map(cursoLabel).join(' + ')}` : ''} · {d.tipo_archivo || d.tipo || 'Archivo'} · {(d.bytes / 1048576).toFixed(2)} MB</div>
            {d.nota && <div className="mut">📝 {d.nota}</div>}
            <div className="row" style={{ marginTop: 8 }}>
              <button disabled={busy} onClick={() => generarAlbum([d.arc], `${cursoLabel(d.curso)} · ${d.sede}`)}>
                🔗 Enlace alumnos
              </button>
            </div>
          </div>
        );
      })}</div>

      {albumes.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <h4 style={{ margin: '0 0 8px' }}>🔗 Enlaces activos compartidos con alumnos ({albumes.length})</h4>
          {albumes.map((a) => (
            <div key={a.codigo} className="row" style={{ alignItems: 'center', padding: '6px 0', borderTop: '1px solid #E2E8F0' }}>
              <div>
                <b>{a.titulo}</b> <span className="tag">{a.arcs.length} arch.</span>
                <div className="mut">{linkAbs(a.url)} · vence {String(a.expira_en || '').slice(0, 10)}</div>
              </div>
              <div className="row" style={{ marginLeft: 'auto' }}>
                <button onClick={() => copiar(linkAbs(a.url))}>📋 Copiar</button>
                <a href={a.url} target="_blank" rel="noreferrer"><button>👁️ Ver</button></a>
                <button className="peligro" onClick={() => revocar(a.codigo)}>🗑️ Desactivar</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
