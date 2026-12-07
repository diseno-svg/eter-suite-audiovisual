import React, { useEffect, useState } from 'react';
import { api } from '../../api.js';

const EXT_VIDEO = /\.(mp4|mov|webm|m4v)$/i;
const EXT_IMG = /\.(jpe?g|png|webp|gif)$/i;

/** Reproductor / visor integrado. Pide un ticket temporal para que <video> e <img> puedan cargar el archivo. */
export default function Preview({ doc, children }) {
  const [src, setSrc] = useState(null);
  const [err, setErr] = useState('');
  const [zoom, setZoom] = useState(false);
  const nombre = doc?.nombre_final || doc?.archivo || '';
  const esVideo = doc && (doc.tipo_archivo === 'Videos' || EXT_VIDEO.test(nombre));
  const esFoto = doc && !esVideo && (doc.tipo_archivo === 'Fotos' || EXT_IMG.test(nombre));

  useEffect(() => {
    setSrc(null); setErr(''); setZoom(false);
    if (!doc) return undefined;
    let vivo = true;
    api.ticket(doc.arc).then((t) => vivo && setSrc(t.url)).catch((e) => vivo && setErr(e.message));
    return () => { vivo = false; };
  }, [doc?.arc]); // eslint-disable-line

  if (!doc) return <div className="card preview vacio"><h3>👁 Vista previa</h3><p className="mut">Selecciona un archivo de la bandeja para verlo y escucharlo aquí.</p></div>;
  return (
    <div className="card preview">
      <h3>👁 Vista previa</h3>
      <div className="visor">
        {err && <div className="err">{err}</div>}
        {!src && !err && <p className="mut">Cargando…</p>}
        {src && esVideo && (
          <video key={src} controls playsInline preload="metadata" src={src}
            onError={() => setErr('Este navegador no puede reproducir el formato (.mov con códec HEVC). Descárgalo para verlo.')} />)}
        {src && esFoto && (
          <div className={`foto ${zoom ? 'zoom' : ''}`} onClick={() => setZoom(!zoom)} title={zoom ? 'Ajustar a la vista' : 'Ver tamaño completo'}>
            <img src={src} alt={nombre} onError={() => setErr('No se pudo cargar la imagen.')} /></div>)}
        {src && !esVideo && !esFoto && <p className="mut">Formato sin vista previa.</p>}
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <span className="mut">{nombre}</span>
        {src && <a href={src} target="_blank" rel="noreferrer" style={{ marginLeft: 'auto' }}>{esFoto ? 'Abrir en pestaña nueva' : 'Abrir / descargar'}</a>}
      </div>
      {children}
    </div>
  );
}
