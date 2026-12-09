import React, { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { CURSOS, SEDES, cursoLabel } from '../../../shared/constants.js';
import { etiquetaDoc } from '../../shared/etiquetas.js';
import { destinoPara } from '../../../shared/reglas.js';
import Preview from './Preview.jsx';

const CURSOS_COPY = [...CURSOS, 'Institucional'];
const AERONAVES = ['Cessna 172XP', 'Diamond DA40 (Cabina abierta)', 'Cessna 150', 'Cessna 182', 'Cola YV203E', 'Hangar IDEA / OMA 656', 'Simulador / Salón Caracas'];
const MOVIMIENTOS = ['Paneo Hangar', 'Orbital Aeronave', 'Zoom In Cinemático', 'Tracking Despegue', 'Estático Comercial'];
const ASPECTOS = ['9:16', '4:5', '16:9'];
const DURACIONES = ['5s', '10s'];
const destinoSugerido = (d) => (d.seccion === 'entrega' ? 'Pauta_Meta_Ads' : 'Organico_Redes');

function Estrellas({ n = 0, onChange, grande }) {
  return (
    <div className={`stars ${grande ? 'grande' : ''}`} role="group" aria-label="Calidad">
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" className={i <= n ? 'on' : ''} title={`${i} estrella${i > 1 ? 's' : ''}`}
          onClick={(e) => { e.stopPropagation(); onChange(i); }}>{i <= n ? '⭐' : '☆'}</button>))}
      <span className="mut">{n ? `${n}/5` : 'Sin calificar'}</span>
    </div>
  );
}

