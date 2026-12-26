'use strict';
// Unir los datos de dos dispositivos. No sabe dónde se guardan ni cómo viajan: solo compara y junta.
//
// Cada dispositivo lleva, aparte de los datos, los "sellos": cuándo se cambió cada cosa.
//   campos: { 'conceptos/ID/monto': hora }   último cambio de cada campo
//   tocado: { 'conceptos/ID': hora }         última vez que la persona cargó o editó el registro
//   borrado: { 'conceptos/ID': hora }        cuándo se borró
//   orden: { conceptos: hora }               cuándo se reordenó la lista
// Al unir gana el sello más nuevo, campo por campo. El resultado es el mismo en los dos dispositivos.
const Sync = (() => {
  // Listas en las que la app admite un solo registro por fecha o por mes
  const UNICO = { revisiones: 'fecha', criptoSaldos: 'fecha', interesesRevisiones: 'fecha', bancosMeses: 'mes', opcionesMeses: 'mes' };
  const vacios = () => ({ campos: {}, tocado: {}, borrado: {}, orden: {} });
  const esLista = v => Array.isArray(v);
  const claves = (...os) => [...new Set(os.flatMap(o => Object.keys(o || {})))].sort();
  // Texto estable: no depende del orden en que se cargaron los campos
  const texto = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !esLista(x) ? Object.fromEntries(Object.keys(x).sort().map(c => [c, x[c]])) : x)) ?? '';
  const porId = lista => new Map((lista || []).map(x => [x.id, x]));
  const max = (a, b) => Object.fromEntries(claves(a, b).map(k => [k, Math.max(a?.[k] || 0, b?.[k] || 0)]));

  // Anota qué cambió entre dos estados. auto: lo cambió la app (cotizaciones), no la persona.
  function sellar(antes, ahora, sellos, hora, auto = false) {
    const s = { ...vacios(), ...structuredClone(sellos || {}) };
    // Siempre después de todo lo ya visto, aunque el reloj de este dispositivo atrase
    for (const g of Object.values(s)) for (const t of Object.values(g)) if (t >= hora) hora = t + 1;
    for (const k of claves(antes, ahora)) {
      if (!esLista(antes[k]) && !esLista(ahora[k])) {
        if (texto(antes[k]) !== texto(ahora[k])) s.campos[k] = hora;
        continue;
      }
      const a = porId(antes[k]), b = porId(ahora[k]);
      for (const id of a.keys()) if (!b.has(id)) s.borrado[`${k}/${id}`] = hora;
      for (const [id, x] of b) {
        const viejo = a.get(id), ruta = `${k}/${id}`;
        const distintos = claves(viejo, x).filter(c => c !== 'id' && texto(viejo?.[c]) !== texto(x[c]));
        for (const c of distintos) s.campos[`${ruta}/${c}`] = hora;
        if (!viejo || (distintos.length && !auto)) s.tocado[ruta] = hora;
      }
      const comunes = [...a.keys()].filter(id => b.has(id)), orden = [...b.keys()].filter(id => a.has(id));
      if (texto(comunes) !== texto(orden)) s.orden[k] = hora;
    }
    return s;
  }

  // A o B: el del sello más nuevo; si empatan, siempre el mismo en los dos dispositivos
  const gana = (ta, tb, a, b) => ((ta || 0) !== (tb || 0) ? (ta || 0) > (tb || 0) : texto(a) >= texto(b));

  function unirCampos(a, b, sa, sb, prefijo, saltar = () => false) {
    const r = {};
    for (const c of claves(a, b)) {
      if (saltar(c)) continue;
      const v = gana(sa.campos[prefijo + c], sb.campos[prefijo + c], a[c], b[c]) ? a[c] : b[c];
      if (v !== undefined) r[c] = v;
    }
    return r;
  }

  function unirLista(k, la, lb, sa, sb, s) {
    const a = porId(la), b = porId(lb), res = new Map();
    for (const id of new Set([...a.keys(), ...b.keys()])) {
      const ruta = `${k}/${id}`;
      if (s.borrado[ruta] && s.borrado[ruta] >= (s.tocado[ruta] || 0)) continue;
      const x = a.get(id), y = b.get(id);
      res.set(id, x && y ? { id, ...unirCampos(x, y, sa, sb, ruta + '/', c => c === 'id') } : x || y);
    }
    // Orden: el del dispositivo que ordenó último; lo que solo está en el otro va detrás de su vecino
    const ia = [...a.keys()], ib = [...b.keys()];
    const [base, otra] = gana(sa.orden[k], sb.orden[k], ia, ib) ? [ia, ib] : [ib, ia];
    const ids = [...base];
    otra.forEach((id, i) => { if (!ids.includes(id)) ids.splice(i ? ids.indexOf(otra[i - 1]) + 1 : 0, 0, id); });
    let lista = ids.filter(id => res.has(id)).map(id => res.get(id));
    const u = UNICO[k];
    if (u) {
      const mejor = new Map();
      for (const x of lista) {
        const m = x[u] && mejor.get(x[u]);
        if (x[u] && (!m || !gana(s.tocado[`${k}/${m.id}`], s.tocado[`${k}/${x.id}`], m, x))) mejor.set(x[u], x);
      }
      lista = lista.filter(x => !x[u] || mejor.get(x[u]) === x);
    }
    return lista;
  }

  // A y B: { datos, sellos }
  function unir(A, B) {
    const sa = { ...vacios(), ...A.sellos }, sb = { ...vacios(), ...B.sellos };
    const s = Object.fromEntries(Object.keys(vacios()).map(k => [k, max(sa[k], sb[k])]));
    const listas = claves(A.datos, B.datos).filter(k => esLista(A.datos[k]) || esLista(B.datos[k]));
    const datos = unirCampos(A.datos, B.datos, sa, sb, '', c => listas.includes(c));
    for (const k of listas) datos[k] = unirLista(k, A.datos[k], B.datos[k], sa, sb, s);
    return structuredClone({ datos, sellos: s });
  }

  return { sellar, unir, texto };
})();
if (typeof module !== 'undefined') module.exports = Sync;
