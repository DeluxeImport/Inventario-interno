// Exporta TODOS los datos de la base PostgreSQL vieja a db/_dump.json, para
// pasarlos luego a MySQL/TiDB con importar.mjs.
//
// Uso (en el servidor, dentro de backend/), solo durante la migración:
//   npm install pg --no-save
//   POSTGRES_URL="postgresql://usuario:clave@localhost:5432/inventario" node db/exportar-postgres.mjs
//
// ⚠️ _dump.json contiene los hashes de contraseña de los usuarios: no lo subas
// a git ni lo compartas.
import { writeFileSync } from 'node:fs';

const url = process.env.POSTGRES_URL;
if (!url) {
  console.error('❌ Falta POSTGRES_URL (la dirección de la base PostgreSQL vieja).');
  process.exit(1);
}

let pg;
try {
  pg = (await import('pg')).default;
} catch {
  console.error('❌ Falta la librería "pg". Instálala solo para esto con:  npm install pg --no-save');
  process.exit(1);
}

// Las fechas se guardaron en UTC en columnas "timestamp" sin zona horaria:
// se leen como UTC (sin esto, se correrían según la hora del servidor).
pg.types.setTypeParser(1114, (s) => new Date(s.replace(' ', 'T') + 'Z'));

const client = new pg.Client({ connectionString: url.replace(/\?schema=[^&]*/, '') });
await client.connect();

// En el orden en que se deben importar (respeta las llaves foráneas).
const tablas = {
  usuarios: 'Usuario',
  productos: 'Producto',
  compras: 'Compra',
  movimientos: 'Movimiento',
  tickets: 'Ticket',
  ticketItems: 'TicketItem',
  traspasos: 'Traspaso',
  actividades: 'Actividad',
  pushSuscripciones: 'PushSuscripcion',
};

const dump = {};
for (const [clave, tabla] of Object.entries(tablas)) {
  const { rows } = await client.query(`SELECT * FROM "${tabla}" ORDER BY id ASC`);
  dump[clave] = rows;
}
await client.end();

writeFileSync(new URL('./_dump.json', import.meta.url), JSON.stringify(dump, null, 2));
console.log('Exportado a db/_dump.json:');
for (const [k, v] of Object.entries(dump)) console.log(`  ${k}: ${v.length}`);
