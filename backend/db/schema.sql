-- Tablas del Inventario (MySQL 8 / TiDB).
-- Se crean con:  npm run db:tablas   (no borra nada: usa IF NOT EXISTS).
-- Las fechas se guardan en UTC.
-- AUTO_ID_CACHE=1 (solo TiDB; MySQL lo ignora): los IDs nuevos siguen uno tras otro
-- (TK-0148, TK-0149...) en vez de saltar por bloques de 30000.

CREATE TABLE IF NOT EXISTS `Usuario` (
  `id` int NOT NULL AUTO_INCREMENT,
  `username` varchar(191) NOT NULL,
  `nombre` varchar(191) NOT NULL,
  `passwordHash` varchar(191) NOT NULL,
  `rol` varchar(191) NOT NULL DEFAULT 'usuario',      -- admin | usuario | tienda | lider
  `tienda` varchar(191) DEFAULT NULL,                 -- para rol "tienda"
  `area` varchar(191) DEFAULT NULL,                   -- para rol "lider"
  `activo` tinyint(1) NOT NULL DEFAULT 1,
  `ultimoLogin` datetime(3) DEFAULT NULL,
  `ultimaIp` varchar(191) DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `Usuario_username_key` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

CREATE TABLE IF NOT EXISTS `Producto` (
  `id` int NOT NULL AUTO_INCREMENT,
  `categoria` varchar(191) NOT NULL,
  `producto` varchar(191) NOT NULL,
  `unidad` varchar(191) NOT NULL DEFAULT 'Unidad',
  `stockCompleto` int NOT NULL DEFAULT 0,
  `stockIncompleto` int NOT NULL DEFAULT 0,
  `stockMinimo` int NOT NULL DEFAULT 0,
  `unidadesPorPaquete` int NOT NULL DEFAULT 1,
  `precio` double NOT NULL DEFAULT 0,
  `solicitable` tinyint(1) NOT NULL DEFAULT 0,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `Producto_categoria_producto_id_idx` (`categoria`,`producto`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

-- Compra a un proveedor. Su total NO se guarda: se calcula de sus movimientos.
CREATE TABLE IF NOT EXISTS `Compra` (
  `id` int NOT NULL AUTO_INCREMENT,
  `proveedor` varchar(191) NOT NULL,
  `comprobante` text DEFAULT NULL,
  `observacion` text DEFAULT NULL,
  `registradoPor` varchar(191) NOT NULL,
  `fecha` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `Compra_fecha_id_idx` (`fecha`,`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

CREATE TABLE IF NOT EXISTS `Movimiento` (
  `id` int NOT NULL AUTO_INCREMENT,
  `productoId` int NOT NULL,
  `tipo` varchar(191) NOT NULL,                       -- ENTRADA | SALIDA
  `cantidad` int NOT NULL,
  `destino` text DEFAULT NULL,
  `responsable` text DEFAULT NULL,
  `observacion` text DEFAULT NULL,
  `fecha` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `compraId` int DEFAULT NULL,
  `precioUnitario` double DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `Movimiento_productoId_fecha_id_idx` (`productoId`,`fecha`,`id`),
  KEY `Movimiento_fecha_id_idx` (`fecha`,`id`),
  KEY `Movimiento_tipo_fecha_id_idx` (`tipo`,`fecha`,`id`),
  KEY `Movimiento_compraId_idx` (`compraId`),
  CONSTRAINT `Movimiento_productoId_fkey` FOREIGN KEY (`productoId`) REFERENCES `Producto` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `Movimiento_compraId_fkey` FOREIGN KEY (`compraId`) REFERENCES `Compra` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

-- Suscripción push del navegador (una por dispositivo; el endpoint es único).
CREATE TABLE IF NOT EXISTS `PushSuscripcion` (
  `id` int NOT NULL AUTO_INCREMENT,
  `usuarioId` int NOT NULL,
  `endpoint` varchar(512) NOT NULL,
  `p256dh` text NOT NULL,
  `auth` text NOT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `PushSuscripcion_endpoint_key` (`endpoint`),
  KEY `PushSuscripcion_usuarioId_idx` (`usuarioId`),
  CONSTRAINT `PushSuscripcion_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `Usuario` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

-- Bitácora de acciones.
CREATE TABLE IF NOT EXISTS `Actividad` (
  `id` int NOT NULL AUTO_INCREMENT,
  `usuarioId` int NOT NULL,
  `accion` varchar(191) NOT NULL,
  `detalle` text DEFAULT NULL,
  `ip` varchar(191) DEFAULT NULL,
  `fecha` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `Actividad_usuarioId_id_idx` (`usuarioId`,`id`),
  KEY `Actividad_fecha_id_idx` (`fecha`,`id`),
  KEY `Actividad_accion_id_idx` (`accion`,`id`),
  CONSTRAINT `Actividad_usuarioId_fkey` FOREIGN KEY (`usuarioId`) REFERENCES `Usuario` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

-- Solicitud de productos de una tienda o área.
CREATE TABLE IF NOT EXISTS `Ticket` (
  `id` int NOT NULL AUTO_INCREMENT,
  `area` text DEFAULT NULL,
  `nota` text DEFAULT NULL,
  `estado` varchar(191) NOT NULL DEFAULT 'PENDIENTE', -- PENDIENTE | APROBADO | ENTREGADO | RECHAZADO
  `solicitanteId` int NOT NULL,
  `atendidoPorId` int DEFAULT NULL,
  `motivoRechazo` text DEFAULT NULL,
  `observacionAdmin` text DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `Ticket_solicitanteId_createdAt_id_idx` (`solicitanteId`,`createdAt`,`id`),
  KEY `Ticket_solicitanteId_estado_createdAt_id_idx` (`solicitanteId`,`estado`,`createdAt`,`id`),
  KEY `Ticket_estado_createdAt_id_idx` (`estado`,`createdAt`,`id`),
  KEY `Ticket_createdAt_id_idx` (`createdAt`,`id`),
  KEY `Ticket_atendidoPorId_fkey` (`atendidoPorId`),
  CONSTRAINT `Ticket_solicitanteId_fkey` FOREIGN KEY (`solicitanteId`) REFERENCES `Usuario` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `Ticket_atendidoPorId_fkey` FOREIGN KEY (`atendidoPorId`) REFERENCES `Usuario` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

CREATE TABLE IF NOT EXISTS `TicketItem` (
  `id` int NOT NULL AUTO_INCREMENT,
  `ticketId` int NOT NULL,
  `productoId` int NOT NULL,
  `cantidad` int NOT NULL,
  `cantidadAprobada` int DEFAULT NULL,                -- null = se usa la solicitada; 0 = ítem rechazado
  `enPaquetes` tinyint(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `TicketItem_ticketId_idx` (`ticketId`),
  KEY `TicketItem_productoId_idx` (`productoId`),
  CONSTRAINT `TicketItem_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `Ticket` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `TicketItem_productoId_fkey` FOREIGN KEY (`productoId`) REFERENCES `Producto` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci /*T![auto_id_cache] AUTO_ID_CACHE=1 */;

-- Traspaso entre dos tiendas (descripción libre, no ligado al catálogo).
CREATE TABLE IF NOT EXISTS `Traspaso` (
  `id` int NOT NULL AUTO_INCREMENT,
  `origenTienda` varchar(191) NOT NULL,
  `destinoTienda` varchar(191) NOT NULL,
  `producto` text NOT NULL,
  `codigoProducto` varchar(191) NOT NULL,
  `cantidad` int NOT NULL,
  `unidad` varchar(191) DEFAULT NULL,
  `nota` text DEFAULT NULL,
  `fotoUrl` text DEFAULT NULL,
  `estado` varchar(191) NOT NULL DEFAULT 'PENDIENTE', -- PENDIENTE | ACEPTADO | RECHAZADO | CANCELADO
  `motivoRechazo` text DEFAULT NULL,
  `copiadoErp` tinyint(1) NOT NULL DEFAULT 0,
  `solicitanteId` int NOT NULL,
  `atendidoPorId` int DEFAULT NULL,
  `createdAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `Traspaso_origenTienda_createdAt_id_idx` (`origenTienda`,`createdAt`,`id`),
  KEY `Traspaso_destinoTienda_createdAt_id_idx` (`destinoTienda`,`createdAt`,`id`),
  KEY `Traspaso_estado_createdAt_id_idx` (`estado`,`createdAt`,`id`),
  KEY `Traspaso_createdAt_id_idx` (`createdAt`,`id`),
  KEY `Traspaso_solicitanteId_fkey` (`solicitanteId`),
  KEY `Traspaso_atendidoPorId_fkey` (`atendidoPorId`),
  CONSTRAINT `Traspaso_solicitanteId_fkey` FOREIGN KEY (`solicitanteId`) REFERENCES `Usuario` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `Traspaso_atendidoPorId_fkey` FOREIGN KEY (`atendidoPorId`) REFERENCES `Usuario` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci /*T![auto_id_cache] AUTO_ID_CACHE=1 */;
