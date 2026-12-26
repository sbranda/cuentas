// node --test pruebas/
const test = require('node:test'), assert = require('node:assert');
const { sellar, unir, texto } = require('../sync.js');
const base = () => ({ ordenManual: true, conceptos: [{ id: 'a', nombre: 'Caja', monto: 10, cotizacion: 1 }, { id: 'b', nombre: 'FCI', monto: 20 }, { id: 'c', nombre: 'PF', monto: 30 }], revisiones: [], haberes: [] });
function disp(...pasos) { // cada paso: [hora, cambio, auto]
  let datos = base(), sellos;
  for (const [t, f, auto] of pasos) { const antes = structuredClone(datos); f(datos); sellos = sellar(antes, datos, sellos, t, auto); }
  return { datos, sellos };
}
function junta(A, B) {
  const r = unir(A, B);
  assert.equal(texto(r), texto(unir(B, A)), 'da lo mismo en los dos dispositivos');
  assert.equal(texto(r), texto(unir(r, A)), 'repetir no cambia nada');
  assert.equal(texto(r), texto(unir(B, r)));
  return r.datos;
}
const ids = l => l.map(x => x.id).join('');
test('cambios en registros y campos distintos se conservan', () => {
  const d = junta(disp([1, d => { d.conceptos[0].monto = 11; }]), disp([2, d => { d.conceptos[0].nombre = 'Sueldo'; d.conceptos[1].monto = 21; }]));
  assert.deepEqual(d.conceptos.map(c => [c.nombre, c.monto]), [['Sueldo', 11], ['FCI', 21], ['PF', 30]]);
});
test('mismo dato: queda el último', () => {
  assert.equal(junta(disp([5, d => { d.conceptos[0].monto = 11; }]), disp([3, d => { d.conceptos[0].monto = 99; }])).conceptos[0].monto, 11);
});
test('altas en los dos', () => {
  const d = junta(disp([1, d => d.haberes.unshift({ id: 'x', monto: 1 })]), disp([2, d => d.haberes.unshift({ id: 'y', monto: 2 })]));
  assert.equal(d.haberes.length, 2);
});
test('lo borrado no vuelve, ni por la cotización automática', () => {
  const borra = disp([2, d => d.conceptos.shift()]);
  assert.equal(ids(junta(borra, disp()).conceptos), 'bc');
  assert.equal(ids(junta(borra, disp([9, d => { d.conceptos[0].cotizacion = 5; }, true])).conceptos), 'bc');
});
test('borrado y después editado en el otro: se conserva', () => {
  const d = junta(disp([2, d => d.conceptos.shift()]), disp([3, d => { d.conceptos[0].monto = 77; }]));
  assert.equal(d.conceptos.find(c => c.id === 'a').monto, 77);
});
test('borrar y volver a crear con el mismo id', () => {
  const d = junta(disp([1, d => { d.x = d.conceptos.shift(); }], [2, d => { d.conceptos.unshift(d.x); delete d.x; }]), disp());
  assert.equal(ids(d.conceptos), 'abc');
});
test('orden a mano + alta en el otro', () => {
  const d = junta(disp([1, d => d.conceptos.reverse()]), disp([2, d => d.conceptos.push({ id: 'd', monto: 1 })]));
  assert.deepEqual(ids(d.conceptos.filter(c => c.id !== 'd')), 'cba');
  assert.equal(d.conceptos.length, 4);
});
test('una sola revisión por fecha: la última', () => {
  const r = (t, id, total) => disp([t, d => d.revisiones.push({ id, fecha: '2026-12-26', total })]);
  assert.deepEqual(junta(r(1, 'x', 5), r(2, 'y', 6)).revisiones, [{ id: 'y', fecha: '2026-12-26', total: 6 }]);
});
test('borrar un campo se propaga', () => {
  assert.ok(!('cotizacion' in junta(disp([1, d => { delete d.conceptos[0].cotizacion; }]), disp()).conceptos[0]));
});
test('primera vez: un dispositivo vacío recibe todo', () => {
  assert.equal(ids(junta({ datos: { conceptos: [], ordenManual: true }, sellos: undefined }, disp()).conceptos), 'abc');
});
test('azar: siempre converge entre tres', () => {
  let n = 7; const az = m => (n = (n * 48271) % 2147483647) % m;
  for (let i = 0; i < 400; i++) {
    const D = [0, 1, 2].map(q => disp(...Array.from({ length: 4 }, (_, j) => [1 + az(6), d => {
      const l = d.conceptos, k = az(5);
      if (k === 0) l.splice(az(l.length + 1), 0, { id: `n${q}${j}`, monto: az(9) });
      else if (k === 1) l.splice(az(l.length), 1);
      else if (k === 2) l.reverse();
      else if (l.length) l[az(l.length)].monto = az(99);
    }])));
    const r = junta(D[0], D[1]);
    const orden = d => structuredClone(d).conceptos.sort((a, b) => (a.id < b.id ? -1 : 1));
    assert.equal(texto(orden(unir(unir(D[0], D[1]), D[2]).datos)), texto(orden(unir(D[0], unir(D[1], D[2])).datos)));
  }
});
