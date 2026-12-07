import { Router } from 'express';
import { asyncHandler } from '../lib/asyncHandler.js';
import { auth, adminOnly, soloAlmacen } from '../middleware/auth.js';
import * as productos from '../services/producto.service.js';
import * as usuarios from '../services/usuario.service.js';
import * as actividad from '../services/actividad.service.js';
import { enviarWhatsapp } from '../lib/whatsapp.js';
import * as avisos from '../lib/avisos.js';
import { config } from '../config/env.js';
import { getIp } from '../utils/index.js';

const router = Router();

// Categorías y estadísticas: no accesibles para tiendas.
router.get(
  '/categorias',
  auth,
  soloAlmacen,
  asyncHandler(async (_req, res) => res.json(await productos.categorias()))
);

router.get(
  '/stats',
  auth,
  soloAlmacen,
  asyncHandler(async (_req, res) => res.json(await productos.stats()))
);

// Destinos para una salida de stock (tiendas registradas + áreas).
router.get(
  '/destinos',
  auth,
  soloAlmacen,
  asyncHandler(async (_req, res) => res.json(await usuarios.destinos()))
);

// Productos solicitables: accesibles también para tiendas (para crear tickets).
router.get(
  '/solicitables',
  auth,
  asyncHandler(async (_req, res) => res.json(await productos.solicitables()))
);

// Lista simple de todos los productos, para el buscador de "Nueva compra".
router.get(
  '/productos-lista',
  auth,
  soloAlmacen,
  asyncHandler(async (_req, res) => res.json(await productos.listaSimple()))
);

// Envía por WhatsApp la lista de todo lo que hay que reponer (agotados y stock bajo).
router.post(
  '/avisos/reposicion',
  auth,
  soloAlmacen,
  asyncHandler(async (req, res) => {
    const { texto, cantidad } = await productos.textoReposicion();
    if (cantidad === 0) return res.json({ ok: true, enviados: 0, mensaje: 'No hay productos por reponer.' });
    const fallidos = await enviarWhatsapp(texto);
    await actividad.registrar(req.user.id, 'Envió aviso de reposición', `${cantidad} productos`, getIp(req));
    res.json({ ok: fallidos.length === 0, productos: cantidad, noLlegoA: fallidos });
  })
);

// Prueba: manda un ejemplo de CADA aviso que envía el sistema (con datos de ejemplo)
// y al final la lista real de reposición. Solo administradores.
router.post(
  '/avisos/prueba',
  auth,
  adminOnly,
  asyncHandler(async (req, res) => {
    const ejemplos = [
      ['Tickets — nueva solicitud', avisos.nuevaSolicitud('TK-0000', 'Tienda de ejemplo', 3)],
      ['Tickets — no se pudo entregar', avisos.entregaSinStock('TK-0000', 'Stock insuficiente de "Producto de ejemplo".')],
      ['Movimientos / Compras — stock bajo', avisos.stockAlerta({ producto: 'Producto de ejemplo', estado: 'BAJO', stockTotal: 2, stockMinimo: 5 })],
      ['Movimientos / Compras — agotado', avisos.stockAlerta({ producto: 'Producto de ejemplo', estado: 'AGOTADO', stockTotal: 0, stockMinimo: 5 })],
      ['Traspasos — nuevo', avisos.nuevoTraspaso({ codigo: 'TR-0000', origenTienda: 'Tienda A', destinoTienda: 'Tienda B', cantidad: 4, unidad: 'und', producto: 'Producto de ejemplo', codigoProducto: 'P-000' })],
      ['Traspasos — recibido', avisos.traspasoEstado({ codigo: 'TR-0000', estado: 'ACEPTADO', origenTienda: 'Tienda A', destinoTienda: 'Tienda B' })],
      ['Traspasos — rechazado', avisos.traspasoEstado({ codigo: 'TR-0000', estado: 'RECHAZADO', origenTienda: 'Tienda A', destinoTienda: 'Tienda B', motivoRechazo: 'No llegó completo' })],
      ['Traspasos — cancelado', avisos.traspasoEstado({ codigo: 'TR-0000', estado: 'CANCELADO', origenTienda: 'Tienda A', destinoTienda: 'Tienda B' })],
    ];
    const noLlegoA = new Set();
    const anotar = (fallidos) => fallidos.forEach((n) => noLlegoA.add(n));
    anotar(await enviarWhatsapp(`🧪 *PRUEBA DE AVISOS* — a continuación, un ejemplo de cada aviso del sistema (${ejemplos.length + 1} en total).`));
    for (const [i, [titulo, texto]] of ejemplos.entries()) {
      anotar(await enviarWhatsapp(`🧪 ${i + 1}. _${titulo}_\n${texto}`));
    }
    const { texto, cantidad } = await productos.textoReposicion();
    anotar(await enviarWhatsapp(cantidad ? texto : '📦 Productos por reponer: no hay ninguno ahora.'));
    await actividad.registrar(req.user.id, 'Envió prueba de avisos', `${ejemplos.length + 1} avisos`, getIp(req));
    res.json({ ok: noLlegoA.size === 0, avisos: ejemplos.length + 2, destinos: config.whatsapp.destinos, noLlegoA: [...noLlegoA] });
  })
);

export default router;
