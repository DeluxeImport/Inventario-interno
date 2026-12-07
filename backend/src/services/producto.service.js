import { db, likeContiene } from '../lib/db.js';
import { clampLimit, withEstado } from '../utils/index.js';
import { decodeCursor, pageResult } from '../lib/pagination.js';
import { notFound } from '../lib/AppError.js';

const esCursorProducto = (c) =>
  c &&
  typeof c.categoria === 'string' &&
  typeof c.producto === 'string' &&
  Number.isInteger(c.id) &&
  c.id > 0;

const buscarPorId = (id, conn = db) => conn.one('SELECT * FROM Producto WHERE id = ?', [id]);

export async function listar({ q, categoria, limit, cursor } = {}) {
  const where = [];
  const params = [];
  if (categoria && categoria !== 'Todas') {
    where.push('categoria = ?');
    params.push(categoria);
  }
  // En MySQL/TiDB la collation por defecto ya ignora mayúsculas/minúsculas.
  if (q?.trim()) {
    where.push('producto LIKE ?');
    params.push(likeContiene(q.trim()));
  }

  const posicion = decodeCursor(cursor, esCursorProducto);
  if (posicion) {
    where.push(
      '(categoria > ? OR (categoria = ? AND producto > ?) OR (categoria = ? AND producto = ? AND id > ?))'
    );
    params.push(
      posicion.categoria,
      posicion.categoria,
      posicion.producto,
      posicion.categoria,
      posicion.producto,
      posicion.id
    );
  }

  const pageSize = clampLimit(limit, 50, 100);
  const rows = await db.query(
    `SELECT * FROM Producto
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY categoria ASC, producto ASC, id ASC
     LIMIT ?`,
    [...params, pageSize + 1]
  );
  return pageResult(rows.map(withEstado), pageSize, ({ categoria, producto, id }) => ({
    categoria,
    producto,
    id,
  }));
}

export async function categorias() {
  const rows = await db.query('SELECT DISTINCT categoria FROM Producto ORDER BY categoria ASC');
  return rows.map((r) => r.categoria);
}

