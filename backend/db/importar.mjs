// Importa db/_dump.json (de exportar-postgres.mjs) a la base MySQL/TiDB de
// DATABASE_URL, conservando los IDs originales, y ajusta los AUTO_INCREMENT
// para que los registros nuevos no choquen.
//
// Uso (con las tablas ya creadas con `npm run db:tablas`):  npm run db:importar
// Por seguridad aborta si alguna tabla ya tiene datos.
import { readFileSync } from 'node:fs';
import { db, ejecutar } from './conexion.mjs';

// [clave en _dump.json, tabla SQL] — en orden de llaves foráneas.
const PASOS = [
  ['usuarios', 'Usuario'],
  ['productos', 'Producto'],
  ['compras', 'Compra'],
  ['movimientos', 'Movimiento'],
  ['tickets', 'Ticket'],
  ['ticketItems', 'TicketItem'],
  ['traspasos', 'Traspaso'],
  ['actividades', 'Actividad'],
  ['pushSuscripciones', 'PushSuscripcion'],
];
const COLUMNAS_FECHA = new Set(['createdAt', 'updatedAt', 'fecha', 'ultimoLogin']);
const LOTE = 500;

const contar = async (tabla) => Number((await db.one(`SELECT COUNT(*) AS n FROM \`${tabla}\``)).n);

await ejecutar(async () => {
  const d = JSON.parse(readFileSync(new URL('./_dump.json', import.meta.url), 'utf8'));

  // Seguridad: no mezclar con datos que ya existan en la base destino.
  for (const [, tabla] of PASOS) {
    const n = await contar(tabla);
    if (n > 0) throw new Error(`La tabla ${tabla} ya tiene ${n} registro(s). Importa sobre una base vacía.`);
  }

  for (const [clave, tabla] of PASOS) {
    const filas = d[clave] || [];
    if (filas.length) {
      const columnas = Object.keys(filas[0]);
      const valor = (fila, c) =>
        COLUMNAS_FECHA.has(c) && fila[c] != null ? new Date(fila[c]) : (fila[c] ?? null);
      for (let i = 0; i < filas.length; i += LOTE) {
        const lote = filas.slice(i, i + LOTE).map((f) => columnas.map((c) => valor(f, c)));
        await db.query(
          `INSERT INTO \`${tabla}\` (${columnas.map((c) => `\`${c}\``).join(', ')}) VALUES ?`,
          [lote]
        );
      }
      const max = Math.max(...filas.map((f) => f.id));
      await db.query(`ALTER TABLE \`${tabla}\` AUTO_INCREMENT = ${max + 1}`);
    }
    console.log(`  ${tabla}: ${filas.length} importados`);
  }

  // Verificación: lo que hay en la base debe coincidir con el archivo.
  let ok = true;
  for (const [clave, tabla] of PASOS) {
    const esperado = (d[clave] || []).length;
    const real = await contar(tabla);
    if (real !== esperado) {
      ok = false;
      console.error(`  ⚠️ ${tabla}: esperado ${esperado}, hay ${real}`);
    }
  }
  if (!ok) throw new Error('Hubo diferencias, revisa arriba.');
  console.log('✅ Importación completa y verificada.');
});
