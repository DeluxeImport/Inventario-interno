import bcrypt from 'bcryptjs';
import { ejecutar } from './conexion.mjs';
import { crearSiNoExiste } from './usuarios-iniciales.mjs';

const ADMIN_USER = 'admin';
const ADMIN_PASS = 'admin123'; // contraseña inicial — cámbiala desde el sistema

await ejecutar(async () => {
  const passwordHash = await bcrypt.hash(ADMIN_PASS, 10);
  const creado = await crearSiNoExiste({
    username: ADMIN_USER,
    nombre: 'Administrador',
    passwordHash,
    rol: 'admin',
  });
  if (!creado) {
    console.log(`El usuario "${ADMIN_USER}" ya existe. No se hizo nada.`);
    return;
  }
  console.log('====================================');
  console.log(' Usuario administrador creado:');
  console.log(`   Usuario:     ${ADMIN_USER}`);
  console.log(`   Contraseña:  ${ADMIN_PASS}`);
  console.log(' (Cámbiala luego de iniciar sesión)');
  console.log('====================================');
});
