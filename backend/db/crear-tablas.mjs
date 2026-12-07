// Crea las tablas de db/schema.sql en la base de DATABASE_URL.
// No borra ni modifica nada existente (usa CREATE TABLE IF NOT EXISTS).
// Uso (dentro de backend/):  npm run db:tablas
import { readFileSync } from 'node:fs';
import { conexionMultiple } from './conexion.mjs';

const sql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const conn = await conexionMultiple();
try {
  await conn.query(sql);
  const [tablas] = await conn.query('SHOW TABLES');
  console.log(`✅ Tablas listas (${tablas.length}):`, tablas.map((t) => Object.values(t)[0]).join(', '));
} catch (e) {
  console.error('❌', e.message);
  process.exitCode = 1;
} finally {
  await conn.end();
}
