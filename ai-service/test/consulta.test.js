import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cola, historial } from '../src/consulta.js';

test('arma el historial con hechos y pregunta', () => {
  const [s, u] = historial({ hechos: ['Inmuebles: 72'], pregunta: ' ¿Por qué? ' });
  assert.equal(s.role, 'system');
  assert.match(u.content, /- Inmuebles: 72\n\nPREGUNTA: ¿Por qué\?\n\nResponde .* \/no_think$/);
});

test('rechaza peticiones fuera de contrato', () => {
  for (const c of [null, {}, { hechos: [], pregunta: 'x' }, { hechos: [1], pregunta: 'x' }, { hechos: ['a'], pregunta: ' ' }, { hechos: ['a'], pregunta: 'x'.repeat(401) }]) {
    assert.throws(() => historial(c), TypeError);
  }
});

test('la cola serializa, sobrevive a un fallo y limita la espera', async () => {
  const c = cola(2);
  const orden = [];
  const a = c(async () => { await new Promise((r) => setTimeout(r, 20)); orden.push('a'); throw new Error('x'); });
  const b = c(async () => orden.push('b'));
  await assert.rejects(c(async () => {}), { codigo: 'OCUPADO' });
  await assert.rejects(a);
  await b;
  assert.deepEqual(orden, ['a', 'b']);
  await c(async () => {});
});
