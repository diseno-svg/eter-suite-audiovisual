// Servicio cliente: único punto de contacto con los contratos JSON del backend.
let token = sessionStorage.getItem('eter_token') || '';
const CHUNK_RESUMABLE = 8 * 1024 * 1024; // múltiplo de 256 KiB (exigido por la subida reanudable de GCS)
const DIRECTA_RESUMABLE_DESDE = 100 * 1024 * 1024;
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
  /**
   * Subida directa a la bóveda con URL firmada (archivos pesados, sin pasar por Cloud Run: límite 32 MB).
   * Contrato ?p=1300943 / IT-SIS-10: 1) pedir URL firmada  2) PUT simple (≤100 MB aquí) o resumable en bloques múltiplos de 256 KiB
   * con reanudación  3) confirmar en El Repositorio. Devuelve { docs: [doc] } igual que upload().
   */
  async subidaDirecta(file, extra = {}, onProgress = () => {}) {
    const contentType = file.type || (/\.mov$/i.test(file.name) ? 'video/quicktime' : /\.mp4$/i.test(file.name) ? 'video/mp4' : /\.png$/i.test(file.name) ? 'image/png' : /\.hei[cf]$/i.test(file.name) ? 'image/heic' : /\.(nef|cr2|cr3|arw|dng)$/i.test(file.name) ? 'application/octet-stream' : 'image/jpeg');
    const resumable = file.size > DIRECTA_RESUMABLE_DESDE;
    const ses = await req('POST', '/api/repositorio/ingesta/signed-url', {
      filename: file.name, contentType, byteSize: file.size, resumable,
      tarea_id: extra.tarea_id, curso: extra.curso, sede: extra.sede,
    });
    if (ses.modo === 'put_directo') {
      await new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('PUT', ses.uploadUrl);
        x.setRequestHeader('Content-Type', contentType);
        x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
        x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`La bóveda rechazó la subida (${x.status})`)));
        x.onerror = () => reject(new Error('Error de red al subir a la bóveda'));
        x.send(file);
      });
    } else {
      const put = (body, headers) => fetch(ses.sessionUri, { method: 'PUT', headers, body });
      const total = file.size;
      let offset = 0;
      let fallos = 0;
      while (offset < total) {
        const fin = Math.min(offset + CHUNK_RESUMABLE, total);
        try {
          const r = await put(file.slice(offset, fin), { 'Content-Range': `bytes ${offset}-${fin - 1}/${total}` });
          if (r.status === 200 || r.status === 201) { offset = total; break; }
          if (r.status !== 308) throw new Error(`La bóveda respondió ${r.status}`);
          const rg = /bytes=0-(\d+)/.exec(r.headers.get('Range') || '');
          offset = rg ? Number(rg[1]) + 1 : 0;
        } catch (e) {
          if (++fallos > 4) throw e;
          // Reanudación tras corte de red: se pregunta a la bóveda hasta dónde llegó.
          const st = await put(new Blob([]), { 'Content-Range': `bytes */${total}` }).catch(() => null);
          if (st?.status === 200 || st?.status === 201) { offset = total; break; }
          const rg = st && /bytes=0-(\d+)/.exec(st.headers.get('Range') || '');
          offset = rg ? Number(rg[1]) + 1 : 0;
        }
        onProgress(Math.round((offset / total) * 100));
      }
    }
    onProgress(100);
    return req('POST', '/api/repositorio/ingesta/confirmar', {
      uploadSessionId: ses.uploadSessionId, nombreOriginal: file.name, contentType, byteSize: file.size,
      cursoCodigo: extra.curso, tarea_id: extra.tarea_id, sede: extra.sede, nota: extra.nota, cursos_extra: extra.cursos_extra,
      evento_tipo: extra.evento_tipo, album_titulo: extra.album_titulo, album_codigo: extra.album_codigo,
    }).then((doc) => ({ docs: doc.docs, album: doc.album }));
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
  editarAlbum: (codigo, body) => req('PATCH', `/api/albumes/${encodeURIComponent(codigo)}`, body),
  revocarAlbum: (codigo) => req('DELETE', `/api/albumes/${encodeURIComponent(codigo)}`),
  albumPublico: async (codigo) => {
    const r = await fetch(`/api/public/album/${encodeURIComponent(codigo)}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
    return j;
  },
};


