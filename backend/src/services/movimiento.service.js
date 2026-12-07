import { db } from '../lib/db.js';
import { withEstado, clampLimit } from '../utils/index.js';
import { notFound, badRequest } from '../lib/AppError.js';
import { MOV_TIPOS, STOCK_ESTADOS } from '../constants/index.js';

// Convierte 'YYYY-MM-DD' a una fecha local válida; null si es inválida o vacía.
const parseFecha = (s) => {
  if (!s) return null;
  const d = new Date(`${s}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

// Columnas de Producto con prefijo "p_" para poder armar el objeto anidado.
const COLS_PRODUCTO = [
  'id', 'categoria', 'producto', 'unidad', 'stockCompleto', 'stockIncompleto', 'stockMinimo',
  'unidadesPorPaquete', 'precio', 'solicitable', 'createdAt', 'updatedAt',
];
export const selectProducto = (alias = 'p') =>
  COLS_PRODUCTO.map((c) => `${alias}.\`${c}\` AS p_${c}`).join(', ');

// Separa las columnas "p_*" de una fila en { ...fila, producto: {...} }.
export function conProducto(fila, clave = 'producto') {
  const base = {};
  const prod = {};
  for (const [k, v] of Object.entries(fila)) {
    if (k.startsWith('p_')) prod[k.slice(2)] = v;
    else base[k] = v;
  }
  return { ...base, [clave]: prod };
}

// Lista paginada por cursor (id descendente ≈ más reciente primero). `cursor` = id del
// último movimiento ya cargado; devuelve la página siguiente (más antiguos).
// Filtros opcionales: productoId, tipo (ENTRADA/SALIDA) y rango de fechas (desde/hasta).
export async function listar({ productoId, limit, cursor, desde, hasta, tipo } = {}) {
  const where = [];
  const params = [];
  if (productoId) {
    where.push('m.productoId = ?');
    params.push(Number(productoId));
  }
  if (tipo === MOV_TIPOS.ENTRADA || tipo === MOV_TIPOS.SALIDA) {
    where.push('m.tipo = ?');
    params.push(tipo);
  }

  const d = parseFecha(desde);
  const h = parseFecha(hasta);
  if (d) {
    where.push('m.fecha >= ?');
    params.push(d);
  }
  if (h) {
    // "hasta" incluye todo ese día: menor que el día siguiente.
    const finDia = new Date(h);
    finDia.setDate(finDia.getDate() + 1);
    where.push('m.fecha < ?');
    params.push(finDia);
  }
  if (cursor) {
    where.push('m.id < ?');
    params.push(Number(cursor));
  }

  const take = clampLimit(limit, 100, 200);
  const rows = await db.query(
    `SELECT m.*, ${selectProducto('p')}
     FROM Movimiento m JOIN Producto p ON p.id = m.productoId
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY m.id DESC
     LIMIT ?`,
    [...params, take]
  );
  return rows.map((r) => conProducto(r));
}

// Ajusta el stock de un producto y crea su Movimiento, de forma atómica dentro
// de la transacción `tx` recibida. Es el único lugar que toca stockCompleto por
// un movimiento: lo usan tanto un alta suelta (registrar) como cada línea de
// una Compra (compra.service.js), para no duplicar el ajuste de stock.
export async function ajustarStockYMovimiento(tx, data, responsablePorDefecto) {
  const { productoId, tipo, cantidad, responsable, observacion, destino, compraId, precioUnitario } = data;
  const cant = Number(cantidad);
  if (!productoId || ![MOV_TIPOS.ENTRADA, MOV_TIPOS.SALIDA].includes(tipo) || !cant || cant <= 0)
    throw badRequest('Datos del movimiento inválidos.');

  const prod = await tx.one('SELECT * FROM Producto WHERE id = ?', [Number(productoId)]);
  if (!prod) throw notFound('Producto no encontrado.');

  const ahora = new Date();
  // Ajuste atómico del stock (stock = stock ± n) para evitar lost-updates entre
  // movimientos concurrentes. En SALIDA la condición `stockCompleto >= n` impide dejar el stock negativo.
  if (tipo === MOV_TIPOS.SALIDA) {
    const res = await tx.query(
      'UPDATE Producto SET stockCompleto = stockCompleto - ?, updatedAt = ? WHERE id = ? AND stockCompleto >= ?',
      [cant, ahora, prod.id, cant]
    );
    if (res.affectedRows === 0)
      throw badRequest(`Stock insuficiente. Disponible (completo): ${prod.stockCompleto}`);
  } else {
    await tx.query('UPDATE Producto SET stockCompleto = stockCompleto + ?, updatedAt = ? WHERE id = ?', [
      cant,
      ahora,
      prod.id,
    ]);
  }
  const updated = await tx.one('SELECT * FROM Producto WHERE id = ?', [prod.id]);
  const ins = await tx.query(
    `INSERT INTO Movimiento (productoId, tipo, cantidad, destino, responsable, observacion, compraId, precioUnitario, fecha)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      prod.id,
      tipo,
      cant,
      destino?.trim() || null,
      responsable?.trim() || responsablePorDefecto,
      observacion?.trim() || null,
      compraId || null,
      precioUnitario != null ? Number(precioUnitario) : null,
      ahora,
    ]
  );
  const mov = await tx.one('SELECT * FROM Movimiento WHERE id = ?', [ins.insertId]);
  const producto = withEstado(updated);
  // Alerta solo cuando el movimiento EMPEORA el estado (evita avisar de nuevo
  // si el producto ya estaba en stock bajo). La notificación la dispara la ruta.
  const estadoAntes = withEstado(prod).estado;
  const alertaStock =
    (estadoAntes === STOCK_ESTADOS.OK && producto.estado !== STOCK_ESTADOS.OK) ||
    (estadoAntes === STOCK_ESTADOS.BAJO && producto.estado === STOCK_ESTADOS.AGOTADO);
  return { mov, producto, alertaStock };
}

// Registra entrada/salida ajustando el stock de forma atómica.
export function registrar(data, responsablePorDefecto) {
  return db.transaction((tx) => ajustarStockYMovimiento(tx, data, responsablePorDefecto));
}

// Elimina un movimiento y revierte su efecto en el stock (de forma atómica).
// Una ENTRADA borrada descuenta lo que había sumado; una SALIDA borrada lo devuelve.
export function eliminar(id) {
  return db.transaction(async (tx) => {
    const fila = await tx.one(
      `SELECT m.*, ${selectProducto('p')}
       FROM Movimiento m JOIN Producto p ON p.id = m.productoId
       WHERE m.id = ?`,
      [id]
    );
    if (!fila) throw notFound('Movimiento no encontrado.');
    const mov = conProducto(fila);
    const ahora = new Date();

    // Al revertir una ENTRADA se resta (sin dejar negativo); al revertir una SALIDA se suma.
    if (mov.tipo === MOV_TIPOS.ENTRADA) {
      const res = await tx.query(
        'UPDATE Producto SET stockCompleto = stockCompleto - ?, updatedAt = ? WHERE id = ? AND stockCompleto >= ?',
        [mov.cantidad, ahora, mov.productoId, mov.cantidad]
      );
      if (res.affectedRows === 0)
        throw badRequest(
          `No se puede eliminar: revertir esta entrada dejaría el stock negativo (disponible: ${mov.producto.stockCompleto}, a revertir: ${mov.cantidad}).`
        );
    } else {
      await tx.query('UPDATE Producto SET stockCompleto = stockCompleto + ?, updatedAt = ? WHERE id = ?', [
        mov.cantidad,
        ahora,
        mov.productoId,
      ]);
    }
    const updated = await tx.one('SELECT * FROM Producto WHERE id = ?', [mov.productoId]);
    await tx.query('DELETE FROM Movimiento WHERE id = ?', [id]);
    return { mov, producto: withEstado(updated) };
  });
}
