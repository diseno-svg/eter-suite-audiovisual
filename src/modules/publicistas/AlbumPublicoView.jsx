import React, { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { cursoLabel } from '../../../shared/constants.js';

const esVideo = (a) => a.tipo === 'Videos' || /^video\//.test(a.mimetype || '');
const fmtMB = (b) => `${(Number(b || 0) / 1048576).toFixed(2)} MB`;

/** Vista pública de solo lectura para alumnos (/album/:codigo). Cero login, cero acceso a ÉTER. */
export default function AlbumPublicoView({ codigo }) {
  const [album, setAlbum] = useState(null);
  const [err, setErr] = useState('');
  const [visor, setVisor] = useState(null);

  useEffect(() => {
    setErr('');
    api.albumPublico(codigo).then(setAlbum).catch((e) => setErr(e.message));
  }, [codigo]);

  return (
    <div style={{ minHeight: '100vh', background: '#F8FAFC', color: '#0B192C' }}>
      <header className="top" style={{ background: '#0B192C', color: '#fff' }}>
        <div className="brand">
          <h1 style={{ color: '#fff' }}><b>IDEA</b> · Álbum para Alumnos</h1>
          <p style={{ color: '#CBD5E1' }}>Instituto de Especialidades Aeronáuticas · Galería Oficial</p>
        </div>
      </header>

      <main style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 16px 48px' }}>
        {err && (
          <div className="card" style={{ textAlign: 'center', padding: 32 }}>
            <h2>Enlace no disponible</h2>
            <p className="mut">{err}</p>
          </div>
        )}
        {!err && !album && <div className="card mut">Cargando álbum…</div>}
        {album && (
          <>
            <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h2 style={{ margin: '0 0 4px' }}>{album.titulo}</h2>
                <div className="mut">
                  📍 Sede {album.sede} · {cursoLabel(album.curso)} · 📅 {album.fecha} · {album.archivos.length} archivo{album.archivos.length === 1 ? '' : 's'}
                </div>
              </div>
              <span className="tag">Disponible hasta {String(album.expira_en || '').slice(0, 10)}</span>
            </div>

            {!album.archivos.length && <div className="card mut">Este álbum no tiene archivos disponibles.</div>}

            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', marginTop: 14 }}>
              {album.archivos.map((a) => (
                <div key={a.arc} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12 }}>
                  <div
                    onClick={() => setVisor(a)}
                    style={{
                      cursor: 'pointer',
                      borderRadius: 10,
                      overflow: 'hidden',
                      background: '#0F172A',
                      aspectRatio: '4 / 3',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {esVideo(a) ? (
                      <video src={a.url} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <img src={a.url} alt={a.nombre} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    )}
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600, wordBreak: 'break-word' }}>{a.nombre}</div>
                  <div className="row" style={{ marginTop: 'auto', alignItems: 'center' }}>
                    <span className="mut">{esVideo(a) ? '🎬 Video' : '📷 Foto'} · {fmtMB(a.bytes)}</span>
                    <a
                      href={a.download_url}
                      download={a.nombre}
                      className="gold"
                      style={{
                        marginLeft: 'auto',
                        textDecoration: 'none',
                        padding: '6px 12px',
                        borderRadius: 8,
                        fontWeight: 700,
                        fontSize: 13,
                        background: '#0B192C',
                        color: '#fff',
                      }}
                    >
                      ⬇ Descargar
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </main>

      {visor && (
        <div className="ov" onClick={() => setVisor(null)}>
          <div className="modal" style={{ maxWidth: 860, width: '94vw' }} onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ marginBottom: 10 }}>
              <b style={{ wordBreak: 'break-word' }}>{visor.nombre}</b>
              <button style={{ marginLeft: 'auto' }} onClick={() => setVisor(null)}>✕</button>
            </div>
            {esVideo(visor) ? (
              <video src={visor.url} controls autoPlay playsInline style={{ width: '100%', maxHeight: '70vh', borderRadius: 10, background: '#000' }} />
            ) : (
              <img src={visor.url} alt={visor.nombre} style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain', borderRadius: 10, background: '#0F172A' }} />
            )}
            <div className="row" style={{ marginTop: 12 }}>
              <a
                href={visor.download_url}
                download={visor.nombre}
                style={{
                  textDecoration: 'none',
                  padding: '8px 16px',
                  borderRadius: 8,
                  fontWeight: 700,
                  background: '#0B192C',
                  color: '#fff',
                }}
              >
                ⬇ Descargar archivo original
              </a>
              <button style={{ marginLeft: 'auto' }} onClick={() => setVisor(null)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
