import { db } from '../lib/db.js';
import { clampLimit } from '../utils/index.js';

// Registra una acción en la bitácora. No lanza: un fallo aquí no debe romper la operación principal.
// `conn` opcional: una transacción en curso (db.transaction) para que quede dentro de ella.
export async function registrar(usuarioId, accion, detalle, ip, conn = db) {
  try {
    await conn.query(
      'INSERT INTO Actividad (usuarioId, accion, detalle, ip, fecha) VALUES (?, ?, ?, ?, ?)',
      [usuarioId, accion, detalle || null, ip || null, new Date()]
    );
  } catch (e) {
    if (conn !== db) throw e; // dentro de una transacción el error sí debe deshacerla
    console.error('Error registrando actividad:', e.message);
  }
}

// Lista la bitácora (más reciente primero), con los datos básicos del usuario.
// `cursor` = id de la última actividad ya cargada.
export async function listar({ usuarioId, limit, cursor } = {}) {
  const where = [];
  const params = [];
  if (usuarioId) {
    where.push('a.usuarioId = ?');
    params.push(Number(usuarioId));
  }
  if (cursor) {
    where.push('a.id < ?');
    params.push(Number(cursor));
  }
  const take = clampLimit(limit, 300, 500);
  const rows = await db.query(
    `SELECT a.*, u.username AS u_username, u.nombre AS u_nombre, u.tienda AS u_tienda
     FROM Actividad a JOIN Usuario u ON u.id = a.usuarioId
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY a.id DESC
     LIMIT ?`,
    [...params, take]
  );
  return rows.map(({ u_username, u_nombre, u_tienda, ...a }) => ({
    ...a,
    usuario: { username: u_username, nombre: u_nombre, tienda: u_tienda },
  }));
}
