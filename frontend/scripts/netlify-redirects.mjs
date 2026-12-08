// Netlify: genera dist/_redirects para que el frontend llame al backend del VPS
// a través de Netlify (mismo dominio → sin CORS ni contenido mixto).
// La dirección del backend se configura en Netlify → Site configuration →
// Environment variables → API_URL (ej. https://api.coralimportaciones.com).
import { writeFileSync } from 'node:fs';

const api = (process.env.API_URL || '').trim().replace(/\/+$/, '');
if (!/^https?:\/\/[^/\s]+$/.test(api)) {
  console.error('❌ Falta API_URL en Netlify (ej. https://api.coralimportaciones.com), sin "/api" al final.');
  process.exit(1);
}

writeFileSync(
  new URL('../dist/_redirects', import.meta.url),
  [
    `/api/*      ${api}/api/:splat      200!`,
    `/uploads/*  ${api}/uploads/:splat  200!`,
    // Cualquier otra ruta la resuelve la app de React.
    '/*          /index.html            200',
    '',
  ].join('\n')
);
console.log(`✅ _redirects listo: /api y /uploads → ${api}`);
