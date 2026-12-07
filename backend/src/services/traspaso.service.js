import { db } from '../lib/db.js';
import { notFound, badRequest, forbidden } from '../lib/AppError.js';
import { ROLES, TRASPASO_ESTADOS } from '../constants/index.js';
import { decodeCursor, pageResult } from '../lib/pagination.js';
import { clampLimit } from '../utils/index.js';
import * as actividad from './actividad.service.js';

const ALMACEN_ROLES = [ROLES.ADMIN, ROLES.USUARIO];

// Fuente única de verdad de qué tiendas existen: los usuarios activos con rol
// "tienda" en la base de datos (no una lista estática que puede desincronizarse
// cuando el admin crea una tienda nueva desde el panel de Usuarios).
async function tiendaExiste(nombre) {
  const u = await db.one(
    'SELECT id FROM Usuario WHERE rol = ? AND tienda = ? AND activo = TRUE LIMIT 1',
    [ROLES.TIENDA, nombre]
  );
  return Boolean(u);
}

// Traspaso con quién lo pidió y quién lo atendió.
const SELECT_TRASPASO = `
  SELECT t.*,
    s.nombre AS s_nombre, s.username AS s_username, s.tienda AS s_tienda,
    a.nombre AS a_nombre, a.username AS a_username
  FROM Traspaso t
  JOIN Usuario s ON s.id = t.solicitanteId
  LEFT JOIN Usuario a ON a.id = t.atendidoPorId`;

const armarTraspaso = ({ s_nombre, s_username, s_tienda, a_nombre, a_username, ...t }) => ({
  ...t,
  solicitante: { nombre: s_nombre, username: s_username, tienda: s_tienda },
  atendidoPor: t.atendidoPorId ? { nombre: a_nombre, username: a_username } : null,
});

async function obtenerTraspaso(id, conn = db) {
  const fila = await conn.one(`${SELECT_TRASPASO} WHERE t.id = ?`, [id]);
  return fila ? armarTraspaso(fila) : null;
}

const buscarSimple = (id) => db.one('SELECT * FROM Traspaso WHERE id = ?', [id]);

// Código legible del traspaso derivado de su id (TR-0001).
export const codigoTraspaso = (id) => 'TR-' + String(id).padStart(4, '0');
const traspasoPublico = (t) => ({ ...t, codigo: codigoTraspaso(t.id) });

const esCursorTraspaso = (c) =>
  c && typeof c.createdAt === 'string' && !Number.isNaN(Date.parse(c.createdAt)) &&
  Number.isInteger(c.id) && c.id > 0;

// Condiciones SQL del listado según quién consulta y los filtros pedidos.
// Valida permisos y filtros ANTES de tocar la base. Devuelve { where: [...], params: [...] }.
export function filtrosListado(user, { estado, copiadoErp, direccion } = {}) {
  const where = [];
  const params = [];
  if (user.rol === ROLES.TIENDA) {
    if (!user.tienda) throw forbidden('Tu usuario no tiene una tienda asignada.');
    if (direccion && !['origen', 'destino'].includes(direccion)) throw badRequest('Dirección inválida.');
    if (direccion === 'destino') {
      where.push('t.destinoTienda = ?');
      params.push(user.tienda);
    } else if (direccion === 'origen') {
      where.push('t.origenTienda = ?');
      params.push(user.tienda);
    } else {
      where.push('(t.origenTienda = ? OR t.destinoTienda = ?)');
      params.push(user.tienda, user.tienda);
    }
  } else if (!ALMACEN_ROLES.includes(user.rol)) {
    throw forbidden('No tienes permiso para ver traspasos.');
  }
  if (estado && estado !== 'TODOS') {
    if (!Object.values(TRASPASO_ESTADOS).includes(estado)) throw badRequest('Estado inválido.');
    if (estado === 'CANCELADO') {
      // Los rechazados históricos se muestran junto a los cancelados.
      where.push('t.estado IN (?)');
      params.push(['CANCELADO', 'RECHAZADO']);
    } else {
      where.push('t.estado = ?');
      params.push(estado);
    }
  }
  if (copiadoErp !== undefined) {
    if (!['true', 'false'].includes(copiadoErp)) throw badRequest('Filtro del sistema real inválido.');
    where.push('t.copiadoErp = ?');
    params.push(copiadoErp === 'true');
  }
  return { where, params };
}

