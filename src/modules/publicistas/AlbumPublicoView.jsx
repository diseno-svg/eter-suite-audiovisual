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
  const [modoZip, setModoZip] = useState('universal'); // 'universal' | 'original'
  const [fmtPorArc, setFmtPorArc] = useState({}); // { [arc]: 'jpg' | 'png' | 'mp4' | 'original' }

  useEffect(() => {
    setErr('');
    api.albumPublico(codigo).then(setAlbum).catch((e) => setErr(e.message));
  }, [codigo]);

  const formatoActivo = (a) => {
    const lista = a.formatos || [];
    const elegido = fmtPorArc[a.arc] || (esVideo(a) ? 'mp4' : 'jpg');
    return lista.find((f) => f.id === elegido) || lista[0] || { id: 'original', label: 'Descargar original', url: a.download_url };
  };

  const cambiarFormato = (arc, id) => setFmtPorArc((prev) => ({ ...prev, [arc]: id }));

  const zipUrl = album ? (modoZip === 'original' ? album.zip_original_url : album.zip_universal_url) : '#';

  return (
    <div style={{ minHeight: '100vh', background: '#F8FAFC', color: '#0B192C' }}>
      <header className="top" style={{ background: '#0B192C', color: '#fff' }}>
        <div className="brand">
          <h1 style={{ color: '#fff' }}><b>IDEA</b> · Álbum para Alumnos</h1>
          <p style={{ color: '#CBD5E1' }}>Instituto de Especialidades Aeronáuticas · Galería Oficial</p>
        </div>
      </header>

      <main style={{ maxWidth: 1120, margin: '0 auto', padding: '24px 16px 48px' }}>
        {err && (
          <div className="card" style={{ textAlign: 'center', padding: 32 }}>
            <h2>Enlace no disponible</h2>
            <p className="mut">{err}</p>
          </div>
        )}
        {!err && !album && <div className="card mut">Cargando álbum…</div>}
        {album && (
          <>
            <div className="card" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h2 style={{ margin: '0 0 4px' }}>{album.titulo}</h2>
                <div className="mut">
                  📍 Sede {album.sede} · {cursoLabel(album.curso)} · 📅 {album.fecha} · {album.archivos.length} archivo{album.archivos.length === 1 ? '' : 's'}
                  {' · '}Disponible hasta {String(album.expira_en || '').slice(0, 10)}
                </div>
              </div>

              {album.archivos.length > 0 && (
                <div className="row" style={{ alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <select
                    aria-label="Formato de descarga masiva"
                    value={modoZip}
                    onChange={(e) => setModoZip(e.target.value)}
                    style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#fff', fontSize: 13, fontWeight: 600 }}
                  >
                    <option value="universal">Compatibilidad Universal (JPG/MP4)</option>
                    <option value="original">Originales</option>
                  </select>
                  <a
                    href={zipUrl}
                    download
                    style={{
                      textDecoration: 'none',
                      padding: '8px 14px',
                      borderRadius: 8,
                      fontWeight: 700,
                      fontSize: 13.5,
                      background: '#0B192C',
                      color: '#fff',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    📦 Descargar Álbum (.zip)
                  </a>
                </div>
              )}
            </div>

            {!album.archivos.length && <div className="card mut">Este álbum no tiene archivos disponibles.</div>}

            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', marginTop: 14 }}>
              {album.archivos.map((a) => {
                const fAct = formatoActivo(a);
                return (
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
                    <div className="mut">{esVideo(a) ? '🎬 Video' : '📷 Foto'} · .{a.ext_original || (esVideo(a) ? 'mp4' : 'jpg')} · {fmtMB(a.bytes)}</div>

                    <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <select
                        aria-label={`Formato para ${a.nombre}`}
                        value={fAct.id}
                        onChange={(e) => cambiarFormato(a.arc, e.target.value)}
                        style={{ width: '100%', padding: '6px 8px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#fff', fontSize: 12.5 }}
                      >
                        {(a.formatos || []).map((opt) => (
                          <option key={opt.id} value={opt.id}>{opt.label}</option>
                        ))}
                      </select>
                      <a
                        href={fAct.url}
                        download
                        style={{
                          textAlign: 'center',
                          textDecoration: 'none',
                          padding: '7px 12px',
                          borderRadius: 8,
                          fontWeight: 700,
                          fontSize: 13,
                          background: '#0B192C',
                          color: '#fff',
                        }}
                      >
                        ⬇ {fAct.label}
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </main>

      {visor && (() => {
        const fVis = formatoActivo(visor);
        return (
          <div className="ov" onClick={() => setVisor(null)}>
            <div className="modal" style={{ maxWidth: 860, width: '94vw' }} onClick={(e) => e.stopPropagation()}>
              <div className="row" style={{ marginBottom: 10 }}>
                <b style={{ wordBreak: 'break-word' }}>{visor.nombre}</b>
                <button style={{ marginLeft: 'auto' }} onClick={() => setVisor(null)}>✕</button>
              </div>
              {esVideo(visor) ? (
                <video src={visor.url} controls autoPlay playsInline style={{ width: '100%', maxHeight: '68vh', borderRadius: 10, background: '#000' }} />
              ) : (
                <img src={visor.url} alt={visor.nombre} style={{ width: '100%', maxHeight: '68vh', objectFit: 'contain', borderRadius: 10, background: '#0F172A' }} />
              )}
              <div className="row" style={{ marginTop: 12, alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <select
                  aria-label="Formato de descarga"
                  value={fVis.id}
                  onChange={(e) => cambiarFormato(visor.arc, e.target.value)}
                  style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#fff', fontSize: 13 }}
                >
                  {(visor.formatos || []).map((opt) => (
                    <option key={opt.id} value={opt.id}>{opt.label}</option>
                  ))}
                </select>
                <a
                  href={fVis.url}
                  download
                  style={{
                    textDecoration: 'none',
                    padding: '8px 16px',
                    borderRadius: 8,
                    fontWeight: 700,
                    background: '#0B192C',
                    color: '#fff',
                  }}
                >
                  ⬇ {fVis.label}
                </a>
                <button style={{ marginLeft: 'auto' }} onClick={() => setVisor(null)}>Cerrar</button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
