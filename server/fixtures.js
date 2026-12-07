// Generadores de archivos mínimos válidos para pruebas (MP4/MOV con moov y JPEG con SOF).
const box = (type, ...bufs) => {
  const body = Buffer.concat(bufs); const h = Buffer.alloc(8);
  h.writeUInt32BE(8 + body.length); h.write(type, 4, 'latin1');
  return Buffer.concat([h, body]);
};

/** ancho/alto = dimensiones almacenadas en tkhd; giro = matriz de rotación 90° (como un video vertical de celular). */
export function mp4({ ancho, alto, seg = 10, giro = false, relleno = 0, sal = 0 }) {
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12); mvhd.writeUInt32BE(seg * 1000, 16);
  const tkhd = Buffer.alloc(84);
  const m = giro ? [0, 65536, 0, -65536, 0, 0, 0, 0, 0x40000000] : [65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000];
  m.forEach((v, i) => tkhd.writeInt32BE(v, 40 + 4 * i));
  tkhd.writeUInt32BE(ancho * 65536, 76); tkhd.writeUInt32BE(alto * 65536, 80);
  return Buffer.concat([
    box('ftyp', Buffer.from('isom\0\0\0\0isom', 'latin1')),
    box('moov', box('mvhd', mvhd), box('trak', box('tkhd', tkhd))),
    box('mdat', Buffer.alloc(relleno, sal)),
  ]);
}

export function jpg({ ancho, alto, sal = 0 }) {
  const sof = Buffer.alloc(19);
  sof[0] = 0xff; sof[1] = 0xc0; sof.writeUInt16BE(17, 2); sof[4] = 8;
  sof.writeUInt16BE(alto, 5); sof.writeUInt16BE(ancho, 7); sof[9] = 3; sof[10] = sal;
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof, Buffer.from([0xff, 0xd9])]);
}
