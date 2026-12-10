import bcrypt from 'bcryptjs';
import { db } from '../lib/db.js';
import { publicUser } from '../utils/index.js';
import { badRequest, notFound } from '../lib/AppError.js';
import { ROLES, ROLES_LIST, AREAS } from '../constants/index.js';
import { assertPasswordAllowed } from '../security/passwordPolicy.js';

const normRol = (r) => (ROLES_LIST.includes(r) ? r : ROLES.USUARIO);

// Un usuario rol "tienda" necesita su tienda y un rol "lider" necesita su área:
// sin ese dato sus solicitudes quedarían sin destino. Valida el estado final.
function validarDestino(rol, tienda, area) {
  if (rol === ROLES.TIENDA && !tienda)
    throw badRequest('Debes indicar la tienda para un usuario de rol tienda.');
  if (rol === ROLES.LIDER && !area)
    throw badRequest('Debes indicar el área para un usuario de rol líder.');
}

const buscarPorId = (id) => db.one('SELECT * FROM Usuario WHERE id = ?', [id]);

export async function listar() {
  const users = await db.query('SELECT * FROM Usuario ORDER BY createdAt ASC, id ASC');
  return users.map(publicUser);
}

// Posibles destinos de una salida de stock: tiendas registradas + áreas fijas.
export async function destinos() {
  const rows = await db.query(
    'SELECT DISTINCT tienda FROM Usuario WHERE tienda IS NOT NULL ORDER BY tienda ASC'
  );
  const tiendas = rows.map((r) => r.tienda).filter(Boolean);
  return { tiendas, areas: AREAS };
}

export async function crear(data) {
  const username = data.username.trim();
  const existe = await db.one('SELECT id FROM Usuario WHERE username = ?', [username]);
  if (existe) throw badRequest('Ese nombre de usuario ya existe.');

  const rol = normRol(data.rol);
  const tienda = data.tienda?.trim() || null;
  const area = data.area?.trim() || null;
  validarDestino(rol, tienda, area);
  assertPasswordAllowed(data.password);

  const passwordHash = await bcrypt.hash(data.password, 10);
  const res = await db.query(
    `INSERT INTO Usuario (username, nombre, passwordHash, rol, tienda, area, activo, createdAt)
     VALUES (?, ?, ?, ?, ?, ?, TRUE, ?)`,
    [username, data.nombre.trim(), passwordHash, rol, tienda, area, new Date()]
  );
  return publicUser(await buscarPorId(res.insertId));
}

export async function actualizar(id, data) {
  const actual = await buscarPorId(id);
  if (!actual) throw notFound('Usuario no encontrado.');

  const patch = {};
  if (data.username != null) {
    const username = data.username.trim();
    if (username !== actual.username) {
      const existe = await db.one('SELECT id FROM Usuario WHERE username = ? AND id <> ?', [username, id]);
      if (existe) throw badRequest('Ese nombre de usuario ya existe.');
      patch.username = username;
    }
  }
  if (data.nombre != null) patch.nombre = data.nombre.trim();
  if (data.rol != null) patch.rol = normRol(data.rol);
  if (data.tienda != null) patch.tienda = data.tienda.trim() || null;
  if (data.area != null) patch.area = data.area.trim() || null;
  if (data.activo != null) patch.activo = !!data.activo;
  if (data.password) {
    assertPasswordAllowed(data.password);
    patch.passwordHash = await bcrypt.hash(data.password, 10);
  }

  // Valida el estado final (mezcla de lo existente con el cambio) para no dejar
  // una tienda sin tienda o un líder sin área tras editar el rol o el destino.
  validarDestino(
    patch.rol ?? actual.rol,
    'tienda' in patch ? patch.tienda : actual.tienda,
    'area' in patch ? patch.area : actual.area
  );

  const campos = Object.keys(patch);
  if (campos.length > 0) {
    await db.query(
      `UPDATE Usuario SET ${campos.map((c) => `\`${c}\` = ?`).join(', ')} WHERE id = ?`,
      [...campos.map((c) => patch[c]), id]
    );
  }
  const upd = await buscarPorId(id);
  if (!upd) throw notFound('El registro no existe o ya fue eliminado.');
  return { usuario: publicUser(upd), usernameAnterior: patch.username ? actual.username : null };
}

export async function eliminar(id, actorId) {
  if (id === actorId) throw badRequest('No puedes eliminar tu propio usuario.');
  const u = await buscarPorId(id);
  if (!u) throw notFound('El registro no existe o ya fue eliminado.');
  // Sus actividades, solicitudes, traspasos y suscripciones se borran en cascada
  // (llaves foráneas de la base).
  await db.query('DELETE FROM Usuario WHERE id = ?', [id]);
  return u;
}
