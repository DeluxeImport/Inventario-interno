// Ayuda para los seeds de usuarios: crea cada cuenta solo si su username no existe.
import { db } from './conexion.mjs';

export async function crearSiNoExiste({ username, nombre, passwordHash, rol, tienda = null, area = null }) {
  const existe = await db.one('SELECT id FROM Usuario WHERE username = ?', [username]);
  if (existe) return false;
  await db.query(
    `INSERT INTO Usuario (username, nombre, passwordHash, rol, tienda, area, activo, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, TRUE, ?)`,
    [username, nombre, passwordHash, rol, tienda, area, new Date()]
  );
  return true;
}
