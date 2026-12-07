import React from 'react';

const PAUTAS = [
  ['📐', 'Formato vertical 9:16', 'Graba siempre en vertical (1080 × 1920 o superior) para reels y shorts.'],
  ['🎞', '60 fps', 'Configura la cámara a 60 fps para permitir cámara lenta y tomas fluidas.'],
  ['🔍', 'Resolución nativa', 'Entrega el archivo original (hasta 4K). No lo envíes por WhatsApp ni lo comprimas.'],
  ['💡', 'Luz y limpieza', 'Luz natural o frontal, lente limpio y audio ambiente sin viento.'],
  ['✈', 'Imagen institucional', 'Uniformes completos, aeronaves y logos oficiales visibles; sin elementos ajenos a la marca.'],
  ['✅', 'Solo material final', 'Sube únicamente piezas aprobadas. Las correcciones se coordinan por el grupo directo.'],
];

export default function Pautas() {
  return (
    <>
      <h3>Pautas de cobertura</h3>
      <div className="grid">{PAUTAS.map(([i, t, d]) => (
        <div key={t} className="card hov"><div style={{ fontSize: 28 }}>{i}</div><b>{t}</b><p className="mut">{d}</p></div>))}
      </div>
    </>
  );
}
