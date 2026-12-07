import React, { useState } from 'react';
import { api } from '../api.js';
import { SEDES } from '../../shared/constants.js';

export default function Login({ onLogin, cco }) {
  const [sede, setSede] = useState(cco ? 'CCO' : 'Valencia');
  const [pin, setPin] = useState('');
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const go = async (data) => {
    try { setErr(''); onLogin(await api.login(data)); } catch (e) { setErr(e.message); }
  };
  return (
    <div className="card narrow">
      <h2>{cco ? 'Acceso CCO' : 'Acceso Publicista'}</h2>
      {!cco && <>
        <label>Gmail personal registrado</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@gmail.com" />
        <button style={{ width: '100%' }} onClick={() => go({ email })}>Entrar con Gmail</button>
        <p className="mut" style={{ textAlign: 'center' }}>— o —</p>
      </>}
      <label>Sede</label>
      <select value={sede} onChange={(e) => setSede(e.target.value)}>
        {cco ? <option>CCO</option> : SEDES.map((s) => <option key={s}>{s}</option>)}
      </select>
      <label>PIN (4 dígitos)</label>
      <input type="password" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value)} />
      <button className="gold" style={{ width: '100%' }} onClick={() => go({ sede, pin })}>Entrar</button>
      {err && <div className="err">{err}</div>}
      <p className="mut" style={{ textAlign: 'center' }}>
        {cco ? <a href="/publicistas">← Acceso Publicistas</a> : <a href="/cco/torre">Acceso CCO / Administración</a>}
      </p>
    </div>
  );
}
