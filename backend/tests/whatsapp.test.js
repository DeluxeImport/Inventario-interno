import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizarNumero, aJid } from '../src/lib/whatsappWeb.js';

test('whatsapp: los celulares peruanos de 9 dígitos reciben el 51', () => {
  assert.equal(normalizarNumero('946928421'), '51946928421');
  assert.equal(normalizarNumero(' 992 778 984 '), '51992778984');
  assert.equal(normalizarNumero('+51 992-778-984'), '51992778984');
  assert.equal(normalizarNumero('51946928421'), '51946928421');
  assert.equal(aJid('946928421'), '51946928421@s.whatsapp.net');
});

test('whatsapp: rechaza números incompletos', () => {
  assert.equal(normalizarNumero('12345'), null);
  assert.equal(normalizarNumero(''), null);
  assert.equal(normalizarNumero(undefined), null);
});
