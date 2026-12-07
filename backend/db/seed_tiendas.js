import bcrypt from 'bcryptjs';
import { db, ejecutar } from './conexion.mjs';
import { crearSiNoExiste } from './usuarios-iniciales.mjs';
import { TIENDAS as CATALOGO } from '../src/data/tiendas.js';

// Contraseña inicial común; cada tienda debería cambiarla al ingresar.
const PASS_INICIAL = 'tienda123';

// Catálogo importado de src/data/tiendas.js (única fuente de verdad).
const TIENDAS = CATALOGO.map(({ username, nombre }) => ({ username, tienda: nombre }));

await ejecutar(async () => {
  // Limpia el usuario de ejemplo si quedó
  await db.query('DELETE FROM Usuario WHERE username = ?', ['tmiraflores']);

  const hash = await bcrypt.hash(PASS_INICIAL, 10);
  let creados = 0;
  for (const t of TIENDAS) {
    const ok = await crearSiNoExiste({
      username: t.username,
      nombre: t.tienda,
      passwordHash: hash,
      rol: 'tienda',
      tienda: t.tienda,
    });
    if (!ok) {
      console.log(`  - ${t.username}: ya existe, omitido.`);
      continue;
    }
    creados++;
    console.log(`  + ${t.username}  →  ${t.tienda}`);
  }
  console.log('============================================');
  console.log(`Tiendas creadas: ${creados}. Contraseña inicial de todas: ${PASS_INICIAL}`);
  console.log('(Cada tienda debe cambiar su contraseña al ingresar.)');
  console.log('============================================');
});
