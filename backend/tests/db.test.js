import { test } from 'node:test';
import assert from 'node:assert/strict';
import { opcionesDesdeUrl, likeContiene } from '../src/lib/db.js';

test('db: lee la URL de TiDB (usuario con punto, clave con símbolos, SSL estricto)', () => {
  const o = opcionesDesdeUrl(
    'mysql://abc.root:p%40ss%3Aw@gateway01.ap-northeast-1.prod.aws.tidbcloud.com:4000/inventario_interno?sslaccept=strict'
  );
  assert.equal(o.host, 'gateway01.ap-northeast-1.prod.aws.tidbcloud.com');
  assert.equal(o.port, 4000);
  assert.equal(o.user, 'abc.root');
  assert.equal(o.password, 'p@ss:w');
  assert.equal(o.database, 'inventario_interno');
  assert.equal(o.ssl.rejectUnauthorized, true);
});

test('db: sin parámetro SSL no fuerza cifrado (MySQL local) y rechaza otras bases', () => {
  assert.equal(opcionesDesdeUrl('mysql://u:p@localhost/inv').ssl, undefined);
  assert.equal(opcionesDesdeUrl('mysql://u:p@localhost/inv').port, 3306);
  assert.throws(() => opcionesDesdeUrl('postgresql://u:p@localhost/inv'));
});

test('db: la búsqueda trata % y _ como texto normal', () => {
  assert.equal(likeContiene('50% off_x'), String.raw`%50\% off\_x%`);
});
