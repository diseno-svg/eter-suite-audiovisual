# ÉTER · Suite Audiovisual

Portal de Corresponsales de Sede, Supervisión CCO, Torre de Control, Studio y Publicador Manual.

## Desarrollo local
```bash
npm install
npm run test:api
npm run dev:api   # http://localhost:3001
npm run dev:web   # http://localhost:5173
```

## Despliegue en Render o Railway (con Docker)
1. Sube este repositorio a GitHub.
2. En **Render** (*New → Web Service*) o **Railway** (*New Project → Deploy from GitHub repo*), selecciona este repositorio. Se detectará automáticamente el `Dockerfile`.
3. Configura las variables de entorno:
   - `PORT=8080`
   - `CCO_PIN=<tu_pin_seguro>`
   - `DATA_DIR=/app/data`
4. *(Opcional recomendado)* Monta un volumen/disco persistente en `/app/data` para conservar `db.json` y los archivos subidos entre reinicios.
