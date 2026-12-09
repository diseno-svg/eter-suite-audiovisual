// Servicio cliente: único punto de contacto con los contratos JSON del backend.
let token = sessionStorage.getItem('eter_token') || '';
export const getUser = () => JSON.parse(sessionStorage.getItem('eter_user') || 'null');

async function req(method, url, body, isForm) {
  const r = await fetch(url, {
    method,
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && token) { sessionStorage.clear(); location.reload(); }
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j;
}

export const api = {
  async login(data) {
    const j = await req('POST', '/api/auth/login', data);
    token = j.token; sessionStorage.setItem('eter_token', token); sessionStorage.setItem('eter_user', JSON.stringify(j.user));
    return j.user;
  },
  logout() { token = ''; sessionStorage.clear(); },
  tareas: (sede) => req('GET', '/api/tareas' + (sede ? `?sede=${encodeURIComponent(sede)}` : '')),
  terminado(file, campos) {
    const f = new FormData();
    Object.entries(campos).forEach(([k, v]) => v != null && f.append(k, v));
    f.append('file', file);
    return req('POST', '/api/studio/terminado', f, true);
  },
  estrellas: (arc, n) => req('POST', `/api/repositorio/${arc}/estrellas`, { estrellas: n }),
  aprobarDoc: (body) => req('POST', '/api/studio/aprobar', body),
  ticket: (arc) => req('POST', `/api/repositorio/${arc}/ticket`),
  entregas: (sede) => req('GET', '/api/entregas' + (sede ? `?sede=${encodeURIComponent(sede)}` : '')),
  crearTarea: (t) => req('POST', '/api/tareas', t),
  editarTarea: (id, d) => req('PATCH', `/api/tareas/${id}`, d),
  eliminarTarea: (id) => req('DELETE', `/api/tareas/${id}`),
  analizar: (arc) => req('POST', '/api/studio/analizar', { arc }),
  retocar: (arc, instruccion) => req('POST', '/api/studio/retocar', { arc, instruccion }),
  aprobarDictamen: (body) => req('POST', '/api/studio/aprobar-dictamen', body),
  referencias: () => req('GET', '/api/referencias'),
  // Subida con progreso real (XHR). extra: { tarea_id?, curso?, tipo?, nota? }
  upload(files, extra = {}, onProgress = () => {}) {
    const f = new FormData();
    Object.entries(extra).forEach(([k, v]) => v != null && v !== '' && f.append(k, v));
    [...files].forEach((x) => f.append('files', x));
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('POST', '/api/repositorio/upload');
      x.setRequestHeader('Authorization', 'Bearer ' + token);
      x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
      x.onload = () => {
        let j = {}; try { j = JSON.parse(x.responseText); } catch { /* vacío */ }
        x.status >= 200 && x.status < 300 ? resolve(j) : reject(new Error(j.error || `Error ${x.status}`));
      };
      x.onerror = () => reject(new Error('Error de red'));
      x.send(f);
    });
  },
  status: (tarea_id, estado, extra = {}) => req('POST', '/api/airtable/tarea-status', { tarea_id, estado, ...extra }),
  guion: (curso, tema) => req('POST', '/api/mentor/guion', { curso, tema }),
  higgsfield: (prompt, modelo) => req('POST', '/api/higgsfield/generate', { prompt, modelo }),
  studioProHiggsfield: (body) => req('POST', '/api/studio/pro/higgsfield', body),
  studioProEnviarPublicador: (body) => req('POST', '/api/studio/pro/enviar-publicador', body),
  publicadorMetaAdsDraft: (body) => req('POST', '/api/publicador/meta-ads-draft', body),
  publicadorMetaPublish: (body) => req('POST', '/api/publicador/meta-publish', body),
  piezas: () => req('GET', '/api/piezas'),
  crearPieza: (p) => req('POST', '/api/piezas', p),
  editarPieza: (id, d) => req('PATCH', `/api/piezas/${id}`, d),
  regenerarCaption: (id, body = {}) => req('POST', `/api/piezas/${id}/regenerar-caption`, body),
  marcarPublicado: (id) => req('POST', `/api/piezas/${id}/publicado`),
  albumes: () => req('GET', '/api/albumes'),
  crearAlbum: (body) => req('POST', '/api/albumes', body),
  revocarAlbum: (codigo) => req('DELETE', `/api/albumes/${encodeURIComponent(codigo)}`),
  albumPublico: async (codigo) => {
    const r = await fetch(`/api/public/album/${encodeURIComponent(codigo)}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return j;
  },
};


