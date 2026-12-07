// Carga los productos iniciales (db/seed_data.json) si la tabla está vacía.
import { readFileSync } from 'node:fs';
import { db, ejecutar } from './conexion.mjs';

const data = JSON.parse(readFileSync(new URL('./seed_data.json', import.meta.url), 'utf-8'));

await ejecutar(async () => {
  const { n } = await db.one('SELECT COUNT(*) AS n FROM Producto');
  if (Number(n) > 0) {
    console.log(`Ya existen ${n} productos. Seed omitido (la base ya tiene datos).`);
    return;
  }
  const ahora = new Date();
  await db.query(
    `INSERT INTO Producto
       (categoria, producto, unidad, stockCompleto, stockIncompleto, stockMinimo, precio, solicitable, createdAt, updatedAt)
     VALUES ?`,
    [
      data.map((p) => [
        p.categoria,
        p.producto,
        p.unidad ?? 'Unidad',
        p.stockCompleto ?? 0,
        p.stockIncompleto ?? 0,
        p.stockMinimo ?? 0,
        p.precio ?? 0,
        !!p.solicitable,
        ahora,
        ahora,
      ]),
    ]
  );
  console.log(`Sembrados ${data.length} productos desde el Excel original.`);
});