export default function StudioView() {
  const [modo, setModo] = useState('estandar'); // 'estandar' | 'pro'
  const [docs, setDocs] = useState([]);
  const [selArc, setSelArc] = useState(null);
  const [filtro, setFiltro] = useState('todos');
  const [refs, setRefs] = useState([]);
  const [q, setQ] = useState('');
  const [curso, setCurso] = useState('PPA');
  const [guion, setGuion] = useState('');
  const [msg, setMsg] = useState('');
  const [tpl, setTpl] = useState('IDEA');
  const [archivo, setArchivo] = useState(null);
  const [destino, setDestino] = useState('Pauta_Meta_Ads');
  const [dictamen, setDictamen] = useState(null);
  const [analizando, setAnalizando] = useState(false);

  // Studio Estándar: Retoque IA (Antes / Después) + Candado RT-66
  const [instRetoque, setInstRetoque] = useState('');
  const [retocando, setRetocando] = useState(false);
  const [retoque, setRetoque] = useState(null);
  const [usarRetocado, setUsarRetocado] = useState(true);
  const [confirmadoRT66, setConfirmadoRT66] = useState(false);

  // Studio PRO (Higgsfield exclusivo CCO/Dirección)
  const [proPrompt, setProPrompt] = useState('');
  const [proCurso, setProCurso] = useState('PPA');
  const [proAeronave, setProAeronave] = useState(AERONAVES[0]);
  const [proAspecto, setProAspecto] = useState('9:16');
  const [proMov, setProMov] = useState(MOVIMIENTOS[0]);
  const [proDur, setProDur] = useState('5s');
  const [proSede, setProSede] = useState('Barquisimeto');
  const [proModelo, setProModelo] = useState('Kling');
  const [proGenerando, setProGenerando] = useState(false);
  const [proRes, setProRes] = useState(null); // { job, doc, preview_url }
  const [proRT66, setProRT66] = useState(false);

  const cargar = () => api.entregas().then((l) => setDocs(l.filter((d) => d.seccion !== 'terminado')));
  useEffect(() => { cargar(); api.referencias().then(setRefs); }, []);
  const run = async (fn) => { try { setMsg(''); await fn(); } catch (e) { setMsg('⚠ ' + e.message); } };
  const sel = docs.find((d) => d.arc === selArc);

  const elegir = (d) => {
    setSelArc(d.arc);
    setCurso(CURSOS_COPY.includes(d.curso) ? d.curso : 'Institucional');
    setDestino(destinoSugerido(d));
    setArchivo(null); setGuion(''); setDictamen(null);
    setRetoque(null); setInstRetoque(''); setConfirmadoRT66(false);
    analizar(d.arc);
  };
  const analizar = (arc) => run(async () => {
    setAnalizando(true);
    try {
      const a = await api.analizar(arc);
      setDictamen({ arc, ...a });
    } finally { setAnalizando(false); }
  });
  const retocarConIA = () => run(async () => {
    if (!sel) return;
    setRetocando(true);
    setConfirmadoRT66(false);
    try {
      const r = await api.retocar(sel.arc, instRetoque);
      setRetoque(r);
      setUsarRetocado(true);
      setMsg(`✨ Retoque generado (${r.motor}). Revisa la comparativa Antes / Después y confirma por RT-66 para enviar al Publicador.`);
    } finally { setRetocando(false); }
  });

  const estEfectivas = sel?.estrellas_calidad || dictamen?.estrellas_sugeridas || null;
  useEffect(() => {
    if (dictamen && sel && dictamen.arc === sel.arc && estEfectivas) setDestino(destinoPara(estEfectivas, dictamen.formato.orientacion));
  }, [dictamen, estEfectivas, selArc]); // eslint-disable-line

  const retocadoActivoId = retoque && retoque.origen_arc === sel?.arc && usarRetocado ? retoque.id : null;

  const aprobarDictamen = () => run(async () => {
    if (!confirmadoRT66) throw new Error('Marca primero el candado de confirmación humana (RT-66) antes de enviar al Publicador.');
    const r = await api.aprobarDictamen({
      arc: sel.arc,
      copy: guion,
      titulo: `${cursoLabel(sel.curso)} · ${sel.sede} (Studio)`,
      confirmado_cco: true,
      retocado_id: retocadoActivoId,
    });
    setConfirmadoRT66(false); setRetoque(null);
    cargar();
    setMsg(`✅ Confirmado (RT-66) y enviado al Publicador (${r.dictamen.estrellas}★ → ${r.dictamen.destino}): ${r.doc.nombre_final} · ${r.doc.arc}`);
  });
  const calificar = (arc, n) => run(async () => {
    const d = await api.estrellas(arc, n);
    setDocs((l) => l.map((x) => (x.arc === arc ? { ...x, ...d } : x)));
  });
  const generarGuion = () => run(async () => {
    const g = await api.guion(curso, sel?.sede || '');
    setGuion(g.caption || `HOOK (0–3s): ${g.hook}\nCUERPO: ${g.cuerpo}\nCTA: ${g.cta}`);
  });
  const aprobar = () => run(async () => {
    if (!sel) throw new Error('Selecciona un archivo de la bandeja de revisión.');
    if (!confirmadoRT66) throw new Error('Marca primero el candado de confirmación humana (RT-66) antes de enviar al Publicador.');
    if (!sel.estrellas_calidad) throw new Error('Califica el archivo con estrellas (1 a 5) antes de aprobarlo.');
    const titulo = `${cursoLabel(sel.curso)} · ${sel.sede} (Studio)`;
    const r = archivo
      ? await api.terminado(archivo, { sede: sel.sede, curso: sel.curso, destino, estrellas: sel.estrellas_calidad, copy: guion, titulo, confirmado_cco: 'true' })
      : await api.aprobarDoc({ arc: sel.arc, destino, copy: guion, titulo, confirmado_cco: true, retocado_id: retocadoActivoId });
    setArchivo(null); setConfirmadoRT66(false); setRetoque(null); cargar();
    setMsg(`✅ Confirmado (RT-66) y enviado al Publicador: ${r.doc.nombre_final} → ${r.doc.ruta} · ${r.doc.arc}`);
  });

  // Studio PRO handlers
  const generarProHiggsfield = () => run(async () => {
    if (!proPrompt.trim()) throw new Error('Describe el plano cinematográfico en el prompt visual.');
    setProGenerando(true);
    setProRT66(false);
    try {
      const r = await api.studioProHiggsfield({
        prompt: proPrompt, curso: proCurso, aeronave: proAeronave,
        aspecto: proAspecto, movimiento: proMov, duracion: proDur, modelo: proModelo, sede: proSede,
      });
      setProRes(r);
      setMsg(`🎬 Clip PRO archivado en El Repositorio (${r.doc.arc} · ${r.job.motor}). Previsualiza y confirma por RT-66 para enviar al Publicador.`);
    } finally { setProGenerando(false); }
  });

  const enviarProAlPublicador = () => run(async () => {
    if (!proRes?.doc?.arc) return;
    if (!proRT66) throw new Error('Marca el Candado RT-66 antes de enviar el clip PRO al Publicador.');
    const r = await api.studioProEnviarPublicador({
      arc: proRes.doc.arc,
      formato: proAspecto === '9:16' ? 'Reel' : 'Feed',
      confirmado_cco: true,
    });
    setProRT66(false);
    setMsg(`✅ Clip Studio PRO confirmado (RT-66) y enviado al Publicador: ${r.pieza.titulo} · ${r.doc.arc}`);
  });

  const vis = docs.filter((d) => filtro === 'todos' || d.seccion === filtro);
  const refsVis = refs.filter((r) => (r[1] + r[2]).toLowerCase().includes(q.toLowerCase()));
  const hayEntrega = docs.filter((d) => d.seccion === 'entrega').length, hayCrudo = docs.length - hayEntrega;

  return (
    <>
      <h2>ÉTER Studio · CCO Central</h2>
      <div className="card row" style={{ alignItems: 'center' }}>
        <button className={modo === 'estandar' ? 'gold' : ''} onClick={() => setModo('estandar')}>✨ Studio Estándar</button>
        <button className={modo === 'pro' ? 'gold' : ''} onClick={() => setModo('pro')}>🎬 Studio PRO (Higgsfield)</button>
        <span className="tag" style={{ marginLeft: 'auto' }}>
          {modo === 'pro' ? 'Exclusivo CCO / Dirección · RT-66' : (sel ? `📍 ${sel.sede} · ${cursoLabel(sel.curso)}` : 'Curación Gemini Vision + Retoque IA')}
        </span>
      </div>
      {msg && <div className="err">{msg}</div>}

      {modo === 'pro' ? (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))' }}>
          <div className="card">
            <h3>🎬 Generador Cinematográfico B-Roll · Higgsfield PRO</h3>
            <p className="mut">Exclusivo CCO / Dirección. Archiva automáticamente en <code>02_Material_Terminado_Studio/Studio_PRO_Higgsfield/</code> con código permanente <code>ARC-</code>.</p>

            <label className="l">Prompt visual cinematográfico</label>
            <textarea rows={4} value={proPrompt} onChange={(e) => setProPrompt(e.target.value)} placeholder="Ej. Toma aérea al amanecer de alumno con uniforme navy abordando Cessna 172XP en plataforma IDEA…" />

            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 6 }}>
              <div>
                <label className="l">Curso</label>
                <select value={proCurso} onChange={(e) => setProCurso(e.target.value)}>
                  {CURSOS_COPY.map((c) => <option key={c} value={c}>{cursoLabel(c)}</option>)}
                </select>
              </div>
              <div>
                <label className="l">Sede de archivo</label>
                <select value={proSede} onChange={(e) => setProSede(e.target.value)}>
                  {SEDES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            <label className="l">Aeronave / Escenario oficial IDEA</label>
            <select value={proAeronave} onChange={(e) => setProAeronave(e.target.value)}>
              {AERONAVES.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>

            <label className="l">Relación de aspecto</label>
            <div className="seg">
              {ASPECTOS.map((a) => <button key={a} type="button" className={proAspecto === a ? 'on' : ''} onClick={() => setProAspecto(a)}>{a}</button>)}
            </div>

            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 6 }}>
              <div>
                <label className="l">Movimiento de cámara</label>
                <select value={proMov} onChange={(e) => setProMov(e.target.value)}>
                  {MOVIMIENTOS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div>
                <label className="l">Duración</label>
                <div className="seg">
                  {DURACIONES.map((d) => <button key={d} type="button" className={proDur === d ? 'on' : ''} onClick={() => setProDur(d)}>{d}</button>)}
                </div>
              </div>
            </div>

            <label className="l">Motor Higgsfield</label>
            <select value={proModelo} onChange={(e) => setProModelo(e.target.value)}>
              <option>Kling</option><option>Seedance</option><option>Hydrogen High</option>
            </select>

            <button className="gold big" style={{ width: '100%', marginTop: 12 }} disabled={proGenerando} onClick={generarProHiggsfield}>
              {proGenerando ? '⏳ Generando B-Roll PRO…' : '🎬 Generar B-Roll en Higgsfield PRO'}
            </button>
          </div>

          <div className="card">
            <h3>📽️ Previsualización y Envío al Publicador (RT-66)</h3>
            {!proRes ? (
              <p className="mut">Genera un clip B-Roll en el formulario para previsualizarlo, verificar su código <code>ARC-</code> y autorizar su envío al Publicador.</p>
            ) : (
              <>
                <div className="row" style={{ marginBottom: 8 }}>
                  <code className="arc">{proRes.doc.arc}</code>
                  <span className="tag">{proRes.job.motor}</span>
                  <span className="tag">{proRes.job.aspecto} · {proRes.job.duracion}</span>
                </div>
                <video src={proRes.preview_url} controls playsInline style={{ width: '100%', maxHeight: 280, borderRadius: 10, background: '#0F172A' }} />
                <dl className="meta" style={{ marginTop: 10 }}>
                  <dt>Archivo</dt><dd>{proRes.doc.nombre_final}</dd>
                  <dt>Ruta Repositorio</dt><dd><code>{proRes.doc.ruta}</code></dd>
                  <dt>Prompt final</dt><dd className="mut">{proRes.job.prompt_final}</dd>
                </dl>

                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, padding: '8px 10px', borderRadius: 8, background: '#FFF8E6', border: '1px solid #FCB72D', fontSize: 12.5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={proRT66} onChange={(e) => setProRT66(e.target.checked)} />
                  <span><b>Candado RT-66:</b> Confirmo revisión humana CCO de este clip PRO antes de enviarlo al Publicador.</span>
                </label>
                <button className="gold big" style={{ width: '100%', marginTop: 8 }} disabled={!proRT66} onClick={enviarProAlPublicador}>
                  ✅ Confirmar y Enviar al Publicador
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))' }}>
          <div>
            <div className="card"><h3>📥 Bandeja de revisión</h3>
              <div className="seg">
                {[['todos', `Todos (${docs.length})`], ['entrega', `Entregas de pauta (${hayEntrega})`], ['crudo', `Crudos / B-roll (${hayCrudo})`]].map(([k, l]) => (
                  <button key={k} className={filtro === k ? 'on' : ''} onClick={() => setFiltro(k)}>{l}</button>))}
              </div>
              {vis.map((d) => { const et = etiquetaDoc(d); return (
                <div key={d.arc} className={`crudo clic ${selArc === d.arc ? 'sel' : ''}`} onClick={() => elegir(d)}>
                  <div className="row">
                    <span className={`etq ${et.clase}`}>{et.texto}</span>
                    <b>{cursoLabel(d.curso)} · {d.sede}</b>
                    <span className="mut" style={{ marginLeft: 'auto' }}>▶ {d.tipo_archivo === 'Fotos' ? '📷' : '🎬'}</span>
                  </div>
                  <div className="crudo-doc">
                    <div className="mut">{d.nombre_final || d.archivo} <span className="tag">{d.arc}</span></div>
                    <Estrellas n={d.estrellas_calidad || 0} onChange={(n) => calificar(d.arc, n)} />
                  </div>
                </div>); })}
              {!vis.length && <p className="mut">Nada pendiente de revisión.</p>}</div>
            <div className="card"><h3>📚 Banco de referencias 5555</h3>
              <input placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
              {refsVis.map((r) => <div key={r[0]}><span className="tag">{r[2]}</span> {r[1]} <span className="mut">{r[0]}</span></div>)}</div>
          </div>
          <div>
            <Preview doc={sel}>
              {sel && <div className="calif"><b>Calidad</b><Estrellas grande n={sel.estrellas_calidad || 0} onChange={(n) => calificar(sel.arc, n)} /></div>}

              {sel && (
                <div className="dictamen" style={{ marginTop: 10, borderTop: '1px solid #E2E8F0', paddingTop: 10 }}>
                  <div style={{ fontWeight: 700, marginBottom: 6 }}>✨ Retoque y Corrección Visual con IA</div>
                  <input
                    placeholder="Instrucción opcional (ej. mejorar iluminación, limpiar fondo, ajustar uniforme)…"
                    value={instRetoque}
                    onChange={(e) => setInstRetoque(e.target.value)}
                    style={{ width: '100%', marginBottom: 6 }}
                  />
                  <div className="row">
                    <button disabled={retocando} onClick={retocarConIA}>
                      {retocando ? '⏳ Retocando con IA…' : '✨ Retocar / Corregir con IA'}
                    </button>
                    {retoque?.origen_arc === sel.arc && (
                      <span className="tag" style={{ marginLeft: 'auto' }}>{retoque.motor}</span>
                    )}
                  </div>

                  {retoque?.origen_arc === sel.arc && (
                    <div style={{ marginTop: 10, padding: 10, borderRadius: 10, background: '#F8FAFC', border: '1px solid #CBD5E1' }}>
                      <div className="mut" style={{ marginBottom: 6 }}>{retoque.resumen}</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>Antes (Original)</div>
                          {retoque.tipo === 'Videos' ? (
                            <video src={retoque.preview_antes_url} controls muted playsInline style={{ width: '100%', borderRadius: 8, background: '#000' }} />
                          ) : (
                            <img src={retoque.preview_antes_url} alt="Antes" style={{ width: '100%', borderRadius: 8, objectFit: 'cover', background: '#0F172A' }} />
                          )}
                        </div>
                        <div>
                          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4, color: '#0B192C' }}>Después (Retocado IA ✨)</div>
                          {retoque.tipo === 'Videos' ? (
                            <video src={retoque.preview_despues_url} controls muted playsInline style={{ width: '100%', borderRadius: 8, background: '#000' }} />
                          ) : (
                            <img src={retoque.preview_despues_url} alt="Después" style={{ width: '100%', borderRadius: 8, objectFit: 'cover', background: '#0F172A' }} />
                          )}
                        </div>
                      </div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 13, cursor: 'pointer' }}>
                        <input type="checkbox" checked={usarRetocado} onChange={(e) => setUsarRetocado(e.target.checked)} />
                        Usar la versión retocada IA al enviar al Publicador
                      </label>
                    </div>
                  )}
                </div>
              )}

              {sel && <div className="dictamen">
                <div className="row">
                  <button disabled={analizando} onClick={() => analizar(sel.arc)}>{analizando ? '⏳ Analizando…' : '🤖 Analizar y Clasificar con IA'}</button>
                  <span className={`etq ${dictamen?.reconocimiento_visual ? 'entrega' : 'crudo'}`} title={dictamen?.aviso}>
                    {dictamen?.reconocimiento_visual ? '🤖 Gemini Vision' : 'Dictamen técnico · metadatos'}
                  </span>
                </div>
                {dictamen?.arc === sel.arc && <>
                  {dictamen.reconocimiento_visual?.resumen && (
                    <div style={{ marginTop: 6 }}>
                      <b>👁️ IA Visual:</b> {dictamen.reconocimiento_visual.resumen}
                      {dictamen.reconocimiento_visual.elementos?.length > 0 && (
                        <div className="mut">Elementos: {dictamen.reconocimiento_visual.elementos.join(' · ')}</div>
                      )}
                    </div>
                  )}
                  <div className="mut" style={{ marginTop: 6 }}>
                    {dictamen.formato.ancho ? `${dictamen.formato.ancho}×${dictamen.formato.alto} · ${dictamen.formato.orientacion} · ${dictamen.formato.resolucion}` : 'Resolución no disponible'}
                    {dictamen.formato.duracion_s ? ` · ${Math.round(dictamen.formato.duracion_s)} s` : ''}
                    {dictamen.formato.mbps != null ? ` · ${dictamen.formato.mbps.toFixed(1)} Mbps` : ''}
                  </div>
                  <div className="row" style={{ marginTop: 6 }}>
                    <b>Sugerencia:</b>
                    {dictamen.estrellas_sugeridas
                      ? <><span>{'⭐'.repeat(dictamen.estrellas_sugeridas)}</span>
                        {sel.estrellas_calidad !== dictamen.estrellas_sugeridas && <button onClick={() => calificar(sel.arc, dictamen.estrellas_sugeridas)}>Aplicar {dictamen.estrellas_sugeridas}★</button>}</>
                      : <span className="mut">sin datos (califica manualmente)</span>}
                    {estEfectivas && <span className={`etq ${destinoPara(estEfectivas, dictamen.formato.orientacion) === 'Pauta_Meta_Ads' ? 'entrega' : 'crudo'}`}>
                      → {destinoPara(estEfectivas, dictamen.formato.orientacion) === 'Pauta_Meta_Ads' ? 'Pauta Meta Ads' : 'Orgánico / Banco'}</span>}
                  </div>
                  <div className="chips">{dictamen.etiquetas.map((e) => <span key={e} className="tag">#{e}</span>)}</div>
                  <details><summary className="mut">¿Por qué?</summary>
                    <ul className="mut">{dictamen.razones.map((r) => <li key={r}>{r}</li>)}</ul>
                    <p className="mut">{dictamen.aviso}</p></details>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, padding: '8px 10px', borderRadius: 8, background: '#FFF8E6', border: '1px solid #FCB72D', fontSize: 12.5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={confirmadoRT66} onChange={(e) => setConfirmadoRT66(e.target.checked)} />
                    <span><b>Candado RT-66:</b> Confirmo revisión humana CCO para enviar esta pieza al Publicador.</span>
                  </label>

                  <button className="gold big" style={{ width: '100%', marginTop: 8 }} disabled={!estEfectivas || !confirmadoRT66} onClick={aprobarDictamen}>
                    ✅ Confirmar y Enviar al Publicador
                  </button>
                </>}
              </div>}
            </Preview>

            <div className="card"><h3>✍️ Guion (MENTOR IA)</h3>
              <select value={curso} onChange={(e) => setCurso(e.target.value)}>{CURSOS_COPY.map((c) => <option key={c} value={c}>{cursoLabel(c)}</option>)}</select>
              <button onClick={generarGuion}>Generar hook · cuerpo · CTA</button>
              <textarea rows={6} value={guion} onChange={(e) => setGuion(e.target.value)} /></div>
            <div className="card"><h3>🎨 Branding</h3>
              <div className="row">{['IDEA', 'OMA 656', 'Bistró'].map((n) => <button key={n} className={tpl === n ? 'gold' : ''} onClick={() => setTpl(n)}>{n}</button>)}</div>
              <p className="mut">Navy #1E1B4B · Dorado #D4AF37 · subtítulos y CTA final.</p>
            </div>

            <div className="card"><h3>✅ Confirmación y Envío al Publicador (RT-66)</h3>
              {sel ? <dl className="meta">
                <dt>Archivo</dt><dd>{sel.nombre_final || sel.archivo}{retocadoActivoId ? ' (Versión retocada IA ✨)' : ''}</dd>
                <dt>Sede</dt><dd>{sel.sede}</dd>
                <dt>Curso</dt><dd>{cursoLabel(sel.curso)}</dd>
                <dt>Origen</dt><dd><span className={`etq ${etiquetaDoc(sel).clase}`}>{etiquetaDoc(sel).texto}</span></dd>
                <dt>Calidad</dt><dd>{sel.estrellas_calidad ? '⭐'.repeat(sel.estrellas_calidad) : <span className="mut">Califica en el visor</span>}</dd>
              </dl> : <p className="mut">Elige un archivo en la bandeja: los datos se llenan solos.</p>}
              <label className="l">Destino (sugerido según el origen)</label>
              <select value={destino} onChange={(e) => setDestino(e.target.value)}>
                <option value="Pauta_Meta_Ads">Pauta Meta Ads</option><option value="Organico_Redes">Orgánico Redes</option></select>
              <p className="mut">Se guarda en <code>02_Material_Terminado_Studio/{destino}</code> y genera Caption automático en el Publicador.</p>
              <details><summary className="mut">Opcional: subir pieza editada en Studio (reemplaza al archivo de la sede)</summary>
                <input type="file" accept=".mp4,.mov,.jpg,.jpeg,.png" onChange={(e) => setArchivo(e.target.files[0] || null)} /></details>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12.5, cursor: 'pointer' }}>
                <input type="checkbox" checked={confirmadoRT66} onChange={(e) => setConfirmadoRT66(e.target.checked)} />
                <span><b>Candado RT-66:</b> Confirmo revisión humana antes de enviar al Publicador.</span>
              </label>
              <button className="gold" style={{ marginTop: 10 }} disabled={!sel || !confirmadoRT66} onClick={aprobar}>
                {archivo ? '✅ Confirmar y Enviar Pieza Editada' : '✅ Confirmar y Enviar al Publicador'}
              </button></div>
          </div>
        </div>
      )}
    </>
  );
}