export async function crear(data) {
  const ahora = new Date();
  const res = await db.query(
    `INSERT INTO Producto
       (categoria, producto, unidad, stockCompleto, stockIncompleto, stockMinimo, precio, solicitable, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.categoria.trim(),
      data.producto.trim(),
      (data.unidad || 'Unidad').trim(),
      Number(data.stockCompleto) || 0,
      Number(data.stockIncompleto) || 0,
      Number(data.stockMinimo) || 0,
      Number(data.precio) || 0,
      !!data.solicitable,
      ahora,
      ahora,
    ]
  );
  return withEstado(await buscarPorId(res.insertId));
}

export async function actualizar(id, data) {
  // Solo se actualizan los campos que vienen en la petición.
  const patch = {
    categoria: data.categoria?.trim(),
    producto: data.producto?.trim(),
    unidad: data.unidad?.trim(),
    stockCompleto: data.stockCompleto != null ? Number(data.stockCompleto) : undefined,
    stockIncompleto: data.stockIncompleto != null ? Number(data.stockIncompleto) : undefined,
    stockMinimo: data.stockMinimo != null ? Number(data.stockMinimo) : undefined,
    precio: data.precio != null ? Number(data.precio) : undefined,
    solicitable: data.solicitable != null ? !!data.solicitable : undefined,
  };
  const campos = Object.keys(patch).filter((c) => patch[c] !== undefined);
  const res = await db.query(
    `UPDATE Producto SET ${[...campos.map((c) => `\`${c}\` = ?`), 'updatedAt = ?'].join(', ')} WHERE id = ?`,
    [...campos.map((c) => patch[c]), new Date(), id]
  );
  if (res.affectedRows === 0) throw notFound('El registro no existe o ya fue eliminado.');
  return withEstado(await buscarPorId(id));
}

export async function eliminar(id) {
  const prod = await buscarPorId(id);
  if (!prod) throw notFound('El registro no existe o ya fue eliminado.');
  // Sus movimientos se borran en cascada; si está en alguna solicitud, la base
  // lo impide (ER_ROW_IS_REFERENCED) y el errorHandler da un mensaje claro.
  await db.query('DELETE FROM Producto WHERE id = ?', [id]);
  return prod;
}

// Lista liviana de TODOS los productos (sin paginar), para el buscador de la
// canasta de "Nueva compra": cualquier producto puede comprarse, no solo los
// marcados como solicitables.
export function listaSimple() {
  return db.query(
    `SELECT id, categoria, producto, unidad, stockCompleto
     FROM Producto ORDER BY categoria ASC, producto ASC`
  );
}

export async function solicitables() {
  const productos = await db.query(
    'SELECT * FROM Producto WHERE solicitable = TRUE ORDER BY categoria ASC, producto ASC'
  );
  return productos.map(withEstado);
}

// Lima no tiene horario de verano: siempre UTC-5. Las fechas se guardan en UTC.
const LIMA = 'DATE(DATE_SUB(fecha, INTERVAL 5 HOUR))';
const SEMANAS = 8;
const DIA_MS = 86400000;

export async function stats() {
  const [resumenRows, categoriasRows, alertasRows, diasRows, ultimoRows, usadosRows] = await Promise.all([
    db.query(`
      SELECT
        COUNT(*) AS totalProductos,
        SUM(
          (stockCompleto + stockIncompleto) > 0
          AND (stockCompleto + stockIncompleto) <= stockMinimo
        ) AS bajoMinimo,
        SUM((stockCompleto + stockIncompleto) <= 0) AS agotados
      FROM Producto
    `),
    db.query(`
      SELECT
        categoria,
        COUNT(*) AS n,
        SUM((stockCompleto + stockIncompleto) > 0 AND (stockCompleto + stockIncompleto) <= stockMinimo) AS bajo,
        SUM((stockCompleto + stockIncompleto) <= 0) AS agotado
      FROM Producto
      GROUP BY categoria
      ORDER BY categoria ASC
    `),
    db.query(`
      SELECT
        id,
        categoria,
        producto,
        unidad,
        stockMinimo,
        (stockCompleto + stockIncompleto) AS stockTotal,
        CASE
          WHEN (stockCompleto + stockIncompleto) <= 0 THEN 'AGOTADO'
          ELSE 'BAJO'
        END AS estado
      FROM Producto
      WHERE (stockCompleto + stockIncompleto) <= stockMinimo
      ORDER BY
        CASE WHEN (stockCompleto + stockIncompleto) <= 0 THEN 0 ELSE 1 END,
        (stockCompleto + stockIncompleto) ASC,
        producto ASC
      LIMIT 200
    `),
    // Entradas y salidas por día (hora de Lima) de las últimas 8 semanas; se agrupan por semana abajo.
    db.query(`
      SELECT ${LIMA} AS dia, tipo, SUM(cantidad) AS unidades
      FROM Movimiento
      WHERE fecha >= ?
      GROUP BY dia, tipo
    `, [new Date(Date.now() - (SEMANAS * 7 + 1) * 86400000)]),
    db.query('SELECT MAX(fecha) AS ultimo FROM Movimiento'),
    // Lo que más sale (últimos 30 días).
    db.query(`
      SELECT p.id, p.producto, p.categoria, p.unidad,
             SUM(m.cantidad) AS unidades, COUNT(*) AS salidas
      FROM Movimiento m
      JOIN Producto p ON p.id = m.productoId
      WHERE m.tipo = 'SALIDA' AND m.fecha >= ?
      GROUP BY p.id, p.producto, p.categoria, p.unidad
      ORDER BY unidades DESC, salidas DESC
      LIMIT 5
    `, [new Date(Date.now() - 30 * DIA_MS)]),
  ]);

  const r = resumenRows[0] || {};
  const resumen = {
    totalProductos: Number(r.totalProductos ?? 0),
    bajoMinimo: Number(r.bajoMinimo ?? 0),
    agotados: Number(r.agotados ?? 0),
  };
  const alertas = alertasRows.map((a) => ({
    id: Number(a.id),
    categoria: a.categoria,
    producto: a.producto,
    unidad: a.unidad,
    stockMinimo: Number(a.stockMinimo),
    stockTotal: Number(a.stockTotal),
    estado: a.estado,
  }));
  const porCategoria = Object.fromEntries(categoriasRows.map((row) => [row.categoria, Number(row.n)]));
  const categoriasDetalle = categoriasRows.map((row) => ({
    categoria: row.categoria,
    total: Number(row.n),
    bajo: Number(row.bajo ?? 0),
    agotado: Number(row.agotado ?? 0),
  }));

  // Semanas de lunes a domingo (hora de Lima), de la más antigua a la actual; siempre SEMANAS barras.
  const hoyLima = new Date(Date.now() - 5 * 3600000);
  hoyLima.setUTCHours(0, 0, 0, 0);
  const lunesActual = new Date(hoyLima.getTime() - ((hoyLima.getUTCDay() + 6) % 7) * DIA_MS);
  const movimientosSemanas = [];
  for (let i = SEMANAS - 1; i >= 0; i--) {
    const desde = new Date(lunesActual.getTime() - i * 7 * DIA_MS);
    movimientosSemanas.push({ desde: desde.toISOString().slice(0, 10), entradas: 0, salidas: 0 });
  }
  for (const f of diasRows) {
    const dia = f.dia instanceof Date ? f.dia : new Date(`${String(f.dia).slice(0, 10)}T00:00:00Z`);
    // Semanas hacia atrás desde la actual (un día de esta semana da 0).
    const atras = Math.max(0, Math.ceil((lunesActual.getTime() - dia.getTime()) / (7 * DIA_MS)));
    const semana = movimientosSemanas[SEMANAS - 1 - atras];
    if (!semana) continue;
    if (f.tipo === 'ENTRADA') semana.entradas += Number(f.unidades);
    else if (f.tipo === 'SALIDA') semana.salidas += Number(f.unidades);
  }

  const masUsados = usadosRows.map((u) => ({
    id: Number(u.id),
    producto: u.producto,
    categoria: u.categoria,
    unidad: u.unidad,
    unidades: Number(u.unidades),
    salidas: Number(u.salidas),
  }));

  return {
    ...resumen,
    porCategoria,
    categoriasDetalle,
    alertas,
    alertasLimitadas: resumen.bajoMinimo + resumen.agotados > alertas.length,
    movimientosSemanas,
    ultimoMovimiento: ultimoRows[0]?.ultimo ? new Date(ultimoRows[0].ultimo).toISOString() : null,
    masUsados,
    generado: new Date().toISOString(),
  };
}

// Texto para WhatsApp con todo lo que hay que reponer (agotados primero, luego stock bajo),
// agrupado por categoría. Devuelve { texto, cantidad }.
export async function textoReposicion() {
  const filas = await db.query(`
    SELECT categoria, producto, unidad, stockMinimo, (stockCompleto + stockIncompleto) AS total
    FROM Producto
    WHERE (stockCompleto + stockIncompleto) <= stockMinimo
    ORDER BY categoria ASC, producto ASC
  `);
  const agotados = filas.filter((p) => Number(p.total) <= 0);
  const bajos = filas.filter((p) => Number(p.total) > 0);

  const porCategoria = (lista, linea) => {
    const grupos = new Map();
    for (const p of lista) {
      if (!grupos.has(p.categoria)) grupos.set(p.categoria, []);
      grupos.get(p.categoria).push(linea(p));
    }
    return [...grupos].map(([cat, lineas]) => `*${cat}*\n${lineas.join('\n')}`).join('\n\n');
  };

  const fecha = new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima' });
  const partes = [`📦 *Productos por reponer* (${fecha})\nTotal: ${filas.length}`];
  if (agotados.length) {
    partes.push(
      `🔴 *AGOTADOS (${agotados.length})*\n\n` +
        porCategoria(agotados, (p) => `• ${p.producto}${p.stockMinimo > 0 ? ` (mín. ${p.stockMinimo})` : ''}`)
    );
  }
  if (bajos.length) {
    partes.push(
      `🟠 *STOCK BAJO (${bajos.length})*\n\n` +
        porCategoria(bajos, (p) => `• ${p.producto}: quedan ${p.total} (mín. ${p.stockMinimo})`)
    );
  }
  return { texto: partes.join('\n\n━━━━━━━━━━━━\n\n'), cantidad: filas.length };
}
