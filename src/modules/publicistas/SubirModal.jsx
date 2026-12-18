import React, { useState, useRef, useMemo, useEffect } from 'react';
import { api } from '../../api.js';
import { cursoLabel } from '../../../shared/constants.js';

export const CARRERAS = [
  ['Piloto Privado', 'PPA'], ['Piloto Comercial', 'PCA'], ['Tripulante de Cabina', 'TDC'], ['Mecánica', 'TMA'], ['Drones', 'RPA'],
  ['Despacho de Vuelo', 'DDV'], ['Inglés', 'ING'], ['CIA', 'CIA'], ['Institucional / General', 'Institucional'],
];

export const EVENTOS_TIPO = [
  'Graduación', 'Práctica', 'Clase', 'Instalaciones', 'Aeronaves', 'Evento institucional', 'Testimonial', 'Navidad',
];

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Fotos (incluye RAW de cámara) y videos pueden mezclarse en la misma selección.
const RX_VALIDO = /\.(jpe?g|png|heic|heif|nef|cr2|cr3|arw|dng|mp4|mov)$/i;
const RX_VIDEO = /\.(mp4|mov)$/i;
const ACCEPT = '.jpg,.jpeg,.png,.heic,.heif,.nef,.cr2,.cr3,.arw,.dng,.mp4,.mov';

// Cola de subida por bloques: el servidor admite hasta 30 archivos por petición y un proxy (Cloud Run HTTP/1)
// puede limitar cada petición a ~32 MB; por eso se corta por cantidad Y por tamaño.
const MAX_LOTE_ARCHIVOS = 20;
const MAX_LOTE_BYTES = 28 * 1024 * 1024;
// Archivos pesados (réflex grandes, videos): subida directa a la bóveda con URL firmada, uno por uno, sin pasar por Cloud Run.
const UMBRAL_DIRECTA = 20 * 1024 * 1024;

