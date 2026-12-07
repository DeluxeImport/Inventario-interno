// Ayuda común de los scripts de db/: carga backend/.env y entrega una conexión.
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

try {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch {
  // Sin .env: se usan las variables ya presentes en el entorno.
}

const { db, opcionesDesdeUrl } = await import('../src/lib/db.js');
export { db };

// Conexión suelta que admite varias sentencias a la vez (para schema.sql).
export function conexionMultiple() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL no está definido (revisa backend/.env).');
  return mysql.createConnection({
    ...opcionesDesdeUrl(process.env.DATABASE_URL),
    multipleStatements: true,
    timezone: 'Z',
  });
}

// Ejecuta main() y cierra la conexión; si falla, muestra el error y sale con código 1.
export async function ejecutar(main) {
  try {
    await main();
  } catch (e) {
    console.error('❌', e.message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
