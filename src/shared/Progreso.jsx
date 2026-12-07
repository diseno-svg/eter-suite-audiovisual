import React, { useEffect, useState } from 'react';

/** Barra delgada ÉTER: fondo slate-100, relleno navy; esmeralda suave al 100%. Se anima al cambiar. */
export default function Progreso({ pct, className = '' }) {
  const [w, setW] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setW(pct)); return () => cancelAnimationFrame(id); }, [pct]);
  return (
    <div className={`prog ${pct >= 100 ? 'full' : ''} ${className}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: w + '%' }} />
    </div>
  );
}
