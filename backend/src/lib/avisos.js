import { STOCK_ESTADOS } from '../constants/index.js';

// Textos de los avisos de WhatsApp, en un solo lugar: los usan las rutas reales
// y el envío de prueba (POST /api/avisos/prueba), así la prueba muestra lo mismo que llega de verdad.

const ESTADO_STOCK = { [STOCK_ESTADOS.BAJO]: 'stock bajo', [STOCK_ESTADOS.AGOTADO]: 'agotado' };
const ESTADO_TRASPASO = { ACEPTADO: 'Recibido', RECHAZADO: 'Rechazado', CANCELADO: 'Cancelado' };

// Movimientos (salidas) y Compras: un producto quedó en stock bajo o agotado.
export const stockAlerta = (p) =>
  `⚠️ ${p.producto} quedó en ${ESTADO_STOCK[p.estado] || p.estado} ` +
  `(total: ${p.stockTotal}, mínimo: ${p.stockMinimo}).`;

// Tickets: una tienda o área hizo una solicitud.
export const nuevaSolicitud = (codigo, origen, cantidadProductos) =>
  `📩 Nueva solicitud ${codigo} de ${origen} (${cantidadProductos} producto/s).`;

// Tickets: no se pudo entregar por falta de stock.
export const entregaSinStock = (codigo, motivo) =>
  `⚠️ No se pudo entregar ${codigo}: ${motivo} Reponer stock.`;

// Traspasos: una tienda envía a otra.
export const nuevoTraspaso = (t) =>
  `🔄 Nuevo traspaso ${t.codigo}: ${t.origenTienda} → ${t.destinoTienda} — ` +
  `${t.cantidad} ${t.unidad || ''} de "${t.producto}" (cód. ${t.codigoProducto}).`;

// Traspasos: recibido, rechazado o cancelado.
export const estadoTraspasoLabel = (estado) => ESTADO_TRASPASO[estado] || estado;
export const traspasoEstado = (t) =>
  `Traspaso ${t.codigo}: ${estadoTraspasoLabel(t.estado)}. ${t.origenTienda} → ${t.destinoTienda}.` +
  (t.motivoRechazo ? ` Motivo: ${t.motivoRechazo}` : '');
