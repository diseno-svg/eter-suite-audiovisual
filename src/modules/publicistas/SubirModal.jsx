import React, { useState, useRef } from 'react';
import { api } from '../../api.js';
import { cursoLabel } from '../../../shared/constants.js';

export const CARRERAS = [
  ['Piloto Privado', 'PPA'], ['Piloto Comercial', 'PCA'], ['Tripulante de Cabina', 'TDC'], ['Mecánica', 'TMA'], ['Drones', 'RPA'],
  ['Despacho de Vuelo', 'DDV'], ['Inglés', 'ING'], ['CIA', 'CIA'], ['Institucional / General', 'Institucional'],
];

/** Modal de subida de MATERIAL FINAL. evento: tarea/evento opcional al que se liga la cobertura. */
export default function SubirModal({ evento, onClose, onDone }) {
  const [carrera, setCarrera] = useState(evento ? CARRERAS.find((c) => c[1] === evento.curso)?.[1] || 'Institucional' : 'PPA');
  const [tipo, setTipo] = useState('Video');
  const [nota, setNota] = useState('');
  const [files, setFiles] = useState([]);
  const [over, setOver] = useState(false);
  const [pct, setPct] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [docs, setDocs] = useState(null);
  const input = useRef();
  const accept = tipo === 'Foto' ? '.jpg,.jpeg,.png,.heic,.heif' : '.mp4,.mov';
  const rx = tipo === 'Foto' ? /\.jpe?g$/i : /\.(mp4|mov)$/i;

  const add = (list) => {
    const ok = [...list].filter((f) => rx.test(f.name));
    setErr(ok.length < list.length ? `Solo se aceptan archivos ${accept} para tipo ${tipo}.` : '');
    setFiles(ok);
  };
  const subir = async () => {
    if (!files.length) return setErr('Agrega al menos un archivo.');
    setBusy(true); setErr(''); setPct(0);
    try {
      const r = await api.upload(files, { tarea_id: evento?.id, curso: carrera, tipo, nota }, setPct);
      setDocs(r.docs); onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="ov" onClick={onClose}><div className="modal" onClick={(e) => e.stopPropagation()}>
      <div className="row"><h2 style={{ margin: 0 }}>{evento ? `Entregar pauta · ${cursoLabel(evento.curso)}` : 'Subir material crudo / B-roll'}</h2>
        <button style={{ marginLeft: 'auto' }} onClick={onClose}>✕</button></div>
      {docs ? <>
        {docs.map((d) => (
          <div className="ok-card" key={d.arc}>✅ Archivo registrado exitosamente en El Repositorio con código:<br />
            <code>{d.arc}</code>{d.duplicado && <div className="mut">Ya existía (mismo contenido): se reutiliza el código.</div>}
            <div className="mut">{d.archivo}</div></div>))}
        <button className="gold" style={{ width: '100%', marginTop: 14 }} onClick={onClose}>Listo</button>
      </> : <>
        <div className={`etq ${evento ? 'entrega' : 'crudo'}`} style={{ margin: '8px 0' }}>{evento ? 'Entrega de Pauta · Final Sede' : 'Crudo / B-Roll Sede'}</div>
        <p className="mut" style={{ margin: '0 0 8px' }}>{evento ? 'Sube la pieza ya editada y terminada por tu sede para esta pauta.' : 'Solo material en bruto de apoyo: tomas sueltas de hangar, fotos del día a día, B-roll. Las piezas de pauta se entregan desde el itinerario.'}</p>
        <label className="l">Carrera / Curso</label>
        <select value={carrera} disabled={!!evento} onChange={(e) => setCarrera(e.target.value)}>
          {CARRERAS.map(([n, c]) => <option key={c} value={c}>{n}</option>)}</select>
        <label className="l">Tipo de archivo</label>
        <div className="seg">{['Video', 'Foto'].map((x) => <button key={x} className={tipo === x ? 'on' : ''} onClick={() => { setTipo(x); setFiles([]); }}>{x === 'Video' ? '🎬 Video' : '📷 Foto'}</button>)}</div>
        <label className="l">Nota u observación (opcional)</label>
        <textarea rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} />
        <div className={`drop ${over ? 'over' : ''}`} onClick={() => input.current.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}>
          <div style={{ fontSize: 30 }}>⬆</div>
          {files.length ? <b>{files.length} archivo(s): {files.map((f) => f.name).join(', ')}</b> : <>Arrastra aquí o haz clic para elegir<div className="mut">{accept} · resolución original</div></>}
          <input ref={input} type="file" hidden multiple accept={accept} onChange={(e) => add(e.target.files)} />
        </div>
        {(busy || pct > 0) && <div className="bar"><i style={{ width: pct + '%' }} /></div>}
        {err && <div className="err">{err}</div>}
        <button className="gold big" style={{ width: '100%', marginTop: 14 }} disabled={busy} onClick={subir}>
          {busy ? `Subiendo… ${pct}%` : (evento ? 'Entregar pauta' : 'Subir crudo a El Repositorio')}</button>
      </>}
    </div></div>
  );
}

