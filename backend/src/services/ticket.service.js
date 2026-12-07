import { db } from '../lib/db.js';
import { ticketPublico, codigoTicket, destinoDeSolicitante, clampLimit } from '../utils/index.js';
import { notFound, badRequest } from '../lib/AppError.js';
import { ROLES, TICKET_ESTADOS, MOV_TIPOS } from '../constants/index.js';
import { decodeCursor, pageResult } from '../lib/pagination.js';
import { selectProducto, conProducto } from './movimiento.service.js';

// Ticket con su solicitante y quién lo atendió (los ítems se agregan aparte).
const SELECT_TICKET = `
  SELECT t.*,
    s.nombre AS s_nombre, s.username AS s_username, s.tienda AS s_tienda, s.area AS s_area,
    a.nombre AS a_nombre, a.username AS a_username
  FROM Ticket t
  JOIN Usuario s ON s.id = t.solicitanteId
  LEFT JOIN Usuario a ON a.id = t.atendidoPorId`;

const armarTicket = ({ s_nombre, s_username, s_tienda, s_area, a_nombre, a_username, ...t }) => ({
  ...t,
  solicitante: { nombre: s_nombre, username: s_username, tienda: s_tienda, area: s_area },
  atendidoPor: t.atendidoPorId ? { nombre: a_nombre, username: a_username } : null,
});

// Ítems (con su producto completo) de varios tickets a la vez.
async function itemsDe(ticketIds, conn = db) {
  if (ticketIds.length === 0) return new Map();
  const filas = await conn.query(
    `SELECT i.*, ${selectProducto('p')}
     FROM TicketItem i JOIN Producto p ON p.id = i.productoId
     WHERE i.ticketId IN (?)
     ORDER BY i.id ASC`,
    [ticketIds]
  );
  const mapa = new Map(ticketIds.map((id) => [id, []]));
  for (const f of filas) mapa.get(f.ticketId)?.push(conProducto(f));
  return mapa;
}

async function conItems(filas, conn = db) {
  const tickets = filas.map(armarTicket);
  const items = await itemsDe(tickets.map((t) => t.id), conn);
  return tickets.map((t) => ({ ...t, items: items.get(t.id) }));
}

async function obtenerTicket(id, conn = db) {
  const fila = await conn.one(`${SELECT_TICKET} WHERE t.id = ?`, [id]);
  if (!fila) return null;
  return (await conItems([fila], conn))[0];
}

// El admin ve todos los tickets; los demás solo los suyos. Filtro opcional por estado.
const esCursorTicket = (c) =>
  c && typeof c.createdAt === 'string' && !Number.isNaN(Date.parse(c.createdAt)) &&
  Number.isInteger(c.id) && c.id > 0;

export async function listar(user, { estado, limit, cursor } = {}) {
  const where = [];
  const params = [];
  if (user.rol !== ROLES.ADMIN) {
    where.push('t.solicitanteId = ?');
    params.push(user.id);
  }
  if (estado && estado !== 'TODOS') {
    where.push('t.estado = ?');
    params.push(estado);
  }
  // El total se cuenta con los filtros, sin la posición del cursor.
  const whereTotal = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const paramsTotal = [...params];

  const posicion = decodeCursor(cursor, esCursorTicket);
  if (posicion) {
    const createdAt = new Date(posicion.createdAt);
    where.push('(t.createdAt < ? OR (t.createdAt = ? AND t.id < ?))');
    params.push(createdAt, createdAt, posicion.id);
  }

  const pageSize = clampLimit(limit, 40, 100);
  const [rows, total] = await Promise.all([
    db.query(
      `${SELECT_TICKET}
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY t.createdAt DESC, t.id DESC
       LIMIT ?`,
      [...params, pageSize + 1]
    ),
    cursor
      ? Promise.resolve(null)
      : db.one(`SELECT COUNT(*) AS n FROM Ticket t ${whereTotal}`, paramsTotal).then((r) => Number(r.n)),
  ]);
  const page = pageResult(rows, pageSize, ({ createdAt, id }) => ({
    createdAt: createdAt.toISOString(),
    id,
  }));
  return { ...page, total, items: (await conItems(page.items)).map(ticketPublico) };
}