const fmtTam = (b) => (b >= 1073741824 ? `${(b / 1073741824).toFixed(2)} GB` : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const claveArchivo = (f) => `${f.name}|${f.size}|${f.lastModified}`;

function armarLotes(items) {
  const lotes = [];
  let actual = [];
  let bytes = 0;
  const cerrar = () => { if (actual.length) lotes.push(actual); actual = []; bytes = 0; };
  for (const it of items) {
    const sz = it.file.size;
    if (sz >= UMBRAL_DIRECTA) { cerrar(); lotes.push([it]); continue; }
    if (actual.length && (actual.length >= MAX_LOTE_ARCHIVOS || bytes + sz > MAX_LOTE_BYTES)) cerrar();
    actual.push(it); bytes += sz;
  }
  cerrar();
  return lotes;
}

/** Modal de subida de MATERIAL FINAL. evento: tarea/evento opcional al que se liga la cobertura. */
export default function SubirModal({ evento, onClose, onDone }) {
  const [carrera, setCarrera] = useState(evento ? CARRERAS.find((c) => c[1] === evento.curso)?.[1] || 'Institucional' : 'PPA');
  const [extras, setExtras] = useState([]); // cursos adicionales (práctica conjunta): quedan como etiquetas
  const [eventoTipo, setEventoTipo] = useState('');
  const [otroEvento, setOtroEvento] = useState(false);
  const [nota, setNota] = useState('');
  const [crearAlbum, setCrearAlbum] = useState(!evento);
  const [albumModo, setAlbumModo] = useState('nuevo'); // 'nuevo' | 'existente'
  const [albumExistentes, setAlbumExistentes] = useState([]);
  const [albumSeleccionado, setAlbumSeleccionado] = useState('');
  const [albumTitulo, setAlbumTitulo] = useState('');
  const [albumCreado, setAlbumCreado] = useState(null);
  const [items, setItems] = useState([]); // { id, file, estado: pendiente|subiendo|ok|error, arc, error }
  const [rechazados, setRechazados] = useState(0);
  const [over, setOver] = useState(false);
  const [pct, setPct] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [fin, setFin] = useState(false);
  const input = useRef();
  const seq = useRef(0);
  const albumCodigoRef = useRef('');

  useEffect(() => {
    api.albumes().then((list) => {
      if (Array.isArray(list)) setAlbumExistentes(list.filter((a) => a.tipo !== 'redes_sociales'));
    }).catch(() => {});
  }, []);

  const stats = useMemo(() => {
    const fotos = items.filter((i) => !RX_VIDEO.test(i.file.name)).length;
    return { total: items.length, fotos, videos: items.length - fotos, bytes: items.reduce((a, i) => a + i.file.size, 0) };
  }, [items]);
  const nOk = items.filter((i) => i.estado === 'ok').length;
  const nErr = items.filter((i) => i.estado === 'error').length;
  const pendientes = items.filter((i) => i.estado === 'pendiente' || i.estado === 'error');

  const add = (list) => {
    const lista = [...list];
    const validos = lista.filter((f) => RX_VALIDO.test(f.name));
    setRechazados(lista.length - validos.length);
    setErr(lista.length - validos.length ? `${lista.length - validos.length} archivo(s) omitidos: solo se aceptan ${ACCEPT}.` : '');
    setFin(false);
    setItems((prev) => {
      const vistos = new Set(prev.map((i) => claveArchivo(i.file)));
      const nuevos = validos.filter((f) => !vistos.has(claveArchivo(f))).map((file) => ({ id: ++seq.current, file, estado: 'pendiente' }));
      return [...prev, ...nuevos];
    });
  };
  const quitar = (id) => setItems((prev) => prev.filter((i) => i.id !== id));
  const toggleExtra = (c) => setExtras((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]));
  const patch = (ids, cambio) => setItems((prev) => prev.map((i) => (ids.includes(i.id) ? { ...i, ...(typeof cambio === 'function' ? cambio(i) : cambio) } : i)));

  const tituloAlbumSugerido = useMemo(() => {
    const base = eventoTipo || nota.trim() || 'Cobertura';
    const cursos = [carrera, ...extras].join('+');
    return `${base} · ${cursos} · ${new Date().toISOString().slice(0, 10)}`;
  }, [eventoTipo, nota, carrera, extras]);

  const subirLote = async (lote, _base, totalBytes, hechosBytes) => {
    const ids = lote.map((i) => i.id);
    const bytesLote = lote.reduce((a, i) => a + i.file.size, 0);
    patch(ids, { estado: 'subiendo', error: '' });
    const usarExistente = crearAlbum && albumModo === 'existente' && albumSeleccionado;
    const tituloFinal = crearAlbum && !usarExistente ? (albumTitulo.trim() || tituloAlbumSugerido) : '';
    const codigoFinal = usarExistente ? albumSeleccionado : albumCodigoRef.current;
    const extra = {
      tarea_id: evento?.id,
      curso: carrera,
      nota,
      evento_tipo: eventoTipo,
      cursos_extra: extras.filter((c) => c !== carrera).join(','),
      ...(tituloFinal ? { album_titulo: tituloFinal } : {}),
      ...(codigoFinal ? { album_codigo: codigoFinal } : {}),
    };
    const onProg = (p) => setPct(Math.round(((hechosBytes + (bytesLote * p) / 100) / totalBytes) * 100));
    const directa = lote.length === 1 && lote[0].file.size >= UMBRAL_DIRECTA;
    let r;
    let ultimoErr;
    for (let intento = 1; intento <= 3; intento++) {
      try {
        r = directa ? await api.subidaDirecta(lote[0].file, extra, onProg) : await api.upload(lote.map((i) => i.file), extra, onProg);
        ultimoErr = null;
        break;
      } catch (e) {
        ultimoErr = e;
        if (/inválido|no permitido|Otra sede|403|400/i.test(e.message || '') || intento === 3) throw e;
        await esperar(intento * 2500);
      }
    }
    if (ultimoErr) throw ultimoErr;
    if (r.album?.codigo) { albumCodigoRef.current = r.album.codigo; setAlbumCreado(r.album); }
    r.docs.forEach((d, idx) => patch([lote[idx].id], { estado: 'ok', arc: d.arc, duplicado: d.duplicado }));
    return bytesLote;
  };

  const subir = async () => {
    const cola = items.filter((i) => i.estado === 'pendiente' || i.estado === 'error');
    if (!cola.length) return setErr('Agrega al menos un archivo.');
    setBusy(true); setErr(''); setPct(0); setFin(false);
    const totalBytes = cola.reduce((a, i) => a + i.file.size, 0) || 1;
    let hechos = 0;
    let wake = null;
    try { wake = await navigator.wakeLock?.request('screen'); } catch { /* opcional */ }
    try {
      for (const lote of armarLotes(cola)) {
        try {
          hechos += await subirLote(lote, null, totalBytes, hechos);
        } catch (eLote) {
          // El lote falló (p. ej. un archivo con problema): se reintenta archivo por archivo para aislar el culpable.
          for (const it of lote) {
            try { hechos += await subirLote([it], null, totalBytes, hechos); } catch (eFile) {
              patch([it.id], { estado: 'error', error: eFile.message || eLote.message });
              hechos += it.file.size;
            }
          }
        }
      }
      setPct(100);
      setFin(true);
      onDone();
    } finally {
      try { await wake?.release(); } catch { /* opcional */ }
      setBusy(false);
    }
  };

  const cerrar = () => { if (!busy) onClose(); };
  const textoBoton = busy ? `Subiendo… ${pct}%` : fin && nErr ? `Reintentar ${nErr} fallido(s)` : evento ? `Entregar pauta (${pendientes.length})` : `Subir ${pendientes.length || ''} a El Repositorio`.replace('  ', ' ');

  return (
    <div className="ov" onClick={cerrar}><div className="modal" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()}>
      <div className="row"><h2 style={{ margin: 0 }}>{evento ? `Entregar pauta · ${cursoLabel(evento.curso)}` : 'Subir material crudo / B-roll'}</h2>
        <button style={{ marginLeft: 'auto' }} disabled={busy} onClick={cerrar}>✕</button></div>

      <div className={`etq ${evento ? 'entrega' : 'crudo'}`} style={{ margin: '8px 0' }}>{evento ? 'Entrega de Pauta · Final Sede' : 'Crudo / B-Roll Sede'}</div>
      <p className="mut" style={{ margin: '0 0 8px' }}>{evento ? 'Sube la pieza ya editada y terminada por tu sede para esta pauta.' : 'Solo material en bruto de apoyo: tomas sueltas de hangar, fotos del día a día, B-roll. Fotos y videos pueden subirse juntos.'}</p>

      <label className="l">Carrera / Curso principal</label>
      <select value={carrera} disabled={!!evento || busy} onChange={(e) => { setCarrera(e.target.value); setExtras((p) => p.filter((c) => c !== e.target.value)); }}>
        {CARRERAS.map(([n, c]) => <option key={c} value={c}>{n}</option>)}</select>

      <label className="l">¿Práctica conjunta? También aplica a (opcional)</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {CARRERAS.filter(([, c]) => c !== carrera).map(([n, c]) => (
          <button key={c} type="button" disabled={busy} className={extras.includes(c) ? 'gold' : ''} style={{ padding: '4px 10px', fontSize: 12.5 }} onClick={() => toggleExtra(c)}>
            {extras.includes(c) ? '✓ ' : ''}{c === 'Institucional' ? 'General' : c}</button>))}
      </div>
      {extras.length > 0 && <p className="mut" style={{ margin: '4px 0 0' }}>Se archiva en la carpeta de <b>{carrera}</b> y queda etiquetado con: {extras.join(' + ')}.</p>}

      <label className="l">Tipo de evento / Etiqueta descriptiva (para nombrar y buscar)</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {EVENTOS_TIPO.map((ev) => (
          <button key={ev} type="button" disabled={busy} className={!otroEvento && eventoTipo === ev ? 'gold' : ''} style={{ padding: '4px 10px', fontSize: 12.5 }}
            onClick={() => { setOtroEvento(false); setEventoTipo((p) => (p === ev ? '' : ev)); }}>
            {!otroEvento && eventoTipo === ev ? '✓ ' : ''}{ev}</button>))}
        <button type="button" disabled={busy} className={otroEvento ? 'gold' : ''} style={{ padding: '4px 10px', fontSize: 12.5 }}
          onClick={() => { setOtroEvento((v) => !v); if (EVENTOS_TIPO.includes(eventoTipo)) setEventoTipo(''); }}>
          {otroEvento ? '✓ Otro' : '+ Otro'}</button>
      </div>
      {otroEvento && (
        <input style={{ marginTop: 6 }} disabled={busy} maxLength={60}
          placeholder="Escribe el evento (ej. Supervivencia, Bautizo, Simulador...)"
          value={eventoTipo}
          onChange={(e) => setEventoTipo(e.target.value)} />
      )}

      <label className="l">Nota u observación (opcional)</label>
      <textarea rows={2} maxLength={300} placeholder="Ej. Graduación promoción XXIV hangar norte" value={nota} disabled={busy} onChange={(e) => setNota(e.target.value)} />

      <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 8, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
          <input type="checkbox" checked={crearAlbum} disabled={busy} onChange={(e) => setCrearAlbum(e.target.checked)} />
          Guardar en álbum de El Repositorio
        </label>
        {crearAlbum && (
          <div style={{ marginTop: 6 }}>
            {albumExistentes.length > 0 && (
              <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                <button type="button" disabled={busy} className={albumModo === 'nuevo' ? 'gold' : ''} style={{ padding: '3px 10px', fontSize: 12 }}
                  onClick={() => setAlbumModo('nuevo')}>➕ Álbum nuevo</button>
                <button type="button" disabled={busy} className={albumModo === 'existente' ? 'gold' : ''} style={{ padding: '3px 10px', fontSize: 12 }}
                  onClick={() => { setAlbumModo('existente'); if (!albumSeleccionado && albumExistentes[0]) setAlbumSeleccionado(albumExistentes[0].codigo); }}>
                  📁 Agregar a existente ({albumExistentes.length})</button>
              </div>
            )}
            {albumModo === 'existente' && albumExistentes.length > 0 ? (
              <select disabled={busy} value={albumSeleccionado} onChange={(e) => setAlbumSeleccionado(e.target.value)}>
                {albumExistentes.map((a) => (
                  <option key={a.codigo} value={a.codigo}>{a.titulo} ({a.total ?? a.arcs?.length ?? 0} archivos)</option>
                ))}
              </select>
            ) : (
              <input disabled={busy} maxLength={100}
                placeholder={tituloAlbumSugerido}
                value={albumTitulo}
                onChange={(e) => setAlbumTitulo(e.target.value)} />
            )}
          </div>
        )}
      </div>

      <div className={`drop ${over ? 'over' : ''}`} onClick={() => !busy && input.current.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) add(e.dataTransfer.files); }}>
        <div style={{ fontSize: 30 }}>⬆</div>
        {items.length
          ? <b>{stats.total} archivos seleccionados · 📷 {stats.fotos} fotos · 🎬 {stats.videos} videos · {fmtTam(stats.bytes)}</b>
          : <>Arrastra aquí o haz clic para elegir<div className="mut">Fotos, RAW de cámara (.nef, .cr2, .arw, .dng) y videos juntos · resolución original</div></>}
        <input ref={input} type="file" hidden multiple accept={ACCEPT} onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      </div>

      {items.length > 0 && (
        <div style={{ marginTop: 8, border: '1px solid #E2E8F0', borderRadius: 10, background: '#F8FAFC' }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '6px 10px', fontSize: 12.5, borderBottom: '1px solid #E2E8F0' }}>
            <span className="mut">Fotos livianas por bloques (máx. {MAX_LOTE_ARCHIVOS} archivos / {Math.round(MAX_LOTE_BYTES / 1048576)} MB) · archivos de {Math.round(UMBRAL_DIRECTA / 1048576)} MB o más: subida directa a la bóveda</span>
            {!busy && <button style={{ marginLeft: 'auto', padding: '2px 8px', fontSize: 12 }} onClick={() => { setItems([]); setFin(false); setRechazados(0); setPct(0); }}>Vaciar</button>}
          </div>
          <div style={{ maxHeight: 150, overflowY: 'auto', padding: '4px 10px', fontSize: 12 }}>
            {items.map((i) => (
              <div key={i.id} style={{ display: 'flex', gap: 6, alignItems: 'center', padding: '2px 0' }}>
                <span>{{ pendiente: '⏳', subiendo: '⬆️', ok: '✅', error: '❌' }[i.estado]}</span>
                <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={i.error || i.file.name}>{i.file.name}</span>
                <span className="mut">{fmtTam(i.file.size)}</span>
                {i.estado === 'ok' && <code style={{ fontSize: 11 }}>{i.arc}</code>}
                {i.estado === 'pendiente' && !busy && <button style={{ padding: '0 6px', fontSize: 11 }} onClick={() => quitar(i.id)}>✕</button>}
                {i.estado === 'error' && <span style={{ color: '#B91C1C' }} title={i.error}>falló</span>}
              </div>))}
          </div>
        </div>
      )}

      {stats.bytes > 1073741824 && !busy && (
        <div className="mut" style={{ marginTop: 6, padding: '6px 10px', background: '#FEF3C7', color: '#92400E', borderRadius: 8, fontSize: 12.5 }}>
          ⚠ Lote grande ({fmtTam(stats.bytes)}): usa Wi-Fi, mantén la pantalla encendida o súbelo desde Chrome en PC para mayor velocidad.
        </div>
      )}
      {busy && (
        <div className="mut" style={{ marginTop: 6, fontSize: 12.5 }}>
          ⏳ Subiendo con reintentos automáticos… <b>No bloquees la pantalla ni cambies de app.</b>
        </div>
      )}
      {(busy || pct > 0) && <div className="bar"><i style={{ width: pct + '%' }} /></div>}
      {fin && (
        <div className={nErr ? 'err' : 'ok-card'} style={{ marginTop: 10 }}>
          {nErr
            ? <>⚠ {nOk} archivo(s) registrados y <b>{nErr} fallaron</b> (marcados con ❌). Puedes reintentar solo los fallidos.</>
            : <>✅ {nOk} archivo(s) registrados en El Repositorio con su código ARC. {items.some((i) => i.duplicado) && 'Algunos ya existían (mismo contenido): se reutiliza el código.'}</>}
          {albumCreado && (
            <div style={{ marginTop: 6, fontSize: 12.5 }}>
              📁 Álbum creado: <b>{albumCreado.titulo}</b> ({albumCreado.total} archivo(s)) ·{' '}
              <a href={albumCreado.url} target="_blank" rel="noreferrer">Abrir álbum</a>
            </div>
          )}
        </div>
      )}
      {err && <div className="err">{err}</div>}

      <div style={{ position: 'sticky', bottom: -1, background: '#fff', paddingTop: 12, marginTop: 8, zIndex: 5 }}>
        {fin && !nErr
          ? <button className="gold big" style={{ width: '100%' }} onClick={onClose}>Listo</button>
          : <button className="gold big" style={{ width: '100%' }} disabled={busy || !pendientes.length} onClick={subir}>{textoBoton}</button>}
      </div>
    </div></div>
  );
}
