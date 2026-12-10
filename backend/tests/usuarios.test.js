import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/lib/db.js';
import { actualizar } from '../src/services/usuario.service.js';
import { usuarioEditarSchema } from '../src/validators/schemas.js';

afterEach(() => mock.restoreAll());

const CUENTA = { id: 5, username: 'viejo', nombre: 'Ana', rol: 'usuario', tienda: null, area: null, activo: true };

function preparar(ocupado) {
  const sentencias = [];
  mock.method(db, 'one', async (sql) => (sql.includes('id <> ?') ? ocupado : CUENTA));
  mock.method(db, 'query', async (sql, p) => { sentencias.push({ sql, p }); return { affectedRows: 1 }; });
  return sentencias;
}

test('usuarios: cambia el nombre de usuario y recuerda el anterior', async () => {
  const sentencias = preparar(null);
  const r = await actualizar(5, { username: ' nuevo ' });
  assert.equal(r.usernameAnterior, 'viejo');
  assert.match(sentencias[0].sql, /SET `username` = \? WHERE id = \?/);
  assert.deepEqual(sentencias[0].p, ['nuevo', 5]);
});

test('usuarios: rechaza un nombre de usuario que ya tiene otra cuenta', async () => {
  const sentencias = preparar({ id: 9 });
  await assert.rejects(actualizar(5, { username: 'ocupado' }), /ya existe/);
  assert.equal(sentencias.length, 0);
});

test('usuarios: mismo nombre no cambia nada y uno vacío es inválido', async () => {
  const sentencias = preparar(null);
  const r = await actualizar(5, { username: 'viejo' });
  assert.equal(r.usernameAnterior, null);
  assert.equal(sentencias.length, 0);
  assert.equal(usuarioEditarSchema.safeParse({ username: '   ' }).success, false);
});
