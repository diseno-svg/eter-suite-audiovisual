import React, { useState } from 'react';
import { api, getUser } from './api.js';
import PublicistasView from './modules/publicistas/PublicistasView.jsx';
import SedesView from './modules/sedes/SedesView.jsx';
import StudioView from './modules/studio/StudioView.jsx';
import PublicadorView from './modules/publicador/PublicadorView.jsx';
import TorreView from './modules/torre/TorreView.jsx';
import AlbumPublicoView from './modules/publicistas/AlbumPublicoView.jsx';
import Login from './shared/Login.jsx';

const ROUTES = [
  ['/cco/torre', '🗼 Torre de Control', 'cco'],
  ['/publicistas', '📱 Publicista', 'publicista_campo'],
  ['/mercadeo/sedes', '🛰 CCO Sedes', 'cco'],
  ['/studio', '🎬 Studio', 'cco'],
  ['/publicador', '📅 Publicador', 'cco'],
];
const VIEWS = { '/cco/torre': TorreView, '/publicistas': PublicistasView, '/mercadeo/sedes': SedesView, '/studio': StudioView, '/publicador': PublicadorView };

export default function App() {
  if (location.pathname.startsWith('/album/')) {
    const codigo = decodeURIComponent(location.pathname.slice('/album/'.length).split('/')[0] || '');
    return <AlbumPublicoView codigo={codigo} />;
  }
  const [user, setUser] = useState(getUser());
  const [path, setPath] = useState(location.pathname === '/' ? '/publicistas' : location.pathname);
  const go = (p) => { history.pushState({}, '', p); setPath(p); };
  const salir = () => { api.logout(); setUser(null); };
  const allowed = user ? ROUTES.filter((r) => r[2] === user.rol) : [];
  const current = allowed.find((r) => r[0] === path) || allowed[0];
  const View = current && VIEWS[current[0]];
  const needsCco = ['/mercadeo/sedes', '/studio', '/publicador'].includes(path) || path.startsWith('/cco');
  if (user?.rol === 'publicista_campo') return <PublicistasView user={user} onLogout={salir} />;
  return (
    <>
      <header className="top">
        <div className="brand">
          {user?.rol === 'publicista_campo' || (!user && !needsCco)
            ? <><h1><b>ÉTER</b> · Portal de Corresponsales de Sede</h1><p>Centro de Control Operativo (CCO) · Mercadeo y Publicidad</p></>
            : <><h1><b>ÉTER</b> · Suite Audiovisual</h1><p>Centro de Control Operativo (CCO) · Mercadeo y Publicidad</p></>}
        </div>
        {user && <nav>
          {allowed.length > 1 && allowed.map(([p, l]) => <button key={p} className={current?.[0] === p ? 'gold' : ''} onClick={() => go(p)}>{l}</button>)}
          <span className="chip">👤 {user.cargo || `${user.nombre} · ${user.sede}`}</span>
          <button onClick={salir}>Cerrar sesión</button>
        </nav>}
      </header>
      <main>
        {!user ? <Login onLogin={setUser} cco={needsCco} /> : <View user={user} />}
      </main>
    </>
  );
}