// El admin y almacén ven todos los traspasos (para copiarlos al ERP real);
// una tienda solo ve los suyos, sea que los envió o que los reciba.
export async function listar(user, { estado, limit, cursor, copiadoErp, direccion } = {}) {
  const { where, params } = filtrosListado(user, { estado, copiadoErp, direccion });
  const whereTotal = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const paramsTotal = [...params];

  const posicion = decodeCursor(cursor, esCursorTraspaso);
  if (posicion) {
    const createdAt = new Date(posicion.createdAt);
    where.push('(t.createdAt < ? OR (t.createdAt = ? AND t.id < ?))');
    params.push(createdAt, createdAt, posicion.id);
  }

  const pageSize = clampLimit(limit, 40, 100);
  const [rows, total] = await Promise.all([
    db.query(
      `${SELECT_TRASPASO}
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY t.createdAt DESC, t.id DESC
       LIMIT ?`,
      [...params, pageSize + 1]
    ),
    cursor
      ? Promise.resolve(null)
      : db.one(`SELECT COUNT(*) AS n FROM Traspaso t ${whereTotal}`, paramsTotal).then((r) => Number(r.n)),
  ]);
  const page = pageResult(rows, pageSize, ({ createdAt, id }) => ({
    createdAt: createdAt.toISOString(),
    id,
  }));
  return { ...page, total, items: page.items.map((r) => traspasoPublico(armarTraspaso(r))) };
}

export async function crear(user, { destinoTienda, producto, codigoProducto, cantidad, unidad, nota }) {
  if (!user.tienda) throw badRequest('Tu usuario no tiene una tienda asignada.');
  if (destinoTienda === user.tienda) throw badRequest('No puedes traspasar a tu propia tienda.');
  if (!(await tiendaExiste(destinoTienda))) throw badRequest('Tienda destino inválida.');

  const ahora = new Date();
  const ins = await db.query(
    `INSERT INTO Traspaso
       (origenTienda, destinoTienda, producto, codigoProducto, cantidad, unidad, nota, estado, copiadoErp, solicitanteId, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, FALSE, ?, ?, ?)`,
    [
      user.tienda,
      destinoTienda,
      producto.trim(),
      codigoProducto.trim(),
      cantidad,
      unidad?.trim() || null,
      nota?.trim() || null,
      TRASPASO_ESTADOS.PENDIENTE,
      user.id,
      ahora,
      ahora,
    ]
  );
  return traspasoPublico(await obtenerTraspaso(ins.insertId));
}

// Adjunta/reemplaza la foto (evidencia opcional). Solo quien lo creó o almacén.
// Devuelve también la foto anterior (si había) para que la ruta borre el
// archivo viejo del disco y no se acumulen huérfanos con cada reemplazo.
export async function adjuntarFoto(user, id, fotoUrl) {
  const t = await buscarSimple(id);
  if (!t) throw notFound('Traspaso no encontrado.');
  const puede =
    ALMACEN_ROLES.includes(user.rol) || (user.rol === ROLES.TIENDA && user.tienda === t.origenTienda);
  // Una tienda ajena recibe "no encontrado", no "sin permiso": así no puede
  // distinguir un id inexistente de uno real que no le pertenece.
  if (!puede) {
    if (user.rol === ROLES.TIENDA) throw notFound('Traspaso no encontrado.');
    throw forbidden('No puedes adjuntar una foto a este traspaso.');
  }

  await db.query('UPDATE Traspaso SET fotoUrl = ?, updatedAt = ? WHERE id = ?', [fotoUrl, new Date(), id]);
  const upd = await obtenerTraspaso(id);
  if (!upd) throw notFound('El registro no existe o ya fue eliminado.');
  return { traspaso: traspasoPublico(upd), fotoAnterior: t.fotoUrl };
}

// Pasa un traspaso PENDIENTE a otro estado solo si sigue pendiente (reclamo atómico).
async function reclamar(id, set, valores) {
  const res = await db.query(
    `UPDATE Traspaso SET ${set}, updatedAt = ? WHERE id = ? AND estado = ?`,
    [...valores, new Date(), id, TRASPASO_ESTADOS.PENDIENTE]
  );
  if (res.affectedRows === 0)
    throw badRequest('El traspaso ya fue procesado por otra operación. Recarga la lista.');
}

