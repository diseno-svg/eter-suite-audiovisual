import React, { useState, useRef, useMemo } from 'react';
import { api } from '../../api.js';
import { cursoLabel } from '../../../shared/constants.js';

export const CARRERAS = [
  ['Piloto Privado', 'PPA'], ['Piloto Comercial', 'PCA'], ['Tripulante de Cabina', 'TDC'], ['Mecánica', 'TMA'], ['Drones', 'RPA'],
  ['Despacho de Vuelo', 'DDV'], ['Inglés', 'ING'], ['CIA', 'CIA'], ['Institucional / General', 'Institucional'],
];

// Fotos y videos pueden mezclarse en la misma selección (extensiones explícitas: lo que el Repositorio acepta).
const RX_VALIDO = /\.(jpe?g|png|heic|heif|mp4|mov)$/i;
const RX_VIDEO = /\.(mp4|mov)$/i;
const ACCEPT = '.jpg,.jpeg,.png,.heic,.heif,.mp4,.mov';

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
  const [nota, setNota] = useState('');
  const [items, setItems] = useState([]); // { id, file, estado: pendiente|subiendo|ok|error, arc, error }
  const [rechazados, setRechazados] = useState(0);
  const [over, setOver] = useState(false);
  const [pct, setPct] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [fin, setFin] = useState(false);
  const input = useRef();
  const seq = useRef(0);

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

  const subirLote = async (lote, base, totalBytes, hechosBytes) => {
    const ids = lote.map((i) => i.id);
    const bytesLote = lote.reduce((a, i) => a + i.file.size, 0);
    patch(ids, { estado: 'subiendo', error: '' });
    const extra = { tarea_id: evento?.id, curso: carrera, nota, cursos_extra: extras.filter((c) => c !== carrera).join(',') };
    const onProg = (p) => setPct(Math.round(((hechosBytes + (bytesLote * p) / 100) / totalBytes) * 100));
    const directa = lote.length === 1 && lote[0].file.size >= UMBRAL_DIRECTA;
    const r = directa ? await api.subidaDirecta(lote[0].file, extra, onProg) : await api.upload(lote.map((i) => i.file), extra, onProg);
    r.docs.forEach((d, idx) => patch([lote[idx].id], { estado: 'ok', arc: d.arc, duplicado: d.duplicado }));
    return bytesLote;
  };

  const subir = async () => {
    const cola = items.filter((i) => i.estado === 'pendiente' || i.estado === 'error');
    if (!cola.length) return setErr('Agrega al menos un archivo.');
    setBusy(true); setErr(''); setPct(0); setFin(false);
    const totalBytes = cola.reduce((a, i) => a + i.file.size, 0) || 1;
    let hechos = 0;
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
    } finally { setBusy(false); }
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

      <label className="l">Nota u observación (opcional)</label>
      <textarea rows={2} maxLength={300} value={nota} disabled={busy} onChange={(e) => setNota(e.target.value)} />

      <div className={`drop ${over ? 'over' : ''}`} onClick={() => !busy && input.current.click()}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) add(e.dataTransfer.files); }}>
        <div style={{ fontSize: 30 }}>⬆</div>
        {items.length
          ? <b>{stats.total} archivos seleccionados · 📷 {stats.fotos} fotos · 🎬 {stats.videos} videos · {fmtTam(stats.bytes)}</b>
          : <>Arrastra aquí o haz clic para elegir<div className="mut">Fotos y videos juntos · {ACCEPT} · resolución original</div></>}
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

      {(busy || pct > 0) && <div className="bar"><i style={{ width: pct + '%' }} /></div>}
      {fin && (
        <div className={nErr ? 'err' : 'ok-card'} style={{ marginTop: 10 }}>
          {nErr
            ? <>⚠ {nOk} archivo(s) registrados y <b>{nErr} fallaron</b> (marcados con ❌). Puedes reintentar solo los fallidos.</>
            : <>✅ {nOk} archivo(s) registrados en El Repositorio con su código ARC. {items.some((i) => i.duplicado) && 'Algunos ya existían (mismo contenido): se reutiliza el código.'}</>}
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
