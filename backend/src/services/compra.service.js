import { db } from '../lib/db.js';
import { notFound } from '../lib/AppError.js';
import { MOV_TIPOS } from '../constants/index.js';
import { decodeCursor, pageResult } from '../lib/pagination.js';
import { clampLimit } from '../utils/index.js';
import { ajustarStockYMovimiento } from './movimiento.service.js';

// Total SIEMPRE en vivo, a partir de las líneas que realmente existen ahora
// (nunca un valor guardado): si una línea se borra desde Movimientos o su
// producto se elimina (cascada), el total refleja eso automáticamente, sin
// poder quedar desincronizado.
const conTotal = (compra) => ({
  ...compra,
  total: compra.movimientos.reduce((acc, m) => acc + m.cantidad * (m.precioUnitario ?? 0), 0),
});

// Agrega a cada compra sus líneas (movimientos) con nombre y unidad del producto.
async function conLineas(compras) {
  if (compras.length === 0) return [];
  const filas = await db.query(
    `SELECT m.*, p.producto AS p_producto, p.unidad AS p_unidad
     FROM Movimiento m JOIN Producto p ON p.id = m.productoId
     WHERE m.compraId IN (?)
     ORDER BY m.id ASC`,
    [compras.map((c) => c.id)]
  );
  const porCompra = new Map(compras.map((c) => [c.id, []]));
  for (const { p_producto, p_unidad, ...m } of filas) {
    porCompra.get(m.compraId)?.push({ ...m, producto: { producto: p_producto, unidad: p_unidad } });
  }
  return compras.map((c) => ({ ...c, movimientos: porCompra.get(c.id) }));
}

const esCursorCompra = (c) =>
  c && typeof c.fecha === 'string' && !Number.isNaN(Date.parse(c.fecha)) &&
  Number.isInteger(c.id) && c.id > 0;

export async function listar({ limit, cursor, desde, hasta } = {}) {
  const where = [];
  const params = [];
  if (desde) {
    where.push('fecha >= ?');
    params.push(new Date(`${desde}T00:00:00`));
  }
  if (hasta) {
    where.push('fecha < ?');
    params.push(new Date(new Date(`${hasta}T00:00:00`).getTime() + 86400000));
  }

  const posicion = decodeCursor(cursor, esCursorCompra);
  if (posicion) {
    const fecha = new Date(posicion.fecha);
    where.push('(fecha < ? OR (fecha = ? AND id < ?))');
    params.push(fecha, fecha, posicion.id);
  }

  const pageSize = clampLimit(limit, 30, 100);
  const rows = await db.query(
    `SELECT * FROM Compra
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY fecha DESC, id DESC
     LIMIT ?`,
    [...params, pageSize + 1]
  );
  const page = pageResult(rows, pageSize, ({ fecha, id }) => ({ fecha: fecha.toISOString(), id }));
  return { ...page, items: (await conLineas(page.items)).map(conTotal) };
}

export async function obtener(id) {
  const compra = await db.one('SELECT * FROM Compra WHERE id = ?', [id]);
  if (!compra) throw notFound('Compra no encontrada.');
  const [conMovs] = await conLineas([compra]);
  return conTotal(conMovs);
}

// Crea la Compra y una línea (Movimiento ENTRADA) por cada ítem, todo en una
// sola transacción: si un producto no existe o algo falla, no queda nada a medias.
export function crear({ proveedor, comprobante, observacion, items }, registradoPor) {
  return db.transaction(async (tx) => {
    const ins = await tx.query(
      `INSERT INTO Compra (proveedor, comprobante, observacion, registradoPor, fecha)
       VALUES (?, ?, ?, ?, ?)`,
      [proveedor.trim(), comprobante?.trim() || null, observacion?.trim() || null, registradoPor, new Date()]
    );
    const compra = await tx.one('SELECT * FROM Compra WHERE id = ?', [ins.insertId]);

    const resultados = [];
    for (const item of items) {
      const r = await ajustarStockYMovimiento(tx, {
        productoId: item.productoId,
        tipo: MOV_TIPOS.ENTRADA,
        cantidad: item.cantidad,
        precioUnitario: item.precioUnitario,
        compraId: compra.id,
        responsable: registradoPor,
      });
      resultados.push(r);
    }

    const total = items.reduce((acc, it) => acc + Number(it.cantidad) * Number(it.precioUnitario), 0);
    return { compra, resultados, total };
  });
}
