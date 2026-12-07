// Reglas de negocio compartidas entre servidor y cliente.
/** Meta Ads: calidad ≥ 4★ y formato vertical. El resto (B-roll horizontal o calidad menor): Orgánico / banco. */
export const destinoPara = (estrellas, orientacion) =>
  estrellas >= 4 && orientacion === 'vertical' ? 'Pauta_Meta_Ads' : 'Organico_Redes';