// aceptar/rechazar: solo la tienda destino. cancelar: solo la tienda origen.
// A propósito, almacén/admin NO puede actuar en nombre de una tienda: el
// traspaso lo negocian ellas solas, admin únicamente mira y copia al ERP real
// (ver marcarCopiado). Reclamo atómico igual que en tickets: evita que dos
// respuestas concurrentes (p. ej. dos pestañas) procesen el mismo traspaso dos veces.
export async function cambiarEstado(actor, id, { accion, motivo }) {
  const t = await obtenerTraspaso(id);
  if (!t) throw notFound('Traspaso no encontrado.');

  const esOrigen = actor.rol === ROLES.TIENDA && actor.tienda === t.origenTienda;
  const esDestino = actor.rol === ROLES.TIENDA && actor.tienda === t.destinoTienda;

  // Autorización primero: quién puede actuar no depende de si ya se resolvió.
  // Así un tercero ajeno al traspaso nunca llega a enterarse de su estado.
  // Una tienda sin relación con este traspaso recibe "no encontrado" (no
  // "sin permiso"): así no puede distinguir un id inexistente de uno real
  // de otra tienda probando ids al azar.
  if (accion === 'cancelar') {
    if (!esOrigen) {
      if (actor.rol === ROLES.TIENDA) throw notFound('Traspaso no encontrado.');
      throw forbidden('Solo la tienda que lo creó puede cancelarlo.');
    }
  } else if (accion === 'aceptar' || accion === 'rechazar') {
    if (!esDestino) {
      if (actor.rol === ROLES.TIENDA) throw notFound('Traspaso no encontrado.');
      throw forbidden('Solo la tienda destino puede responder este traspaso.');
    }
  } else {
    throw badRequest('Acción inválida.');
  }

  if (t.estado !== TRASPASO_ESTADOS.PENDIENTE)
    throw badRequest(`El traspaso ya está ${t.estado.toLowerCase()}.`);

  if (accion === 'cancelar') {
    await reclamar(id, 'estado = ?, atendidoPorId = ?', [TRASPASO_ESTADOS.CANCELADO, actor.id]);
    const upd = await obtenerTraspaso(id);
    return { traspaso: traspasoPublico(upd), accionLog: 'Canceló traspaso' };
  }

  if (accion === 'rechazar' && !motivo?.trim()) throw badRequest('Indica el motivo del rechazo.');

  const nuevoEstado = accion === 'aceptar' ? TRASPASO_ESTADOS.ACEPTADO : TRASPASO_ESTADOS.RECHAZADO;
  await reclamar(id, 'estado = ?, atendidoPorId = ?, motivoRechazo = ?', [
    nuevoEstado,
    actor.id,
    accion === 'rechazar' ? motivo.trim() : null,
  ]);
  const upd = await obtenerTraspaso(id);
  return {
    traspaso: traspasoPublico(upd),
    accionLog: accion === 'aceptar' ? 'Aceptó traspaso' : 'Rechazó traspaso',
  };
}

// Checklist personal de almacén: no cambia el estado del traspaso, solo marca
// que ya se replicó a mano en el ERP real.
export async function marcarCopiado(actor, id, copiado, observacion = '') {
  if (typeof observacion !== 'string' || observacion.length > 1000) throw badRequest('La observación admite hasta 1000 caracteres.');
  if (typeof copiado !== 'boolean') throw badRequest('Indica si está registrado en el sistema real.');
  if (!ALMACEN_ROLES.includes(actor.rol)) throw forbidden('No tienes permiso para esta acción.');
  const t = await buscarSimple(id);
  if (!t) throw notFound('Traspaso no encontrado.');
  const upd = await db.transaction(async (tx) => {
    await tx.query('UPDATE Traspaso SET copiadoErp = ?, updatedAt = ? WHERE id = ?', [copiado, new Date(), id]);
    await actividad.registrar(
      actor.id,
      `ERP traspaso ${id}`,
      `${copiado ? 'Marcado como subido' : 'Sin marcar como subido'}${observacion.trim() ? `: ${observacion.trim()}` : ''}`,
      null,
      tx
    );
    return obtenerTraspaso(id, tx);
  });
  return traspasoPublico(upd);
}

// Usuarios activos a avisar cuando se crea un traspaso: la tienda destino
// (tiene que aceptarlo) y almacén/admin (lo van a auditar y copiar al ERP real).
export async function usuariosParaNotificarCreacion(destinoTienda) {
  try {
    const usuarios = await db.query(
      `SELECT id FROM Usuario
       WHERE activo = TRUE AND ((rol = ? AND tienda = ?) OR rol IN (?))`,
      [ROLES.TIENDA, destinoTienda, ALMACEN_ROLES]
    );
    return usuarios.map((u) => u.id);
  } catch (e) {
    // Best-effort, igual que notificarWhatsapp/notificarPush: una falla acá
    // no debe tumbar el proceso ni la creación del traspaso que ya se guardó.
    console.error('[traspasos] no se pudo resolver destinatarios de push:', e.message);
    return [];
  }
}

export async function historialErp(actor, id) {
  if (!ALMACEN_ROLES.includes(actor.rol)) throw forbidden('No tienes permiso para esta acción.');
  const t = await buscarSimple(id);
  if (!t) throw notFound('Traspaso no encontrado.');
  const filas = await db.query(
    `SELECT a.id, a.detalle, a.fecha, u.nombre AS u_nombre
     FROM Actividad a JOIN Usuario u ON u.id = a.usuarioId
     WHERE a.accion = ?
     ORDER BY a.id DESC
     LIMIT 20`,
    [`ERP traspaso ${id}`]
  );
  return filas.map(({ u_nombre, ...a }) => ({ ...a, usuario: { nombre: u_nombre } }));
}
