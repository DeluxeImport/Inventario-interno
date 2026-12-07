import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/lib/db.js';
import { listar, marcarCopiado, historialErp, filtrosListado } from '../src/services/traspaso.service.js';

afterEach(() => mock.restoreAll());

test('traspasos: combina cancelados históricos, marca ERP y permisos antes de paginar', async () => {
  const { where, params } = filtrosListado(
    { rol: 'tienda', tienda: 'Origen' },
    { estado: 'CANCELADO', copiadoErp: 'false' }
  );
  assert.deepEqual(where, [
    '(t.origenTienda = ? OR t.destinoTienda = ?)',
    't.estado IN (?)',
    't.copiadoErp = ?',
  ]);
  assert.deepEqual(params, ['Origen', 'Origen', ['CANCELADO', 'RECHAZADO'], false]);

  // El listado pide una fila de más (para saber si hay otra página) y el total usa los mismos filtros.
  const consultas = [];
  mock.method(db, 'query', async (sql, p) => { consultas.push({ sql, p }); return []; });
  mock.method(db, 'one', async (sql, p) => { consultas.push({ sql, p }); return { n: 0 }; });
  await listar({ rol: 'tienda', tienda: 'Origen' }, { estado: 'CANCELADO', copiadoErp: 'false', limit: 10 });
  const lista = consultas.find((c) => c.sql.includes('LIMIT'));
  const total = consultas.find((c) => c.sql.includes('COUNT(*)'));
  assert.equal(lista.p.at(-1), 11);
  assert.deepEqual(total.p, params);
});

test('traspasos: rechaza filtros ambiguos y marcas que no son booleanos', async () => {
  await assert.rejects(listar({ rol: 'admin' }, { copiadoErp: 'no' }));
  await assert.rejects(listar({ rol: 'admin' }, { estado: 'INVENTADO' }));
  await assert.rejects(marcarCopiado({ rol: 'admin' }, 1, 'false'));
});

test('traspasos: guarda la revisión y su autor sin alterar la recepción', async () => {
  mock.method(db, 'one', async () => ({ id: 1 }));
  const sentencias = [];
  mock.method(db, 'transaction', async (operar) =>
    operar({
      query: async (sql, p) => { sentencias.push({ sql, p }); return { affectedRows: 1 }; },
      one: async () => ({ id: 1, estado: 'ACEPTADO', copiadoErp: false, atendidoPorId: null }),
    })
  );
  const resultado = await marcarCopiado({ rol: 'admin', id: 7 }, 1, false, 'Falta documento');
  assert.equal(resultado.estado, 'ACEPTADO');

  const update = sentencias.find((s) => s.sql.startsWith('UPDATE Traspaso'));
  assert.match(update.sql, /SET copiadoErp = \?, updatedAt = \?/);
  assert.equal(update.p[0], false);
  assert.doesNotMatch(update.sql, /estado/);

  const registro = sentencias.find((s) => s.sql.startsWith('INSERT INTO Actividad'));
  const [usuarioId, accion, detalle] = registro.p;
  assert.equal(usuarioId, 7);
  assert.equal(accion, 'ERP traspaso 1');
  assert.match(detalle, /Falta documento/);
});

test('traspasos: una tienda no puede modificar ni leer revisiones internas del ERP', async () => {
  await assert.rejects(marcarCopiado({ rol: 'tienda' }, 1, true));
  await assert.rejects(historialErp({ rol: 'tienda' }, 1));
});