export async function crear(user, { area, nota, items }) {
  const limpios = (items || [])
    .map((i) => ({ productoId: Number(i.productoId), cantidad: Number(i.cantidad) }))
    .filter((i) => i.productoId && i.cantidad > 0);
  if (limpios.length === 0) throw badRequest('Agrega al menos un producto a la solicitud.');

  const ids = limpios.map((i) => i.productoId);
  const prods = await db.query('SELECT id, solicitable FROM Producto WHERE id IN (?)', [ids]);
  if (prods.length !== ids.length || prods.some((p) => !p.solicitable))
    throw badRequest('Uno de los productos no está habilitado para solicitudes.');

  const id = await db.transaction(async (tx) => {
    const ahora = new Date();
    const ins = await tx.query(
      `INSERT INTO Ticket (area, nota, estado, solicitanteId, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [area?.trim() || null, nota?.trim() || null, TICKET_ESTADOS.PENDIENTE, user.id, ahora, ahora]
    );
    await tx.query('INSERT INTO TicketItem (ticketId, productoId, cantidad) VALUES ?', [
      limpios.map((i) => [ins.insertId, i.productoId, i.cantidad]),
    ]);
    return ins.insertId;
  });
  return ticketPublico(await obtenerTicket(id));
}

// Aplica los ajustes de cantidad del admin (cantidadAprobada) a los ítems del ticket.
// Semántica:
//   cantidadAprobada > 0  → se entregará esa cantidad
//   cantidadAprobada = 0  → ítem RECHAZADO dentro del ticket (no descuenta stock,
//                            no se genera Movimiento al entregar)
async function aplicarAjustes(tx, ticket, items) {
  if (!Array.isArray(items)) return;
  for (const aj of items) {
    const item = ticket.items.find((t) => t.id === Number(aj.id));
    if (!item) continue;
    const cant = Number(aj.cantidad);
    if (!Number.isInteger(cant) || cant < 0)
      throw badRequest('Las cantidades aprobadas deben ser números enteros (0 = rechazar ítem).');
    await tx.query('UPDATE TicketItem SET cantidadAprobada = ? WHERE id = ?', [cant, item.id]);
  }
}

// Calcula la cantidad efectiva a entregar de un ítem (ajuste del admin o
// cantidad solicitada por defecto). `0` indica ítem rechazado.
const cantidadEfectiva = (it) => it.cantidadAprobada ?? it.cantidad;

const ESTADOS_ABIERTOS = [TICKET_ESTADOS.PENDIENTE, TICKET_ESTADOS.APROBADO];

// Reclamo atómico: solo una operación puede transicionar el ticket (evita doble procesamiento).
async function reclamar(conn, id, set, valores) {
  const res = await conn.query(
    `UPDATE Ticket SET ${set}, updatedAt = ? WHERE id = ? AND estado IN (?)`,
    [...valores, new Date(), id, ESTADOS_ABIERTOS]
  );
  if (res.affectedRows === 0)
    throw badRequest('El ticket ya fue procesado por otra operación. Recarga la lista.');
}

// Procesa el ticket (solo admin desde la ruta): aprobar | rechazar | entregar.
// `items` permite ajustar las cantidades aprobadas; `observacion` es el criterio del admin.
// Devuelve { ticket, accionLog } para que la ruta registre la actividad.
export async function cambiarEstado(actor, id, { accion, observacion, items }) {
  const ticket = await obtenerTicket(id);
  if (!ticket) throw notFound('Ticket no encontrado.');
  if ([TICKET_ESTADOS.ENTREGADO, TICKET_ESTADOS.RECHAZADO].includes(ticket.estado))
    throw badRequest(`El ticket ya está ${ticket.estado.toLowerCase()}.`);

  const obs = observacion?.trim() || null;

  if (accion === 'aprobar') {
    const upd = await db.transaction(async (tx) => {
      await reclamar(tx, id, 'estado = ?', [TICKET_ESTADOS.APROBADO]);
      await aplicarAjustes(tx, ticket, items);
      await tx.query(
        'UPDATE Ticket SET estado = ?, atendidoPorId = ?, observacionAdmin = ?, updatedAt = ? WHERE id = ?',
        [TICKET_ESTADOS.APROBADO, actor.id, obs ?? ticket.observacionAdmin, new Date(), id]
      );
      return obtenerTicket(id, tx);
    });
    return { ticket: ticketPublico(upd), accionLog: 'Aprobó ticket' };
  }

  if (accion === 'rechazar') {
    await reclamar(db, id, 'estado = ?, atendidoPorId = ?, motivoRechazo = ?', [
      TICKET_ESTADOS.RECHAZADO,
      actor.id,
      obs,
    ]);
    const upd = await obtenerTicket(id);
    return { ticket: ticketPublico(upd), accionLog: 'Rechazó ticket' };
  }

  if (accion === 'entregar') {
    const destino = destinoDeSolicitante(ticket.solicitante);
    const result = await db.transaction(async (tx) => {
      // Reclamo atómico ANTES de tocar stock: si otra entrega ya tomó el ticket,
      // abortamos (rollback), impidiendo el doble descuento de inventario.
      await reclamar(tx, id, 'estado = ?', [TICKET_ESTADOS.ENTREGADO]);
      await aplicarAjustes(tx, ticket, items);
      // Recargar ítems con la cantidad aprobada ya aplicada.
      const finales = (await itemsDe([id], tx)).get(id);
      // Ítems con cantidad efectiva 0 = rechazados → se ignoran al entregar.
      // Solo los que tienen cantidad > 0 mueven stock y generan Movimiento.
      const aEntregar = finales.filter((it) => cantidadEfectiva(it) > 0);
      if (aEntregar.length === 0)
        throw badRequest(
          'Todos los ítems quedaron rechazados. Usa "Rechazar" para rechazar el ticket completo.'
        );
      for (const it of aEntregar) {
        const efectiva = cantidadEfectiva(it);
        if (it.producto.stockCompleto < efectiva)
          throw badRequest(
            `Stock insuficiente de "${it.producto.producto}". Disponible: ${it.producto.stockCompleto}, a entregar: ${efectiva}.`
          );
      }
      const ahora = new Date();
      for (const it of aEntregar) {
        const efectiva = cantidadEfectiva(it);
        // Descuento atómico: solo descuenta si TODAVÍA hay stock suficiente en este instante.
        // La condición `stockCompleto >= efectiva` cierra la condición de carrera entre entregas
        // concurrentes (dos admins entregando el mismo producto a la vez no pueden sobregirar).
        const res = await tx.query(
          'UPDATE Producto SET stockCompleto = stockCompleto - ?, updatedAt = ? WHERE id = ? AND stockCompleto >= ?',
          [efectiva, ahora, it.productoId, efectiva]
        );
        if (res.affectedRows === 0)
          throw badRequest(
            `Stock insuficiente de "${it.producto.producto}": otra operación modificó el inventario. Revisa el stock e intenta de nuevo.`
          );
        await tx.query(
          `INSERT INTO Movimiento (productoId, tipo, cantidad, destino, responsable, observacion, fecha)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [it.productoId, MOV_TIPOS.SALIDA, efectiva, destino, actor.nombre, `Ticket ${codigoTicket(id)}`, ahora]
        );
      }
      await tx.query(
        'UPDATE Ticket SET estado = ?, atendidoPorId = ?, observacionAdmin = ?, updatedAt = ? WHERE id = ?',
        [TICKET_ESTADOS.ENTREGADO, actor.id, obs ?? ticket.observacionAdmin, new Date(), id]
      );
      return obtenerTicket(id, tx);
    });
    return { ticket: ticketPublico(result), accionLog: 'Entregó ticket' };
  }

  throw badRequest('Acción inválida.');
}
