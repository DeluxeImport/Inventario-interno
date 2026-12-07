// ⚠️ BORRA las 9 tablas del Inventario (y todos sus datos) de la base de DATABASE_URL.
// Solo para rehacer una migración desde cero (después: db:tablas + db:importar).
// Pide confirmación explícita:   node db/borrar-tablas.mjs --si-borrar-todo
import { db, ejecutar } from './conexion.mjs';

const TABLAS = ['PushSuscripcion', 'Actividad', 'Traspaso', 'TicketItem', 'Ticket', 'Movimiento', 'Compra', 'Producto', 'Usuario'];

await ejecutar(async () => {
  const base = (await db.one('SELECT DATABASE() AS b')).b;
  if (!process.argv.includes('--si-borrar-todo')) {
    console.log(`Esto borraría TODAS las tablas y datos de la base "${base}".`);
    console.log('Si estás seguro, ejecútalo así:  node db/borrar-tablas.mjs --si-borrar-todo');
    process.exitCode = 1;
    return;
  }
  for (const t of TABLAS) await db.query(`DROP TABLE IF EXISTS \`${t}\``);
  console.log(`🗑️  Tablas borradas de "${base}".`);
});
