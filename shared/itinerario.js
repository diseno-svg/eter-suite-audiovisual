// Itinerario oficial de Producción · 30 nov 2026 – 10 ene 2027 (datos del CCO).
const AV = 'Aaron Vargas', ML = 'María Leal', OR = 'Oriana', VA = 'Valentina Aranguren', MM = 'Michel Marín',
  AG = 'Ashley Gómez', NV = 'Nevir Velasquez', SB = 'Salomón Beltrán', CCO = 'CCO';
const SC = 'San Cristóbal', MA = 'Maracaibo', CA = 'Caracas', BA = 'Barquisimeto', VL = 'Valencia', CH = 'Charallave', MG = 'Margarita';
const NAV = 'Video de Navidad';

// [fecha, curso, sede, publicista, titulo?]
const FILAS = [
  // Semana 1
  ['2026-11-30', 'TMA', MA, AV], ['2026-12-01', 'Inglés', SC, ML], ['2026-12-02', 'TDC', MG, OR],
  ['2026-12-03', 'TMA', BA, VA], ['2026-12-03', 'CIA', MA, AV], ['2026-12-04', 'Inglés', SC, ML], ['2026-12-04', 'CIA', VL, MM],
  ['2026-12-05', 'TDC', CA, AG], ['2026-12-05', 'PPA', CA, NV],
  // Semana 2
  ['2026-12-07', 'DDV', CA, AG], ['2026-12-07', 'PPA', BA, VA], ['2026-12-07', 'TDC', SC, ML],
  ['2026-12-08', 'TMA', VL, MM], ['2026-12-08', 'PPA', CH, SB], ['2026-12-09', 'TMA', CA, NV], ['2026-12-09', 'RPA', MA, AV],
  ['2026-12-10', 'RPA', BA, VA], ['2026-12-10', 'Inglés', SC, ML], ['2026-12-11', 'Inglés', VL, MM], ['2026-12-11', 'TDC', CA, AG],
  ['2026-12-12', 'TMA', MA, AV], ['2026-12-12', 'Inglés', CA, NV],
  // Semana 3
  ['2026-12-14', 'PPA', CH, SB], ['2026-12-14', 'TDC', CA, NV], ['2026-12-14', 'Inglés', BA, VA],
  ['2026-12-15', 'RPA', MA, AV], ['2026-12-15', 'TDC', VL, MM], ['2026-12-16', 'TDC', SC, ML], ['2026-12-16', 'RPA', CA, AG],
  ['2026-12-17', 'DDV', CA, NV], ['2026-12-17', 'TMA', BA, VA], ['2026-12-18', 'TMA', VL, MM], ['2026-12-18', 'PPA', MA, AV],
  ['2026-12-19', 'Inglés', SC, ML], ['2026-12-19', 'TMA', CA, AG],
  // Semana 4
  ['2026-12-21', 'DDV', BA, VA], ['2026-12-21', 'RPA', MA, AV], ['2026-12-21', 'TDC', CA, AG],
  ['2026-12-22', 'TDC', SC, ML], ['2026-12-22', 'PPA', CH, SB],
  ['2026-12-23', 'PPA', BA, VA], ['2026-12-23', 'Inglés', VL, MM], ['2026-12-23', 'TMA', CA, NV],
  ['2026-12-24', 'Especial', 'CCO', CCO, NAV], ['2026-12-24', 'Especial', CA, AG, NAV],
  ['2026-12-25', 'Especial', 'CCO', CCO, NAV], ['2026-12-25', 'Especial', SC, ML, NAV],
  ['2026-12-26', 'PPA', MA, AV], ['2026-12-26', 'TMA', VL, MM], ['2026-12-26', 'DDV', CA, NV],
  // Semana 5
  ['2026-12-28', 'PPA', CH, SB], ['2026-12-28', 'TMA', MA, AV], ['2026-12-29', 'DDV', CA, AG], ['2026-12-29', 'TDC', SC, ML],
  ['2026-12-30', 'Inglés', CA, NV], ['2026-12-30', 'RPA', BA, VA],
  ['2026-12-31', 'Especial', 'CCO', CCO, NAV], ['2026-12-31', 'Especial', VL, MM, NAV],
  ['2027-01-01', 'PPA', MA, AV], ['2027-01-01', 'Inglés', SC, ML], ['2027-01-01', 'TDC', CA, AG],
  ['2027-01-02', 'TDC', VL, MM], ['2027-01-02', 'TMA', BA, VA], ['2027-01-02', 'DDV', CA, NV],
  // Semana 6
  ['2027-01-04', 'TMA', MA, AV], ['2027-01-04', 'RPA', CA, AG], ['2027-01-04', 'TDC', SC, ML],
  ['2027-01-05', 'TMA', VL, MM], ['2027-01-05', 'PPA', CH, SB], ['2027-01-05', 'Inglés', BA, VA],
];

// Códigos internos del catálogo (Inglés = ING).
const CODIGO = { Inglés: 'ING', Especial: 'ESPECIAL' };
export const ITINERARIO_OFICIAL = FILAS.map(([fecha, curso, sede, publicista, titulo]) =>
  ({ fecha, curso: CODIGO[curso] || curso, sede, publicista, ...(titulo ? { titulo } : {}) }));

// Publicistas titulares por sede (soporta múltiples publicistas por sede, p. ej. Caracas).
export const PUBLICISTA_SEDE = Object.fromEntries(
  Object.entries(
    FILAS.filter((f) => f[2] !== 'CCO').reduce((acc, f) => {
      (acc[f[2]] ||= new Set()).add(f[3]);
      return acc;
    }, {}),
  ).map(([sede, set]) => [sede, [...set].join(' / ')]),
);
