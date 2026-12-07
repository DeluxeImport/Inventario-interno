import bcrypt from 'bcryptjs';
import { ejecutar } from './conexion.mjs';
import { crearSiNoExiste } from './usuarios-iniciales.mjs';

const PASS_INICIAL = 'lider123';
const LIDERES = [
  { username: 'rrhh', nombre: 'Líder RR.HH', area: 'RR.HH' },
  { username: 'marketing', nombre: 'Líder Marketing', area: 'Marketing' },
  { username: 'logistica', nombre: 'Líder Logística', area: 'Logística' },
  { username: 'sistemas', nombre: 'Líder Sistemas', area: 'Sistemas' },
];

await ejecutar(async () => {
  const hash = await bcrypt.hash(PASS_INICIAL, 10);
  let creados = 0;
  for (const l of LIDERES) {
    const ok = await crearSiNoExiste({ ...l, passwordHash: hash, rol: 'lider' });
    if (!ok) {
      console.log(`  - ${l.username}: ya existe, omitido.`);
      continue;
    }
    creados++;
    console.log(`  + ${l.username}  →  Área ${l.area}`);
  }
  console.log('============================================');
  console.log(`Líderes de área creados: ${creados}. Contraseña inicial: ${PASS_INICIAL}`);
  console.log('============================================');
});
