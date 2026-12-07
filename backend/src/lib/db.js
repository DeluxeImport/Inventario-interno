import mysql from 'mysql2/promise';

// Conexión directa a MySQL / TiDB con mysql2 (sin ORM).
//
// DATABASE_URL tiene la forma:
//   mysql://usuario:clave@host:puerto/base?sslaccept=strict
// Con `sslaccept=strict` (o `ssl=true`) la conexión va cifrada y se verifica el
// certificado del servidor; TiDB Cloud lo exige en su endpoint público.

export function opcionesDesdeUrl(databaseUrl) {
  const u = new URL(databaseUrl);
  if (!['mysql:', 'mariadb:'].includes(u.protocol))
    throw new Error('DATABASE_URL debe empezar con mysql://');
  const ssl = u.searchParams.get('sslaccept') || u.searchParams.get('ssl');
  return {
    host: u.hostname,
    port: Number(u.port) || 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.replace(/^\//, '')),
    ssl: ssl && ssl !== 'false' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
  };
}

// Tipos que se ajustan al leer:
//  - TINYINT(1) → true/false (las columnas "activo", "solicitable", etc.).
//  - Las fechas se guardan y se leen en UTC (timezone 'Z'), igual que antes.
//  - DECIMAL (p. ej. el resultado de SUM) → número.
function typeCast(field, next) {
  if (field.type === 'TINY' && field.length === 1) {
    const v = field.string();
    return v === null ? null : v === '1';
  }
  return next();
}

let pool = null;

function getPool() {
  if (!pool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL no está definido.');
    pool = mysql.createPool({
      ...opcionesDesdeUrl(url),
      connectionLimit: 10,
      waitForConnections: true,
      enableKeepAlive: true,
      timezone: 'Z',
      decimalNumbers: true,
      charset: 'utf8mb4',
      typeCast,
    });
  }
  return pool;
}

// Envuelve una conexión (o el pool) con dos ayudas:
//   query(sql, params) → filas (SELECT) o resultado { insertId, affectedRows } (INSERT/UPDATE/DELETE)
//   one(sql, params)   → primera fila o null
function envolver(conn) {
  const query = async (sql, params = []) => (await conn.query(sql, params))[0];
  return {
    query,
    one: async (sql, params) => (await query(sql, params))[0] ?? null,
  };
}

// Objeto que usan los servicios. Se puede reemplazar en los tests.
export const db = {
  query: (sql, params) => envolver(getPool()).query(sql, params),
  one: (sql, params) => envolver(getPool()).one(sql, params),

  // Ejecuta `fn(tx)` dentro de una transacción: si lanza, se deshace todo.
  async transaction(fn) {
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();
      const resultado = await fn(envolver(conn));
      await conn.commit();
      return resultado;
    } catch (e) {
      await conn.rollback().catch(() => {});
      throw e;
    } finally {
      conn.release();
    }
  },

  async close() {
    if (pool) await pool.end();
    pool = null;
  },
};

// Escapa % y _ para usar un texto dentro de LIKE '%...%'.
export const likeContiene = (texto) => `%${String(texto).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
