# Migración de PostgreSQL a TiDB Cloud

El sistema ya no usa Prisma: se conecta directo a MySQL/TiDB con `mysql2`.
Las tablas están en `backend/db/schema.sql`.

## Antes del corte

1. En TiDB Cloud → tu cluster → **Networking**, agrega la **IP pública del VPS** a la
   lista de IPs permitidas (si no, el servidor no podrá conectarse).
2. Ten a mano la `DATABASE_URL` de TiDB:
   `mysql://USUARIO.root:CLAVE@gateway01.REGION.prod.aws.tidbcloud.com:4000/inventario_interno?sslaccept=strict`

## Corte en el VPS (terminal de aaPanel)

```bash
cd /www/wwwroot/Inventario-interno/backend

# 1. Anota la dirección de la base PostgreSQL vieja (se usa en el paso 4)
grep DATABASE_URL .env

# 2. Detén el sistema para que nadie escriba durante el cambio
pm2 stop inventario

# 3. Baja el código nuevo e instala dependencias
cd .. && git pull && cd backend
npm install

# 4. Saca los datos de PostgreSQL (pon la URL del paso 1 entre las comillas)
npm install pg --no-save
POSTGRES_URL="postgresql://..." node db/exportar-postgres.mjs

# 5. En backend/.env cambia DATABASE_URL por la de TiDB (editor de archivos de aaPanel)

# 6. Deja la base TiDB vacía, crea las tablas y carga los datos
node db/borrar-tablas.mjs --si-borrar-todo
npm run db:tablas
npm run db:importar        # debe terminar con "✅ Importación completa y verificada."

# 7. Arranca de nuevo
pm2 restart inventario
pm2 logs inventario --lines 30
```

Si algo falla antes del paso 7, se puede volver atrás: restaura `DATABASE_URL`
de PostgreSQL en `.env`, vuelve al código anterior con `git checkout 005cb24`,
`npm install` y `pm2 restart inventario`. PostgreSQL no se toca durante el corte.
