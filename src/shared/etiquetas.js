// Etiquetas visuales para distinguir de dónde viene cada archivo del Repositorio.
export function etiquetaDoc(d) {
  if (d.seccion === 'entrega') return { texto: 'Entrega de Pauta · Final Sede', clase: 'entrega' };
  if (d.seccion === 'terminado') return { texto: 'Terminado · Studio', clase: 'terminado' };
  return { texto: 'Crudo / B-Roll Sede', clase: 'crudo' };
}
