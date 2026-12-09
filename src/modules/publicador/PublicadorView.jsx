import React, { useEffect, useState } from 'react';
import { api } from '../../api.js';

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const FORMATOS = ['Historia', 'Feed', 'Carrusel', 'Reel'];
const CAMPANAS_META = [
  'Campaña Interacción madre',
  'Campaña madre',
  'Retargeting - Público Tibio',
  'TDC · Nacional · Leads',
];
const CANALES_SOCIAL = ['Instagram Historia', 'Instagram Feed', 'Facebook Feed', 'Facebook Historia'];
const CTA_WA = '+58 414-5698885';

export default function PublicadorView() {
  const [piezas, setPiezas] = useState([]);
  const [selId, setSelId] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Meta Ads Draft (PAUSED) + Publicación en Redes (RT-66)
  const [campana, setCampana] = useState(CAMPANAS_META[0]);
  const [rt66Ads, setRt66Ads] = useState(false);
  const [canal, setCanal] = useState(CANALES_SOCIAL[0]);
  const [rt66Social, setRt66Social] = useState(false);

  const load = () => api.piezas().then(setPiezas);
  useEffect(() => { load(); }, []);
  const p = piezas.find((x) => x.id === selId);

  const seleccionar = (id) => {
    setSelId(id);
    setRt66Ads(false);
    setRt66Social(false);
    setMsg('');
  };

  const cambiarFormato = async (fmt) => {
    if (!p) return;
    setBusy(true); setMsg('');
    try {
      const upd = await api.editarPieza(p.id, { formato: fmt });
      setPiezas((prev) => prev.map((x) => (x.id === p.id ? upd : x)));
      setMsg(`📐 Formato actualizado a ${fmt}.`);
    } catch (e) { setMsg('⚠ ' + e.message); }
    finally { setBusy(false); }
  };

  const regenerarCaption = async () => {
    if (!p) return;
    setBusy(true); setMsg('');
    try {
      const r = await api.regenerarCaption(p.id, { formato: p.formato || 'Reel' });
      setPiezas((prev) => prev.map((x) => (x.id === p.id ? r.pieza : x)));
      setMsg(`✨ Caption, hook y hashtags regenerados para formato ${r.pieza.formato} (${r.guion.motor}).`);
    } catch (e) { setMsg('⚠ ' + e.message); }
    finally { setBusy(false); }
  };

  const guardarEdicion = async (campo, valor) => {
    if (!p) return;
    setPiezas((prev) => prev.map((x) => (x.id === p.id ? { ...x, [campo]: valor } : x)));
    try { await api.editarPieza(p.id, { [campo]: valor }); } catch { /* noop */ }
  };

  const crearBorradorMetaAds = async () => {
    if (!p || !rt66Ads) return;
    setBusy(true); setMsg('');
    try {
      const r = await api.publicadorMetaAdsDraft({ pieza_id: p.id, campana, cta_whatsapp: CTA_WA, confirmado_rt66: true });
      setPiezas((prev) => prev.map((x) => (x.id === p.id ? r.pieza : x)));
      setRt66Ads(false);
      setMsg(`📣 Borrador creado en Meta Ads (status: ${r.draft.status} · cero gasto): ${r.draft.ad_id} en «${r.draft.campana}».`);
    } catch (e) { setMsg('⚠ ' + e.message); }
    finally { setBusy(false); }
  };

  const publicarEnRedes = async () => {
    if (!p || !rt66Social) return;
    setBusy(true); setMsg('');
    try {
      const r = await api.publicadorMetaPublish({ pieza_id: p.id, canal, confirmado_rt66: true });
      setPiezas((prev) => prev.map((x) => (x.id === p.id ? r.pieza : x)));
      setRt66Social(false);
      setMsg(`📲 Publicado con autorización RT-66 en ${r.publicacion.canal} (ID: ${r.publicacion.publish_id} · modo ${r.publicacion.mode}).`);
    } catch (e) { setMsg('⚠ ' + e.message); }
    finally { setBusy(false); }
  };

  const copiar = () => {
    navigator.clipboard?.writeText(`${p.copy}\n\n${p.tags}`);
    setMsg('📋 Copy y hashtags copiados al portapapeles.');
    window.open(`/doc/${p.arc}`, '_blank');
  };
  const marcar = async () => { await api.marcarPublicado(p.id); load(); };

  return (
    <>
      <h2>El Publicador · Despacho Multicanal (RT-66)</h2>
      <p className="mut">Selecciona formato, revisa el Caption IA, crea borradores PAUSED en Meta Ads o publica en IG/FB únicamente tras confirmación humana RT-66.</p>
      {msg && <div className="card" style={{ marginBottom: 10, padding: '8px 12px' }}>{msg}</div>}

      <div className="cal">{DIAS.map((d, i) => (
        <div key={d}><h3>{d}</h3>
          {piezas.filter((x) => x.dia === i).map((x) => (
            <div key={x.id} className={`card ${selId === x.id ? 'sel' : ''}`} style={{ cursor: 'pointer' }} onClick={() => seleccionar(x.id)}>
              <b>{x.titulo}</b>
              <div className="mut">🕒 {x.hora} · <span className="tag">{x.formato || 'Reel'}</span>{x.retocado ? ' ✨' : ''}</div>
              <span className="tag">{x.publicado ? '✅ Publicado' : 'Por publicar'}</span>
              {x.meta_ads_draft && <span className="tag" style={{ marginLeft: 4 }}>📣 PAUSED</span>}
            </div>))}
        </div>))}</div>

      {p && (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', marginTop: 14 }}>
          {/* Ficha principal + Formato + Caption IA + Descarga manual */}
          <div className="card">
            <div className="row" style={{ alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>{p.titulo} · {p.arc}</h3>
              {p.retocado && <span className="tag" style={{ marginLeft: 8 }}>✨ Retocada IA</span>}
              {p.confirmado_rt66 && <span className="tag" style={{ marginLeft: 'auto' }}>🔒 RT-66</span>}
            </div>

            <div style={{ marginTop: 12 }}>
              <label className="l">Formato de salida</label>
              <div className="seg" style={{ marginTop: 4 }}>
                {FORMATOS.map((f) => (
                  <button key={f} type="button" disabled={busy} className={(p.formato || 'Reel') === f ? 'on' : ''} onClick={() => cambiarFormato(f)}>
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {p.hook && (
              <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 8, background: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <b>🎯 Hook sugerido ({p.formato || 'Reel'}):</b> {p.hook}
              </div>
            )}

            <div style={{ marginTop: 10 }}>
              <div className="row" style={{ alignItems: 'center', marginBottom: 4 }}>
                <label className="l" style={{ margin: 0 }}>Caption persuasivo (auto-generado por IA)</label>
                <button style={{ marginLeft: 'auto' }} disabled={busy} onClick={regenerarCaption}>
                  {busy ? '⏳ Generando…' : '✨ Regenerar Caption IA'}
                </button>
              </div>
              <textarea rows={5} value={p.copy || ''} onChange={(e) => guardarEdicion('copy', e.target.value)} style={{ width: '100%' }} />
            </div>

            <div style={{ marginTop: 8 }}>
              <label className="l">Hashtags</label>
              <input value={p.tags || ''} onChange={(e) => guardarEdicion('tags', e.target.value)} style={{ width: '100%' }} />
            </div>

            <p className="mut" style={{ marginTop: 8 }}><b>Hora recomendada:</b> {DIAS[p.dia] || 'Lun'} {p.hora} · <b>Destino:</b> {p.destino || 'Orgánico'}</p>

            <div className="row" style={{ marginTop: 10, alignItems: 'center' }}>
              <button className="gold" onClick={copiar}>[ 📋 Copiar Copy y Descargar Video ]</button>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={!!p.publicado} disabled={!!p.publicado} onChange={marcar} />
                [ Marcar como Publicado ]
              </label>
            </div>
            {p.publicado && <p className="mut">Marcado por {p.publicado.por} · {new Date(p.publicado.fecha).toLocaleString()}</p>}
          </div>

          {/* Columna derecha: Borrador Meta Ads (PAUSED) + Publicar en IG/FB (RT-66) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* 2. Enviar como Borrador a Meta Ads (PAUSED) */}
            <div className="card">
              <h3 style={{ marginTop: 0 }}>📣 Enviar como Borrador a Meta Ads</h3>
              <p className="mut">Cuenta <code>act_687880222743630</code> · Se crea <b>siempre en estado PAUSED</b> (cero gasto automático).</p>

              <label className="l">Campaña / Conjunto destino (IDEA)</label>
              <select value={campana} onChange={(e) => setCampana(e.target.value)}>
                {CAMPANAS_META.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>

              <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: '#F8FAFC', border: '1px solid #CBD5E1', fontSize: 12.5 }}>
                <div style={{ fontWeight: 700, marginBottom: 4 }}>Vista previa del creativo</div>
                <div><b>Pieza:</b> {p.titulo} (<code className="arc">{p.arc}</code>)</div>
                {p.hook && <div><b>Hook:</b> {p.hook}</div>}
                <div className="mut" style={{ whiteSpace: 'pre-line', marginTop: 4 }}>{p.copy}</div>
                <div style={{ marginTop: 6 }}><b>CTA Oficial:</b> WhatsApp <code>{CTA_WA}</code> · <b>Status:</b> <span className="tag">PAUSED</span></div>
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, padding: '8px 10px', borderRadius: 8, background: '#FFF8E6', border: '1px solid #FCB72D', fontSize: 12.5, cursor: 'pointer' }}>
                <input type="checkbox" checked={rt66Ads} onChange={(e) => setRt66Ads(e.target.checked)} />
                <span><b>Candado RT-66:</b> Confirmo campaña destino y copy para crear el anuncio en borrador <b>PAUSED</b>.</span>
              </label>

              <button className="gold" style={{ width: '100%', marginTop: 8 }} disabled={busy || !rt66Ads} onClick={crearBorradorMetaAds}>
                ✅ Autorizar y Crear Borrador en Meta Ads (PAUSED)
              </button>

              {p.meta_ads_draft && (
                <div className="mut" style={{ marginTop: 8 }}>
                  ✅ Borrador registrado: <b>{p.meta_ads_draft.ad_id}</b> ({p.meta_ads_draft.status}) · {p.meta_ads_draft.campana} · por {p.meta_ads_draft.autorizado_por}
                </div>
              )}
            </div>

            {/* 3. Publicar en Instagram / Facebook con autorización RT-66 */}
            <div className="card">
              <h3 style={{ marginTop: 0 }}>📲 Publicar en Instagram / Facebook</h3>
              <label className="l">Canal destino</label>
              <div className="seg" style={{ flexWrap: 'wrap', marginTop: 4 }}>
                {CANALES_SOCIAL.map((c) => (
                  <button key={c} type="button" disabled={busy} className={canal === c ? 'on' : ''} onClick={() => setCanal(c)}>
                    {c}
                  </button>
                ))}
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, padding: '8px 10px', borderRadius: 8, background: '#FFF8E6', border: '1px solid #FCB72D', fontSize: 12.5, cursor: 'pointer' }}>
                <input type="checkbox" checked={rt66Social} onChange={(e) => setRt66Social(e.target.checked)} />
                <span><b>Candado RT-66:</b> Confirmo que el arte, uniforme y copy cumplen norma IDEA.</span>
              </label>

              <button className="gold" style={{ width: '100%', marginTop: 8 }} disabled={busy || !rt66Social} onClick={publicarEnRedes}>
                ✅ Autorizar y Publicar Ahora ({canal})
              </button>

              {(p.publicaciones_redes || []).length > 0 && (
                <div style={{ marginTop: 10, borderTop: '1px solid #E2E8F0', paddingTop: 8 }}>
                  <b style={{ fontSize: 12.5 }}>Bitácora de publicaciones autorizadas:</b>
                  {p.publicaciones_redes.map((r, idx) => (
                    <div key={idx} className="mut" style={{ fontSize: 12, marginTop: 4 }}>
                      ✅ <b>{r.canal}</b> · ID <code>{r.publish_id}</code> · {r.autorizado_por} · {new Date(r.publicado_en).toLocaleString()}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
