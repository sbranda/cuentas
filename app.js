'use strict';

// ---------- Accesibilidad: tamaño de letra y alto contraste ----------
// Va primero para que la app ya se dibuje así. Es de este dispositivo: no viaja en la copia de seguridad.
const ACCESO_KEY = 'cuentas.acceso';
const LETRAS = [100, 115, 130, 150];
function normalizarAcceso(x) {
  return { letra: LETRAS.includes(Number(x?.letra)) ? Number(x.letra) : 100, contraste: x?.contraste === true };
}
let acceso = normalizarAcceso();
try { acceso = normalizarAcceso(JSON.parse(localStorage.getItem(ACCESO_KEY))); } catch (e) { /* sin guardar: lo normal */ }
// Con pocas letras de ancho (letra grande, zoom o ventana chica) la página se acomoda distinto
function medirAncho() {
  const raiz = document.documentElement;
  raiz.classList.toggle('angosto', innerWidth < 20 * parseFloat(getComputedStyle(raiz).fontSize));
}
function aplicarAcceso(a) {
  document.documentElement.dataset.letra = a.letra;
  document.documentElement.classList.toggle('contraste', a.contraste);
  medirAncho();
}
aplicarAcceso(acceso);
window.addEventListener('resize', medirAncho);

// ---------- Modelo ----------
const STORAGE_KEY = 'cuentas.v1';

const TIPOS = {
  efectivo:   { label: 'Efectivo',               icon: '💵', banco: false, pf: false, cotiz: true },
  cuenta:     { label: 'Cuenta / billetera',     icon: '🏦', banco: true,  pf: false, cotiz: true },
  plazo_fijo: { label: 'Plazo fijo',             icon: '📅', banco: true,  pf: true,  cotiz: true },
  moneda_ext: { label: 'Moneda extranjera',      icon: '💱', banco: true,  pf: false, cotiz: true, monedas: ['CLP', 'UYU', 'BRL', 'USD'] },
  fci:        { label: 'FCI',                    icon: '📊', banco: true,  pf: false, cotiz: true },
  opciones:   { label: 'Opciones',                icon: '🎯', banco: true,  pf: false, cotiz: true },
  inv_online: { label: 'Inversiones Online en pesos', icon: '💻', banco: true, pf: false, monedas: ['ARS'] },
  inv_online_usd: { label: 'Inversiones Online en USD', icon: '🌐', banco: true, pf: false, cotiz: true, monedas: ['USD'] },
  cripto_btc: { label: 'Cripto - BTC',           icon: '₿',  banco: true,  pf: false, cotiz: true, monedas: ['USD'], capital: true },
  cripto_eth: { label: 'Cripto - ETH',           icon: '💎', banco: true,  pf: false, cotiz: true, monedas: ['USD'], capital: true },
  inversion:  { label: 'Otra inversión', icon: '📈', banco: true,  pf: false, cotiz: true },
  deuda_cobrar: { label: 'Deudas a cobrar',      icon: '🤝', banco: false, pf: false, cotiz: true, sinRef: true },
  // Ya no se ofrece para conceptos nuevos; se mantiene para que los cargados antes sigan funcionando
  a_cuenta:   { label: 'A cuenta',               icon: '🧾', banco: false, pf: false, cotiz: true, oculto: true },
  otro:       { label: 'Otro',                   icon: '🗂️', banco: true,  pf: false, cotiz: true },
};

// Monedas disponibles: las de "Moneda extranjera" son solo peso chileno, peso uruguayo y real
const MONEDAS = { ARS: 'ARS $', USD: 'USD – Dólar', EUR: 'EUR', CLP: 'CLP – Peso chileno', UYU: 'UYU – Peso uruguayo', BRL: 'BRL – Real' };
// Decimales por moneda (todas con 2 por ahora)
const DECIMALES = {};
function decDe(moneda) { return DECIMALES[moneda] || 2; }
const MONEDAS_DEFAULT = ['ARS', 'USD', 'EUR'];
function setMonedas(tipo, valor) {
  const lista = (TIPOS[tipo] && TIPOS[tipo].monedas) || MONEDAS_DEFAULT;
  const sel = F('moneda');
  sel.innerHTML = lista.map(m => `<option value="${m}">${esc(MONEDAS[m])}</option>`).join('');
  sel.value = lista.includes(valor) ? valor : lista[0];
}

const BANCOS = ['Banco Nación', 'Banco Provincia', 'Banco Ciudad', 'Galicia', 'Santander', 'BBVA', 'Macro',
  'ICBC', 'HSBC', 'Credicoop', 'Supervielle', 'Patagonia', 'Brubank', 'Mercado Pago', 'Ualá', 'Naranja X'];

const AVISO_DIAS = 7; // resaltar vencimientos dentro de esta cantidad de días

// Cotizaciones de internet: van antes de load() porque se usan al leer los datos guardados
const CASAS = { oficial: 'oficial', blue: 'blue', bolsa: 'MEP', contadoconliqui: 'CCL', cripto: 'cripto' };
const COTIZ_MONEDA = { USD: 'usd', EUR: 'eur' };        // moneda del concepto → cotización en pesos
const COTIZ_CRIPTO = { cripto_btc: 'btc', cripto_eth: 'eth' }; // tipo de concepto → precio en dólares
const COTIZ_FILAS = ['usd', 'eur', 'btc', 'eth'];
function normalizarCotiz(x) {
  const manual = {};
  for (const k of COTIZ_FILAS) {
    const m = x?.manual?.[k];
    if (Number(m?.valor) > 0) manual[k] = { valor: Number(m.valor), fecha: /^\d{4}-\d\d-\d\d$/.test(m.fecha) ? m.fecha : '' };
  }
  return { casa: Object.hasOwn(CASAS, x?.casa) ? x.casa : 'oficial', manual };
}

// Último pase de montos a "anterior": lo que había antes en cada concepto, para poder deshacerlo
function normalizarPase(x) {
  const num = v => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));
  const cambios = (Array.isArray(x?.cambios) ? x.cambios : [])
    .filter(k => k?.id && num(k.ahora) != null)
    .map(k => ({ id: String(k.id), moneda: String(k.moneda || ''), antes: num(k.antes), ahora: num(k.ahora), ...(k.usd ? { usd: true } : k.pesos ? { pesos: true } : {}) }));
  return cambios.length ? { fecha: /^\d{4}-\d\d-\d\d$/.test(x.fecha) ? x.fecha : '', cambios } : undefined;
}

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (data && Array.isArray(data.conceptos)) return normalizar(data);
  } catch (e) { /* datos corruptos: empezar de cero */ }
  return { conceptos: [], ordenManual: true, antCuentasEnPesos: true, antCriptoEnPesos: true, refEnSuMoneda: true };
}
// Ajusta conceptos guardados con versiones anteriores (p. ej. cripto cargada en BTC/ETH)
function normalizar(data) {
  for (const c of data.conceptos) {
    const permitidas = TIPOS[c.tipo]?.monedas;
    if (permitidas && !permitidas.includes(c.moneda)) { c.moneda = permitidas[0]; c.cotizacion = null; }
  }
  // El orden de la lista es el del arreglo (se puede cambiar a mano). Los datos de versiones anteriores
  // se ordenan una sola vez como se mostraban antes: por tipo y, dentro de cada tipo, de mayor a menor monto.
  if (!data.ordenManual) {
    data.conceptos.sort((a, b) => (a.tipo.localeCompare(b.tipo)) || (Number(b.monto) - Number(a.monto)));
    data.ordenManual = true;
  }
  // El total anterior de una versión previa (un solo número) pasa a ser la primera revisión del historial
  if (data.totalAnterior != null && data.totalAnterior !== '' && !isNaN(Number(data.totalAnterior)) && !(data.revisiones || []).length) {
    data.revisiones = [{ id: uid(), fecha: '', total: Number(data.totalAnterior) }];
  }
  delete data.totalAnterior;
  if (!Array.isArray(data.revisiones)) data.revisiones = [];
  if (!Array.isArray(data.haberes)) data.haberes = [];
  if (!Array.isArray(data.criptoSaldos)) data.criptoSaldos = [];
  if (!Array.isArray(data.ciudad)) data.ciudad = [];
  if (!Array.isArray(data.galicia)) data.galicia = [];
  if (!Array.isArray(data.bancosMeses)) data.bancosMeses = [];
  if (!Array.isArray(data.gastos)) data.gastos = [];
  if (!Array.isArray(data.gastosAnto)) data.gastosAnto = [];
  if (!Array.isArray(data.interesesRevisiones)) data.interesesRevisiones = [];
  if (!Array.isArray(data.opcionesMeses)) data.opcionesMeses = [];
  if (!Array.isArray(data.opcionesRevisiones)) data.opcionesRevisiones = [];
  data.metas = (Array.isArray(data.metas) ? data.metas : []).filter(m => m?.id && Number(m.objetivo) > 0);
  if (data.cotiz) data.cotiz = normalizarCotiz(data.cotiz);
  if (data.pase) data.pase = normalizarPase(data.pase);
  // Antes las cuentas en dólares o euros guardaban el saldo anterior en su moneda: se aparta una sola vez
  // y convertirAntPendiente lo pasa a pesos cuando hay cotización
  if (!data.antCuentasEnPesos) {
    for (const c of data.conceptos) {
      if (c.tipo !== 'cuenta' || !antEnPesos(c) || !cargoAnterior(c)) continue;
      c.antPendiente = { monto: Number(c.saldoAnterior), moneda: c.moneda };
      if (c.moneda === 'USD' && !cargoAnteriorUsd(c)) c.saldoAnteriorUsd = c.antPendiente.monto;
      delete c.saldoAnterior;
    }
    data.antCuentasEnPesos = true;
  }
  // Cripto tenía un valor de referencia en pesos y el saldo anterior en dólares. Ahora es como el resto: la referencia
  // pasa a ser el saldo anterior en pesos, y lo que estaba en dólares queda como saldo anterior en dólares.
  if (!data.antCriptoEnPesos) {
    for (const c of data.conceptos) {
      if (!esCripto(c)) continue;
      const conRef = cargoReferencia(c);
      if (cargoAnterior(c)) {
        const usd = Number(c.saldoAnterior);
        if (!cargoAnteriorUsd(c)) c.saldoAnteriorUsd = usd;
        if (!conRef) c.antPendiente = { monto: usd, moneda: c.moneda };
        delete c.saldoAnterior;
        // El último pase de montos fue en dólares: se sigue pudiendo deshacer
        for (const k of [...(data.pase?.cambios || [])]) {
          if (k.id !== c.id || k.usd || k.moneda !== 'USD') continue;
          if (conRef) k.usd = true; else data.pase.cambios.push({ ...k, usd: true });
        }
      }
      if (conRef) c.saldoAnterior = Number(c.referencia);
      delete c.referencia;
    }
    data.antCriptoEnPesos = true;
  }
  // En plazo fijo, FCI y Moneda extranjera la referencia iba en pesos; ahora va en la moneda del concepto, como en el resto.
  // Lo cargado se aparta una sola vez y convertirRefPendiente lo pasa cuando hay cotización. refUsdEnUsd: datos de la
  // versión que ya había pasado los conceptos en dólares.
  if (!data.refEnSuMoneda) {
    for (const c of data.conceptos) {
      if (!(c.tipo === 'moneda_ext' || pfEnPesos(c)) || !cargoReferencia(c) || (c.moneda === 'USD' && data.refUsdEnUsd)) continue;
      c.refPendiente = Number(c.referencia);
      delete c.referencia;
    }
    data.refEnSuMoneda = true;
  }
  delete data.refUsdEnUsd;
  // Inversiones Online ya no lleva capital inicial: pasa a ser la referencia si no había una. Si la había, queda
  // aparte en capitalViejo, sin mostrarse. Al quitar capitalInicial no se repite si después se borra la referencia.
  for (const c of data.conceptos) {
    if (!['inv_online', 'inv_online_usd'].includes(c.tipo) || c.capitalInicial == null) continue;
    const cap = Number(c.capitalInicial);
    if (cap > 0) { if (cargoReferencia(c)) c.capitalViejo = cap; else c.referencia = cap; }
    delete c.capitalInicial;
  }
  return data;
}
// Sincronización entre dispositivos (ver más abajo): { codigo, version, sellos, sucio, ultima }. Solo de este dispositivo.
const SYNC_KEY = 'cuentas.sync';
let conexion = null;
try { conexion = JSON.parse(localStorage.getItem(SYNC_KEY)); } catch (e) { /* ilegible: sin sincronizar */ }
if (!conexion?.codigo) conexion = null;
let syncCambios = 0; // cuenta los guardados, para saber si hubo alguno mientras se subía

// Todo cambio de los datos pasa por acá. auto: lo cambió la cotización, no la persona.
function guardarEstado(auto = false) {
  if (conexion) {
    let antes = {};
    try { antes = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {}; } catch (e) { /* ilegible: cuenta todo como nuevo */ }
    const ahora = JSON.parse(JSON.stringify(state));
    if (Sync.texto(antes) !== Sync.texto(ahora)) {
      guardarConexion({ sellos: Sync.sellar(antes, ahora, conexion.sellos, Date.now(), auto), sucio: true });
      syncCambios++;
      programarSync(1500);
    }
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
function guardarConexion(cambios) {
  conexion = { ...conexion, ...cambios };
  localStorage.setItem(SYNC_KEY, JSON.stringify(conexion));
}
function save() {
  guardarEstado();
  if (!copia.cambios) guardarCopiaInfo({ cambios: true });
}

// Copia de seguridad: cuándo se hizo la última y si hubo cambios después. Va aparte de los datos
// porque es de este dispositivo: no tiene que viajar dentro de la copia.
const COPIA_KEY = 'cuentas.copia';
const COPIA_DIAS = 15;   // avisar si la última copia tiene esta cantidad de días o más
const COPIA_POSPONER = 3; // días que se calla el aviso con "Más tarde"
let copia = { fecha: '', cambios: true, posponer: '' };
try { copia = { ...copia, ...JSON.parse(localStorage.getItem(COPIA_KEY)) }; } catch (e) { /* sin registro: como si nunca se hubiera hecho */ }
function guardarCopiaInfo(cambios) {
  copia = { ...copia, ...cambios };
  localStorage.setItem(COPIA_KEY, JSON.stringify(copia));
}

let state = load();

// ---------- Fechas y cálculos ----------
const DAY = 86400000;
function parseDate(s) { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }
function fmtISO(t) { return new Date(t).toISOString().slice(0, 10); }
function today() { const n = new Date(); return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()); }
function addDays(s, n) { return fmtISO(parseDate(s) + n * DAY); }
function daysBetween(a, b) { return Math.round((parseDate(b) - parseDate(a)) / DAY); }
function fmtDate(s) {
  if (!s) return '';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

// Interés de un plazo fijo: el cargado a mano si existe; si no, capital × TNA × días / 365
function tieneInteresManual(c) { return c.interesManual != null && c.interesManual !== ''; }
function interesPF(c) {
  if (tieneInteresManual(c)) return Number(c.interesManual) || 0;
  const tna = Number(c.tna) || 0, plazo = Number(c.plazo) || 0;
  return Number(c.monto) * tna / 100 * plazo / 365;
}
// Plazo fijo en moneda extranjera: equivalente en pesos con la cotización cargada a mano
function tieneCotizacion(c) { return !!TIPOS[c.tipo]?.cotiz && c.moneda !== 'ARS' && Number(c.cotizacion) > 0; }
function enPesos(c, n) { return n * Number(c.cotizacion); }
// Valor de referencia: diferencia entre el monto actual y lo que se tomó como base (ganancia o pérdida)
// Plazo fijo y FCI en moneda extranjera
function pfEnPesos(c) { return ['plazo_fijo', 'fci'].includes(c.tipo) && !!c.moneda && c.moneda !== 'ARS'; }
// Cripto lleva la referencia en pesos y aparte, en capitalInicial (ver cargoCapital): no usa `referencia`
function esCripto(c) { return c.tipo === 'cripto_btc' || c.tipo === 'cripto_eth'; }
function guardaReferencia(c) { return c.referencia != null && c.referencia !== '' && !isNaN(Number(c.referencia)); }
// Los tipos con sinRef (Deudas a cobrar) no la llevan: si había una cargada queda guardada, sin mostrarse ni contarse
function cargoReferencia(c) { return !TIPOS[c.tipo]?.sinRef && guardaReferencia(c); }
// Va en la moneda del concepto
function difRef(c) { return (Number(c.monto) || 0) - Number(c.referencia); }
function difEnPesos(c) { return c.moneda === 'ARS' ? difRef(c) : enPesos(c, difRef(c)); }
function fmtDif(n, moneda) { return `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n), moneda)}`; }
function clsDif(n) { return n > 0 ? 'gana' : n < 0 ? 'pierde' : ''; }
function diasParaVencer(c) { return c.fechaVenc ? Math.round((parseDate(c.fechaVenc) - today()) / DAY) : null; }

const fmtCache = {};
function money(n, moneda = 'ARS') {
  if (!fmtCache[moneda]) {
    fmtCache[moneda] = new Intl.NumberFormat('es-AR', { style: 'currency', currency: moneda, minimumFractionDigits: 2, maximumFractionDigits: decDe(moneda) });
  }
  return fmtCache[moneda].format(Number(n) || 0);
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

// ---------- Render ----------
const $ = sel => document.querySelector(sel);
// El nombre de cada tarjeta es un botón de verdad: así se llega con teclado y el lector de pantalla lo anuncia.
// El toque lo atiende la lista, que ya abre la tarjeta desde cualquier parte.
function botonAbrir(nombre) { return `<button type="button" class="abrir">${esc(nombre)}</button>`; }
// Vuelve a dibujar una lista de tarjetas sin perder el foco de la que se acaba de editar
function ponerLista(ul, html) {
  const li = document.activeElement?.matches('.abrir') && ul.contains(document.activeElement) ? document.activeElement.closest('li') : null;
  const id = li && (li.dataset.id || li.dataset.cd);
  ul.innerHTML = html;
  if (id) [...ul.children].find(x => (x.dataset.id || x.dataset.cd) === id)?.querySelector('.abrir')?.focus({ preventScroll: true });
}

function render() {
  renderSummary();
  renderUpcoming();
  renderList();
  renderRevision();
  renderNuevaRev();
  renderMetas();
  renderHaberes();
  renderCripto();
  renderBancos();
  renderGastos();
  renderIntereses();
  renderOpciones();
  renderCotiz();
  renderRecordatorio();
}

// ---------- Intereses: suma los intereses de los plazos fijos de Resumen (pesos + moneda extranjera a cotización) ----------
// Plazos fijos cuyo interés se puede sumar en pesos (sin cotización no hay cómo convertirlo)
function pfsConInteres() { return state.conceptos.filter(c => c.tipo === 'plazo_fijo' && interesPF(c)); }
function pfsEnPesos() { return pfsConInteres().filter(c => c.moneda === 'ARS' || tieneCotizacion(c)); }
function interesEnPesos(c) { return c.moneda === 'ARS' ? interesPF(c) : enPesos(c, interesPF(c)); }
// Total de intereses en pesos (lo mismo que muestra la tarjeta de arriba); null si no hay nada para sumar
function interesesPesosActual() {
  const pfs = pfsEnPesos();
  return pfs.length ? pfs.reduce((t, c) => t + interesEnPesos(c), 0) : null;
}
// Revisiones de intereses: la actual (en vivo) arriba y las guardadas debajo, más el gráfico de evolución
function renderInteresesHist(hay) {
  const actual = interesesPesosActual();
  const filas = filasConActual(state.interesesRevisiones, actual);
  $('#int-hist-card').hidden = !filas.length;
  $('#int-acciones').hidden = !hay && !filas.length;
  $('#int-hist').innerHTML = historialPorAnio(filas, 'int');
  $('#btn-int-guardar').hidden = actual == null;
  $('#btn-int-guardar').textContent = filas.some(r => r.actual) ? 'Guardar revisión de hoy' : 'Actualizar la de hoy';
  renderLinea('int', filas, { primera: 'Primera revisión', vs: 'Vs. la anterior', desde: 'Desde la primera' });
}
// Cuánto aporta cada plazo fijo al total en pesos, de mayor a menor y con la misma escala
function renderInteresesAporte() {
  const pfs = pfsEnPesos().map(c => ({ c, pesos: interesEnPesos(c) })).filter(x => x.pesos > 0).sort((a, b) => b.pesos - a.pesos);
  $('#int-aporte-card').hidden = pfs.length < 2;
  if (pfs.length < 2) { $('#int-aporte').innerHTML = ''; return; }
  const total = pfs.reduce((t, x) => t + x.pesos, 0);
  const faltan = pfsConInteres().length - pfsEnPesos().length;
  $('#int-aporte').innerHTML = `<ul class="itg-lista">${pfs.map(({ c, pesos }) => `<li>
      <div class="itg-linea"><span class="itg-nombre">${esc(c.nombre)}</span><strong>${money(pesos, 'ARS')}</strong></div>
      <i class="crg-pista" aria-hidden="true"><i class="itg-barra" style="width:${pesos / pfs[0].pesos * 100}%"></i></i>
      <div class="itg-linea itg-pie"><span>${(pesos / total * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}% del total</span>${c.moneda === 'ARS' ? '' : `<span>${money(interesPF(c), c.moneda)}</span>`}</div>
    </li>`).join('')}</ul>` + (faltan ? `<p class="crg-nota">${faltan === 1 ? 'Hay 1 plazo fijo que no se cuenta' : `Hay ${faltan} plazos fijos que no se cuentan`} porque falta la cotización.</p>` : '');
}
// Avance de cada plazo fijo desde la constitución hasta el vencimiento, el que vence primero arriba
function renderInteresesAvance() {
  const pfs = pfsConInteres().filter(c => c.fechaVenc).sort((a, b) => a.fechaVenc.localeCompare(b.fechaVenc));
  $('#int-avance-card').hidden = !pfs.length;
  $('#int-avance').innerHTML = !pfs.length ? '' : `<ul class="itg-lista">${pfs.map(c => {
    const d = diasParaVencer(c);
    const cuando = d < 0 ? `Venció hace ${-d} día${d === -1 ? '' : 's'}` : d === 0 ? 'Vence hoy' : `${d === 1 ? 'Falta' : 'Faltan'} ${d} día${d === 1 ? '' : 's'}`;
    const dias = c.fechaInicio ? daysBetween(c.fechaInicio, c.fechaVenc) : 0;
    const van = Math.min(Math.max(dias - d, 0), dias);
    return `<li>
      <div class="itg-linea"><span class="itg-nombre">${esc(c.nombre)}</span><strong>+${money(interesPF(c), c.moneda)}</strong></div>
      ${dias > 0 ? `<i class="crg-pista itg-total" aria-hidden="true"><i class="itg-barra" style="width:${van / dias * 100}%"></i></i>` : ''}
      <div class="itg-linea itg-pie"><span class="pill ${d <= 0 ? 'due' : d <= AVISO_DIAS ? 'warn' : ''}">${cuando}</span><span>${dias > 0 ? `día ${van} de ${dias} · ` : ''}${fmtDate(c.fechaVenc)}</span></div>
    </li>`;
  }).join('')}</ul>`;
}
function abrirIntForm(r) {
  $('#int-form').dataset.id = r?.id || '';
  $('#int-fecha').value = r?.fecha || '';
  $('#int-total').value = r ? montoATexto(r.total) : '';
  $('#int-borrar').hidden = !r;
  $('#int-form-titulo').textContent = r ? 'Editar revisión' : 'Cargar una revisión anterior';
  $('#int-dlg').showModal();
  if (!r) $('#int-total').focus();
}
function guardarIntRevision(rev) {
  state.interesesRevisiones = (state.interesesRevisiones || []).filter(r => r.id !== rev.id && r.fecha !== rev.fecha);
  state.interesesRevisiones.push(rev);
  save();
  render();
}

function renderIntereses() {
  const pfs = pfsConInteres();
  renderInteresesHist(pfs.length > 0);
  renderInteresesAporte();
  renderInteresesAvance();
  $('#int-empty').hidden = pfs.length > 0;
  if (!pfs.length) { $('#int-summary').innerHTML = ''; $('#int-list').innerHTML = ''; return; }
  const enArs = pfs.filter(c => c.moneda === 'ARS');
  const conv = pfs.filter(tieneCotizacion);
  const sinCot = pfs.filter(c => c.moneda !== 'ARS' && !tieneCotizacion(c));
  const pesos = enArs.reduce((t, c) => t + interesPF(c), 0);
  const convPesos = conv.reduce((t, c) => t + enPesos(c, interesPF(c)), 0);
  // Intereses en moneda extranjera, agrupados por moneda (con su equivalente en pesos)
  const porMoneda = {};
  for (const c of pfs.filter(c => c.moneda !== 'ARS')) {
    const m = (porMoneda[c.moneda] ||= { orig: 0, pesos: 0, sinCot: 0 });
    m.orig += interesPF(c);
    if (tieneCotizacion(c)) m.pesos += enPesos(c, interesPF(c)); else m.sinCot += interesPF(c);
  }
  const extranjera = Object.entries(porMoneda).map(([m, d]) =>
    `<span><span>En ${m === 'USD' ? 'dólares' : esc(m)} (${money(d.orig, m)})</span><span>${money(d.pesos, 'ARS')}</span></span>` +
    (d.sinCot ? `<span><span>No incluido (sin cotización)</span><span>${money(d.sinCot, m)}</span></span>` : '')).join('');
  $('#int-summary').innerHTML = `<div class="tile general intereses"><div class="label">Total intereses en pesos</div><div class="value">${money(pesos + convPesos, 'ARS')}</div>${difDesdeUltimaHtml(state.interesesRevisiones, interesesPesosActual())}<div class="sub">` +
    `<span><span>En pesos</span><span>${money(pesos, 'ARS')}</span></span>${extranjera}</div></div>`;

  ponerLista($('#int-list'), pfs.map(c => {
    const t = TIPOS[c.tipo];
    const i = interesPF(c);
    const cot = tieneCotizacion(c);
    const ext = c.moneda !== 'ARS';
    const d = diasParaVencer(c);
    const filas = [
      filaCripto('Capital', money(c.monto, c.moneda)),
      c.tna ? filaCripto('TNA', `${Number(c.tna).toLocaleString('es-AR')}%`) : '',
      c.fechaVenc ? filaCripto('Vence', `${fmtDate(c.fechaVenc)}${d != null ? `<small>${d < 0 ? `hace ${-d} d` : d === 0 ? 'hoy' : `en ${d} d`}</small>` : ''}`) : '',
      filaCripto(tieneInteresManual(c) ? 'Intereses (a mano)' : 'Intereses (con la TNA)', money(i, c.moneda)),
      ext ? (cot ? filaCripto('Cotización', `${fmtCotiz(c.cotizacion)}${c.fechaCotizacion ? `<small>al ${fmtDate(c.fechaCotizacion)}</small>` : ''}`)
        : filaCripto('Cotización', '<span class="sin-cotiz">Falta cotización</span>')) : '',
      !ext || cot ? filaCripto('Intereses en pesos', money(ext ? enPesos(c, i) : i, 'ARS'), 'destacada') : '',
    ].join('');
    return `<li class="cripto-item" data-id="${c.id}">
      <div class="cr-head"><div class="badge" data-tipo="${c.tipo}">${t.icon}</div>
        <div class="main"><div class="name">${botonAbrir(c.nombre)}</div><div class="meta">${esc([t.label, c.banco, c.moneda].filter(Boolean).join(' · '))}</div></div>
        <div class="cr-monto">+${money(i, c.moneda)}${ext && cot ? `<small>≈ ${money(enPesos(c, i), 'ARS')}</small>` : ''}</div></div>
      <div class="cr-filas">${filas}</div>
    </li>`;
  }).join(''));
}

// ---------- Opciones: saldo de los conceptos "Opciones" de Resumen, lo obtenido cada mes (a mano) y revisiones ----------
// Diferencia en pastilla y el porcentaje debajo, para que entre en el celular
function difOpHtml(n, moneda, base) {
  return `<span><span class="${clsDif(n)}">${fmtDif(n, moneda)}</span>${Number(base) ? `<small>${pctDe(n, base).trim()}</small>` : ''}</span>`;
}
function opcionesConceptos() { return state.conceptos.filter(c => c.tipo === 'opciones'); }
// Saldo en pesos (pesos + moneda extranjera a cotización; sin cotización no suma)
function opcionesPesosActual() {
  return opcionesConceptos().filter(c => c.moneda === 'ARS' || tieneCotizacion(c)).reduce((t, c) => t + montoEnPesos(c), 0);
}
function opcionesMesesOrdenados() {
  return [...(state.opcionesMeses || [])].sort((a, b) => (b.mes || '').localeCompare(a.mes || ''));
}
// Revisiones: lo obtenido en cada mes, agrupado por año (con la suma del año), más los dos gráficos que salen de ahí
function difOpmHtml(m, prev) {
  if (!prev) return '';
  const n = Math.round((Number(m.monto) - Number(prev.monto)) * 100) / 100;
  return `<span class="hab-dif ${clsDif(n)}">${n ? `${fmtDif(n, 'ARS')} vs. el anterior` : 'Igual que el anterior'}</span>`;
}
function sumaOpm(ms) { return Math.round(ms.reduce((t, m) => t + (Number(m.monto) || 0), 0) * 100) / 100; }
// Mes con la mayor ganancia (con un solo mes, o si todos dieron pérdida, no se marca ninguno)
function mejorOpm(ms) {
  if (ms.length < 2) return null;
  const m = ms.reduce((a, b) => (Number(b.monto) >= Number(a.monto) ? b : a));
  return Number(m.monto) > 0 ? m : null;
}
function renderOpcionesMeses() {
  const ms = opcionesMesesOrdenados();
  const mejor = mejorOpm(ms);
  $('#opm-empty').hidden = ms.length > 0;
  const total = sumaOpm(ms);
  $('#opm-total').hidden = !ms.length;
  $('#opm-total').innerHTML = `<span>Total obtenido${ms.length > 1 ? ` (${ms.length} meses)` : ''}</span><span class="${clsDif(total)}">${fmtDif(total, 'ARS')}</span>`;
  $('#opm-list').innerHTML = historialHtml('opm', ms.map((m, i) => ({ m, prev: ms[i + 1] })), f => f.m.mes, ({ m, prev }) => filaHistHtml({
    attr: 'opm', id: m.id, titulo: `<span class="mes-cap">${esc(fmtMes(m.mes))}</span>`, max: m === mejor,
    valor: fmtDif(Number(m.monto), 'ARS'), cls: clsDif(Number(m.monto)), nota: esc(m.detalle), dif: difOpmHtml(m, prev),
  }), fs => fmtDif(sumaOpm(fs.map(f => f.m)), 'ARS'));
  renderOpmGrafico(ms, mejor);
  renderOpAcumulado(ms);
}
// Barras de los últimos 12 meses: la ganancia sube desde el cero y la pérdida baja
function renderOpmGrafico(ms, mejor) {
  const porMes = new Map(ms.filter(m => m.mes).map((m, i, l) => [m.mes, { m, prev: l[i + 1] }]));
  renderBarras('opm', ultimosMeses(porMes.keys()).map(k => {
    const { m, prev } = porMes.get(k) || {};
    const v = Number(m?.monto) || 0;
    return { v, cls: clsDif(v), txt: mesCorto(k), aria: `${fmtMes(k)}: ${m ? fmtDif(v, 'ARS') : 'sin cargar'}`,
      lectura: lecturaHtml(fmtMes(k) + (m && m === mejor ? ESTRELLA : ''), m ? fmtDif(v, 'ARS') : 'Sin cargar', clsDif(v), m && !prev ? 'Primer mes' : '', m ? difOpmHtml(m, prev) : '') };
  }));
}
// Línea con la suma de lo obtenido hasta cada mes
function renderOpAcumulado(ms) {
  let suma = 0;
  const filas = ms.filter(m => m.mes).reverse().map(m => {
    suma = Math.round((suma + (Number(m.monto) || 0)) * 100) / 100;
    return { fecha: `${m.mes}-01`, total: suma, delMes: Number(m.monto) || 0 };
  });
  renderLinea('opa', filas, {
    porMes: true,
    total: r => fmtDif(r.total, 'ARS'),
    detalle: r => `<span class="hab-fecha">Obtenido ese mes</span><span class="hab-dif ${clsDif(r.delMes)}">${fmtDif(r.delMes, 'ARS')}</span>`,
    pie: () => {
      const prom = Math.round(suma / filas.length * 100) / 100;
      return `<span>Promedio por mes (${filas.length} meses)</span><span class="hab-dif ${clsDif(prom)}">${fmtDif(prom, 'ARS')}</span>`;
    },
  });
}
function notaOpciones(faltan, motivo) {
  return faltan ? `<p class="crg-nota">${faltan === 1 ? 'Hay 1 concepto que no se cuenta' : `Hay ${faltan} conceptos que no se cuentan`} porque ${motivo}.</p>` : '';
}
// Cuánto hay en cada concepto, en pesos, de mayor a menor y con la misma escala
function renderOpReparto(os) {
  const partes = os.filter(c => c.moneda === 'ARS' || tieneCotizacion(c)).map(c => ({ c, pesos: montoEnPesos(c) })).filter(x => x.pesos > 0).sort((a, b) => b.pesos - a.pesos);
  $('#op-reparto-card').hidden = partes.length < 2;
  if (partes.length < 2) { $('#op-reparto').innerHTML = ''; return; }
  const total = partes.reduce((t, x) => t + x.pesos, 0);
  $('#op-reparto').innerHTML = `<ul class="itg-lista">${partes.map(({ c, pesos }) => `<li>
      <div class="itg-linea"><span class="itg-nombre">${esc(c.nombre)}</span><strong>${money(pesos, 'ARS')}</strong></div>
      <i class="crg-pista" aria-hidden="true"><i class="itg-barra" style="width:${pesos / partes[0].pesos * 100}%"></i></i>
      <div class="itg-linea itg-pie"><span>${(pesos / total * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}% del total</span>${c.moneda === 'ARS' ? '' : `<span>${money(c.monto, c.moneda)}</span>`}</div>
    </li>`).join('')}</ul>` + notaOpciones(os.length - partes.length, 'falta la cotización o no tiene saldo a favor');
}
// Valor de referencia contra el saldo de hoy, en pesos (la referencia en moneda extranjera se pasa con la misma cotización)
function renderOpReferencia(os) {
  const cs = os.filter(c => cargoReferencia(c) && Number(c.referencia) > 0 && Number(c.monto) >= 0 && (c.moneda === 'ARS' || tieneCotizacion(c)))
    .map(c => ({ c, base: c.moneda === 'ARS' ? Number(c.referencia) : enPesos(c, Number(c.referencia)), hoy: montoEnPesos(c) }));
  $('#op-ref-card').hidden = !cs.length;
  if (!cs.length) { $('#op-ref').innerHTML = ''; return; }
  const max = Math.max(...cs.flatMap(x => [x.base, x.hoy]));
  const barra = (nombre, v, cls) => `<div class="crg-fila"><span>${nombre}</span><span>${money(v, 'ARS')}</span><i class="crg-pista" aria-hidden="true"><i class="${cls}" style="width:${v / max * 100}%"></i></i></div>`;
  $('#op-ref').innerHTML = cs.map(({ c, base, hoy }) => {
    const n = Math.round((hoy - base) * 100) / 100;
    return `<div class="crg-grupo"><div class="crg-tit"><span class="itg-nombre">${esc(c.nombre)}</span><span class="hab-dif ${clsDif(n)}">${n ? fmtDif(n, 'ARS') + pctDe(n, base) : 'Sin cambios'}</span></div>
      ${barra('Referencia', base, 'crg-base')}${barra('Saldo de hoy', hoy, 'crg-hoy')}</div>`;
  }).join('') + notaOpciones(os.length - cs.length, 'falta la referencia o la cotización');
}
function abrirOpmForm(m) {
  $('#opm-form').dataset.id = m?.id || '';
  $('#opm-mes').value = m?.mes || fmtISO(today()).slice(0, 7);
  $('#opm-monto').value = m ? montoATexto(Math.abs(Number(m.monto))) : '';
  $('#opm-perdida').checked = !!m && Number(m.monto) < 0;
  $('#opm-detalle').value = m?.detalle || '';
  $('#opm-borrar').hidden = !m;
  $('#opm-form-titulo').textContent = m ? 'Editar mes' : 'Cargar un mes';
  $('#opm-dlg').showModal();
  if (!m) $('#opm-monto').focus();
}
function renderOpciones() {
  const os = opcionesConceptos();
  renderOpcionesMeses();
  renderOpReparto(os);
  renderOpReferencia(os);
  $('#op-empty').hidden = os.length > 0;
  if (!os.length) { $('#op-summary').innerHTML = ''; $('#op-list').innerHTML = ''; return; }
  const pesos = opcionesPesosActual();
  const enArs = os.filter(c => c.moneda === 'ARS').reduce((t, c) => t + (Number(c.monto) || 0), 0);
  const porMoneda = {};
  for (const c of os.filter(c => c.moneda !== 'ARS')) {
    const m = (porMoneda[c.moneda] ||= { orig: 0, pesos: 0, sinCot: 0 });
    m.orig += Number(c.monto) || 0;
    if (tieneCotizacion(c)) m.pesos += montoEnPesos(c); else m.sinCot += Number(c.monto) || 0;
  }
  const extranjera = Object.entries(porMoneda).map(([m, d]) =>
    `<span><span>En ${m === 'USD' ? 'dólares' : esc(m)} (${money(d.orig, m)})</span><span>${money(d.pesos, 'ARS')}</span></span>` +
    (d.sinCot ? `<span><span>No incluido (sin cotización)</span><span>${money(d.sinCot, m)}</span></span>` : '')).join('');
  const totalGen = totalGeneralPesos();
  const parte = totalGen ? `<span><span>Parte del total general</span><span>${(pesos / totalGen * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%</span></span>` : '';
  const obt = (state.opcionesMeses || []).reduce((t, m) => t + (Number(m.monto) || 0), 0);
  $('#op-summary').innerHTML = `<div class="tile general opciones"><div class="label">Saldo de Opciones en pesos</div><div class="value">${money(pesos, 'ARS')}</div><div class="sub">` +
    (enArs && extranjera ? `<span><span>En pesos</span><span>${money(enArs, 'ARS')}</span></span>` : '') + extranjera + parte +
    ((state.opcionesMeses || []).length ? `<span><span>Total obtenido (revisiones)</span><span class="${clsDif(obt)}">${fmtDif(obt, 'ARS')}</span></span>` : '') + `</div></div>`;

  ponerLista($('#op-list'), os.map(c => {
    const t = TIPOS[c.tipo];
    const ext = c.moneda !== 'ARS';
    const cot = tieneCotizacion(c);
    const filas = [
      filaCripto('Saldo', money(c.monto, c.moneda)),
      ext ? (cot ? filaCripto('Cotización', `${fmtCotiz(c.cotizacion)}${c.fechaCotizacion ? `<small>al ${fmtDate(c.fechaCotizacion)}</small>` : ''}`)
        : filaCripto('Cotización', '<span class="sin-cotiz">Falta cotización</span>')) : '',
      ext && cot ? filaCripto('En pesos', money(montoEnPesos(c), 'ARS'), 'destacada') : '',
      cargoReferencia(c) ? filaCripto('Vs. referencia', difOpHtml(difRef(c), c.moneda, c.referencia)) : '',
      cargoAnterior(c) ? filaCripto(`Revisión anterior${ext ? ` (en ${esc(c.moneda)})` : ''}`, money(c.saldoAnterior, c.moneda)) : '',
      cargoAnterior(c) ? filaCripto('Vs. revisión anterior', difOpHtml(difAnt(c), c.moneda, c.saldoAnterior)) : '',
      ext && cargoAnteriorPesos(c) ? filaCripto('Revisión anterior (en pesos)', money(c.saldoAnteriorPesos, 'ARS')) : '',
      ext && cargoAnteriorPesos(c) && cot ? filaCripto('Vs. revisión anterior', difOpHtml(difAntPesos(c), 'ARS', c.saldoAnteriorPesos)) : '',
    ].join('');
    return `<li class="cripto-item" data-id="${c.id}">
      <div class="cr-head"><div class="badge" data-tipo="${c.tipo}">${t.icon}</div>
        <div class="main"><div class="name">${botonAbrir(c.nombre)}</div><div class="meta">${esc([t.label, c.banco, c.moneda].filter(Boolean).join(' · '))}</div></div>
        <div class="cr-monto">${money(c.monto, c.moneda)}${ext && cot ? `<small>≈ ${money(montoEnPesos(c), 'ARS')}</small>` : ''}</div></div>
      <div class="cr-filas">${filas}</div>
      ${c.notas ? `<p class="cr-notas">${esc(c.notas)}</p>` : ''}
    </li>`;
  }).join(''));
}

// ---------- Criptomonedas: muestra los conceptos BTC y ETH cargados en Resumen (no se cargan de nuevo) ----------
const CRIPTOS = ['cripto_btc', 'cripto_eth'];
function siglaCripto(tipo) { return tipo === 'cripto_btc' ? 'BTC' : 'ETH'; }
function filaCripto(label, valor, cls = '') {
  return `<div class="cr-fila${cls ? ' ' + cls : ''}"><span>${label}</span><span>${valor}</span></div>`;
}
function difCriptoHtml(n, moneda, base) {
  return `<span class="${clsDif(n)}">${fmtDif(n, moneda)}${pctDe(n, base)}</span>`;
}
// Historial de saldos de cripto en pesos: el actual (calculado desde Resumen) arriba y los guardados debajo,
// cada uno con la diferencia contra el anterior, igual que las revisiones de Resumen.
function criptosConCotizacion() { return state.conceptos.filter(c => CRIPTOS.includes(c.tipo) && tieneCotizacion(c)); }
function criptoPesosActual() { return criptosConCotizacion().reduce((t, c) => t + montoEnPesos(c), 0); }
// Sin ninguna cotización no hay saldo actual en pesos: no se muestra como si fuera cero
function filasCripto() { return filasConActual(state.criptoSaldos, criptosConCotizacion().length ? criptoPesosActual() : null); }
function renderCriptoHist(hayCripto) {
  const filas = filasCripto();
  $('#cripto-hist-card').hidden = !filas.length;
  $('#cr-acciones').hidden = !hayCripto && !filas.length;
  $('#cr-hist').innerHTML = historialPorAnio(filas, 'cr');
  $('#btn-cr-guardar').hidden = !criptosConCotizacion().length;
  $('#btn-cr-guardar').textContent = filas.some(r => r.actual) ? 'Guardar saldo de hoy' : 'Actualizar el de hoy';
  renderLinea('cr', filas, { primera: 'Primer saldo', vs: 'Vs. el anterior', desde: 'Desde el primero' });
}
// Barra única con la parte de BTC y de ETH en el total en pesos. Con una sola moneda no hay nada que repartir.
function renderCriptoReparto() {
  const partes = CRIPTOS.map(t => ({ t, pesos: criptosConCotizacion().filter(c => c.tipo === t).reduce((s, c) => s + montoEnPesos(c), 0) })).filter(x => x.pesos > 0);
  const total = partes.reduce((s, x) => s + x.pesos, 0);
  $('#cr-reparto-card').hidden = partes.length < 2;
  $('#cr-reparto').innerHTML = partes.length < 2 ? '' : `<div class="crg-barra" aria-hidden="true">${partes.map(x => `<i data-cripto="${x.t}" style="flex-grow:${x.pesos / total}"></i>`).join('')}</div>
    <ul class="crg-leyenda">${partes.map(x => `<li data-cripto="${x.t}"><span class="crg-nombre"><i class="crg-color" aria-hidden="true"></i>${siglaCripto(x.t)}</span>
      <strong>${(x.pesos / total * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%</strong><span class="crg-monto">${money(x.pesos, 'ARS')}</span></li>`).join('')}</ul>`;
}
// Lo puesto contra lo que vale hoy, por moneda y con la misma escala. Usa el valor de referencia;
// si ningún concepto lo tiene cargado, usa el saldo de la revisión anterior.
function renderCriptoInversion() {
  const cs = criptosConCotizacion();
  const conCap = cs.some(tieneCapital);
  const tiene = conCap ? tieneCapital : tieneAnterior;
  const base = c => Number(conCap ? c.capitalInicial : c.saldoAnterior);
  const grupos = CRIPTOS.map(t => {
    const l = cs.filter(c => c.tipo === t && tiene(c));
    return { t, n: l.length, base: l.reduce((s, c) => s + base(c), 0), hoy: l.reduce((s, c) => s + montoEnPesos(c), 0) };
  }).filter(g => g.n && g.base > 0);
  $('#cr-inv-card').hidden = !grupos.length;
  if (!grupos.length) { $('#cr-inv').innerHTML = ''; return; }
  const nombreBase = conCap ? 'Valor de referencia' : 'Saldo anterior';
  $('#cr-inv-titulo').textContent = `${nombreBase} y valor de hoy`;
  const max = Math.max(...grupos.flatMap(g => [g.base, g.hoy]));
  const barra = (nombre, v, cls) => `<div class="crg-fila"><span>${nombre}</span><span>${money(v, 'ARS')}</span><i class="crg-pista" aria-hidden="true"><i class="${cls}" style="width:${v / max * 100}%"></i></i></div>`;
  const faltan = state.conceptos.filter(c => CRIPTOS.includes(c.tipo)).length - grupos.reduce((s, g) => s + g.n, 0);
  $('#cr-inv').innerHTML = grupos.map(g => {
    const n = g.hoy - g.base;
    return `<div class="crg-grupo" data-cripto="${g.t}"><div class="crg-tit"><span class="crg-nombre">${TIPOS[g.t].icon} ${siglaCripto(g.t)}</span><span class="hab-dif ${clsDif(n)}">${n ? fmtDif(n, 'ARS') + pctDe(n, g.base) : 'Sin cambios'}</span></div>
      ${barra(nombreBase, g.base, 'crg-base')}${barra('Valor de hoy', g.hoy, 'crg-hoy')}</div>`;
  }).join('') + (faltan ? `<p class="crg-nota">${faltan === 1 ? 'Hay 1 concepto que no se cuenta' : `Hay ${faltan} conceptos que no se cuentan`} porque falta la cotización o ${conCap ? 'el valor de referencia' : 'el saldo anterior'}.</p>` : '');
}
function abrirCrForm(r) {
  $('#cr-form').dataset.id = r?.id || '';
  $('#cr-fecha').value = r?.fecha || '';
  $('#cr-total').value = r ? montoATexto(r.total) : '';
  $('#cr-borrar').hidden = !r;
  $('#cr-form-titulo').textContent = r ? 'Editar saldo' : 'Cargar un saldo anterior';
  $('#cr-dlg').showModal();
  if (!r) $('#cr-total').focus();
}
// Cambio del total de hoy contra el último guardado antes de hoy (Cripto e Intereses). Con actual = null no hay qué comparar.
function difDesdeUltimaHtml(guardadas, actual) {
  const hoy = fmtISO(today());
  const r = actual != null && porFecha(guardadas).find(x => x.fecha && x.fecha < hoy);
  if (!r) return '';
  const n = Math.round((actual - Number(r.total)) * 100) / 100;
  return `<div class="sub gen-dif"><span><span class="${clsDif(n)}">${n ? fmtDif(n, 'ARS') + pctDe(n, r.total) : 'Sin cambios'}</span><span>desde el ${fmtDate(r.fecha)}</span></span></div>`;
}
function guardarCriptoSaldo(rev) {
  state.criptoSaldos = (state.criptoSaldos || []).filter(r => r.id !== rev.id && r.fecha !== rev.fecha);
  state.criptoSaldos.push(rev);
  save();
  render();
}

function renderCripto() {
  const cs = state.conceptos.filter(c => CRIPTOS.includes(c.tipo));
  renderCriptoHist(cs.length > 0);
  renderCriptoReparto();
  renderCriptoInversion();
  $('#cripto-empty').hidden = cs.length > 0;
  // Totales: en pesos (solo los que tienen cotización), por moneda (BTC / ETH) y ganancias en pesos
  const tot = (lista) => {
    const conCot = lista.filter(tieneCotizacion);
    const conAnt = lista.filter(tieneAnterior), conAntUsd = lista.filter(cargoAnteriorUsd), conCap = lista.filter(tieneCapital);
    return {
      usd: lista.reduce((t, c) => t + (Number(c.monto) || 0), 0),
      pesos: conCot.reduce((t, c) => t + montoEnPesos(c), 0),
      sinCot: lista.length - conCot.length,
      cap: conCap.length ? conCap.reduce((t, c) => t + difCap(c), 0) : null,
      capBase: conCap.reduce((t, c) => t + Number(c.capitalInicial), 0),
      ant: conAnt.length ? conAnt.reduce((t, c) => t + difAnt(c), 0) : null,
      antBase: conAnt.reduce((t, c) => t + Number(c.saldoAnterior), 0),
      antUsd: conAntUsd.length ? conAntUsd.reduce((t, c) => t + difAntUsd(c), 0) : null,
      antUsdBase: conAntUsd.reduce((t, c) => t + Number(c.saldoAnteriorUsd), 0),
    };
  };
  const subs = (d) =>
    (d.cap != null ? `<span><span>Ganancia / pérdida (vs. referencia)</span>${difCriptoHtml(d.cap, 'ARS', d.capBase)}</span>` : '') +
    (d.antUsd != null ? `<span><span>Vs. revisión anterior en USD</span>${difCriptoHtml(d.antUsd, 'USD', d.antUsdBase)}</span>` : '') +
    (d.ant != null ? `<span><span>Vs. revisión anterior</span>${difCriptoHtml(d.ant, 'ARS', d.antBase)}</span>` : '') +
    (d.sinCot ? `<span><span>Sin cotización (no suman en pesos)</span><span>${d.sinCot}</span></span>` : '');
  if (!cs.length) { $('#cripto-summary').innerHTML = ''; $('#cripto-monedas').innerHTML = ''; $('#cripto-list').innerHTML = ''; return; }
  const g = tot(cs);
  const totalGen = totalGeneralPesos();
  const parte = totalGen ? `<span><span>Parte del total general</span><span>${(g.pesos / totalGen * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%</span></span>` : '';
  const hero = `<div class="tile general cripto"><div class="label">Total cripto en pesos</div><div class="value">${money(g.pesos, 'ARS')}</div>${difDesdeUltimaHtml(state.criptoSaldos, criptosConCotizacion().length ? criptoPesosActual() : null)}<div class="sub">` +
    `<span><span>En dólares</span><span>${money(g.usd, 'USD')}</span></span>${parte}${subs(g)}</div></div>`;
  const porMoneda = CRIPTOS.filter(t => cs.some(c => c.tipo === t)).map(t => {
    const d = tot(cs.filter(c => c.tipo === t));
    const sigla = siglaCripto(t);
    return `<div class="tile moneda" data-moneda="${sigla}"><div class="label">${TIPOS[t].icon} ${sigla}</div><div class="value">${money(d.usd, 'USD')}</div><div class="sub">` +
      `<span><span>En pesos (a cotización)</span><span>≈ ${money(d.pesos, 'ARS')}</span></span>${subs(d)}</div></div>`;
  }).join('');
  $('#cripto-summary').innerHTML = hero;
  $('#cripto-monedas').innerHTML = porMoneda;

  ponerLista($('#cripto-list'), cs.map(c => {
    const t = TIPOS[c.tipo];
    const cot = tieneCotizacion(c);
    const filas = [
      Number(c.cantidad) > 0 ? filaCripto('Cantidad', `${montoATexto(c.cantidad, 8)} ${COTIZ_CRIPTO[c.tipo].toUpperCase()}`) : '',
      filaCripto('Monto', money(c.monto, c.moneda)),
      cot ? filaCripto('Cotización', `${fmtCotiz(c.cotizacion)}${c.fechaCotizacion ? `<small>al ${fmtDate(c.fechaCotizacion)}</small>` : ''}`)
        : filaCripto('Cotización', '<span class="sin-cotiz">Falta cotización</span>'),
      cot ? filaCripto('En pesos', money(montoEnPesos(c), 'ARS'), 'destacada') : '',
      cargoCapital(c) ? filaCripto('Valor de referencia (en pesos)', money(c.capitalInicial, 'ARS')) : '',
      tieneCapital(c) ? filaCripto('Vs. referencia', difCriptoHtml(difCap(c), 'ARS', c.capitalInicial)) : '',
      cargoAnteriorUsd(c) ? filaCripto('Revisión anterior (en USD)', money(c.saldoAnteriorUsd, 'USD')) : '',
      cargoAnteriorUsd(c) ? filaCripto('Vs. revisión anterior', difCriptoHtml(difAntUsd(c), 'USD', c.saldoAnteriorUsd)) : '',
      cargoAnterior(c) ? filaCripto('Revisión anterior (en pesos)', money(c.saldoAnterior, 'ARS')) : '',
      tieneAnterior(c) ? filaCripto('Vs. revisión anterior', difCriptoHtml(difAnt(c), 'ARS', c.saldoAnterior)) : '',
    ].join('');
    return `<li class="cripto-item" data-id="${c.id}">
      <div class="cr-head"><div class="badge" data-tipo="${c.tipo}">${t.icon}</div>
        <div class="main"><div class="name">${botonAbrir(c.nombre)}</div><div class="meta">${esc([t.label, c.banco].filter(Boolean).join(' · '))}</div></div>
        <div class="cr-monto">${money(c.monto, c.moneda)}${cot ? `<small>≈ ${money(montoEnPesos(c), 'ARS')}</small>` : ''}</div></div>
      <div class="cr-filas">${filas}</div>
      ${c.notas ? `<p class="cr-notas">${esc(c.notas)}</p>` : ''}
    </li>`;
  }).join(''));
}

// ---------- Haberes (sueldos): fecha, monto y detalle, del más reciente al más viejo ----------
function haberesOrdenados() {
  return [...(state.haberes || [])].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
}
function sumaHaberes(habs) { return habs.reduce((t, h) => t + (Number(h.monto) || 0), 0); }
// Diferencia contra el haber anterior, como etiqueta de color
function difHaberHtml(h, prev) {
  if (!prev) return '';
  const n = Number(h.monto) - Number(prev.monto);
  return `<span class="hab-dif ${clsDif(n)}">${n ? fmtDif(n, 'ARS') + pctDe(n, prev.monto) : 'Sin cambios'}</span>`;
}
function renderHaberes() {
  const habs = haberesOrdenados();
  $('#hab-empty').hidden = habs.length > 0;
  renderHabResumen(habs);
  renderHabGrafico(habs);

  $('#hab-list').innerHTML = historialHtml('hab', habs.map((h, i) => ({ h, prev: habs[i + 1] })), f => f.h.fecha, ({ h, prev }) => filaHistHtml({
    attr: 'hab', id: h.id, titulo: esc(h.detalle || 'Haber'), valor: money(h.monto, 'ARS'), nota: fmtDate(h.fecha), dif: difHaberHtml(h, prev),
  }), fs => money(sumaHaberes(fs.map(f => f.h)), 'ARS'));
  renderBalance();
}
// Tarjeta principal: último haber y lo cobrado en ese año
function renderHabResumen(habs) {
  const [ult, prev] = habs;
  $('#hab-summary').hidden = !ult;
  if (!ult) { $('#hab-summary').innerHTML = ''; return; }
  const anio = (ult.fecha || '').slice(0, 4);
  const delAnio = habs.filter(h => (h.fecha || '').startsWith(anio));
  const total = sumaHaberes(delAnio);
  const meses = new Set(delAnio.map(h => (h.fecha || '').slice(0, 7))).size;
  const fila = (k, v) => `<span><span>${k}</span>${v}</span>`;
  $('#hab-summary').innerHTML = `<div class="tile general haberes"><div class="label">Último haber</div><div class="value">${money(ult.monto, 'ARS')}</div>
    <div class="hab-ult">${esc([ult.detalle, fmtDate(ult.fecha)].filter(Boolean).join(' · '))}</div><div class="sub">` +
    (prev ? fila('Vs. el anterior', difHaberHtml(ult, prev)) : '') +
    fila(`Cobrado en ${esc(anio)}`, `<span>${money(total, 'ARS')}</span>`) +
    (meses > 1 ? fila(`Promedio por mes (${meses} meses)`, `<span>${money(total / meses, 'ARS')}</span>`) : '') + '</div></div>';
}
// Gráfico: total cobrado en cada uno de los últimos 12 meses
function renderHabGrafico(habs) {
  const porMes = sumarPorMes(habs, 'monto');
  renderBarras('hab', ultimosMeses(porMes.keys()).map(k => {
    const m = porMes.get(k);
    const txt = m ? money(m.total, 'ARS') : 'Sin cargar';
    return { v: m?.total || 0, txt: mesCorto(k), aria: `${fmtMes(k)}: ${txt}`, lectura: lecturaHtml(fmtMes(k), txt, '', m ? (m.n === 1 ? '1 haber' : `${m.n} haberes`) : '', '') };
  }));
}
function abrirHabForm(h) {
  $('#hab-form').dataset.id = h?.id || '';
  $('#hab-fecha').value = h?.fecha || fmtISO(today());
  $('#hab-monto').value = h ? montoATexto(h.monto) : '';
  $('#hab-detalle').value = h?.detalle || '';
  $('#hab-borrar').hidden = !h;
  $('#hab-form-titulo').textContent = h ? 'Editar haber' : 'Nuevo haber';
  $('#hab-dlg').showModal();
  if (!h) $('#hab-monto').focus();
}

// ---------- Gastos: generales y de Antonella. Fecha y total de gastos, a mano ----------
// state[key]: [{id, fecha, total, sobrante?}], del más reciente al más viejo.
// Arriba se elige el grupo; cada uno tiene su tarjeta, su gráfico y su historial.
// La columna Diferencia se calcula sola: total de gastos menos el del registro anterior.
// El sobrante que se cargaba antes ya no se muestra, pero se conserva en los datos.
const GASTOS = [
  { key: 'gastos', id: 'gg', titulo: 'Gastos generales', corto: 'Generales', ico: '🧾' },
  { key: 'gastosAnto', id: 'ga', titulo: 'Gastos de Antonella', corto: 'Antonella', ico: '👩' },
];
const G_MAX_GRAFICO = 12;
function gastosOrdenados(k) {
  // reverse: con la misma fecha, va primero el último que se guardó
  return [...(state[k] || [])].reverse().sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
}
function htmlGastos({ id: p, titulo }) {
  return `<div id="${p}-panel" class="g-panel" data-gastos="${p}" role="tabpanel" aria-labelledby="${p}-sel">
      <section id="${p}-summary" class="summary" aria-label="${titulo}: último registro"></section>
      <div class="acciones">
        <button type="button" id="btn-${p}-nuevo" class="primary">＋ Agregar gasto</button>
      </div>
      <section id="${p}-chart-card" class="card" hidden>
        <h2><span class="h-ico" aria-hidden="true">📊</span>Evolución <small class="h-note">(gastos en pesos)</small></h2>
        <div id="${p}-lectura" class="rev-lectura" aria-live="polite"></div>
        <div id="${p}-chart" class="opb"></div>
      </section>
      <section class="card">
        <h2><span class="h-ico" aria-hidden="true">🗓️</span>Historial <small class="h-note">(el más reciente arriba)</small></h2>
        <div id="${p}-list"></div>
        <p id="${p}-empty" class="empty">Todavía no cargaste ${titulo.toLowerCase()}. Tocá <strong>Agregar gasto</strong> para cargar el primero.</p>
      </section>
    </div>`;
}
function gNum(v) { return v != null && v !== '' && !isNaN(Number(v)); }
// Diferencia de gastos contra el registro anterior: gastar más se marca en rojo, gastar menos en verde.
function gDifHtml(r, prev) {
  if (!prev || !gNum(r.total) || !gNum(prev.total)) return '';
  const n = Number(r.total) - Number(prev.total);
  return `<span class="hab-dif ${clsDif(-n)}">${n ? fmtDif(n, 'ARS') : 'Sin cambios'}</span>`;
}
function renderGastos() {
  for (const g of GASTOS) {
    const { key: k, id: p } = g;
    const rs = gastosOrdenados(k);
    $(`#${p}-sel-monto`).textContent = rs.length ? money(rs[0].total, 'ARS') : 'Sin datos';
    $(`#${p}-empty`).hidden = rs.length > 0;
    renderGResumen(g, rs);
    renderGGrafico(p, rs);

    $(`#${p}-list`).innerHTML = historialHtml(p, rs.map((r, i) => ({ r, prev: rs[i + 1] })), f => f.r.fecha, ({ r, prev }) => filaHistHtml({
      attr: 'g', id: r.id, titulo: fmtDate(r.fecha), valor: money(r.total, 'ARS'), nota: prev ? 'Diferencia' : '', dif: gDifHtml(r, prev),
    }));
  }
  renderBalance();
}
// Tarjeta principal: último registro y su diferencia con el anterior
function renderGResumen({ id: p, titulo }, rs) {
  const [ult, prev] = rs;
  $(`#${p}-summary`).hidden = !ult;
  if (!ult) { $(`#${p}-summary`).innerHTML = ''; return; }
  $(`#${p}-summary`).innerHTML = `<div class="tile general haberes g-tile"><div class="label">${titulo}</div><div class="value">${money(ult.total, 'ARS')}</div>
    <div class="hab-ult">Último registro · ${fmtDate(ult.fecha)}</div>` +
    (prev ? `<div class="sub"><span><span>Diferencia con el anterior</span>${gDifHtml(ult, prev)}</span></div>` : '') + '</div>';
}
// Gráfico: gastos de los últimos registros, el más nuevo a la derecha
function renderGGrafico(p, rs) {
  const con = rs.filter(r => r.fecha);
  renderBarras(p, con.slice(0, G_MAX_GRAFICO).map((r, i) => ({
    v: r.total, txt: `${Number(r.fecha.slice(8))}<br>${mesCorto(r.fecha)}`, aria: `${fmtDate(r.fecha)}: gastos ${money(r.total, 'ARS')}`,
    lectura: lecturaHtml(fmtDate(r.fecha), money(r.total, 'ARS'), '', con[i + 1] ? 'Diferencia' : 'Primer registro', gDifHtml(r, con[i + 1])),
  })).reverse());
}
function elegirGrupoGastos(p) {
  for (const { id } of GASTOS) {
    $(`#${id}-sel`).setAttribute('aria-selected', String(id === p));
    $(`#${id}-panel`).hidden = id !== p;
  }
}
function abrirGForm(p, r) {
  const f = $('#g-form');
  f.dataset.grupo = p;
  f.dataset.id = r?.id || '';
  $('#g-fecha').value = r?.fecha || fmtISO(today());
  $('#g-total').value = r ? montoATexto(r.total) : '';
  $('#g-borrar').hidden = !r;
  $('#g-form-titulo').textContent = r ? 'Editar gasto' : 'Nuevo gasto';
  $('#g-form-grupo').textContent = GASTOS.find(g => g.id === p).titulo;
  $('#g-dlg').showModal();
  if (!r) $('#g-total').focus();
}

// ---------- Balance del mes (en Haberes): haberes menos gastos, según el mes de la fecha de cada registro ----------
// Se calcula solo, no guarda nada. Los haberes del mes se suman; de cada grupo de gastos cuenta solo la última
// revisión del mes, porque cada registro de gastos ya trae el total a esa fecha.
const GASTOS_BALANCE = ['gastos', 'gastosAnto']; // grupos de GASTOS que se restan
function sumarPorMes(registros, campo) {
  const porMes = new Map();
  for (const r of registros || []) if (r.fecha) {
    const k = r.fecha.slice(0, 7);
    const m = porMes.get(k) || { total: 0, n: 0 };
    m.total += Number(r[campo]) || 0;
    m.n++;
    porMes.set(k, m);
  }
  return porMes;
}
function ultimoPorMes(ordenados, campo) { // ordenados: del más reciente al más viejo
  const porMes = new Map();
  for (const r of ordenados) if (r.fecha) {
    const k = r.fecha.slice(0, 7);
    if (!porMes.has(k)) porMes.set(k, { total: Number(r[campo]) || 0, fecha: r.fecha });
  }
  return porMes;
}
function renderBalance() {
  const haberes = sumarPorMes(state.haberes, 'monto');
  const grupos = GASTOS.filter(g => GASTOS_BALANCE.includes(g.key)).map(g => ({ titulo: g.titulo, porMes: ultimoPorMes(gastosOrdenados(g.key), 'total') }));
  const meses = ultimosMeses(new Set([haberes, ...grupos.map(g => g.porMes)].flatMap(m => [...m.keys()])));
  $('#bal-card').hidden = !meses.length;
  const items = meses.map(k => {
    const hab = haberes.get(k), gastos = grupos.map(g => g.porMes.get(k));
    // Sin haberes o sin ningún gasto el resultado engañaría: se avisa qué falta en lugar de mostrarlo
    const falta = [!hab && 'haberes', !gastos.some(Boolean) && 'gastos'].filter(Boolean).join(' y ');
    const v = falta ? 0 : Math.round((hab.total - gastos.reduce((t, g) => t + (g?.total || 0), 0)) * 100) / 100;
    const txt = falta ? `Falta cargar ${falta}` : fmtDif(v, 'ARS');
    const fila = (titulo, m, signo) => `<span class="hab-linea"><span class="hab-fecha">${titulo}${m?.n > 1 ? ` (suma&nbsp;de&nbsp;${m.n})` : m?.fecha ? ` (al&nbsp;${fmtDate(m.fecha)})` : ''}</span><span class="bal-monto">${m ? signo + money(m.total, 'ARS') : 'Sin cargar'}</span></span>`;
    return { v, cls: clsDif(v), txt: mesCorto(k), aria: `${fmtMes(k)}: ${txt}`,
      lectura: `<span class="bal-mes"><span class="mes-cap">${fmtMes(k)}</span>${k === mesActual() ? ' · mes en curso' : ''}</span>` +
        fila('Haberes', hab, '') + grupos.map((g, i) => fila(g.titulo, gastos[i], '−')).join('') +
        `<span class="hab-linea bal-total"><span>${falta ? 'Balance' : v < 0 ? 'Te faltó' : 'Te quedó'}</span>${falta ? `<span class="hab-fecha">${txt}</span>` : `<strong class="${clsDif(v)}">${money(Math.abs(v), 'ARS')}</strong>`}</span>` };
  });
  $('#bal-lectura').innerHTML = items.length ? items[items.length - 1].lectura : '';
  renderBarras('bal', items);
}

// ---------- Bancos (Ciudad y Galicia): cuentas cargadas a mano con ingresos, egresos y el saldo que muestra el banco ----------
// Cada banco guarda sus cuentas en state[key]: [{id, nombre, ingresos, egresos, saldoFinal?, fecha?, pantalla?}]
const BANCOS_MANUALES = [
  { key: 'ciudad', nombre: 'Banco Ciudad' },
  { key: 'galicia', nombre: 'Banco Galicia' },
];
function cdNum(v) { return v != null && v !== '' && !isNaN(Number(v)); }
// El saldo final de cada cuenta se calcula solo: ingresos − egresos.
function cdSaldo(c) { return (Number(c.ingresos) || 0) - (Number(c.egresos) || 0); }
function cdDifHtml(n) { return `<span class="${clsDif(n)}">${fmtDif(n, 'ARS')}</span>`; }
const bq = (k, sel) => $(`#${k}-${sel}`);
function htmlBanco({ key: k, nombre }) {
  return `<section class="card banco" data-banco="${k}">
      <h2><span class="h-ico" aria-hidden="true">🏦</span>${nombre} <small class="h-note">(cargado a mano)</small></h2>
      <ul id="${k}-list" class="cd-list"></ul>
      <p id="${k}-empty" class="empty">Todavía no cargaste cuentas del ${nombre}.</p>
      <button type="button" id="${k}-nueva" class="cd-nueva">＋ Agregar cuenta</button>
    </section>`;
}
function totalesBanco(cs) {
  const conPant = cs.filter(c => cdNum(c.pantalla) && cdSaldo(c) != null);
  const pant = conPant.reduce((t, c) => t + Number(c.pantalla), 0);
  return {
    ing: cs.reduce((t, c) => t + (Number(c.ingresos) || 0), 0),
    egr: cs.reduce((t, c) => t + (Number(c.egresos) || 0), 0),
    saldo: cs.reduce((t, c) => t + (cdSaldo(c) || 0), 0), sinSaldo: cs.filter(c => cdSaldo(c) == null).length,
    nPant: conPant.length, pant, difPant: pant - conPant.reduce((t, c) => t + cdSaldo(c), 0),
  };
}
// Tarjeta de cada banco: saldo final (ingresos − egresos) y lo que muestra el banco
function tileBanco(k, nombre, n, d) {
  return `<div class="tile moneda" data-moneda="${k}"><div class="label">${nombre} · ${n} ${n === 1 ? 'cuenta' : 'cuentas'}</div>` +
    `<div class="value">${money(d.ing - d.egr, 'ARS')}</div><div class="sub">` +
    `<span><span>Ingresos</span><span>${money(d.ing, 'ARS')}</span></span>` +
    `<span><span>Egresos</span><span>${money(d.egr, 'ARS')}</span></span>` +
    (d.nPant ? `<span><span>Saldo en pantalla${d.nPant < n ? ` (${d.nPant} de ${n})` : ''}</span><span>${money(d.pant, 'ARS')}</span></span>` +
      `<span><span>Diferencia (pantalla − saldo final)</span>${cdDifHtml(d.difPant)}</span>` : '') +
    `</div></div>`;
}
function renderBanco({ key: k }) {
  const cs = state[k] || [];
  bq(k, 'empty').hidden = cs.length > 0;
  ponerLista(bq(k, 'list'), cs.map(c => {
    const saldo = cdSaldo(c);
    const tieneSaldo = saldo != null;
    const saldoHtml = tieneSaldo ? money(saldo, 'ARS') : '<span class="sin-cotiz">Sin cargar</span>';
    const pant = cdNum(c.pantalla);
    const dif = pant && tieneSaldo ? Number(c.pantalla) - saldo : null;
    return `<li class="cd-item" data-cd="${c.id}">
      <div class="cd-cuenta">
        <div class="cr-head"><div class="badge" aria-hidden="true">🏦</div>
          <div class="main"><div class="name">${botonAbrir(c.nombre)}</div><div class="meta">Saldo final</div></div>
          <div class="cr-monto">${saldoHtml}</div></div>
        <div class="cr-filas">
          ${filaCripto('Ingresos', `<span class="cd-ing">${money(c.ingresos, 'ARS')}</span>`)}
          ${filaCripto('Egresos', `<span class="cd-egr">${money(c.egresos, 'ARS')}</span>`)}
        </div>
      </div>
      <div class="cd-rev">
        <div class="cd-rev-tit">Revisión en el banco</div>
        <div class="cr-filas">
          ${filaCripto('Fecha', c.fecha ? fmtDate(c.fecha) : '<span class="sin-cotiz">Sin fecha</span>')}
          ${filaCripto('Saldo en pantalla', pant ? money(c.pantalla, 'ARS') : '<span class="sin-cotiz">Sin cargar</span>')}
          ${dif != null ? filaCripto('Diferencia', dif === 0 ? '<span class="cd-ok">✓ Coincide</span>' : cdDifHtml(dif)) : ''}
        </div>
      </div>
    </li>`;
  }).join(''));
}
function sumaBanco(k) {
  const cs = state[k] || [];
  return { ing: cs.reduce((t, c) => t + (Number(c.ingresos) || 0), 0), egr: cs.reduce((t, c) => t + (Number(c.egresos) || 0), 0) };
}
function renderBancos() {
  for (const b of BANCOS_MANUALES) renderBanco(b);
  // Arriba: saldo final de ambos bancos, con los ingresos y debajo los egresos; después, una tarjeta por banco
  const con = BANCOS_MANUALES.filter(b => (state[b.key] || []).length);
  const hay = con.length > 0;
  const ing = con.reduce((t, b) => t + sumaBanco(b.key).ing, 0), egr = con.reduce((t, b) => t + sumaBanco(b.key).egr, 0);
  $('#bancos-summary').innerHTML = !hay ? '' : `<div class="tile general bancos"><div class="label">Saldo final de ambos bancos</div><div class="value">${money(ing - egr, 'ARS')}</div>
    <div class="hab-ult">Ingresos − egresos</div><div class="sub">` +
    `<span><span>Ingresos de ambos bancos</span><span>${money(ing, 'ARS')}</span></span>` +
    `<span><span>Egresos de ambos bancos</span><span>${money(egr, 'ARS')}</span></span></div></div>`;
  $('#bancos-tiles').innerHTML = con.map(b => tileBanco(b.key, b.nombre, state[b.key].length, totalesBanco(state[b.key]))).join('');
  renderBancosMeses(hay);
}

// ---------- Bancos: diferencia (ingresos − egresos) por mes, de cada banco y de ambos ----------
// state.bancosMeses: [{id, mes: 'AAAA-MM', ciudad: {ing, egr}, galicia: {ing, egr}}]
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
function fmtMes(m) { const [y, n] = (m || '').split('-'); return n ? `${MESES[Number(n) - 1]} ${y}` : '—'; }
function mesActual() { return fmtISO(today()).slice(0, 7); }
function mesesOrdenados() { return [...(state.bancosMeses || [])].sort((a, b) => (b.mes || '').localeCompare(a.mes || '')); }
function difMesBanco(r, k) { const d = r[k] || {}; return (Number(d.ing) || 0) - (Number(d.egr) || 0); }
function renderBancosMeses(hayCuentas) {
  const guardados = mesesOrdenados();
  $('#bm-acciones').hidden = !hayCuentas && !guardados.length;
  $('#btn-bm-guardar').hidden = !hayCuentas;
  $('#bm-card').hidden = !hayCuentas && !guardados.length;
  const hoy = mesActual();
  const filas = [];
  if (hayCuentas && !guardados.some(r => r.mes === hoy)) {
    const r = { actual: true, mes: hoy };
    for (const b of BANCOS_MANUALES) r[b.key] = sumaBanco(b.key);
    filas.push(r);
  }
  filas.push(...guardados);
  $('#btn-bm-guardar').textContent = guardados.some(r => r.mes === hoy) ? 'Actualizar el mes actual' : 'Guardar mes actual';
  const totalMes = r => BANCOS_MANUALES.reduce((t, b) => t + difMesBanco(r, b.key), 0);
  $('#bm-list').innerHTML = historialHtml('bm', filas, r => r.mes, r => {
    const total = totalMes(r);
    return filaHistHtml({
      attr: r.actual ? '' : 'bm', id: r.id, titulo: `<span class="mes-cap">${fmtMes(r.mes)}</span>`, valor: fmtDif(total, 'ARS'), cls: clsDif(total),
      nota: r.actual ? 'Mes actual, sin guardar' : '',
      extra: BANCOS_MANUALES.map(b => {
        const d = r[b.key] || {}, n = difMesBanco(r, b.key);
        return `<span class="bm-banco" data-banco="${b.key}"><span>${b.nombre}<small>Ingresos ${money(d.ing, 'ARS')}</small><small>Egresos ${money(d.egr, 'ARS')}</small></span><span class="${clsDif(n)}">${fmtDif(n, 'ARS')}</span></span>`;
      }).join(''),
    });
  });
  const porMes = new Map(filas.filter(r => r.mes).map(r => [r.mes, r]));
  renderBarras('bm', ultimosMeses(porMes.keys()).map(k => {
    const r = porMes.get(k);
    const v = r ? totalMes(r) : 0;
    const txt = r ? fmtDif(v, 'ARS') : 'Sin cargar';
    return { v, cls: clsDif(v), actual: r?.actual, txt: mesCorto(k), aria: `${fmtMes(k)}: ${txt}`,
      lectura: lecturaHtml(fmtMes(k), txt, clsDif(v), r?.actual ? 'Mes actual, sin guardar' : r ? 'Ingresos − egresos' : '', '') };
  }));
}
function abrirBmForm(r) {
  $('#bm-form').dataset.id = r?.id || '';
  $('#bm-mes').value = r?.mes || '';
  for (const b of BANCOS_MANUALES) {
    $(`#bm-${b.key}-ing`).value = r && r[b.key] ? montoATexto(r[b.key].ing) : '';
    $(`#bm-${b.key}-egr`).value = r && r[b.key] ? montoATexto(r[b.key].egr) : '';
  }
  $('#bm-borrar').hidden = !r;
  $('#bm-form-titulo').textContent = r ? 'Editar mes' : 'Cargar un mes anterior';
  $('#bm-dlg').showModal();
  if (!r) $('#bm-mes').focus();
}
function guardarMes(r) {
  state.bancosMeses = (state.bancosMeses || []).filter(x => x.id !== r.id && x.mes !== r.mes);
  state.bancosMeses.push(r);
  save();
  renderBancosMeses(BANCOS_MANUALES.some(b => (state[b.key] || []).length));
}
function abrirCdForm(k, c) {
  $('#cd-form').dataset.banco = k;
  $('#cd-form').dataset.id = c?.id || '';
  $('#cd-form-banco').textContent = BANCOS_MANUALES.find(b => b.key === k).nombre;
  $('#cd-nombre').value = c?.nombre || '';
  $('#cd-ingresos').value = c && cdNum(c.ingresos) ? montoATexto(c.ingresos) : '';
  $('#cd-egresos').value = c && cdNum(c.egresos) ? montoATexto(c.egresos) : '';
  $('#cd-fecha').value = c ? (c.fecha || '') : fmtISO(today());
  $('#cd-pantalla').value = c && cdNum(c.pantalla) ? montoATexto(c.pantalla) : '';
  $('#cd-borrar').hidden = !c;
  $('#cd-form-titulo').textContent = c ? 'Editar cuenta' : 'Nueva cuenta';
  updateCdCalc();
  $('#cd-dlg').showModal();
  if (!c) $('#cd-nombre').focus();
}
function updateCdCalc() {
  // Saldo final automático y, si se cargó lo que muestra el banco, la diferencia: saldo en pantalla − saldo final
  const saldo = parseMonto($('#cd-ingresos').value) - parseMonto($('#cd-egresos').value);
  $('#cd-saldo').value = money(saldo, 'ARS');
  const out = $('#cd-calc');
  const hay = $('#cd-pantalla').value.trim();
  out.hidden = !hay;
  if (!hay) return;
  const d = Math.round((parseMonto($('#cd-pantalla').value) - saldo) * 100) / 100;
  out.textContent = d === 0 ? 'El saldo final coincide con la pantalla' : `Diferencia con la pantalla: ${fmtDif(d, 'ARS')}`;
}

// ---------- Revisión anterior ----------
// Saldo de la revisión anterior: se carga a mano, en la moneda del concepto, y se compara con el monto actual.
function cargoAnterior(c) { return c.saldoAnterior != null && c.saldoAnterior !== '' && !isNaN(Number(c.saldoAnterior)); }
// Cripto, y plazo fijo, FCI y cuenta (caja de ahorro) en moneda extranjera: el saldo anterior va en pesos y se compara contra monto × cotización
function antEnPesos(c) { return esCripto(c) || pfEnPesos(c) || (c.tipo === 'cuenta' && !!c.moneda && c.moneda !== 'ARS'); }
// Saldo anterior que quedó en dólares o euros de una versión previa: pasa a pesos con la cotización del concepto.
// Lo que se haya cargado después en pesos tiene prioridad. Devuelve si cambió algo.
function convertirAntPendiente(c) {
  const p = c.antPendiente;
  if (!p) return false;
  const sirve = antEnPesos(c) && c.moneda === p.moneda && !cargoAnterior(c);
  if (sirve && !tieneCotizacion(c)) return false;
  delete c.antPendiente;
  if (!sirve) return true;
  if (p.moneda === 'USD' && !cargoAnteriorUsd(c)) c.saldoAnteriorUsd = p.monto;
  const aPesos = n => Math.round(enPesos(c, n) * 100) / 100;
  c.saldoAnterior = aPesos(p.monto);
  // El último pase de montos se convierte igual, para que se pueda seguir deshaciendo
  for (const k of state.pase?.cambios || []) {
    if (k.usd || k.id !== c.id || k.moneda !== p.moneda || k.ahora !== p.monto) continue;
    Object.assign(k, { moneda: 'ARS', antes: k.antes == null ? null : aPesos(k.antes), ahora: c.saldoAnterior });
  }
  return true;
}
function monedaAnt(c) { return antEnPesos(c) ? 'ARS' : c.moneda; }
function tieneAnterior(c) { return cargoAnterior(c) && (!antEnPesos(c) || tieneCotizacion(c)); }
function actualAnt(c) { return antEnPesos(c) ? enPesos(c, Number(c.monto) || 0) : (Number(c.monto) || 0); }
function difAnt(c) { return actualAnt(c) - Number(c.saldoAnterior); }
// Valor de referencia que quedó en pesos de una versión previa: pasa a la moneda del concepto con su cotización.
// Lo que se haya cargado después tiene prioridad. Devuelve si cambió algo.
function convertirRefPendiente(c) {
  if (c.refPendiente == null) return false;
  const sirve = c.moneda !== 'ARS' && !esCripto(c) && !guardaReferencia(c);
  if (sirve && !tieneCotizacion(c)) return false;
  if (sirve) c.referencia = Math.round(c.refPendiente / Number(c.cotizacion) * 100) / 100;
  delete c.refPendiente;
  return true;
}
// Conceptos en dólares que llevan el saldo anterior en pesos: además pueden llevarlo en dólares (saldoAnteriorUsd).
// En el resto de los conceptos en dólares, saldoAnterior ya está en dólares.
function llevaAntUsd(c) { return c.moneda === 'USD' && antEnPesos(c); }
function cargoAnteriorUsd(c) { return c.saldoAnteriorUsd != null && c.saldoAnteriorUsd !== '' && !isNaN(Number(c.saldoAnteriorUsd)); }
function difAntUsd(c) { return Math.round(((Number(c.monto) || 0) - Number(c.saldoAnteriorUsd)) * 100) / 100; }
// El resto de los conceptos en moneda extranjera es al revés: saldoAnterior va en su moneda y además puede llevarlo en pesos (saldoAnteriorPesos)
function llevaAntPesos(c) { return !!c.moneda && c.moneda !== 'ARS' && !antEnPesos(c); }
function cargoAnteriorPesos(c) { return c.saldoAnteriorPesos != null && c.saldoAnteriorPesos !== '' && !isNaN(Number(c.saldoAnteriorPesos)); }
function actualPesos(c) { return Math.round(enPesos(c, Number(c.monto) || 0) * 100) / 100; }
function difAntPesos(c) { return Math.round((actualPesos(c) - Number(c.saldoAnteriorPesos)) * 100) / 100; }
// Renglón debajo del monto de un concepto. En el celular la etiqueta va a la izquierda y el valor a la derecha.
// soloCel: la etiqueta se ve únicamente en el celular.
function renglonHtml(etiqueta, valor, cls = '', soloCel = false) {
  return `<small${cls ? ` class="${cls}"` : ''}><span class="et${soloCel ? ' solo-cel' : ''}">${etiqueta}</span><span class="val">${valor}</span></small>`;
}
function antHtml(c) {
  const linea = (n, moneda, base) => renglonHtml('vs. anterior', fmtDif(n, moneda) + pctDe(n, base), clsDif(n));
  // Primero en la moneda del concepto y después en pesos
  return (llevaAntUsd(c) && cargoAnteriorUsd(c) ? linea(difAntUsd(c), 'USD', c.saldoAnteriorUsd) : '')
    + (tieneAnterior(c) ? linea(difAnt(c), monedaAnt(c), c.saldoAnterior) : '')
    + (llevaAntPesos(c) && cargoAnteriorPesos(c) && tieneCotizacion(c) ? linea(difAntPesos(c), 'ARS', c.saldoAnteriorPesos) : '');
}
function updateAntPesos() {
  const c = readForm();
  const out = $('#ant-pesos-calc');
  const hay = llevaAntPesos(c) && cargoAnteriorPesos(c) && F('monto').value.trim();
  const n = hay && tieneCotizacion(c) ? difAntPesos(c) : 0;
  out.className = `calc ${clsDif(n)}`;
  out.textContent = !hay ? '' : !tieneCotizacion(c) ? 'Cargá la cotización para comparar en pesos.'
    : `Desde la revisión anterior: ${fmtDif(n, 'ARS')}${pctDe(n, c.saldoAnteriorPesos)} (en pesos: ${money(actualPesos(c), 'ARS')} vs. ${money(c.saldoAnteriorPesos, 'ARS')})`;
}
function updateAntUsd() {
  const c = readForm();
  const out = $('#ant-usd-calc');
  const hay = llevaAntUsd(c) && cargoAnteriorUsd(c) && F('monto').value.trim();
  const n = hay ? difAntUsd(c) : 0;
  out.className = `calc ${clsDif(n)}`;
  out.textContent = hay ? `Desde la revisión anterior: ${fmtDif(n, 'USD')}${pctDe(n, c.saldoAnteriorUsd)}` : '';
}
function updateAnt() {
  const c = readForm();
  const out = $('#ant-calc');
  out.className = 'calc';
  if (cargoAnterior(c) && antEnPesos(c) && !tieneCotizacion(c) && F('monto').value.trim()) { out.textContent = 'Cargá la cotización para comparar en pesos.'; return; }
  const pend = state.conceptos.find(x => x.id === c.id)?.antPendiente;
  if (pend && !cargoAnterior(c) && antEnPesos(c) && c.moneda === pend.moneda) { out.textContent = `Tenías cargado ${money(pend.monto, pend.moneda)}: al guardar con la cotización pasa a pesos.`; return; }
  if (!tieneAnterior(c) || !F('monto').value.trim()) { out.textContent = ''; return; }
  const n = difAnt(c);
  const enArs = c.moneda !== 'ARS' && !antEnPesos(c) && tieneCotizacion(c) ? ` ≈ ${fmtDif(enPesos(c, n), 'ARS')}` : '';
  const base = antEnPesos(c) ? ` (en pesos: ${money(actualAnt(c), 'ARS')} vs. ${money(c.saldoAnterior, 'ARS')})` : '';
  out.textContent = `Desde la revisión anterior: ${fmtDif(n, monedaAnt(c))}${pctDe(n, c.saldoAnterior)}${enArs}${base}`;
  if (clsDif(n)) out.classList.add(clsDif(n));
}

// Pasar los montos actuales a "anterior": cada concepto en la moneda en la que guarda su saldo anterior.
// Los que lo llevan en pesos y no tienen cotización no se pueden convertir: quedan como están.
function pasePendiente() {
  const cambios = [], iguales = [], sinCotiz = [];
  for (const c of state.conceptos) {
    const propios = [];
    if ((antEnPesos(c) || llevaAntPesos(c)) && !tieneCotizacion(c)) sinCotiz.push(c);
    if (llevaAntUsd(c)) propios.push({ id: c.id, moneda: 'USD', usd: true, antes: cargoAnteriorUsd(c) ? Number(c.saldoAnteriorUsd) : null, ahora: Math.round((Number(c.monto) || 0) * 100) / 100 });
    if (!antEnPesos(c) || tieneCotizacion(c)) propios.push({ id: c.id, moneda: monedaAnt(c), antes: cargoAnterior(c) ? Number(c.saldoAnterior) : null, ahora: Math.round(actualAnt(c) * 100) / 100 });
    if (llevaAntPesos(c) && tieneCotizacion(c)) propios.push({ id: c.id, moneda: 'ARS', pesos: true, antes: cargoAnteriorPesos(c) ? Number(c.saldoAnteriorPesos) : null, ahora: actualPesos(c) });
    const nuevos = propios.filter(k => k.antes !== k.ahora);
    cambios.push(...nuevos);
    if (propios.length && !nuevos.length) iguales.push(c);
  }
  return { cambios, iguales, sinCotiz };
}
// Campo del concepto que toca cada cambio del pase
function campoPase(k) { return k.usd ? 'saldoAnteriorUsd' : k.pesos ? 'saldoAnteriorPesos' : 'saldoAnterior'; }
// Al deshacer no se tocan los que se corrigieron a mano, cambiaron de moneda o se borraron después del pase
function paseReversible() {
  return (state.pase?.cambios || []).filter(k => {
    const c = state.conceptos.find(x => x.id === k.id);
    if (!c) return false;
    if (k.usd) return llevaAntUsd(c) && cargoAnteriorUsd(c) && Number(c.saldoAnteriorUsd) === k.ahora;
    if (k.pesos) return llevaAntPesos(c) && cargoAnteriorPesos(c) && Number(c.saldoAnteriorPesos) === k.ahora;
    return monedaAnt(c) === k.moneda && cargoAnterior(c) && Number(c.saldoAnterior) === k.ahora;
  });
}
function contar(n) { return n === 1 ? '1 concepto' : `${n} conceptos`; }
function abrirPase() {
  const { cambios, iguales, sinCotiz } = pasePendiente();
  const nombre = c => c.nombre || TIPOS[c.tipo].label;
  $('#pase-lista').innerHTML = cambios.map(k => `<li><span class="pase-nombre">${esc(nombre(state.conceptos.find(c => c.id === k.id)))}</span>
    <span class="pase-montos"><span class="pase-antes">${k.antes == null ? 'Sin anterior' : money(k.antes, k.moneda)}</span><span aria-hidden="true">→</span><span class="solo-lector">pasa a</span><strong>${money(k.ahora, k.moneda)}</strong></span></li>`).join('');
  $('#pase-lista').hidden = !cambios.length;
  $('#pase-texto').textContent = cambios.length
    ? 'El monto de hoy de cada concepto reemplaza a su saldo de la revisión anterior. Los montos actuales no cambian.'
    : iguales.length ? 'No hay nada para pasar: los saldos anteriores ya son iguales a los montos actuales.' : 'No hay nada para pasar todavía.';
  $('#pase-nota').textContent = [
    cambios.length && iguales.length ? `${contar(iguales.length)} sin cambios.` : '',
    sinCotiz.length ? `Sin cotización, no se puede${sinCotiz.length > 1 ? 'n' : ''} pasar a pesos: ${sinCotiz.map(nombre).join(', ')}.` : '',
  ].filter(Boolean).join('\n');
  // La revisión de hoy se guarda junto con el pase, salvo que ya esté guardada: en ese caso se elige
  const deHoy = (state.revisiones || []).find(r => r.fecha === fmtISO(today()));
  const total = Math.round(totalGeneralPesos() * 100) / 100;
  // Con los pasos de la nueva revisión no se ofrece: el total se guarda en el último paso, ya con los montos nuevos
  $('#pase-rev-campo').hidden = !!nuevaRev || !cambios.length || (!!deHoy && Number(deHoy.total) === total);
  $('#pase-rev').checked = !deHoy;
  $('#pase-rev-texto').textContent = `${deHoy ? 'Actualizar' : 'Guardar también'} la revisión de hoy (${money(total, 'ARS')})`;
  const rev = paseReversible();
  $('#pase-ultimo').hidden = !rev.length;
  $('#pase-ultimo-texto').textContent = `Último pase${state.pase?.fecha ? `: ${fmtDate(state.pase.fecha)}` : ''}. Deshacerlo recupera el saldo anterior de ${contar(new Set(rev.map(k => k.id)).size)}; las revisiones guardadas no se tocan.`;
  $('#pase-confirmar').hidden = !cambios.length;
  $('#pase-cancelar').textContent = cambios.length ? 'Cancelar' : 'Cerrar';
  $('#pase-dlg').showModal();
  $('#pase-dlg').scrollTop = 0;
}
function pasarMontos(conRevision) {
  const { cambios } = pasePendiente();
  if (!cambios.length) return;
  for (const k of cambios) state.conceptos.find(c => c.id === k.id)[campoPase(k)] = k.ahora;
  state.pase = { fecha: fmtISO(today()), cambios };
  if (nuevaRev) avanzarNuevaRev('pase');
  if (conRevision) guardarRevisionDeHoy(); else { save(); render(); }
  if (nuevaRev) renderNuevaRev(true);
  toast(conRevision ? 'Montos pasados y revisión guardada' : 'Montos pasados a “anterior”');
}
function deshacerPase() {
  for (const k of paseReversible()) {
    const c = state.conceptos.find(x => x.id === k.id);
    if (k.antes == null) delete c[campoPase(k)]; else c[campoPase(k)] = k.antes;
  }
  delete state.pase;
  if (nuevaRev) guardarNuevaRev({ pase: false, montos: false });
  save();
  render();
  toast('Saldos anteriores recuperados');
}

// Al final de la página: saldo anterior, actual y diferencia de cada concepto, con totales por moneda y en pesos
// Total general actual en pesos: lo que está en pesos + lo convertido con la cotización cargada
function totalGeneralPesos() {
  return state.conceptos.filter(c => c.moneda === 'ARS' || tieneCotizacion(c)).reduce((t, c) => t + montoEnPesos(c), 0);
}
// ---------- Historial de revisiones ----------
// Cada revisión guarda la fecha y el total general en pesos. Se muestran de la más nueva a la más vieja,
// cada una con la diferencia contra la anterior. La de hoy se guarda con el botón; las viejas se pueden cargar a mano.
function porFecha(guardadas) { return [...(guardadas || [])].sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')); }
function revisionesOrdenadas() { return porFecha(state.revisiones); }
function ultimaRevisionAntesDeHoy() {
  const hoy = fmtISO(today());
  return revisionesOrdenadas().find(r => !r.fecha || r.fecha < hoy) || null;
}
// Fila con el total más alto (incluida la actual sin guardar). Si hay empate, la primera que llegó a ese total.
function indiceMaximo(filas) {
  if (filas.length < 2) return -1;
  const cent = r => Math.round(Number(r.total) * 100);
  return filas.reduce((m, r, i) => (cent(r) >= cent(filas[m]) ? i : m), 0);
}
// Guardadas más la actual (si hoy todavía no se guardó), de la más nueva a la más vieja.
// Lo usan Resumen e Intereses (revisiones) y Cripto (saldos). Con actual = null no se agrega la fila de hoy.
function filasConActual(guardadas, actual) {
  const hoy = fmtISO(today());
  const filas = porFecha(guardadas);
  if (actual != null && !filas.some(r => r.fecha === hoy)) filas.unshift({ actual: true, fecha: hoy, total: actual });
  const iMax = indiceMaximo(filas);
  return filas.map((r, i) => ({ ...r, prev: filas[i + 1], max: i === iMax }));
}
// Sin conceptos cargados no hay total de hoy: no se muestra como si fuera cero
function filasRevisiones() { return filasConActual(state.revisiones, state.conceptos.length ? totalGeneralPesos() : null); }
const ESTRELLA = ' <span class="rev-max" role="img" aria-label="Máximo" title="El más alto">⭐</span>';
function difRevHtml(r) {
  if (!r.prev) return '';
  const n = Number(r.total) - Number(r.prev.total);
  return `<span class="hab-dif ${clsDif(n)}">${n ? fmtDif(n, 'ARS') + pctDe(n, r.prev.total) : 'Sin cambios'}</span>`;
}
// ---------- Piezas compartidas por todas las pestañas: historial por año y gráfico de barras ----------
// Historial agrupado por año. El año más nuevo queda abierto y los demás se despliegan al tocarlos.
const aniosAbiertos = {}; // lo que la persona abrió o cerró: { 'rev-2025': true }
function historialHtml(p, filas, anioDe, itemHtml, sumaHtml) {
  const anios = new Map();
  for (const f of filas) {
    const a = (anioDe(f) || '').slice(0, 4);
    if (!anios.has(a)) anios.set(a, []);
    anios.get(a).push(f);
  }
  return [...anios].map(([a, fs], i) => {
    const k = `${p}-${a}`;
    const n = fs.filter(f => !f.actual).length; // la fila de hoy, sin guardar, no se cuenta
    return `<details class="hab-anio" data-anio="${esc(k)}"${aniosAbiertos[k] ?? i === 0 ? ' open' : ''}>
      <summary><span>${esc(a) || 'Sin fecha'}</span><span>${sumaHtml ? sumaHtml(fs) : !n ? '' : n === 1 ? '1 registro' : `${n} registros`}</span></summary>
      <ul>${fs.map(itemHtml).join('')}</ul>
    </details>`;
  }).join('');
}
// Fila de un historial: título y monto arriba, dato secundario y diferencia abajo. Sin attr no se puede tocar (la de hoy, sin guardar).
function filaHistHtml({ attr, id, titulo, max, valor, cls = '', nota = '', dif = '', extra = '' }) {
  const cont = `<span class="hab-linea"><span class="hab-nombre">${titulo}${max ? ESTRELLA : ''}</span><span class="hab-valor ${cls}">${valor}</span></span>` +
    (nota || dif ? `<span class="hab-linea"><span class="hab-fecha">${nota}</span>${dif}</span>` : '') + extra;
  return attr ? `<li><button type="button" class="hab-item" data-${attr}="${esc(id)}">${cont}</button></li>` : `<li><div class="hab-item rev-actual">${cont}</div></li>`;
}
document.addEventListener('click', e => {
  const d = e.target.closest('.hab-anio > summary')?.parentElement;
  if (d) aniosAbiertos[d.dataset.anio] = !d.open;
});

// Barras desde el cero (Haberes, Balance del mes, Bancos, Gastos y Opciones). items: [{v, txt, aria, lectura, cls?, actual?}], el último queda elegido.
const barras = {};
function renderBarras(p, items) {
  barras[p] = items;
  $(`#${p}-chart-card`).hidden = items.length < 2;
  if (items.length < 2) { $(`#${p}-chart`).innerHTML = ''; return; }
  const vs = items.map(x => Number(x.v) || 0);
  const marcas = marcasEje(Math.min(0, ...vs), Math.max(0, ...vs));
  const v1 = marcas[marcas.length - 1], alto = v1 - marcas[0];
  const Y = v => (v1 - v) / alto * 100;
  $(`#${p}-chart`).innerHTML = `<div class="rc-ejey" aria-hidden="true">${marcas.map(v => `<span style="top:${Y(v)}%">${fmtCorto.format(v)}</span>`).join('')}</div>
    <div class="opb-area"><div class="opb-guias" aria-hidden="true">${marcas.map(v => `<i class="rc-guia${v === 0 ? ' cero' : ''}" style="top:${Y(v)}%"></i>`).join('')}</div>
    ${items.map((x, i) => `<button type="button" data-i="${i}" aria-label="${esc(x.aria)}">
        <span class="opb-pista">${vs[i] ? `<span class="opb-barra ${x.cls || ''}${x.actual ? ' actual' : ''}" style="top:${Y(Math.max(vs[i], 0))}%;height:${Math.abs(vs[i]) / alto * 100}%"></span>` : ''}</span>
        <span class="hab-mes">${x.txt}</span></button>`).join('')}</div>`;
  elegirBarra(p, items.length - 1);
}
function elegirBarra(p, i) {
  for (const b of document.querySelectorAll(`#${p}-chart [data-i]`)) b.setAttribute('aria-pressed', String(Number(b.dataset.i) === i));
  $(`#${p}-lectura`).innerHTML = barras[p][i].lectura;
}
function escucharBarras(p) {
  for (const ev of ['click', 'pointerover', 'focusin']) $(`#${p}-chart`).addEventListener(ev, e => {
    const b = e.target.closest('[data-i]');
    if (b) elegirBarra(p, Number(b.dataset.i));
  });
}
function lecturaHtml(titulo, valor, cls, nota, dif) {
  return `<span class="hab-linea"><span class="mes-cap">${titulo}</span><strong class="${cls}">${valor}</strong></span>
    <span class="hab-linea"><span class="hab-fecha">${nota}</span>${dif}</span>`;
}
// Los últimos 12 meses hasta el más nuevo cargado, sin pasar del primero (un mes sin cargar queda vacío)
function ultimosMeses(cargados) {
  const orden = [...cargados].sort();
  const meses = [];
  if (!orden.length) return meses;
  let [y, n] = orden[orden.length - 1].split('-').map(Number);
  while (meses.length < 12) {
    const mes = `${String(y).padStart(4, '0')}-${String(n).padStart(2, '0')}`;
    if (mes < orden[0]) break;
    meses.unshift(mes);
    if (--n === 0) { n = 12; y--; }
  }
  return meses;
}
function mesCorto(mes) { return MESES[Number(mes.slice(5, 7)) - 1].slice(0, 3); }

// Revisiones de Resumen, Cripto e Intereses
function historialPorAnio(filas, attr) {
  return historialHtml(attr, filas, r => r.fecha, r => filaHistHtml({
    attr: r.actual ? '' : attr, id: r.id, titulo: r.fecha ? fmtDate(r.fecha) : 'Sin fecha', max: r.max, valor: money(r.total, 'ARS'),
    nota: r.actual ? 'Hoy, sin guardar' : '', dif: difRevHtml(r),
  }));
}
function renderHistorial() {
  const filas = filasRevisiones();
  $('#revision').hidden = !filas.length;
  const ultima = filas.find(r => !r.actual);
  $('#hist-resumen').textContent = !ultima ? 'Todavía no guardaste ninguna' : ultima.fecha ? `La última es del ${fmtDate(ultima.fecha)}` : 'Guardadas sin fecha';
  $('#btn-pasar-ant').hidden = !state.conceptos.length;
  $('#rev-hist').innerHTML = historialPorAnio(filas, 'rev');
  $('#btn-guardar-rev').textContent = filas.some(r => r.actual) ? 'Guardar revisión de hoy' : 'Actualizar la de hoy';
}

// Gráfico de línea con el total de cada fecha (Resumen: 'rev', Cripto: 'cr', Intereses: 'int', Opciones: 'opa'). El eje horizontal respeta los días entre una y otra.
// La actual sin guardar va con el punto hueco. El eje vertical no arranca en cero para que se noten los cambios.
// Con textos.porMes cada punto es un mes, el eje incluye el cero y total/detalle/pie arman los textos (acumulado de Opciones).
const lineas = {}; // por gráfico: { puntos, elegida, textos }
function marcasEje(min, max) {
  if (min === max) { const m = Math.abs(min) * .05 || 1; min -= m; max += m; }
  const bruto = (max - min) / 3;
  const base = 10 ** Math.floor(Math.log10(bruto));
  const paso = [1, 2, 2.5, 5, 10].map(k => k * base).find(p => p >= bruto);
  const desde = Math.floor(min / paso), hasta = Math.ceil(max / paso);
  return Array.from({ length: hasta - desde + 1 }, (_, i) => (desde + i) * paso);
}
function marcasFecha(t0, t1, porMes) {
  const meses = [];
  const d = new Date(t0);
  let y = d.getUTCFullYear(), m = d.getUTCMonth() + (d.getUTCDate() > 1 ? 1 : 0);
  for (let t; (t = Date.UTC(y, m, 1)) <= t1; m++) meses.push(t);
  if (meses.length < 3 && !porMes) return [t0, t1].map(t => ({ t, txt: fmtDate(fmtISO(t)).slice(0, 5) }));
  const cada = Math.ceil(meses.length / 5);
  const variosAnios = new Date(t0).getUTCFullYear() !== new Date(t1).getUTCFullYear();
  return meses.filter((_, i) => (meses.length - 1 - i) % cada === 0).map(t => {
    const f = new Date(t);
    return { t, txt: MESES[f.getUTCMonth()].slice(0, 3) + (variosAnios ? ` ${String(f.getUTCFullYear()).slice(2)}` : '') };
  });
}
const fmtCorto = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 2 });
function renderLinea(p, filas, textos) {
  const ps = filas.filter(r => r.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha));
  lineas[p] = { puntos: ps, elegida: 0, textos };
  $(`#${p}-chart-card`).hidden = ps.length < 2;
  if (ps.length < 2) { $(`#${p}-chart`).innerHTML = ''; return; }
  const t0 = parseDate(ps[0].fecha), t1 = parseDate(ps[ps.length - 1].fecha);
  const totales = ps.map(r => Number(r.total) || 0);
  const marcas = marcasEje(Math.min(...totales, ...(textos.porMes ? [0] : [])), Math.max(...totales, ...(textos.porMes ? [0] : [])));
  const v0 = marcas[0], v1 = marcas[marcas.length - 1];
  const X = t => (t - t0) / ((t1 - t0) || 1) * 100;
  const Y = v => (v1 - v) / (v1 - v0) * 100;
  ps.forEach((r, i) => { r.x = X(parseDate(r.fecha)); r.y = Y(totales[i]); });
  const tramo = rs => `M${rs.map(r => `${r.x.toFixed(2)} ${r.y.toFixed(2)}`).join('L')}`;
  const guardadas = ps.filter(r => !r.actual);
  const iAct = ps.findIndex(r => r.actual);
  $(`#${p}-chart`).classList.toggle('muchas', ps.length > 20);
  $(`#${p}-chart`).innerHTML = `<div class="rc-ejey" aria-hidden="true">${marcas.map(v => `<span style="top:${Y(v)}%">${fmtCorto.format(v)}</span>`).join('')}</div>
    <div class="rc-area">
      ${marcas.map(v => `<i class="rc-guia${textos.porMes && v === 0 ? ' cero' : ''}" style="top:${Y(v)}%"></i>`).join('')}
      <i class="rc-cursor"></i>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        ${guardadas.length > 1 ? `<path d="${tramo(guardadas)}"/>` : ''}
        ${iAct > 0 ? `<path class="rc-sin-guardar" d="${tramo(ps.slice(iAct - 1, iAct + 1))}"/>` : ''}
      </svg>
      ${ps.map(r => `<i class="rc-punto${r.actual ? ' actual' : ''}" style="left:${r.x}%;top:${r.y}%"></i>`).join('')}
      ${ps.filter(r => r.max).map(r => `<span class="rc-max" aria-hidden="true" style="left:${r.x}%;top:${r.y}%">⭐</span>`).join('')}
      ${marcasFecha(t0, t1, textos.porMes).map(({ t, txt }) => `<span class="rc-fecha" aria-hidden="true" style="left:${X(t)}%">${txt}</span>`).join('')}
    </div>`;
  const ini = ps[0], n = totales[totales.length - 1] - totales[0];
  $(`#${p}-desde`).hidden = ps.length < 3;
  $(`#${p}-desde`).innerHTML = textos.pie ? textos.pie() : `<span>${textos.desde} (${fmtDate(ini.fecha)})</span><span class="hab-dif ${clsDif(n)}">${n ? fmtDif(n, 'ARS') + pctDe(n, ini.total) : 'Sin cambios'}</span>`;
  elegirPunto(p, ps.length - 1);
}
function elegirPunto(p, i) {
  const r = lineas[p].puntos[i];
  if (!r) return;
  const { textos } = lineas[p];
  lineas[p].elegida = i;
  document.querySelectorAll(`#${p}-chart .rc-punto`).forEach((el, j) => el.classList.toggle('elegida', j === i));
  $(`#${p}-chart .rc-cursor`).style.left = `${r.x}%`;
  const fecha = textos.porMes ? `<span class="mes-cap">${fmtMes(r.fecha.slice(0, 7))}</span>` : `<span>${fmtDate(r.fecha)}${r.max ? ESTRELLA : ''}</span>`;
  const detalle = textos.detalle ? textos.detalle(r) : `<span class="hab-fecha">${r.actual ? 'Hoy, sin guardar' : r.prev ? textos.vs : textos.primera}</span>${difRevHtml(r)}`;
  $(`#${p}-lectura`).innerHTML = `<span class="hab-linea">${fecha}<strong>${textos.total ? textos.total(r) : money(r.total, 'ARS')}</strong></span>
    <span class="hab-linea">${detalle}</span>`;
}
function abrirRevForm(r) {
  $('#rev-form').dataset.id = r?.id || '';
  $('#rev-fecha').value = r?.fecha || '';
  $('#rev-total').value = r ? montoATexto(r.total) : '';
  $('#rev-borrar').hidden = !r;
  $('#rev-form-titulo').textContent = r ? 'Editar revisión' : 'Cargar una revisión anterior';
  $('#rev-dlg').showModal();
  if (!r) $('#rev-total').focus();
}
function guardarRevisionDeHoy() {
  const hoy = fmtISO(today());
  const prev = (state.revisiones || []).find(r => r.fecha === hoy);
  guardarRevision({ id: prev?.id || uid(), fecha: hoy, total: Math.round(totalGeneralPesos() * 100) / 100 });
}
function guardarRevision(rev) {
  state.revisiones = (state.revisiones || []).filter(r => r.id !== rev.id && !(rev.fecha && r.fecha === rev.fecha));
  state.revisiones.push(rev);
  save();
  render();
}

function renderRevision() {
  // Debajo de las revisiones no se muestra nada más (sin detalle por concepto).
  renderHistorial();
  renderLinea('rev', filasRevisiones(), { primera: 'Primera revisión', vs: 'Vs. la anterior', desde: 'Desde la primera' });
  const ps = lineas.rev.puntos;
  const n = ps.length > 1 ? Number(ps[ps.length - 1].total) - Number(ps[0].total) : 0;
  $('#rev-resumen').innerHTML = ps.length > 1 ? `<span class="${clsDif(n)}">${n ? fmtDif(n, 'ARS') : 'Sin cambios'}</span> desde el ${fmtDate(ps[0].fecha)}` : '';
}

// ---------- Metas de ahorro (en Resumen): objetivo, cuánto hay y cuánto falta ----------
// state.metas: [{id, nombre, objetivo, moneda: 'ARS'|'USD', origen, conceptos?: [ids], ahorrado?, fecha?}]
// origen: 'total' (todos los conceptos), 'conceptos' (los elegidos) o 'mano' (ahorrado, cargado a mano)
function conceptosDeMeta(m) {
  if (m.origen === 'total') return state.conceptos;
  if (m.origen === 'conceptos') return state.conceptos.filter(c => (m.conceptos || []).includes(c.id));
  return [];
}
// Monto de un concepto en la moneda de la meta; null si falta la cotización para convertirlo
function montoEnMoneda(c, moneda) {
  if (c.moneda === moneda) return Number(c.monto) || 0;
  if (c.moneda !== 'ARS' && !tieneCotizacion(c)) return null;
  if (moneda === 'ARS') return montoEnPesos(c);
  const dolar = cotizVigente('usd');
  return dolar ? montoEnPesos(c) / dolar.valor : null;
}
function avanceMeta(m) {
  const montos = conceptosDeMeta(m).map(c => montoEnMoneda(c, m.moneda));
  const hay = m.origen === 'mano' ? Number(m.ahorrado) || 0 : montos.reduce((t, n) => t + (n || 0), 0);
  const falta = Math.max(Math.round((Number(m.objetivo) - hay) * 100) / 100, 0);
  // Hacia abajo: 99,9% no se muestra como 100% si todavía falta
  const pct = falta ? Math.min(Math.max(Math.floor(hay / Number(m.objetivo) * 100), 0), 99) : 100;
  return { hay, falta, pct, sinCotiz: montos.filter(n => n == null).length };
}
function plazoMeta(m, falta) {
  if (!m.fecha) return '';
  if (!falta) return `Para el ${fmtDate(m.fecha)}`;
  const d = daysBetween(fmtISO(today()), m.fecha);
  if (d < 0) return `La fecha era el ${fmtDate(m.fecha)}`;
  const meses = Math.floor(d / 30.4375);
  const cuando = d === 0 ? 'es hoy' : meses < 2 ? `${d === 1 ? 'queda 1 día' : `quedan ${d} días`}` : `quedan ${meses} meses`;
  return `Para el ${fmtDate(m.fecha)}: ${cuando}${meses < 2 ? '' : `, unos ${money(falta / meses, m.moneda)} por mes`}`;
}
function notaMeta(m, sinCotiz) {
  if (m.origen === 'conceptos' && !conceptosDeMeta(m).length) return 'Los conceptos de esta meta ya no están. Tocala para elegir otros.';
  if (!sinCotiz) return '';
  return `${sinCotiz === 1 ? 'Hay 1 concepto que no se cuenta' : `Hay ${sinCotiz} conceptos que no se cuentan`} porque falta la cotización.`;
}
function renderMetas() {
  const metas = state.metas || [];
  $('#metas-empty').hidden = !!metas.length;
  $('#metas-ayuda').hidden = !metas.length;
  $('#metas-resumen').textContent = metas.length ? metas.map(m => `${m.nombre} ${avanceMeta(m).pct}%`).join(' · ') : 'Poné un objetivo y mirá cuánto falta';
  $('#metas-list').innerHTML = metas.map(m => {
    const { hay, falta, pct, sinCotiz } = avanceMeta(m);
    const plazo = plazoMeta(m, falta), nota = notaMeta(m, sinCotiz);
    return `<li><button type="button" class="meta-item" data-meta="${esc(m.id)}">
      <span class="itg-linea"><span class="itg-nombre">${esc(m.nombre)}</span><span class="pill">${pct}%</span></span>
      <span class="crg-pista itg-total" aria-hidden="true"><i class="itg-barra" style="width:${pct}%"></i></span>
      <span class="hab-linea meta-falta">${falta ? `<span>Te falta</span><strong>${money(falta, m.moneda)}</strong>` : '<strong class="gana">🎉 ¡Llegaste a la meta!</strong>'}</span>
      <span class="meta-pie">Tenés ${money(hay, m.moneda)} de ${money(m.objetivo, m.moneda)}</span>
      ${plazo ? `<span class="meta-pie">${plazo}</span>` : ''}${nota ? `<span class="meta-pie meta-aviso">${nota}</span>` : ''}
    </button></li>`;
  }).join('');
  // Si dos metas miran los mismos conceptos, juntas parecen más ahorro del que hay
  const ids = metas.flatMap(m => conceptosDeMeta(m).map(c => c.id));
  $('#metas-nota').hidden = new Set(ids).size === ids.length;
}
// Lo que hay en el formulario, como meta
function leerMeta() {
  const origen = $('#meta-origen').value;
  const m = { id: $('#meta-form').dataset.id || uid(), nombre: $('#meta-nombre').value.trim(), objetivo: parseMonto($('#meta-objetivo').value), moneda: $('#meta-moneda').value, origen };
  if (origen === 'conceptos') m.conceptos = [...$('#meta-conceptos').querySelectorAll('input:checked')].map(i => i.value);
  if (origen === 'mano') m.ahorrado = parseMonto($('#meta-ahorrado').value);
  if ($('#meta-fecha').value) m.fecha = $('#meta-fecha').value;
  return m;
}
function errorMeta(m) {
  if (!m.nombre) return 'Poné un nombre para la meta.';
  if (!(m.objetivo > 0)) return 'Poné un objetivo mayor que cero.';
  if (m.origen === 'conceptos' && !m.conceptos.length) return 'Elegí al menos un concepto.';
  return '';
}
function updateMetaCalc() {
  const m = leerMeta();
  $('#meta-conceptos-campo').hidden = m.origen !== 'conceptos';
  $('#meta-ahorrado-campo').hidden = m.origen !== 'mano';
  $('#meta-error').textContent = '';
  if (!(m.objetivo > 0) || (m.origen === 'conceptos' && !m.conceptos.length)) { $('#meta-calc').textContent = ''; return; }
  const { hay, falta, pct, sinCotiz } = avanceMeta(m);
  $('#meta-calc').textContent = [`Tenés ${money(hay, m.moneda)} (${pct}%). ${falta ? `Te falta ${money(falta, m.moneda)}.` : '¡Ya llegaste!'}`, plazoMeta(m, falta), notaMeta(m, sinCotiz)].filter(Boolean).join('\n');
}
function abrirMetaForm(m) {
  const hayConceptos = !!state.conceptos.length;
  $('#meta-form').dataset.id = m?.id || '';
  $('#meta-form-titulo').textContent = m ? 'Editar meta' : 'Nueva meta';
  $('#meta-nombre').value = m?.nombre || '';
  $('#meta-moneda').value = m?.moneda || 'ARS';
  $('#meta-objetivo').value = m ? montoATexto(m.objetivo) : '';
  $('#meta-origen').value = m?.origen || (hayConceptos ? 'total' : 'mano');
  $('#meta-conceptos').innerHTML = hayConceptos
    ? state.conceptos.map(c => `<label class="check"><input type="checkbox" value="${esc(c.id)}"${(m?.conceptos || []).includes(c.id) ? ' checked' : ''}><span class="meta-concepto"><span>${esc(c.nombre || TIPOS[c.tipo].label)}</span><span>${money(c.monto, c.moneda)}</span></span></label>`).join('')
    : '<p class="cot-estado">Todavía no cargaste conceptos.</p>';
  $('#meta-ahorrado').value = m?.ahorrado ? montoATexto(m.ahorrado) : '';
  $('#meta-fecha').value = m?.fecha || '';
  $('#meta-borrar').hidden = !m;
  updateMetaCalc();
  $('#meta-dlg').showModal();
  $('#meta-dlg').scrollTop = 0;
  if (!m) $('#meta-nombre').focus();
}

// Valor de referencia de Cripto: en pesos, contra monto × cotización. Se guarda en capitalInicial, el nombre que tenía
// antes en la app, para que lo ya cargado y las copias de seguridad sigan sirviendo.
// Inversiones Online ya no lo usa: normalizar() pasa lo que tenía cargado a la referencia.
function cargoCapital(c) { return !!TIPOS[c.tipo]?.capital && c.capitalInicial != null && c.capitalInicial !== '' && !isNaN(Number(c.capitalInicial)); }
function tieneCapital(c) { return cargoCapital(c) && tieneCotizacion(c); }
function montoEnPesos(c) { return c.moneda === 'ARS' ? (Number(c.monto) || 0) : enPesos(c, Number(c.monto) || 0); }
function difCap(c) { return montoEnPesos(c) - Number(c.capitalInicial); }
function pctDe(n, base) { return Number(base) ? ` (${(n / Number(base) * 100).toLocaleString('es-AR', { maximumFractionDigits: 2, signDisplay: 'exceptZero' }).replace('-', '−')}%)` : ''; }

// Ganancia o pérdida total en pesos (pesos + moneda extranjera con cotización + cripto)
function difGeneralHtml() {
  const conRef = state.conceptos.filter(c => cargoReferencia(c) && (c.moneda === 'ARS' || tieneCotizacion(c)));
  const conCap = state.conceptos.filter(tieneCapital);
  if (!conRef.length && !conCap.length) return '';
  const n = conRef.reduce((t, c) => t + difEnPesos(c), 0) + conCap.reduce((t, c) => t + difCap(c), 0);
  return `<span><span>Ganancia / pérdida (vs. referencia)</span><span class="${clsDif(n)}">${fmtDif(n, 'ARS')}</span></span>`;
}

// Debajo del total: cuánto cambió desde la última revisión guardada
function difTotalAntHtml() {
  const ant = ultimaRevisionAntesDeHoy();
  if (!ant) return '';
  const n = totalGeneralPesos() - Number(ant.total);
  return `<div class="sub gen-dif"><span><span class="hab-dif ${clsDif(n)}">${n ? fmtDif(n, 'ARS') + pctDe(n, ant.total) : 'Sin cambios'}</span>` +
    `<span class="gen-desde">${ant.fecha ? `desde el ${fmtDate(ant.fecha)}` : 'desde la revisión anterior'}</span></span></div>`;
}

function renderSummary() {
  const porMoneda = {};
  for (const c of state.conceptos) {
    const m = (porMoneda[c.moneda] ||= { total: 0, tipos: {}, interes: 0 });
    m.total += Number(c.monto) || 0;
    m.tipos[c.tipo] = (m.tipos[c.tipo] || 0) + (Number(c.monto) || 0);
    if (c.tipo === 'plazo_fijo') m.interes += interesPF(c);
    if (cargoReferencia(c)) { m.dif = (m.dif || 0) + difRef(c); m.conRef = true; }
    if (tieneCapital(c)) { m.difCapArs = (m.difCapArs || 0) + difCap(c); m.conCapArs = true; }
    if (tieneCotizacion(c)) { m.pesos = (m.pesos || 0) + enPesos(c, Number(c.monto) + interesPF(c)); m.conCotiz = (m.conCotiz || 0) + 1; }
  }
  const monedas = Object.keys(porMoneda).sort((a, b) => (a === 'ARS' ? -1 : b === 'ARS' ? 1 : a.localeCompare(b)));
  if (!monedas.length) monedas.push('ARS'), porMoneda.ARS = { total: 0, tipos: {}, interes: 0 };

  // Total general en pesos: lo que está en pesos + lo convertido con la cotización cargada
  const convertidos = state.conceptos.filter(tieneCotizacion);
  let general = '';
  if (convertidos.length) {
    const pesos = porMoneda.ARS ? porMoneda.ARS.total : 0;
    const conv = convertidos.reduce((t, c) => t + enPesos(c, Number(c.monto) || 0), 0);
    const intereses = (porMoneda.ARS ? porMoneda.ARS.interes : 0) + convertidos.reduce((t, c) => t + enPesos(c, interesPF(c)), 0);
    const sinCotiz = {};
    for (const c of state.conceptos) if (c.moneda !== 'ARS' && !tieneCotizacion(c)) sinCotiz[c.moneda] = (sinCotiz[c.moneda] || 0) + (Number(c.monto) || 0);
    const faltan = Object.entries(sinCotiz).map(([m, v]) => `<span><span>No incluido (sin cotización)</span><span>${money(v, m)}</span></span>`).join('');
    general = `<div class="tile general"><div class="label">Total general en pesos</div><div class="value">${money(pesos + conv, 'ARS')}</div>${difTotalAntHtml()}<div class="sub">` +
      `<span><span>En pesos</span><span>${money(pesos, 'ARS')}</span></span>` +
      `<span><span>En moneda extranjera (a cotización)</span><span>${money(conv, 'ARS')}</span></span>` +
      (intereses ? `<span><span>Intereses a cobrar</span><span>+${money(intereses, 'ARS')}</span></span>` : '') +
      difGeneralHtml() +
      `${faltan}</div></div>`;
  }
  $('#general').hidden = !general;
  $('#general').innerHTML = general;
  // Con total general, el detalle por moneda va plegado. Sin él, estos son los únicos totales y quedan arriba.
  if (general) $('#monedas-cuerpo').append($('#summary')); else $('#general').after($('#summary'));
  $('#monedas').hidden = !general;
  $('#monedas-resumen').textContent = monedas.join(', ');
  $('#summary').innerHTML = monedas.map(m => {
    const d = porMoneda[m];
    const sub = Object.keys(TIPOS).filter(t => d.tipos[t])
      .map(t => `<span><span>${TIPOS[t].icon} ${esc(TIPOS[t].label)}</span><span>${money(d.tipos[t], m)}</span></span>`).join('');
    const int = d.interes ? `<span><span>Intereses PF a cobrar</span><span>+${money(d.interes, m)}</span></span>` : '';
    const dif = d.conRef ? `<span><span>Ganancia / pérdida (vs. referencia)</span><span class="${clsDif(d.dif)}">${fmtDif(d.dif, m)}</span></span>` : '';
    const capArs = d.conCapArs ? `<span><span>Ganancia / pérdida (cripto vs. referencia, en pesos)</span><span class="${clsDif(d.difCapArs)}">${fmtDif(d.difCapArs, 'ARS')}</span></span>` : '';
    const pesos = d.pesos ? `<span><span>En pesos (a cotización)</span><span>≈ ${money(d.pesos, 'ARS')}</span></span>` : '';
    return `<div class="tile moneda" data-moneda="${esc(m)}"><div class="label">Total ${esc(m)}</div><div class="value">${money(d.total, m)}</div><div class="sub">${sub}${int}${pesos}${dif}${capArs}</div></div>`;
  }).join('');
}

// Lo vencido o que vence dentro de AVISO_DIAS queda a la vista, arriba de los conceptos; el resto va plegado.
// Un plazo fijo con monto en 0 ya no tiene nada por vencer, aunque conserve la fecha o el valor de referencia
function renderUpcoming() {
  const pfs = state.conceptos.filter(c => c.tipo === 'plazo_fijo' && c.fechaVenc && Number(c.monto))
    .sort((a, b) => a.fechaVenc.localeCompare(b.fechaVenc));
  const cercanos = pfs.filter(c => diasParaVencer(c) <= AVISO_DIAS);
  const otros = pfs.slice(cercanos.length);
  $('#upcoming').hidden = !cercanos.length;
  $('#upcoming-list').innerHTML = cercanos.map(vencimientoHtml).join('');
  $('#venc-otros').hidden = !otros.length;
  $('#venc-otros-list').innerHTML = otros.map(vencimientoHtml).join('');
  $('#venc-resumen').textContent = otros.length ? `${otros[0].nombre}, el ${fmtDate(otros[0].fechaVenc)}${otros.length > 1 ? ` y ${otros.length - 1} más` : ''}` : '';
}
function vencimientoHtml(c) {
  const d = diasParaVencer(c);
  const cuando = d < 0 ? `Venció hace ${-d} día${d === -1 ? '' : 's'}` : d === 0 ? 'Vence hoy' : `Vence en ${d} día${d === 1 ? '' : 's'}`;
  const cls = d <= 0 ? 'due' : d <= AVISO_DIAS ? 'warn' : '';
  return `<li>
      <div><div>${esc(c.nombre)} <span class="pill ${cls}">${fmtDate(c.fechaVenc)}</span></div>
      <div class="when">${cuando} · cobra ${money(Number(c.monto) + interesPF(c), c.moneda)}${tieneCotizacion(c) ? ` (≈ ${money(enPesos(c, Number(c.monto) + interesPF(c)), 'ARS')})` : ''}</div></div>
      <button class="small" data-renew="${c.id}">Renovar</button>
    </li>`;
}

function renderList() {
  const filtro = $('#filter').value;
  const items = state.conceptos.filter(c => !filtro || c.tipo === filtro);
  $('#empty').hidden = state.conceptos.length > 0;
  $('#filter').hidden = !state.conceptos.length;
  $('#btn-orden').hidden = state.conceptos.length < 2;
  if (state.conceptos.length < 2) ordenando = false;
  $('#btn-orden').textContent = ordenando ? 'Listo' : 'Ordenar';
  $('#btn-orden').classList.toggle('primary', ordenando);
  $('#list').classList.toggle('ordenando', ordenando);
  document.body.classList.toggle('ordenando', ordenando);
  $('#orden-ayuda').hidden = !ordenando;
  ponerLista($('#list'), items.map(c => {
    const t = TIPOS[c.tipo] || TIPOS.otro;
    const meta = [t.label, c.banco].filter(Boolean);
    let extra = '';
    if (c.tipo === 'plazo_fijo') {
      if (c.tna) meta.push(`TNA ${Number(c.tna).toLocaleString('es-AR')}%`);
      const d = diasParaVencer(c);
      if (c.fechaVenc) {
        const cls = d <= 0 ? 'due' : d <= AVISO_DIAS ? 'warn' : '';
        meta.push(`vence ${fmtDate(c.fechaVenc)}`);
        if (cls) extra = `<span class="pill ${cls}">${d <= 0 ? 'vencido' : `${d} d`}</span>`;
      }
      if (c.renovAuto) meta.push('renov. automática');
    }
    if (tieneCotizacion(c)) meta.push(`cotiz. ${usaCotizAuto(c) ? 'automática ' : ''}${fmtCotiz(c.cotizacion)}${c.fechaCotizacion ? ` (${fmtDate(c.fechaCotizacion)})` : ''}`);
    const interes = c.tipo === 'plazo_fijo' && (c.tna || tieneInteresManual(c)) ? renglonHtml('Intereses', `+${money(interesPF(c), c.moneda)}`, '', true) : '';
    const pesos = tieneCotizacion(c) ? renglonHtml('En pesos', `≈ ${money(enPesos(c, Number(c.monto)), 'ARS')}`, '', true)
      : t.cotiz && c.moneda !== 'ARS' ? '<small class="sin-cotiz">Falta cotización</small>' : '';
    let dif = '';
    if (cargoReferencia(c)) {
      const n = difRef(c);
      const pct = Number(c.referencia) ? ` (${(n / Number(c.referencia) * 100).toLocaleString('es-AR', { maximumFractionDigits: 2, signDisplay: 'exceptZero' }).replace('-', '−')}%)` : '';
      dif = renglonHtml('vs. referencia', fmtDif(n, c.moneda) + pct, clsDif(n), true)
        + (tieneCotizacion(c) ? renglonHtml('vs. referencia', `≈ ${fmtDif(enPesos(c, n), 'ARS')}`, clsDif(n), true) : '');
    }
    const orden = ordenando ? `<div class="orden">
        <button type="button" class="mover" data-mover="-1" aria-label="Subir ${esc(c.nombre)}">▲</button>
        <button type="button" class="mover" data-mover="1" aria-label="Bajar ${esc(c.nombre)}">▼</button>
      </div>` : '';
    const asa = ordenando ? '<div class="asa" aria-hidden="true" title="Arrastrar para mover">⠿</div>' : '';
    return `<li class="item" data-id="${c.id}">
      ${asa}<div class="badge" data-tipo="${c.tipo}">${t.icon}</div>
      <div class="main"><div class="name">${ordenando ? esc(c.nombre) : botonAbrir(c.nombre)}${extra}</div><div class="meta">${esc(meta.join(' · '))}</div></div>
      <div class="amount"><span class="monto">${money(c.monto, c.moneda)}</span>${interes}${pesos}${dif}${capHtml(c)}${antHtml(c)}</div>${orden}
    </li>`;
  }).join(''));
}

// ---------- Formulario ----------
const dlg = $('#dlg');
const form = $('#form');
const F = name => form.elements[name];

function fillTipos(sel) {
  sel.insertAdjacentHTML('beforeend', Object.entries(TIPOS)
    .map(([k, t]) => `<option value="${k}"${t.oculto ? ' hidden' : ''}>${t.icon} ${esc(t.label)}</option>`).join(''));
}

function syncTipo() {
  const t = TIPOS[F('tipo').value] || TIPOS.otro;
  form.querySelector('[data-show="banco"]').hidden = !t.banco;
  form.querySelector('[data-show="pf"]').hidden = !t.pf;
  form.querySelector('[data-show="cotiz"]').hidden = !(t.cotiz && F('moneda').value !== 'ARS');
  $('#cotiz-moneda').textContent = F('moneda').value;
  for (const n of ['monto', 'referencia', 'saldoAnterior']) F(n).dataset.dec = decDe(F('moneda').value);
  const enPesosForm = { tipo: F('tipo').value, moneda: F('moneda').value };
  form.querySelector('[data-show="ref"]').hidden = esCripto(enPesosForm) || !!t.sinRef;
  $('#ref-label').textContent = `Valor de referencia${F('moneda').value === 'ARS' ? '' : ` en ${F('moneda').value}`} (opcional)`;
  form.querySelector('[data-show="capital"]').hidden = !t.capital;
  $('#cap-moneda').textContent = F('moneda').value === 'ARS' ? '' : ' en pesos';
  $('#ant-moneda').textContent = F('moneda').value === 'ARS' ? '' : antEnPesos(enPesosForm) ? ' en pesos' : ` en ${F('moneda').value}`;
  form.querySelector('[data-show="ant-usd"]').hidden = !llevaAntUsd(enPesosForm);
  form.querySelector('[data-show="ant-pesos"]').hidden = !llevaAntPesos(enPesosForm);
  updateAntPesos();
  updateAntUsd();
  updateCap();
  updateRef();
  updateAnt();
  F('fechaInicio').required = t.pf;
  updateCalc();
}

function capHtml(c) {
  if (!tieneCapital(c)) return '';
  const n = difCap(c);
  return renglonHtml('vs. referencia', fmtDif(n, 'ARS') + pctDe(n, c.capitalInicial), clsDif(n));
}

function updateCap() {
  const c = readForm();
  const out = $('#cap-calc');
  out.className = 'calc';
  if (!cargoCapital(c) || !F('monto').value.trim()) { out.textContent = ''; return; }
  if (!tieneCapital(c)) { out.textContent = 'Cargá la cotización para comparar en pesos.'; return; }
  const n = difCap(c);
  const base = ` (en pesos: ${money(montoEnPesos(c), 'ARS')} vs. ${money(c.capitalInicial, 'ARS')})`;
  out.textContent = `${n > 0 ? 'Ganancia' : n < 0 ? 'Pérdida' : 'Sin diferencia'}: ${fmtDif(n, 'ARS')}${pctDe(n, c.capitalInicial)}${base}`;
  if (clsDif(n)) out.classList.add(clsDif(n));
}

function updateRef() {
  const c = readForm();
  const out = $('#ref-calc');
  out.className = 'calc';
  const pend = state.conceptos.find(x => x.id === c.id)?.refPendiente;
  if (pend != null && !TIPOS[c.tipo]?.sinRef && !cargoReferencia(c) && c.moneda !== 'ARS') { out.textContent = `Tenías cargado ${money(pend, 'ARS')}: al guardar con la cotización pasa a ${c.moneda}.`; return; }
  if (!cargoReferencia(c) || !F('monto').value.trim()) { out.textContent = ''; return; }
  const n = difRef(c);
  const pct = c.referencia ? ` (${(n / c.referencia * 100).toLocaleString('es-AR', { maximumFractionDigits: 2, signDisplay: 'exceptZero' }).replace('-', '−')}%)` : '';
  const enArs = tieneCotizacion(c) ? ` ≈ ${fmtDif(enPesos(c, n), 'ARS')}` : '';
  out.textContent = `${n > 0 ? 'Ganancia' : n < 0 ? 'Pérdida' : 'Sin diferencia'}: ${fmtDif(n, c.moneda)}${pct}${enArs}`;
  if (clsDif(n)) out.classList.add(clsDif(n));
}

function updateCalc(source) {
  if (F('tipo').value !== 'plazo_fijo') return;
  const ini = F('fechaInicio').value;
  if (source === 'fechaVenc' && ini && F('fechaVenc').value) {
    const d = daysBetween(ini, F('fechaVenc').value);
    if (d > 0) F('plazo').value = d;
  } else if (ini && Number(F('plazo').value) > 0) {
    F('fechaVenc').value = addDays(ini, Number(F('plazo').value));
  }
  const c = readForm();
  const out = $('#pf-calc');
  const manual = tieneInteresManual(c);
  if (c.monto && c.plazo && (manual || c.tna)) {
    const i = interesPF(c);
    const tasa = i / c.monto * 365 / c.plazo; // TNA equivalente (si los intereses son a mano)
    const tea = (Math.pow(1 + tasa * c.plazo / 365, 365 / c.plazo) - 1) * 100;
    const calc = manual && c.tna ? ` (con la TNA serían ${money(interesPF({ ...c, interesManual: null }), c.moneda)})` : '';
    out.textContent = `${manual ? 'Intereses cargados' : 'Interés estimado'}: ${money(i, c.moneda)}${calc} · Total al vencimiento: ${money(c.monto + i, c.moneda)} · TEA ≈ ${tea.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
  } else {
    out.textContent = '';
  }
  if (tieneCotizacion(c) && c.monto) {
    const i = (manual || c.tna) && c.plazo ? interesPF(c) : 0;
    out.textContent += `${out.textContent ? '\n' : ''}En pesos (a ${fmtCotiz(c.cotizacion)}): capital ${money(enPesos(c, c.monto), 'ARS')}` +
      (i ? ` · intereses ${money(enPesos(c, i), 'ARS')} · total ${money(enPesos(c, c.monto + i), 'ARS')}` : '');
  }
}

// ---------- Monto con separador de miles (formato argentino: 1.234.567,89) ----------
function parseMonto(txt) {
  return Number(String(txt).replace(/\./g, '').replace(',', '.')) || 0;
}
function montoATexto(n, dec = 2) {
  return new Intl.NumberFormat('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: dec }).format(Number(n) || 0);
}
// Cotización: hasta 4 decimales (el peso chileno vale menos de 2 pesos argentinos)
function fmtCotiz(n) {
  return '$ ' + new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(Number(n) || 0);
}
// Recibe lo que escribió la persona (solo dígitos y una coma decimal) y devuelve el texto con puntos de miles.
function formatearMonto(raw, maxDec = 2) {
  let [ent, ...resto] = raw.replace(/[^\d,]/g, '').split(',');
  const tieneComa = resto.length > 0;
  const dec = resto.join('').slice(0, maxDec);
  ent = ent.replace(/^0+(?=\d)/, '');
  if (!ent && tieneComa) ent = '0';
  ent = ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return tieneComa ? `${ent},${dec}` : ent;
}
function aplicarFormato(el) {
  const caret = el.selectionStart ?? el.value.length;
  // Cantidad de dígitos y comas antes del cursor, para devolverlo al mismo lugar.
  const signif = el.value.slice(0, caret).replace(/[^\d,]/g, '').length;
  const nuevo = formatearMonto(el.value, Number(el.dataset.dec) || 2);
  if (nuevo === el.value) return;
  el.value = nuevo;
  let pos = 0, cuenta = 0;
  while (pos < nuevo.length && cuenta < signif) { if (/[\d,]/.test(nuevo[pos])) cuenta++; pos++; }
  try { el.setSelectionRange(pos, pos); } catch { /* algunos navegadores no lo permiten */ }
}
function onMontoInput(e) {
  const el = e.target;
  // Mientras el teclado del celular está "componiendo" no se toca el valor: se formatea al terminar.
  if (e.isComposing) return;
  // Los puntos de miles los pone la app: un punto que tipea la persona es la coma decimal.
  if (typeof e.data === 'string' && e.data.endsWith('.')) {
    const caret = el.selectionStart ?? el.value.length;
    if (el.value[caret - 1] === '.') {
      const antes = el.value.slice(0, caret - 1), despues = el.value.slice(caret);
      el.value = antes.replace(/,/g, '') + ',' + despues.replace(/,/g, '');
      try { el.setSelectionRange(antes.replace(/,/g, '').length + 1, antes.replace(/,/g, '').length + 1); } catch { }
    }
  }
  aplicarFormato(el);
}
for (const name of ['monto', 'saldoAnterior', 'saldoAnteriorUsd', 'saldoAnteriorPesos', 'referencia', 'capitalInicial', 'interesManual', 'cotizacion']) {
  F(name).addEventListener('input', onMontoInput);
  F(name).addEventListener('compositionend', e => { aplicarFormato(e.target); updateCalc(name); updateRef(); updateCap(); updateAnt(); updateAntUsd(); updateAntPesos(); });
  F(name).addEventListener('blur', e => aplicarFormato(e.target));
}

function readForm() {
  return {
    id: F('id').value || uid(),
    tipo: F('tipo').value,
    nombre: F('nombre').value.trim(),
    moneda: F('moneda').value,
    monto: parseMonto(F('monto').value),
    banco: F('banco').value.trim(),
    fechaInicio: F('fechaInicio').value,
    plazo: Number(F('plazo').value) || 0,
    tna: Number(F('tna').value) || 0,
    interesManual: F('interesManual').value.trim() ? parseMonto(F('interesManual').value) : null,
    cotizacion: F('cotizacion').value.trim() ? parseMonto(F('cotizacion').value) : null,
    referencia: F('referencia').value.trim() ? parseMonto(F('referencia').value) : null,
    capitalInicial: F('capitalInicial').value.trim() ? parseMonto(F('capitalInicial').value) : null,
    saldoAnterior: F('saldoAnterior').value.trim() ? parseMonto(F('saldoAnterior').value) : null,
    saldoAnteriorPesos: F('saldoAnteriorPesos').value.trim() ? parseMonto(F('saldoAnteriorPesos').value) : null,
    saldoAnteriorUsd: F('saldoAnteriorUsd').value.trim() ? parseMonto(F('saldoAnteriorUsd').value) : null,
    fechaVenc: F('fechaVenc').value,
    renovAuto: F('renovAuto').checked,
    renovIntereses: F('renovIntereses').checked,
    cotizAuto: F('cotizAuto').checked,
    cantidad: F('cantidad').value.trim() ? parseMonto(F('cantidad').value) : null,
    notas: F('notas').value.trim(),
  };
}

function openForm(c, title) {
  form.reset();
  const data = c || { tipo: 'efectivo', moneda: 'ARS', plazo: 30, fechaInicio: fmtISO(today()) };
  for (const [k, v] of Object.entries(data)) {
    const el = F(k);
    if (!el || k === 'historial') continue;
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? '';
  }
  F('monto').value = data.monto ? montoATexto(data.monto, decDe(data.moneda)) : '';
  F('interesManual').value = tieneInteresManual(data) ? montoATexto(data.interesManual) : '';
  F('cotizacion').value = Number(data.cotizacion) > 0 ? montoATexto(data.cotizacion, 4) : '';
  F('referencia').value = guardaReferencia(data) ? montoATexto(data.referencia, decDe(data.moneda)) : '';
  F('capitalInicial').value = cargoCapital(data) ? montoATexto(data.capitalInicial) : '';
  F('saldoAnterior').value = cargoAnterior(data) ? montoATexto(data.saldoAnterior, antEnPesos(data) ? 2 : decDe(data.moneda)) : '';
  F('saldoAnteriorPesos').value = cargoAnteriorPesos(data) ? montoATexto(data.saldoAnteriorPesos) : '';
  F('saldoAnteriorUsd').value = cargoAnteriorUsd(data) ? montoATexto(data.saldoAnteriorUsd) : '';
  F('cantidad').value = Number(data.cantidad) > 0 ? montoATexto(data.cantidad, 8) : '';
  F('cotizAuto').checked = data.id ? !!data.cotizAuto : true; // los nuevos arrancan en automático; los que ya estaban, como se cargaron
  form.dataset.cotizacion = JSON.stringify({ valor: data.cotizacion ?? null, fecha: data.fechaCotizacion || null });
  F('id').value = data.id || ''; // los input hidden no se limpian con form.reset()
  if (!data.fechaInicio) F('fechaInicio').value = fmtISO(today());
  if (!data.plazo) F('plazo').value = 30;
  form.dataset.historial = JSON.stringify(data.historial || []);
  $('#form-title').textContent = title || (c ? 'Editar concepto' : 'Nuevo concepto');
  $('#btn-delete').hidden = !(c && state.conceptos.some(x => x.id === c.id));
  setMonedas(data.tipo, data.moneda);
  syncTipo();
  syncCotizForm();
  dlg.showModal();
}

function renew(id) {
  const c = state.conceptos.find(x => x.id === id);
  if (!c) return;
  const interes = interesPF(c);
  const nuevo = { ...c };
  nuevo.historial = [...(c.historial || []), { fechaInicio: c.fechaInicio, fechaVenc: c.fechaVenc, monto: c.monto, tna: c.tna, interes }];
  nuevo.fechaInicio = c.fechaVenc || fmtISO(today());
  if (c.renovIntereses) nuevo.monto = Math.round((Number(c.monto) + interes) * 100) / 100;
  delete nuevo.interesManual; // el período nuevo arranca sin intereses cargados
  nuevo.fechaVenc = addDays(nuevo.fechaInicio, Number(c.plazo) || 30);
  openForm(nuevo, 'Renovar plazo fijo (revisá la TNA)');
}

form.addEventListener('submit', e => {
  e.preventDefault();
  const c = readForm();
  if (!c.nombre) return;
  if (c.tipo !== 'plazo_fijo') { for (const k of ['fechaInicio', 'plazo', 'tna', 'fechaVenc', 'renovAuto', 'renovIntereses', 'interesManual']) delete c[k]; }
  if (c.interesManual == null) delete c.interesManual;
  if (c.referencia == null || esCripto(c)) delete c.referencia;
  if (c.saldoAnterior == null) delete c.saldoAnterior;
  if (c.saldoAnteriorPesos == null || !llevaAntPesos(c)) delete c.saldoAnteriorPesos;
  if (c.saldoAnteriorUsd == null || !llevaAntUsd(c)) delete c.saldoAnteriorUsd;
  if (c.capitalInicial == null || !TIPOS[c.tipo].capital) delete c.capitalInicial;
  if (!TIPOS[c.tipo].cotiz || c.moneda === 'ARS' || !(c.cotizacion > 0)) delete c.cotizacion;
  if (c.cotizacion) {
    // La fecha de la cotización es el día en que se cargó o cambió
    const prev = JSON.parse(form.dataset.cotizacion || '{}');
    c.fechaCotizacion = prev.valor === c.cotizacion && prev.fecha ? prev.fecha : fmtISO(today());
  }
  if (!usaCotizAuto(c)) delete c.cotizAuto;
  if (!(c.cantidad > 0) || !COTIZ_CRIPTO[c.tipo]) delete c.cantidad;
  if (!TIPOS[c.tipo].banco) delete c.banco;
  const historial = JSON.parse(form.dataset.historial || '[]');
  if (historial.length) c.historial = historial;
  const i = state.conceptos.findIndex(x => x.id === c.id);
  for (const k of ['antPendiente', 'refPendiente', 'capitalViejo']) if (state.conceptos[i]?.[k] != null) c[k] = state.conceptos[i][k];
  if (i >= 0) state.conceptos[i] = c;
  else {
    // Un concepto nuevo va después del último de su mismo tipo (o al final si no hay ninguno)
    const ult = state.conceptos.map(x => x.tipo).lastIndexOf(c.tipo);
    state.conceptos.splice(ult >= 0 ? ult + 1 : state.conceptos.length, 0, c);
  }
  aplicarCotizaciones();
  save();
  dlg.close();
  render();
});

form.addEventListener('input', e => {
  if (['monto', 'referencia', 'moneda', 'cotizacion'].includes(e.target.name)) updateRef();
  if (['monto', 'capitalInicial', 'moneda', 'cotizacion'].includes(e.target.name)) updateCap();
  if (['monto', 'saldoAnterior', 'moneda', 'cotizacion'].includes(e.target.name)) updateAnt();
  if (['monto', 'saldoAnteriorUsd', 'moneda'].includes(e.target.name)) updateAntUsd();
  if (['monto', 'saldoAnteriorPesos', 'moneda', 'cotizacion'].includes(e.target.name)) updateAntPesos();
  if (e.target.name === 'tipo') { setMonedas(e.target.value, F('moneda').value); updateRef(); }
  if (e.target.name === 'tipo' || e.target.name === 'moneda') syncTipo();
  else if (['fechaInicio', 'plazo', 'fechaVenc', 'tna', 'monto', 'interesManual', 'cotizacion'].includes(e.target.name)) updateCalc(e.target.name);
});

$('#btn-cancel').addEventListener('click', () => dlg.close());
$('#btn-delete').addEventListener('click', () => {
  const id = F('id').value;
  if (!confirm('¿Eliminar este concepto?')) return;
  state.conceptos = state.conceptos.filter(x => x.id !== id);
  save();
  dlg.close();
  render();
});

$('#btn-add').addEventListener('click', () => openForm());
// Avisos de pestaña vacía: abren el formulario de conceptos con el tipo que corresponde
for (const b of document.querySelectorAll('[data-nuevo]')) b.addEventListener('click', () => {
  const tipo = b.dataset.nuevo;
  openForm(tipo ? { tipo, moneda: TIPOS[tipo].monedas?.[0] || 'ARS' } : undefined, 'Nuevo concepto');
});
$('#list').addEventListener('click', e => {
  const li = e.target.closest('[data-id]');
  if (!li) return;
  if (ordenando) {
    const b = e.target.closest('[data-mover]');
    if (b) mover(li.dataset.id, Number(b.dataset.mover));
    return;
  }
  openForm(state.conceptos.find(x => x.id === li.dataset.id));
});

// Cripto: tocar un concepto abre el mismo formulario de edición de Resumen
$('#int-list').addEventListener('click', e => {
  const li = e.target.closest('.cripto-item');
  if (li) openForm(state.conceptos.find(x => x.id === li.dataset.id));
});
$('#cripto-list').addEventListener('click', e => {
  const li = e.target.closest('[data-id]');
  if (li) openForm(state.conceptos.find(x => x.id === li.dataset.id));
});

// Cripto: historial de saldos en pesos
$('#cr-total').dataset.dec = 2;
$('#cr-total').addEventListener('input', onMontoInput);
$('#cr-total').addEventListener('blur', e => aplicarFormato(e.target));
$('#btn-cr-guardar').addEventListener('click', () => {
  const hoy = fmtISO(today());
  const prev = (state.criptoSaldos || []).find(r => r.fecha === hoy);
  guardarCriptoSaldo({ id: prev?.id || uid(), fecha: hoy, total: Math.round(criptoPesosActual() * 100) / 100 });
  toast('Saldo guardado');
});
$('#btn-cr-manual').addEventListener('click', () => abrirCrForm(null));
$('#cr-hist').addEventListener('click', e => {
  const li = e.target.closest('[data-cr]');
  if (li) abrirCrForm((state.criptoSaldos || []).find(r => r.id === li.dataset.cr));
});
$('#cr-cancelar').addEventListener('click', () => $('#cr-dlg').close());
$('#cr-borrar').addEventListener('click', () => {
  const id = $('#cr-form').dataset.id;
  if (!confirm('¿Eliminar este saldo?')) return;
  state.criptoSaldos = (state.criptoSaldos || []).filter(r => r.id !== id);
  $('#cr-dlg').close();
  save();
  render();
  toast('Saldo eliminado');
});
$('#cr-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!$('#cr-fecha').value || !$('#cr-total').value.trim()) return;
  guardarCriptoSaldo({ id: $('#cr-form').dataset.id || uid(), fecha: $('#cr-fecha').value, total: parseMonto($('#cr-total').value) });
  $('#cr-dlg').close();
  toast('Saldo guardado');
});

// Intereses: revisiones (total de intereses en pesos)
$('#int-total').dataset.dec = 2;
$('#int-total').addEventListener('input', onMontoInput);
$('#int-total').addEventListener('blur', e => aplicarFormato(e.target));
$('#btn-int-guardar').addEventListener('click', () => {
  const hoy = fmtISO(today());
  const prev = (state.interesesRevisiones || []).find(r => r.fecha === hoy);
  guardarIntRevision({ id: prev?.id || uid(), fecha: hoy, total: Math.round(interesesPesosActual() * 100) / 100 });
  toast('Revisión guardada');
});
$('#btn-int-manual').addEventListener('click', () => abrirIntForm(null));
$('#int-hist').addEventListener('click', e => {
  const li = e.target.closest('[data-int]');
  if (li) abrirIntForm((state.interesesRevisiones || []).find(r => r.id === li.dataset.int));
});
$('#int-cancelar').addEventListener('click', () => $('#int-dlg').close());
$('#int-borrar').addEventListener('click', () => {
  const id = $('#int-form').dataset.id;
  if (!confirm('¿Eliminar esta revisión?')) return;
  state.interesesRevisiones = (state.interesesRevisiones || []).filter(r => r.id !== id);
  $('#int-dlg').close();
  save();
  render();
  toast('Revisión eliminada');
});
$('#int-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!$('#int-fecha').value || !$('#int-total').value.trim()) return;
  guardarIntRevision({ id: $('#int-form').dataset.id || uid(), fecha: $('#int-fecha').value, total: parseMonto($('#int-total').value) });
  $('#int-dlg').close();
  toast('Revisión guardada');
});

// Opciones: revisiones = lo obtenido cada mes
for (const id of ['#opm-monto']) {
  $(id).dataset.dec = 2;
  $(id).addEventListener('input', onMontoInput);
  $(id).addEventListener('blur', e => aplicarFormato(e.target));
}
$('#op-list').addEventListener('click', e => {
  const li = e.target.closest('[data-id]');
  if (li) openForm(state.conceptos.find(x => x.id === li.dataset.id));
});
$('#btn-opm-nuevo').addEventListener('click', () => abrirOpmForm(null));
$('#opm-list').addEventListener('click', e => {
  const li = e.target.closest('[data-opm]');
  if (li) abrirOpmForm((state.opcionesMeses || []).find(m => m.id === li.dataset.opm));
});
$('#opm-cancelar').addEventListener('click', () => $('#opm-dlg').close());
$('#opm-borrar').addEventListener('click', () => {
  const id = $('#opm-form').dataset.id;
  if (!confirm('¿Eliminar este mes?')) return;
  state.opcionesMeses = (state.opcionesMeses || []).filter(m => m.id !== id);
  $('#opm-dlg').close();
  save();
  render();
  toast('Mes eliminado');
});
$('#opm-form').addEventListener('submit', e => {
  e.preventDefault();
  const mes = $('#opm-mes').value;
  if (!mes || !$('#opm-monto').value.trim()) return;
  const id = $('#opm-form').dataset.id || uid();
  const monto = parseMonto($('#opm-monto').value) * ($('#opm-perdida').checked ? -1 : 1);
  const detalle = $('#opm-detalle').value.trim();
  // Un registro por mes: si el mes ya estaba cargado, se reemplaza (preguntando antes)
  if ((state.opcionesMeses || []).some(m => m.id !== id && m.mes === mes) && !confirm(`Ya cargaste ${fmtMes(mes)}. ¿Reemplazarlo?`)) return;
  state.opcionesMeses = (state.opcionesMeses || []).filter(m => m.id !== id && m.mes !== mes);
  state.opcionesMeses.push({ id, mes, monto, ...(detalle ? { detalle } : {}) });
  $('#opm-dlg').close();
  save();
  render();
  toast('Mes guardado');
});

// Historial de revisiones: botones y formulario
$('#rev-total').dataset.dec = 2;
$('#rev-total').addEventListener('input', onMontoInput);
$('#rev-total').addEventListener('blur', e => aplicarFormato(e.target));
$('#btn-guardar-rev').addEventListener('click', () => {
  guardarRevisionDeHoy();
  toast('Revisión guardada');
});
$('#btn-pasar-ant').addEventListener('click', abrirPase);
$('#pase-cancelar').addEventListener('click', () => $('#pase-dlg').close());
$('#pase-deshacer').addEventListener('click', () => { $('#pase-dlg').close(); deshacerPase(); });
$('#pase-form').addEventListener('submit', e => {
  e.preventDefault();
  $('#pase-dlg').close();
  pasarMontos(!$('#pase-rev-campo').hidden && $('#pase-rev').checked);
});
$('#btn-rev-manual').addEventListener('click', () => abrirRevForm(null));
$('#rev-hist').addEventListener('click', e => {
  const li = e.target.closest('[data-rev]');
  if (li) abrirRevForm((state.revisiones || []).find(r => r.id === li.dataset.rev));
});
$('#rev-cancelar').addEventListener('click', () => $('#rev-dlg').close());
$('#rev-borrar').addEventListener('click', () => {
  const id = $('#rev-form').dataset.id;
  if (!confirm('¿Eliminar esta revisión?')) return;
  state.revisiones = (state.revisiones || []).filter(r => r.id !== id);
  $('#rev-dlg').close();
  save();
  render();
  toast('Revisión eliminada');
});
$('#rev-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!$('#rev-fecha').value || !$('#rev-total').value.trim()) return;
  guardarRevision({ id: $('#rev-form').dataset.id || uid(), fecha: $('#rev-fecha').value, total: parseMonto($('#rev-total').value) });
  $('#rev-dlg').close();
  toast('Revisión guardada');
});
// Metas de ahorro: botones y formulario
for (const id of ['#meta-objetivo', '#meta-ahorrado']) {
  $(id).dataset.dec = 2;
  $(id).addEventListener('input', onMontoInput);
  for (const ev of ['blur', 'compositionend']) $(id).addEventListener(ev, e => { aplicarFormato(e.target); if (ev === 'compositionend') updateMetaCalc(); });
}
$('#btn-meta-nueva').addEventListener('click', () => abrirMetaForm(null));
$('#metas-list').addEventListener('click', e => {
  const b = e.target.closest('[data-meta]');
  if (b) abrirMetaForm((state.metas || []).find(m => m.id === b.dataset.meta));
});
$('#meta-form').addEventListener('input', updateMetaCalc);
$('#meta-cancelar').addEventListener('click', () => $('#meta-dlg').close());
$('#meta-borrar').addEventListener('click', () => {
  const id = $('#meta-form').dataset.id;
  if (!confirm('¿Eliminar esta meta?')) return;
  state.metas = (state.metas || []).filter(m => m.id !== id);
  $('#meta-dlg').close();
  save();
  renderMetas();
  toast('Meta eliminada');
});
$('#meta-form').addEventListener('submit', e => {
  e.preventDefault();
  const m = leerMeta(), error = errorMeta(m);
  $('#meta-error').textContent = error;
  if (error) return;
  state.metas = state.metas || [];
  const i = state.metas.findIndex(x => x.id === m.id);
  if (i >= 0) state.metas[i] = m; else state.metas.push(m);
  $('#meta-dlg').close();
  save();
  renderMetas();
  toast('Meta guardada');
});
// Gráficos de línea: se elige el punto más cercano al dedo o al mouse, o con las flechas
for (const p of ['rev', 'cr', 'int', 'opa']) {
  const graf = $(`#${p}-chart`);
  for (const ev of ['pointerdown', 'pointermove']) graf.addEventListener(ev, e => {
    const area = graf.querySelector('.rc-area')?.getBoundingClientRect();
    if (!area?.width) return;
    const { puntos, elegida } = lineas[p];
    const x = (e.clientX - area.left) / area.width * 100;
    const i = puntos.reduce((m, r, j) => (Math.abs(r.x - x) < Math.abs(puntos[m].x - x) ? j : m), 0);
    if (i !== elegida) elegirPunto(p, i);
  });
  graf.addEventListener('keydown', e => {
    const { puntos, elegida } = lineas[p];
    const i = { ArrowLeft: elegida - 1, ArrowRight: elegida + 1, Home: 0, End: puntos.length - 1 }[e.key];
    if (i == null) return;
    e.preventDefault();
    elegirPunto(p, Math.min(Math.max(i, 0), puntos.length - 1));
  });
}

// Haberes: botones y formulario
$('#hab-monto').dataset.dec = 2;
$('#hab-monto').addEventListener('input', onMontoInput);
$('#hab-monto').addEventListener('blur', e => aplicarFormato(e.target));
$('#btn-hab-nuevo').addEventListener('click', () => abrirHabForm(null));
$('#hab-list').addEventListener('click', e => {
  const b = e.target.closest('[data-hab]');
  if (b) abrirHabForm((state.haberes || []).find(h => h.id === b.dataset.hab));
});
// Gráficos de barras: se elige una con el dedo, el mouse o el teclado
for (const p of ['hab', 'bal', 'opm']) escucharBarras(p);
$('#hab-cancelar').addEventListener('click', () => $('#hab-dlg').close());
$('#hab-borrar').addEventListener('click', () => {
  const id = $('#hab-form').dataset.id;
  if (!confirm('¿Eliminar este haber?')) return;
  state.haberes = (state.haberes || []).filter(h => h.id !== id);
  $('#hab-dlg').close();
  save();
  renderHaberes();
  toast('Haber eliminado');
});
$('#hab-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!$('#hab-fecha').value || !$('#hab-monto').value.trim()) return;
  const h = { id: $('#hab-form').dataset.id || uid(), fecha: $('#hab-fecha').value, monto: parseMonto($('#hab-monto').value) };
  const detalle = $('#hab-detalle').value.trim();
  if (detalle) h.detalle = detalle;
  state.haberes = (state.haberes || []).filter(x => x.id !== h.id);
  state.haberes.push(h);
  $('#hab-dlg').close();
  save();
  renderHaberes();
  toast('Haber guardado');
});

// Gastos: selector de grupo, un panel por grupo y un formulario compartido
$('#tab-gastos').innerHTML = `<div class="g-selector" role="tablist" aria-label="Grupo de gastos">${GASTOS.map(({ id: p, corto, ico }) =>
  `<button type="button" role="tab" id="${p}-sel" data-gastos="${p}" aria-controls="${p}-panel"><span class="g-sel-nombre"><span aria-hidden="true">${ico}</span> ${corto}</span><span id="${p}-sel-monto" class="g-sel-monto"></span></button>`).join('')}</div>` +
  GASTOS.map(htmlGastos).join('');
elegirGrupoGastos(GASTOS[0].id);
for (const { key: k, id: p } of GASTOS) {
  $(`#${p}-sel`).addEventListener('click', () => elegirGrupoGastos(p));
  $(`#btn-${p}-nuevo`).addEventListener('click', () => abrirGForm(p, null));
  $(`#${p}-list`).addEventListener('click', e => {
    const b = e.target.closest('[data-g]');
    if (b) abrirGForm(p, (state[k] || []).find(r => r.id === b.dataset.g));
  });
  escucharBarras(p);
}
$('#g-total').dataset.dec = 2;
$('#g-total').addEventListener('input', onMontoInput);
$('#g-total').addEventListener('blur', e => aplicarFormato(e.target));
function grupoDelForm() { return GASTOS.find(g => g.id === $('#g-form').dataset.grupo).key; }
$('#g-cancelar').addEventListener('click', () => $('#g-dlg').close());
$('#g-borrar').addEventListener('click', () => {
  const k = grupoDelForm(), id = $('#g-form').dataset.id;
  if (!confirm('¿Eliminar este gasto?')) return;
  state[k] = (state[k] || []).filter(r => r.id !== id);
  $('#g-dlg').close();
  save();
  renderGastos();
  toast('Gasto eliminado');
});
$('#g-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!$('#g-fecha').value || !$('#g-total').value.trim()) return;
  const k = grupoDelForm();
  const id = $('#g-form').dataset.id || uid();
  const previo = (state[k] || []).find(x => x.id === id);
  const r = { ...previo, id, fecha: $('#g-fecha').value, total: parseMonto($('#g-total').value) };
  state[k] = (state[k] || []).filter(x => x.id !== r.id);
  state[k].push(r);
  $('#g-dlg').close();
  save();
  renderGastos();
  toast('Gasto guardado');
});

// Bancos: tarjeta de ambos, acciones, gráfico, tarjeta y cuentas de cada banco, y diferencia por mes
$('#tab-bancos').innerHTML = `<section id="bancos-summary" class="summary" aria-label="Saldo final de ambos bancos"></section>
    <div id="bm-acciones" class="acciones">
      <button type="button" id="btn-bm-guardar" class="primary">Guardar mes actual</button>
      <button type="button" id="btn-bm-manual">Cargar anterior</button>
    </div>
    <section id="bm-chart-card" class="card" hidden>
      <h2><span class="h-ico" aria-hidden="true">📊</span>Evolución <small class="h-note">(diferencia de cada mes, en pesos)</small></h2>
      <div id="bm-lectura" class="rev-lectura" aria-live="polite"></div>
      <div id="bm-chart" class="opb"></div>
    </section>
    <section id="bancos-tiles" class="summary" aria-label="Saldo final de cada banco"></section>
    ${BANCOS_MANUALES.map(htmlBanco).join('')}
    <section id="bm-card" class="card" hidden>
      <h2><span class="h-ico" aria-hidden="true">🗓️</span>Diferencia por mes <small class="h-note">(el más reciente arriba)</small></h2>
      <div id="bm-list"></div>
    </section>`;
$('#bm-campos').innerHTML = BANCOS_MANUALES.map(b => `<fieldset class="pf"><legend>${b.nombre}</legend><div class="row">
    <label>Ingresos
      <input id="bm-${b.key}-ing" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00">
    </label>
    <label>Egresos
      <input id="bm-${b.key}-egr" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00">
    </label>
  </div></fieldset>`).join('');
escucharBarras('bm');
// Diferencia por mes: guardar el mes actual, cargar o editar uno anterior
for (const b of BANCOS_MANUALES) for (const t of ['ing', 'egr']) {
  const el = $(`#bm-${b.key}-${t}`);
  el.dataset.dec = 2;
  el.addEventListener('input', onMontoInput);
  el.addEventListener('blur', e => aplicarFormato(e.target));
}
$('#btn-bm-guardar').addEventListener('click', () => {
  const mes = mesActual();
  const prev = (state.bancosMeses || []).find(r => r.mes === mes);
  if (prev && !confirm(`Ya guardaste ${fmtMes(mes)}. ¿Reemplazarlo con los montos actuales?`)) return;
  const r = { id: prev?.id || uid(), mes };
  for (const b of BANCOS_MANUALES) r[b.key] = sumaBanco(b.key);
  guardarMes(r);
  toast('Mes guardado');
});
$('#btn-bm-manual').addEventListener('click', () => abrirBmForm(null));
$('#bm-list').addEventListener('click', e => {
  const li = e.target.closest('[data-bm]');
  if (li) abrirBmForm((state.bancosMeses || []).find(r => r.id === li.dataset.bm));
});
$('#bm-cancelar').addEventListener('click', () => $('#bm-dlg').close());
$('#bm-borrar').addEventListener('click', () => {
  const id = $('#bm-form').dataset.id;
  if (!confirm('¿Eliminar este mes?')) return;
  state.bancosMeses = (state.bancosMeses || []).filter(r => r.id !== id);
  $('#bm-dlg').close();
  save();
  renderBancos();
  toast('Mes eliminado');
});
$('#bm-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!$('#bm-mes').value) return;
  const r = { id: $('#bm-form').dataset.id || uid(), mes: $('#bm-mes').value };
  // Un registro por mes: si el mes ya estaba cargado, se reemplaza (preguntando antes)
  if ((state.bancosMeses || []).some(x => x.id !== r.id && x.mes === r.mes) && !confirm(`Ya cargaste ${fmtMes(r.mes)}. ¿Reemplazarlo?`)) return;
  for (const b of BANCOS_MANUALES) r[b.key] = { ing: parseMonto($(`#bm-${b.key}-ing`).value), egr: parseMonto($(`#bm-${b.key}-egr`).value) };
  $('#bm-dlg').close();
  guardarMes(r);
  toast('Mes guardado');
});
for (const { key: k } of BANCOS_MANUALES) {
  bq(k, 'nueva').addEventListener('click', () => abrirCdForm(k, null));
  bq(k, 'list').addEventListener('click', e => {
    const li = e.target.closest('[data-cd]');
    if (li) abrirCdForm(k, (state[k] || []).find(c => c.id === li.dataset.cd));
  });
}
for (const campo of ['ingresos', 'egresos', 'pantalla']) {
  const el = $(`#cd-${campo}`);
  el.dataset.dec = 2;
  el.addEventListener('input', e => { onMontoInput(e); updateCdCalc(); });
  el.addEventListener('blur', e => { aplicarFormato(e.target); updateCdCalc(); });
}
$('#cd-cancelar').addEventListener('click', () => $('#cd-dlg').close());
$('#cd-borrar').addEventListener('click', () => {
  const { banco: k, id } = $('#cd-form').dataset;
  if (!confirm(`¿Eliminar esta cuenta del ${BANCOS_MANUALES.find(b => b.key === k).nombre}?`)) return;
  state[k] = (state[k] || []).filter(c => c.id !== id);
  $('#cd-dlg').close();
  save();
  renderBancos();
  toast('Cuenta eliminada');
});
$('#cd-form').addEventListener('submit', e => {
  e.preventDefault();
  const { banco: k, id } = $('#cd-form').dataset;
  const nombre = $('#cd-nombre').value.trim();
  if (!nombre) return;
  const c = { id: id || uid(), nombre, ingresos: parseMonto($('#cd-ingresos').value), egresos: parseMonto($('#cd-egresos').value) };
  if ($('#cd-fecha').value) c.fecha = $('#cd-fecha').value;
  if ($('#cd-pantalla').value.trim()) c.pantalla = parseMonto($('#cd-pantalla').value);
  state[k] = state[k] || [];
  const i = state[k].findIndex(x => x.id === c.id);
  if (i >= 0) state[k][i] = c; else state[k].push(c);
  $('#cd-dlg').close();
  save();
  renderBancos();
  toast('Cuenta guardada');
});

// ---------- Pestañas: Resumen / Haberes / Cripto / Bancos / Gastos / Intereses / Opciones ----------
function mostrarPestana(nombre) {
  if (['ciudad', 'galicia'].includes(nombre)) nombre = 'bancos';
  if (!['resumen', 'haberes', 'cripto', 'bancos', 'gastos', 'intereses', 'opciones'].includes(nombre)) nombre = 'resumen';
  for (const b of document.querySelectorAll('.tabs [data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === nombre));
  $('#tab-resumen').hidden = nombre !== 'resumen';
  $('#tab-haberes').hidden = nombre !== 'haberes';
  $('#tab-cripto').hidden = nombre !== 'cripto';
  $('#tab-bancos').hidden = nombre !== 'bancos';
  $('#tab-gastos').hidden = nombre !== 'gastos';
  $('#tab-intereses').hidden = nombre !== 'intereses';
  $('#tab-opciones').hidden = nombre !== 'opciones';
  $('#btn-add').hidden = nombre !== 'resumen';
  renderMas(nombre);
  $('.tabs [aria-selected="true"]').scrollIntoView({ block: 'nearest', inline: 'center' });
  if (location.hash.slice(1) !== nombre) history.replaceState(null, '', nombre === 'resumen' ? location.pathname + location.search : '#' + nombre);
  window.scrollTo(0, 0);
}
document.querySelector('.tabs').addEventListener('click', e => {
  const b = e.target.closest('[data-tab]');
  if (b) mostrarPestana(b.dataset.tab);
});

// Botón "Más" (solo en el celular): junta las pestañas de clase "en-mas" y, si una está abierta, muestra su nombre
const btnMas = $('#btn-mas'), masLista = $('#mas-lista');
function abrirMas(abrir) {
  masLista.hidden = !abrir;
  btnMas.setAttribute('aria-expanded', String(abrir));
}
function renderMas(nombre) {
  const tabs = [...document.querySelectorAll('.tabs .en-mas')];
  const actual = tabs.find(b => b.dataset.tab === nombre);
  masLista.innerHTML = tabs.map(b => `<button type="button" data-tab="${b.dataset.tab}"${b === actual ? ' aria-current="page"' : ''}>${b.innerHTML}</button>`).join('');
  btnMas.innerHTML = actual ? `${actual.innerHTML} ▾` : '<span class="tab-ico" aria-hidden="true">☰</span>Más ▾';
  btnMas.classList.toggle('activa', !!actual);
  btnMas.setAttribute('aria-label', actual ? `${actual.lastChild.textContent}, abrir más secciones` : 'Más secciones');
  abrirMas(false);
}
btnMas.addEventListener('click', () => abrirMas(masLista.hidden));
masLista.addEventListener('click', e => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  mostrarPestana(b.dataset.tab);
  btnMas.focus({ preventScroll: true });
});
// En captura: el botón ⋯ corta la propagación y también tiene que cerrar esta lista
document.addEventListener('click', e => { if (!masLista.contains(e.target) && !btnMas.contains(e.target)) abrirMas(false); }, true);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || masLista.hidden) return;
  abrirMas(false);
  btnMas.focus();
});
mostrarPestana(location.hash.slice(1));

// Pestañas con teclado: flechas, Inicio y Fin recorren las que están a la vista
document.addEventListener('keydown', e => {
  const tab = e.target.closest?.('[role="tab"]');
  if (!tab || e.ctrlKey || e.altKey || e.metaKey) return;
  const tabs = [...tab.closest('[role="tablist"]').querySelectorAll('[role="tab"]')].filter(b => b.offsetParent);
  const i = tabs.indexOf(tab), n = tabs.length;
  const j = { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 }[e.key];
  if (j == null) return;
  e.preventDefault();
  tabs[j].click();
  tabs[j].focus();
});

// ---------- Orden manual ----------
let ordenando = false;
$('#btn-orden').addEventListener('click', () => { ordenando = !ordenando; renderList(); });

// Aplica un nuevo orden a los conceptos visibles (con filtro, los ocultos no se mueven de lugar)
function aplicarOrden(ids) {
  const set = new Set(ids);
  const porId = new Map(state.conceptos.map(c => [c.id, c]));
  let k = 0;
  state.conceptos = state.conceptos.map(c => set.has(c.id) ? porId.get(ids[k++]) : c);
  save();
}
function idsVisibles() { return [...$('#list').children].map(li => li.dataset.id); }

function mover(id, delta) {
  const ids = idsVisibles();
  const i = ids.indexOf(id), j = i + delta;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  aplicarOrden(ids);
  renderList();
  // Mantener el foco en el mismo botón para poder seguir moviendo
  const li = $('#list').querySelector(`[data-id="${id}"]`);
  li?.querySelector(`[data-mover="${delta}"]`)?.focus();
  li?.scrollIntoView({ block: 'nearest' });
}

// Arrastrar desde el asa (⠿): funciona con mouse, dedo o lápiz (pointer events)
$('#list').addEventListener('pointerdown', e => {
  const asa = e.target.closest('.asa');
  if (!ordenando || !asa || (e.pointerType === 'mouse' && e.button !== 0)) return;
  e.preventDefault();
  const li = asa.closest('.item');
  const lista = $('#list');
  const inicial = idsVisibles().join();
  li.classList.add('arrastrando');
  asa.setPointerCapture(e.pointerId);
  let ultimaY = e.clientY, raf = 0;
  const reubicar = () => {
    raf = 0;
    const y = ultimaY;
    const prev = li.previousElementSibling, next = li.nextElementSibling;
    // Se mueven los vecinos y no el concepto arrastrado: sacarlo del DOM cortaría el arrastre
    if (prev && y < prev.getBoundingClientRect().top + prev.offsetHeight / 2) lista.insertBefore(prev, li.nextElementSibling);
    else if (next && y > next.getBoundingClientRect().top + next.offsetHeight / 2) lista.insertBefore(next, li);
    else return;
    raf = requestAnimationFrame(reubicar); // por si el dedo cruzó más de un concepto
  };
  const autoScroll = () => {
    const margen = 60;
    if (ultimaY < margen) window.scrollBy(0, -12);
    else if (ultimaY > innerHeight - margen) window.scrollBy(0, 12);
  };
  const scrollTimer = setInterval(() => { autoScroll(); if (!raf) raf = requestAnimationFrame(reubicar); }, 30);
  const mov = ev => { ultimaY = ev.clientY; if (!raf) raf = requestAnimationFrame(reubicar); };
  const fin = () => {
    clearInterval(scrollTimer);
    cancelAnimationFrame(raf);
    asa.removeEventListener('pointermove', mov);
    asa.removeEventListener('pointerup', fin);
    asa.removeEventListener('pointercancel', fin);
    li.classList.remove('arrastrando');
    const ids = idsVisibles();
    if (ids.join() !== inicial) aplicarOrden(ids);
  };
  asa.addEventListener('pointermove', mov);
  asa.addEventListener('pointerup', fin);
  asa.addEventListener('pointercancel', fin);
});
for (const lista of ['#upcoming-list', '#venc-otros-list']) $(lista).addEventListener('click', e => {
  const b = e.target.closest('[data-renew]');
  if (b) renew(b.dataset.renew);
});
$('#filter').addEventListener('change', renderList);

// ---------- Cotizaciones de internet ----------
// Dólar y euro en pesos (DolarApi) y BTC / ETH en dólares (Coinbase). Son servicios públicos: solo se
// piden precios, no se envía ningún dato de la app. Lo que trae internet queda en este dispositivo;
// en los datos (state.cotiz) solo va lo que eligió la persona: tipo de dólar y valores corregidos a mano.
const COTIZ_KEY = 'cuentas.cotiz';
const COTIZ_MINUTOS = 30; // al abrir la app no se vuelve a consultar antes de este tiempo
let cotizNet = {};
try { cotizNet = JSON.parse(localStorage.getItem(COTIZ_KEY)) || {}; } catch (e) { /* sin guardar: se consulta de nuevo */ }
let cotizEstado = ''; // '' | 'cargando' | 'error' | 'parcial'

function cotizCfg() { return (state.cotiz ||= normalizarCotiz()); }
function cotizInternet(k, casa = cotizCfg().casa) {
  const v = k === 'usd' ? cotizNet.dolares?.[casa] : cotizNet[k];
  return v && Number(v.valor) > 0 ? v : null;
}
// La que se usa: la corregida a mano si existe; si no, la de internet
function cotizVigente(k) {
  const m = cotizCfg().manual[k];
  return m ? { ...m, manual: true } : cotizInternet(k);
}
function cotizNombre(k) { return { usd: `Dólar ${CASAS[cotizCfg().casa]}`, eur: 'Euro oficial', btc: 'Bitcoin', eth: 'Ethereum' }[k]; }
function cotizTexto(k, valor) { return k === 'usd' || k === 'eur' ? fmtCotiz(valor) : money(valor, 'USD'); }
function fechaLocal(t) { const d = new Date(t); return fmtISO(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); }

async function pedirJson(url) {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), 12000);
  try {
    const r = await fetch(url, { signal: corte.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally { clearTimeout(reloj); }
}
function precioValido(valor, fecha) {
  const n = Number(valor), t = fecha ? Date.parse(fecha) : Date.now();
  if (!(n > 0) || !isFinite(n)) throw new Error('precio');
  return { valor: Math.round(n * 1e4) / 1e4, fecha: fechaLocal(isNaN(t) ? Date.now() : t) };
}
async function pedirDolares() {
  const res = {};
  for (const d of await pedirJson('https://dolarapi.com/v1/dolares')) {
    if (Object.hasOwn(CASAS, d?.casa) && Number(d.venta) > 0) res[d.casa] = precioValido(d.venta, d.fechaActualizacion);
  }
  if (!Object.keys(res).length) throw new Error('sin dólares');
  return res;
}
async function pedirEuro() { const d = await pedirJson('https://dolarapi.com/v1/cotizaciones/eur'); return precioValido(d.venta, d.fechaActualizacion); }
async function pedirCripto(par) { return precioValido((await pedirJson(`https://api.coinbase.com/v2/prices/${par}/spot`)).data?.amount); }

async function traerCotizaciones(pedidoAMano = false) {
  if (cotizEstado === 'cargando') return;
  if (!pedidoAMano && Date.now() - (cotizNet.hora || 0) < COTIZ_MINUTOS * 60000 && cotizNet.hora <= Date.now()) return;
  cotizEstado = 'cargando';
  renderCotiz();
  const [dolares, eur, btc, eth] = await Promise.allSettled([pedirDolares(), pedirEuro(), pedirCripto('BTC-USD'), pedirCripto('ETH-USD')]);
  let bien = 0;
  // Si una falla se conserva la última que se trajo, con su fecha
  if (dolares.status === 'fulfilled') { cotizNet.dolares = { ...cotizNet.dolares, ...dolares.value }; bien++; }
  for (const [k, r] of [['eur', eur], ['btc', btc], ['eth', eth]]) if (r.status === 'fulfilled') { cotizNet[k] = r.value; bien++; }
  cotizEstado = bien === 4 ? '' : bien ? 'parcial' : 'error';
  if (bien === 4) cotizNet.hora = Date.now();
  if (bien) try { localStorage.setItem(COTIZ_KEY, JSON.stringify(cotizNet)); } catch (e) { /* sin espacio: se usa igual hasta cerrar */ }
  refrescarCotiz();
  if (pedidoAMano) toast(bien === 4 ? 'Cotizaciones actualizadas' : bien ? 'Algunas cotizaciones no se pudieron traer' : 'No se pudieron traer las cotizaciones');
}

function usaCotizAuto(c) { return !!c.cotizAuto && !!COTIZ_MONEDA[c.moneda] && !!TIPOS[c.tipo]?.cotiz; }
// Pone al día los conceptos que lo tienen activado. Los que tienen la cotización a mano no se tocan.
function aplicarCotizaciones() {
  let cambio = false;
  for (const c of state.conceptos) {
    if (convertirRefPendiente(c)) cambio = true;
    if (convertirAntPendiente(c)) cambio = true; // antes de actualizar: la cotización guardada es la más cercana a esa revisión
    const v = usaCotizAuto(c) && cotizVigente(COTIZ_MONEDA[c.moneda]);
    if (v && (c.cotizacion !== v.valor || (c.fechaCotizacion || '') !== v.fecha)) { c.cotizacion = v.valor; c.fechaCotizacion = v.fecha; cambio = true; }
    if (convertirAntPendiente(c)) cambio = true;
    if (convertirRefPendiente(c)) cambio = true;
    const p = Number(c.cantidad) > 0 && COTIZ_CRIPTO[c.tipo] && cotizVigente(COTIZ_CRIPTO[c.tipo]);
    if (p) {
      const monto = Math.round(c.cantidad * p.valor * 100) / 100;
      if (c.monto !== monto) { c.monto = monto; cambio = true; }
    }
  }
  return cambio;
}
function refrescarCotiz() {
  if (aplicarCotizaciones()) {
    // Sin save(): que cambie el dólar no cuenta como un cambio que haya que resguardar en una copia
    guardarEstado(true);
    // Mientras se ordena la lista no se redibuja, para no cortar el arrastre
    if (ordenando) renderSummary(); else render();
  }
  renderMetas(); // una meta en dólares cambia con el dólar aunque no cambie ningún concepto
  renderCotiz();
  if (dlg.open) syncCotizForm();
}

function conceptosCotizAMano() {
  return state.conceptos.filter(c => COTIZ_MONEDA[c.moneda] && TIPOS[c.tipo]?.cotiz && !c.cotizAuto);
}
// Segundo dólar de la tarjeta, solo para mirar (los cálculos usan el elegido): el blue, o el oficial si el elegido es el blue
function casaDeReferencia() { return cotizCfg().casa === 'blue' ? 'oficial' : 'blue'; }
function renderCotiz() {
  const casaRef = casaDeReferencia();
  const filas = COTIZ_FILAS.map(k => ({ k, nombre: cotizNombre(k), v: cotizVigente(k) }));
  filas[0].enUso = true;
  filas.splice(1, 0, { k: 'usd', nombre: `Dólar ${CASAS[casaRef]}`, v: cotizInternet('usd', casaRef), ref: true });
  $('#cot-lista').innerHTML = filas.map(({ k, nombre, v, enUso, ref }) => {
    const nota = !v ? 'Sin datos' : `${v.manual ? '✏️ a mano' : 'internet'}${v.fecha ? ` · ${fmtDate(v.fecha)}` : ''}`;
    return `<button type="button" class="cot-item" data-cot="${ref ? 'casa' : k}"><span class="cot-nombre">${esc(nombre)}</span>` +
      `<span class="cot-valor">${v ? cotizTexto(k, v.valor) : '—'}</span><span class="cot-nota">${nota}</span>${enUso ? '<span class="cot-uso">en uso</span>' : ''}</button>`;
  }).join('');
  const hora = cotizNet.hora ? new Date(cotizNet.hora) : null;
  const cuando = hora ? `Última actualización completa: ${fmtDate(fechaLocal(hora))} ${hora.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })}.` : '';
  $('#cot-estado').textContent = cotizEstado === 'cargando' ? 'Buscando cotizaciones…'
    : cotizEstado === 'error' ? `No se pudieron traer. Revisá la conexión o cargalas a mano. ${cuando}`
    : cotizEstado === 'parcial' ? `Algunas no se pudieron traer; fijate la fecha de cada una. ${cuando}` : cuando;
  // Plegada, la tarjeta igual tiene que avisar si los precios no se pudieron traer
  const falla = ['error', 'parcial'].includes(cotizEstado), dolar = cotizVigente('usd');
  $('#cot-resumen').textContent = (dolar ? `${cotizNombre('usd')} ${cotizTexto('usd', dolar.valor)}` : 'Dólar, euro, BTC y ETH')
    + (cotizEstado === 'error' ? ' · No se pudieron actualizar' : falla ? ' · Faltó actualizar algunas' : '');
  $('#cot-resumen').classList.toggle('meta-aviso', falla);
  $('#btn-cot-traer').disabled = cotizEstado === 'cargando';
  const n = conceptosCotizAMano().length;
  $('#cot-pasar').hidden = !n;
  $('#cot-pasar-texto').textContent = n === 1 ? 'Hay 1 concepto con la cotización cargada a mano: no se actualiza solo.' : `Hay ${n} conceptos con la cotización cargada a mano: no se actualizan solos.`;
}
$('#btn-cot-traer').addEventListener('click', () => traerCotizaciones(true));
$('#btn-cot-pasar').addEventListener('click', () => {
  const cs = conceptosCotizAMano().filter(c => cotizVigente(COTIZ_MONEDA[c.moneda]));
  if (!cs.length) { toast('Todavía no hay cotización para usar'); return; }
  const detalle = cs.map(c => `• ${c.nombre}: ${Number(c.cotizacion) > 0 ? fmtCotiz(c.cotizacion) : 'sin cotización'} → ${fmtCotiz(cotizVigente(COTIZ_MONEDA[c.moneda]).valor)}`).join('\n');
  if (!confirm(`Estos conceptos van a usar la cotización automática (${cotizNombre('usd').toLowerCase()}, euro oficial) y se van a actualizar solos:\n\n${detalle}\n\n¿Seguimos?`)) return;
  for (const c of cs) c.cotizAuto = true;
  aplicarCotizaciones();
  save();
  render();
  toast('Listo: se actualizan solos');
});

// Ventana: elegir el dólar y corregir valores. Un campo vacío usa el de internet.
const cotDlg = $('#cot-dlg');
function cotPlaceholders() {
  for (const k of COTIZ_FILAS) {
    const v = cotizInternet(k, $('#cot-casa').value);
    $(`#cot-${k}`).placeholder = v ? montoATexto(v.valor, 4) : 'Sin datos';
  }
}
function abrirCotiz(foco) {
  const cfg = cotizCfg();
  $('#cot-casa').innerHTML = Object.entries(CASAS).map(([k, n]) => {
    const v = cotizInternet('usd', k);
    return `<option value="${k}">Dólar ${n}${v ? ` (${fmtCotiz(v.valor)})` : ''}</option>`;
  }).join('');
  $('#cot-casa').value = cfg.casa;
  for (const k of COTIZ_FILAS) $(`#cot-${k}`).value = cfg.manual[k] ? montoATexto(cfg.manual[k].valor, 4) : '';
  cotPlaceholders();
  cotDlg.showModal();
  $(foco ? `#cot-${foco}` : '#cot-casa').focus();
}
$('#btn-cot-editar').addEventListener('click', () => abrirCotiz());
$('#cot-lista').addEventListener('click', e => { const b = e.target.closest('[data-cot]'); if (b) abrirCotiz(b.dataset.cot); });
// Un valor corregido era del dólar anterior: al elegir otro se vuelve al de internet
$('#cot-casa').addEventListener('change', () => { $('#cot-usd').value = ''; cotPlaceholders(); });
$('#cot-cancelar').addEventListener('click', () => cotDlg.close());
$('#cot-form').addEventListener('submit', e => {
  e.preventDefault();
  const cfg = cotizCfg(), manual = {};
  for (const k of COTIZ_FILAS) {
    const valor = parseMonto($(`#cot-${k}`).value);
    if (valor > 0) manual[k] = cfg.manual[k]?.valor === valor ? cfg.manual[k] : { valor, fecha: fmtISO(today()) };
  }
  state.cotiz = { casa: $('#cot-casa').value, manual };
  aplicarCotizaciones();
  save();
  cotDlg.close();
  render();
  toast('Cotizaciones guardadas');
});
for (const k of COTIZ_FILAS) {
  $(`#cot-${k}`).addEventListener('input', onMontoInput);
  $(`#cot-${k}`).addEventListener('compositionend', e => aplicarFormato(e.target));
}

// Formulario de concepto: "Actualizar sola" y, en cripto, la cantidad de monedas
function syncCotizForm() {
  const tipo = F('tipo').value, k = TIPOS[tipo]?.cotiz && COTIZ_MONEDA[F('moneda').value];
  $('#cotiz-auto').hidden = !k;
  const v = k && F('cotizAuto').checked && cotizVigente(k);
  if (v) F('cotizacion').value = montoATexto(v.valor, 4);
  $('#cotiz-nota').textContent = !k ? '' : v ? `${cotizNombre(k)}${v.manual ? ', corregido a mano' : ''}${v.fecha ? `, al ${fmtDate(v.fecha)}` : ''}. Si escribís otro valor, queda fijo para este concepto.`
    : F('cotizAuto').checked ? 'Todavía no hay cotización de internet: se completa sola cuando haya conexión.' : '';
  const kc = COTIZ_CRIPTO[tipo];
  $('#cantidad-campo').hidden = !kc;
  $('#cantidad-moneda').textContent = kc ? kc.toUpperCase() : '';
  const cant = kc ? parseMonto(F('cantidad').value) : 0;
  const p = cant > 0 && cotizVigente(kc);
  F('monto').readOnly = !!p;
  if (p) F('monto').value = montoATexto(Math.round(cant * p.valor * 100) / 100);
  $('#cantidad-nota').textContent = p ? `Monto automático: ${montoATexto(cant, 8)} × ${money(p.valor, 'USD')}. Para cargarlo a mano, borrá la cantidad.` : '';
  if (v || p) { updateRef(); updateCap(); updateAnt(); updateAntPesos(); updateCalc(); }
}
F('cantidad').addEventListener('input', onMontoInput);
F('cantidad').addEventListener('compositionend', e => { aplicarFormato(e.target); syncCotizForm(); });
form.addEventListener('input', e => {
  // Escribir una cotización propia apaga la automática de ese concepto
  if (e.target.name === 'cotizacion') F('cotizAuto').checked = false;
  // Al pasar a otra moneda, el valor que se había completado solo ya no corresponde
  if (['tipo', 'moneda'].includes(e.target.name) && F('cotizAuto').checked) F('cotizacion').value = '';
  if (['tipo', 'moneda', 'cotizacion', 'cotizAuto', 'cantidad'].includes(e.target.name)) syncCotizForm();
});

document.addEventListener('visibilitychange', () => { if (!document.hidden) traerCotizaciones(); });
window.addEventListener('online', () => traerCotizaciones());

// ---------- Copia de seguridad ----------
function textoCopia() { return JSON.stringify(state, null, 2); }
function nombreCopia(ext) { return `al-dia-${fmtISO(today())}.${ext}`; }
// Se comparte como .txt porque Android no deja compartir archivos .json desde el navegador
function archivoCopia() { return new File([textoCopia()], nombreCopia('txt'), { type: 'text/plain' }); }
function puedeCompartir() {
  try { return !!navigator.canShare?.({ files: [new File(['{}'], 'cuentas.txt', { type: 'text/plain' })] }); } catch { return false; }
}
function copiaHecha(msg) {
  guardarCopiaInfo({ fecha: fmtISO(today()), cambios: false, posponer: '' });
  renderCopia();
  if (nuevaRev && !nuevaRev.copia) { avanzarNuevaRev('copia'); renderNuevaRev(true); }
  if (msg) toast(msg);
}
function descargarCopia() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([textoCopia()], { type: 'application/json' }));
  a.download = nombreCopia('json');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  copiaHecha('Copia descargada');
}
async function compartirCopia() {
  try {
    await navigator.share({ files: [archivoCopia()], title: 'Copia de Al Día' });
  } catch (e) {
    // Si cerró el menú de compartir no hay copia: el aviso sigue. Con otro error, se descarga.
    if (e.name !== 'AbortError') descargarCopia();
    return;
  }
  copiaHecha('Copia enviada');
}
function renderCopia() {
  const hoy = fmtISO(today());
  const dias = copia.fecha ? daysBetween(copia.fecha, hoy) : null;
  const hace = dias > 1 ? ` (hace ${dias} días)` : dias === 1 ? ' (ayer)' : dias === 0 ? ' (hoy)' : '';
  const hayDatos = Object.values(state).some(v => Array.isArray(v) && v.length);
  const toca = dias === null || dias >= COPIA_DIAS;
  $('#copia-aviso').hidden = !!nuevaRev || !(hayDatos && copia.cambios && toca && !(copia.posponer > hoy));
  $('#copia-texto').textContent = (copia.fecha
    ? `La última es del ${fmtDate(copia.fecha)}${hace} y desde entonces hiciste cambios.`
    : conexion ? 'La sincronización no reemplaza a una copia: si borrás algo, se borra en todos tus dispositivos.' : 'Todo lo que cargaste está solo en este dispositivo.')
    + (puedeCompartir() ? ' Mandala a Drive o a tu mail para no perder nada si cambiás de celular.' : ' Guardá el archivo también fuera de este dispositivo.');
  $('#copia-estado').textContent = copia.fecha ? `Última copia: ${fmtDate(copia.fecha)}${hace}` : 'Todavía no guardaste ninguna copia';
  $('#menu-compartir').hidden = !puedeCompartir();
}
$('#copia-guardar').addEventListener('click', () => { if (puedeCompartir()) compartirCopia(); else descargarCopia(); });
$('#copia-luego').addEventListener('click', () => {
  guardarCopiaInfo({ posponer: addDays(fmtISO(today()), COPIA_POSPONER) });
  renderCopia();
  toast(`Te lo recuerdo en ${COPIA_POSPONER} días`);
});
// La app instalada puede quedar abierta varios días: revisar también al volver a ella
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderCopia(); });

// ---------- Menú: copias / borrar ----------
const menu = $('#menu');
const btnMenu = $('#btn-menu');
function abrirMenu(abrir) {
  menu.hidden = !abrir;
  btnMenu.setAttribute('aria-expanded', String(abrir));
}
btnMenu.addEventListener('click', e => { e.stopPropagation(); abrirMenu(menu.hidden); });
document.addEventListener('click', e => { if (!menu.contains(e.target)) abrirMenu(false); });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || menu.hidden) return;
  abrirMenu(false);
  btnMenu.focus();
});

menu.addEventListener('click', e => {
  const action = e.target.closest('[data-action]')?.dataset.action; // el toque puede caer en el ícono
  if (action) btnMenu.focus({ preventScroll: true }); // la opción se oculta: el foco vuelve acá al cerrar la ventana
  if (action === 'export' || action === 'compartir') {
    abrirMenu(false);
    if (action === 'export') descargarCopia(); else compartirCopia();
  } else if (action === 'recordatorios') {
    abrirMenu(false);
    abrirRecordatorios();
  } else if (action === 'accesibilidad') {
    abrirMenu(false);
    abrirAcceso();
  } else if (action === 'sync') {
    abrirMenu(false);
    abrirSync();
  } else if (action === 'bloqueo') {
    abrirMenu(false);
    abrirBloqueoForm();
  } else if (action === 'video') {
    abrirMenu(false);
    abrirVideo();
  } else if (action === 'guia') {
    abrirMenu(false);
    abrirGuia();
  } else if (action === 'clear') {
    abrirMenu(false);
    abrirBorrarTodo();
  }
});

// Borrar todo no se puede deshacer: el botón se habilita recién al escribir BORRAR
const escribioBorrar = campo => campo.value.trim().toUpperCase() === 'BORRAR';
function abrirBorrarTodo() {
  $('#bt-texto').textContent = `Se borran los conceptos, las revisiones, los haberes, los gastos y todo lo demás que cargaste${conexion ? ', también en tus otros dispositivos sincronizados' : ''}. No se puede deshacer.`;
  $('#bt-copia').textContent = copia.fecha
    ? `Tu última copia es del ${fmtDate(copia.fecha)}. Si hiciste cambios después, cancelá y guardá otra desde el menú ⋯.`
    : 'No hay registro de que hayas guardado una copia. Si la necesitás, cancelá y guardala desde el menú ⋯.';
  $('#bt-confirmar').value = '';
  $('#bt-borrar').disabled = true;
  $('#bt-dlg').showModal();
}
$('#bt-confirmar').addEventListener('input', e => { $('#bt-borrar').disabled = !escribioBorrar(e.target); });
$('#bt-cancelar').addEventListener('click', () => $('#bt-dlg').close());
$('#bt-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!escribioBorrar($('#bt-confirmar'))) return;
  $('#bt-dlg').close();
  state = { conceptos: [], ordenManual: true, antCuentasEnPesos: true, antCriptoEnPesos: true, refEnSuMoneda: true };
  save();
  render();
  renderCopia();
  toast('Se borraron todos los datos');
});

$('#import-file').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  abrirMenu(false);
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || !Array.isArray(data.conceptos)) throw new Error('formato');
    if (!confirm(`¿Recuperar esta copia (${data.conceptos.length} conceptos)? Reemplaza todos los datos actuales${conexion ? ', también en tus otros dispositivos sincronizados' : ''}.`)) return;
    state = normalizar({ ordenManual: !!data.ordenManual, antCuentasEnPesos: !!data.antCuentasEnPesos, antCriptoEnPesos: !!data.antCriptoEnPesos, refUsdEnUsd: !!data.refUsdEnUsd, refEnSuMoneda: !!data.refEnSuMoneda, totalAnterior: data.totalAnterior, revisiones: Array.isArray(data.revisiones) ? data.revisiones : undefined, haberes: Array.isArray(data.haberes) ? data.haberes : undefined, criptoSaldos: Array.isArray(data.criptoSaldos) ? data.criptoSaldos : undefined, ciudad: Array.isArray(data.ciudad) ? data.ciudad : undefined, galicia: Array.isArray(data.galicia) ? data.galicia : undefined, bancosMeses: Array.isArray(data.bancosMeses) ? data.bancosMeses : undefined, gastos: Array.isArray(data.gastos) ? data.gastos : undefined, gastosAnto: Array.isArray(data.gastosAnto) ? data.gastosAnto : undefined, interesesRevisiones: Array.isArray(data.interesesRevisiones) ? data.interesesRevisiones : undefined, opcionesMeses: Array.isArray(data.opcionesMeses) ? data.opcionesMeses : undefined, opcionesRevisiones: Array.isArray(data.opcionesRevisiones) ? data.opcionesRevisiones : undefined, metas: data.metas, cotiz: data.cotiz || undefined, pase: data.pase || undefined, conceptos: data.conceptos.filter(c => c && TIPOS[c.tipo]).map(c => ({ ...c, id: c.id || uid() })) });
    aplicarCotizaciones();
    save();
    render();
    copiaHecha('Copia recuperada');
  } catch {
    toast('El archivo no es una copia válida');
  }
});

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  $('#avisos').append(t); // región que el lector de pantalla lee sola
  setTimeout(() => t.remove(), 2500);
}

// ---------- Ventana de accesibilidad ----------
// Cada opción se ve al tocarla; si se cierra sin guardar, vuelve a lo que había
const accesoDlg = $('#ac-dlg'), accesoForm = $('#ac-form');
function accesoElegido() {
  return normalizarAcceso({ letra: accesoForm.elements.letra.value, contraste: accesoForm.elements.contraste.checked });
}
function abrirAcceso() {
  accesoForm.elements.letra.value = String(acceso.letra);
  accesoForm.elements.contraste.checked = acceso.contraste;
  accesoDlg.showModal();
}
accesoForm.addEventListener('change', () => aplicarAcceso(accesoElegido()));
accesoForm.addEventListener('submit', e => {
  e.preventDefault();
  acceso = accesoElegido();
  localStorage.setItem(ACCESO_KEY, JSON.stringify(acceso));
  accesoDlg.close();
  toast('Accesibilidad guardada');
});
$('#ac-cancelar').addEventListener('click', () => accesoDlg.close());
accesoDlg.addEventListener('close', () => aplicarAcceso(acceso));

// ---------- Guía de uso ----------
// Un paso por tema. img: guia/<img>.webp y <img>-oscuro.webp, capturas con datos inventados.
// Si cambia el nombre de un botón o una pantalla de las que se nombran acá, hay que actualizar el paso y su captura.
const GUIA = [
  { titulo: 'Para qué sirve', img: 'total', alt: 'Tarjeta con el total general en pesos y la diferencia con la última revisión',
    intro: 'En **Al Día** anotás lo que tenés en cada lugar y la app lo suma en pesos.',
    pasos: ['En **Resumen** está el total de todo.', 'Las otras pestañas son para haberes, bancos, gastos e inversiones.', 'Todo queda guardado en este dispositivo. Solo sale de acá, y cifrado, si activás la sincronización.'],
    ir: 'Ver el video (2 minutos)', hacer: () => abrirVideo() },
  { titulo: 'Cargar lo que tenés', img: 'concepto', alt: 'Ventana Nuevo concepto con tipo, nombre, moneda y monto',
    intro: 'Cada lugar donde tenés plata es un concepto: efectivo, una cuenta, un plazo fijo, una inversión.',
    pasos: ['En **Resumen**, tocá el botón **＋**.', 'Elegí el tipo, poné un nombre y el monto. Los puntos de los miles salen solos.', 'Tocá **Guardar**.', 'Para corregirlo o eliminarlo, tocá su nombre en la lista.'],
    ir: 'Cargar un concepto', hacer: () => { mostrarPestana('resumen'); openForm(); } },
  { titulo: 'Dólares, euros y cripto', img: 'cotizaciones', alt: 'Tarjeta Cotizaciones con el dólar oficial, el blue, el euro, BTC y ETH',
    intro: 'Lo que cargues en otra moneda se pasa a pesos con la cotización del día.',
    pasos: ['En dólares y euros, dejá marcado **Actualizar sola con internet**, o escribí la cotización a mano.', 'En BTC y ETH podés poner la cantidad de monedas y el monto se calcula solo.', 'Para usar otro dólar (blue, MEP, CCL), abrí **Cotizaciones** en Resumen y tocá **Elegir dólar o corregir**.'],
    ir: 'Ver las cotizaciones', hacer: () => mostrarSeccion('cotiz') },
  { titulo: 'Plazos fijos', img: 'vencimiento', alt: 'Aviso Vencen pronto con un plazo fijo y el botón Renovar',
    intro: 'Con la fecha, el plazo y la TNA, la app calcula el interés y el vencimiento.',
    pasos: ['Cargalo como un concepto de tipo **Plazo fijo**.', `Cuando faltan ${AVISO_DIAS} días o menos, aparece en **Vencen pronto**.`, 'Si lo renovás en el banco, tocá **Renovar**, revisá la TNA y guardá.', 'En la pestaña **Intereses** ves cuánto vas a cobrar.'],
    ir: 'Cargar un plazo fijo', hacer: () => { mostrarPestana('resumen'); openForm({ tipo: 'plazo_fijo', moneda: 'ARS', plazo: 30, fechaInicio: fmtISO(today()) }, 'Nuevo concepto'); } },
  { titulo: 'Hacer una revisión', img: 'revision', alt: 'Tarjeta Nueva revisión con los cuatro pasos y el botón Pasar montos',
    intro: 'Cada tanto, por ejemplo a mediados y a fin de mes, actualizás los montos y ves cuánto cambió.',
    pasos: ['En **Resumen**, tocá **Nueva revisión**, abajo del total. La app te muestra los pasos y marca los que ya hiciste.', 'Guardá una copia y tocá **Pasar montos**. Así queda guardado lo que tenías.', 'Tocá cada concepto y cargá el monto nuevo.', 'Tocá **Guardar revisión** para guardar el total nuevo.'],
    nota: 'Si te equivocás al pasar los montos, abrí **Revisiones**, tocá **Pasar montos a “anterior”** y después **Deshacer el último pase**.',
    ir: 'Empezar una revisión', hacer: () => { mostrarPestana('resumen'); if (state.conceptos.length) empezarNuevaRev(); else toast('Primero cargá tus conceptos'); } },
  { titulo: 'Ver cómo venís', img: 'evolucion', alt: 'Gráfico Evolución con el total de cada revisión',
    intro: 'Con dos o más revisiones, la app arma un gráfico de tu total.',
    pasos: ['En **Resumen**, abrí **Evolución** y tocá un punto para ver esa fecha.', 'En **Revisiones**, la ⭐ marca tu total más alto.', 'En **Metas de ahorro** podés poner un objetivo y ver cuánto te falta.'],
    ir: 'Ir a Metas de ahorro', hacer: () => mostrarSeccion('metas') },
  { titulo: 'Haberes y gastos', img: 'balance', alt: 'Tarjeta Balance del mes: haberes menos gastos',
    intro: 'Son dos pestañas aparte: no cambian el total de Resumen.',
    pasos: ['En **Haberes**, tocá **Agregar haber** cada vez que cobrás.', 'En **Gastos**, elegí de quién son y tocá **Agregar gasto**.', 'En Haberes, el **Balance del mes** resta la última revisión de gastos de ese mes y muestra cuánto te quedó.'],
    ir: 'Ir a Haberes', hacer: () => mostrarPestana('haberes') },
  { titulo: 'Controlar los bancos', img: 'bancos', alt: 'Una cuenta con ingresos, egresos y la comparación con el saldo en pantalla',
    intro: 'Sirve para comprobar que tus números coinciden con los del banco. Tampoco cambia el total de Resumen.',
    pasos: ['En **Bancos**, tocá **Agregar cuenta** en el banco que corresponda.', 'Cargá los ingresos y los egresos: el saldo final sale solo.', 'En **Saldo en pantalla** poné lo que muestra el banco. Si es igual, dice **Coincide**; si no, muestra la diferencia.', 'Al terminar el mes, tocá **Guardar mes actual**.'],
    ir: 'Ir a Bancos', hacer: () => mostrarPestana('bancos') },
  { titulo: 'Cripto, Intereses y Opciones', img: 'mas', alt: 'Botón Más abierto, con las pestañas Cripto, Intereses y Opciones',
    intro: 'Muestran con más detalle lo que ya cargaste en Resumen. En el celular están en el botón **Más**.',
    pasos: ['**Cripto**: cuánto tenés en BTC y ETH, y cuánto ganaste o perdiste.', '**Intereses**: lo que van a pagar tus plazos fijos.', '**Opciones**: tu saldo, y con **Cargar un mes** anotás lo que obtuviste.'],
    ir: 'Ir a Cripto', hacer: () => mostrarPestana('cripto') },
  { titulo: 'Cuidar tus datos', img: 'menu', alt: 'Menú de los tres puntos con copia de seguridad y ajustes',
    intro: 'Si perdés el celular o borrás los datos del navegador, los recuperás con una copia.',
    pasos: ['Tocá **⋯** arriba a la derecha y elegí **Enviar copia** o **Descargar copia**. Guardala fuera de este dispositivo.', 'En un celular nuevo, usá **Recuperar una copia**: reemplaza todo lo que haya cargado.', 'En el mismo menú están los **recordatorios** de la revisión, el tamaño de la letra y el **bloqueo** con PIN o huella.'] },
];
const guiaDlg = $('#guia-dlg');
let guiaPaso = 0;
// Los textos son fijos; **así** marca lo que se lee igual en la pantalla
function guiaTexto(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>'); }
function renderGuia() {
  const g = GUIA[guiaPaso];
  $('#guia-cuenta').textContent = `Paso ${guiaPaso + 1} de ${GUIA.length}`;
  $('#guia-tema').value = String(guiaPaso);
  $('#guia-avance').style.width = `${(guiaPaso + 1) / GUIA.length * 100}%`;
  $('#guia-titulo').textContent = g.titulo;
  $('#guia-cuerpo').innerHTML = `<p>${guiaTexto(g.intro)}</p>
    <picture><source srcset="guia/${g.img}-oscuro.webp" media="(prefers-color-scheme: dark)"><img src="guia/${g.img}.webp" alt="Ejemplo: ${esc(g.alt)}"></picture>
    <ol>${g.pasos.map(p => `<li><span>${guiaTexto(p)}</span></li>`).join('')}</ol>${g.nota ? `<p class="calc">${guiaTexto(g.nota)}</p>` : ''}`;
  $('#guia-ir').hidden = !g.ir;
  $('#guia-ir').textContent = g.ir || '';
  $('#guia-ant').hidden = guiaPaso === 0;
  $('#guia-sig').textContent = guiaPaso === GUIA.length - 1 ? 'Terminar' : 'Siguiente';
}
function irAlPaso(n) {
  guiaPaso = n;
  renderGuia();
  guiaDlg.scrollTop = 0;
  $('#guia-titulo').focus({ preventScroll: true }); // el lector de pantalla lee el paso nuevo
}
function abrirGuia() {
  guiaDlg.showModal();
  irAlPaso(0);
}
// Abre una sección plegada de Resumen y la deja a la vista
function mostrarSeccion(id) {
  mostrarPestana('resumen');
  const s = $(`#${id}`);
  s.open = true;
  s.querySelector('summary').focus({ preventScroll: true });
  // Queda debajo del encabezado, que es fijo
  window.scrollTo(0, s.getBoundingClientRect().top + window.scrollY - $('.top').offsetHeight - 12);
}
$('#guia-tema').innerHTML = GUIA.map((g, i) => `<option value="${i}">${i + 1}. ${esc(g.titulo)}</option>`).join('');
$('#guia-tema').addEventListener('change', e => { guiaPaso = Number(e.target.value); renderGuia(); });
$('#guia-ant').addEventListener('click', () => irAlPaso(guiaPaso - 1));
$('#guia-sig').addEventListener('click', () => { if (guiaPaso < GUIA.length - 1) irAlPaso(guiaPaso + 1); else guiaDlg.close(); });
$('#guia-ir').addEventListener('click', () => { guiaDlg.close(); GUIA[guiaPaso].hacer(); });
$('#btn-guia').addEventListener('click', abrirGuia);

// ---------- Video tutorial ----------
// No va en la caché del service worker por su tamaño: necesita conexión
const VIDEO_SRC = 'guia/tutorial.mp4?v=4'; // subir el número si se cambia el video
const videoDlg = $('#video-dlg'), video = $('#video');
function abrirVideo() {
  $('#video-error').textContent = '';
  video.hidden = false;
  video.src = VIDEO_SRC;
  videoDlg.showModal();
  video.play().catch(() => { /* si el navegador no lo arranca solo, quedan los controles */ });
}
video.addEventListener('error', () => {
  if (!video.hasAttribute('src')) return; // se vació al cerrar
  video.hidden = true;
  $('#video-error').textContent = 'No se pudo cargar el video. Revisá la conexión y probá de nuevo. La guía paso a paso funciona sin internet.';
});
// Al cerrar se corta también la descarga
videoDlg.addEventListener('close', () => { video.pause(); video.removeAttribute('src'); video.load(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) video.pause(); });
$('#video-guia').addEventListener('click', () => { videoDlg.close(); abrirGuia(); });

// ---------- Pasos de la nueva revisión ----------
// Muestra en Resumen qué hacer y en qué orden. El avance es de este dispositivo y queda guardado aparte de los
// datos: se puede cerrar la app y seguir después.
const NUEVA_KEY = 'cuentas.nuevaRevision';
let nuevaRev = null; // { copia, pase, montos: si ya se hizo cada paso; base: { id: monto al empezar a cargar } }
try { nuevaRev = JSON.parse(localStorage.getItem(NUEVA_KEY)); } catch (e) { /* ilegible: como si no hubiera empezado */ }
if (typeof nuevaRev !== 'object') nuevaRev = null;
let nuevaRevHtml = '';

function guardarNuevaRev(cambios) {
  nuevaRev = cambios && { ...nuevaRev, ...cambios };
  if (nuevaRev) localStorage.setItem(NUEVA_KEY, JSON.stringify(nuevaRev)); else localStorage.removeItem(NUEVA_KEY);
}
// En cripto con cantidad el monto se mueve solo con el precio: lo que carga la persona es la cantidad
function cargadoNuevaRev(c) { return Number(c.cantidad) > 0 ? `x${c.cantidad}` : Number(c.monto) || 0; }
function avanzarNuevaRev(paso) {
  guardarNuevaRev({ [paso]: true, ...(paso === 'pase' ? { base: Object.fromEntries(state.conceptos.map(c => [c.id, cargadoNuevaRev(c)])) } : {}) });
}
function empezarNuevaRev() {
  if (!nuevaRev) {
    const hoy = fmtISO(today());
    guardarNuevaRev({ copia: copia.fecha === hoy, pase: false, montos: false, base: {} });
    // Si ya se pasaron hoy, pasarlos otra vez pisaría lo que había en la revisión anterior
    if (state.pase?.fecha === hoy) avanzarNuevaRev('pase');
  }
  refrescarNuevaRev();
}
// Redibuja también los avisos, que se callan mientras se hace la revisión. Lleva el foco al paso que toca.
function refrescarNuevaRev() {
  renderNuevaRev(true);
  renderCopia();
  renderRecordatorio();
}
function pasosNuevaRev() {
  const nombres = cs => cs.map(c => c.nombre || TIPOS[c.tipo].label).join(', ');
  const sinCambiar = state.conceptos.filter(c => nuevaRev.base?.[c.id] === cargadoNuevaRev(c));
  const cambiados = state.conceptos.length - sinCambiar.length;
  const hayPase = nuevaRev.pase || pasePendiente().cambios.length > 0;
  return [
    { id: 'copia', titulo: 'Guardá una copia', texto: 'Por las dudas, antes de cambiar nada.',
      botones: [['copia', puedeCompartir() ? 'Enviar copia' : 'Descargar copia'], ['saltear-copia', 'Saltear']] },
    { id: 'pase', titulo: 'Pasá los montos a “anterior”',
      texto: hayPase ? 'Así queda guardado lo que tenías, para comparar. Hacelo antes de cargar los montos nuevos.' : 'No hace falta: los saldos anteriores ya son iguales a los montos de ahora.',
      botones: hayPase ? [['pase', 'Pasar montos'], ['saltear-pase', 'Ya los pasé']] : [['saltear-pase', 'Seguir']] },
    { id: 'montos', titulo: 'Cargá los montos nuevos', texto: 'Tocá cada concepto de la lista de abajo y poné lo que tenés hoy.',
      estado: `${cambiados ? `Ya cambiaste ${cambiados} de ${contar(state.conceptos.length)}.` : 'Todavía no cambiaste ninguno.'}${cambiados && sinCambiar.length ? ` Siguen igual: ${nombres(sinCambiar)}.` : ''}`,
      botones: [['montos', 'Ya cargué todo'], ['cotiz', 'Actualizar cotizaciones']] },
    { id: 'rev', titulo: 'Guardá la revisión', texto: `El total de hoy es ${money(totalGeneralPesos(), 'ARS')}.`,
      botones: [['rev', 'Guardar revisión'], ['volver', 'Me falta un monto']] },
  ];
}
function renderNuevaRev(enfocar = false) {
  if (nuevaRev && !state.conceptos.length) guardarNuevaRev(null);
  $('#nr').hidden = !nuevaRev;
  $('#rev-acciones').hidden = !!nuevaRev || !state.conceptos.length;
  if (!nuevaRev) { nuevaRevHtml = ''; return; }
  const pasos = pasosNuevaRev();
  const actual = pasos.findIndex(p => !nuevaRev[p.id]);
  $('#nr-cuenta').textContent = `Paso ${actual + 1} de ${pasos.length}`;
  const html = pasos.map((p, i) => {
    const hecho = !!nuevaRev[p.id];
    const titulo = `<span class="nr-num" aria-hidden="true">${hecho ? '✓' : i + 1}</span><div class="nr-cuerpo"><h3${i === actual ? ' tabindex="-1"' : ''}>${p.titulo}${hecho ? '<span class="solo-lector"> (listo)</span>' : ''}</h3>`;
    if (i !== actual) return `<li class="${hecho ? 'hecho' : ''}">${titulo}</div></li>`;
    return `<li class="actual" aria-current="step">${titulo}<p>${p.texto}</p>${p.estado ? `<p class="nr-estado">${esc(p.estado)}</p>` : ''}</div>
      <div class="acciones">${p.botones.map(([k, t], j) => `<button type="button" data-nr="${k}"${j ? '' : ' class="primary"'}>${t}</button>`).join('')}</div></li>`;
  }).join('');
  // Sin cambios no se toca, para no sacar el foco de un botón
  if (html !== nuevaRevHtml) $('#nr-pasos').innerHTML = nuevaRevHtml = html;
  if (enfocar) {
    $('#nr-pasos .actual h3').focus({ preventScroll: true });
    const { top, bottom } = $('#nr').getBoundingClientRect(), alto = $('.top').offsetHeight + 12;
    if (top < alto || bottom > innerHeight) window.scrollTo(0, top + window.scrollY - alto);
  }
}
$('#btn-nueva-rev').addEventListener('click', empezarNuevaRev);
$('#nr-salir').addEventListener('click', () => {
  guardarNuevaRev(null);
  refrescarNuevaRev();
  $('#btn-nueva-rev').focus({ preventScroll: true });
  toast('Los datos quedan como están');
});
$('#nr-pasos').addEventListener('click', e => {
  const k = e.target.closest('[data-nr]')?.dataset.nr;
  if (k === 'copia') { if (puedeCompartir()) compartirCopia(); else descargarCopia(); }
  else if (k === 'pase') abrirPase();
  else if (k === 'cotiz') traerCotizaciones(true);
  else if (k === 'saltear-copia' || k === 'saltear-pase' || k === 'montos') { avanzarNuevaRev(k.replace('saltear-', '')); renderNuevaRev(true); }
  else if (k === 'volver') { guardarNuevaRev({ montos: false }); renderNuevaRev(true); }
  else if (k === 'rev') {
    guardarNuevaRev(null);
    guardarRevisionDeHoy();
    refrescarNuevaRev();
    $('#btn-nueva-rev').focus({ preventScroll: true });
    window.scrollTo(0, 0); // el total de arriba muestra cuánto cambió
    toast('¡Revisión terminada!');
  }
});

// ---------- Recordatorios de la revisión ----------
// La app no tiene servidor y el navegador no deja programar avisos con la app cerrada: el aviso propio sale al
// abrirla, y para que suene el celular se pasan a su calendario. Van aparte de los datos, como la copia y el bloqueo.
const REC_KEY = 'cuentas.recordatorios';
const REC_MARGEN = 3; // una revisión guardada hasta estos días antes ya cuenta como hecha
const REC_ULTIMO = 0; // día "último del mes"; los demás van de 1 a 28, que existen en todos los meses
let recordatorios = null; // { lista: [{ dia, hora, desde }], hecha, posponer, calendario }
try { recordatorios = JSON.parse(localStorage.getItem(REC_KEY)); } catch (e) { /* ilegible: los de fábrica */ }
if (!Array.isArray(recordatorios?.lista)) {
  guardarRecordatorios({ lista: [15, REC_ULTIMO].map(dia => ({ dia, hora: '10:00', desde: ahoraLocal() })), hecha: '', posponer: '', calendario: '' });
}
let recForm = []; // lo que se está editando en la ventana

function guardarRecordatorios(cambios) {
  recordatorios = { ...recordatorios, ...cambios };
  localStorage.setItem(REC_KEY, JSON.stringify(recordatorios));
}
function ahoraLocal() {
  const n = new Date();
  return `${fmtISO(today())}T${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
}
// Fecha y hora (AAAA-MM-DDTHH:MM) en que cae un recordatorio, a tantos meses del actual
function recFecha(r, meses) {
  const n = new Date();
  const mes = n.getMonth() + meses;
  return `${fmtISO(r.dia === REC_ULTIMO ? Date.UTC(n.getFullYear(), mes + 1, 0) : Date.UTC(n.getFullYear(), mes, r.dia))}T${r.hora}`;
}
function recNombre(r) { return r.dia === REC_ULTIMO ? 'Último día' : `Día ${r.dia}`; }
function recFirma(lista) { return lista.map(r => `${r.dia} ${r.hora}`).sort().join(', '); }
// El último que ya llegó y todavía no se atendió. Los anteriores a haberlo configurado (desde) no cuentan.
function recPendiente() {
  const ahora = ahoraLocal();
  const fecha = recordatorios.lista.flatMap(r => [0, -1].map(m => recFecha(r, m)).filter(f => f <= ahora && f > r.desde)).sort().pop();
  if (!fecha || fecha <= recordatorios.hecha) return null;
  const dia = fecha.slice(0, 10);
  return (state.revisiones || []).some(r => r.fecha >= addDays(dia, -REC_MARGEN)) ? null : fecha;
}
function renderRecordatorio() {
  const fecha = state.conceptos.length ? recPendiente() : null;
  $('#rec-aviso').hidden = !!nuevaRev || !fecha || recordatorios.posponer > fmtISO(today());
  if (!fecha) return;
  const dia = fecha.slice(0, 10);
  $('#rec-aviso-texto').textContent = `${dia === fmtISO(today()) ? 'Es la revisión de hoy.' : `Es la revisión del ${fmtDate(dia)}.`} La app te lleva paso a paso.`;
}
$('#rec-empezar').addEventListener('click', () => { mostrarPestana('resumen'); empezarNuevaRev(); });
$('#rec-hecha').addEventListener('click', () => { guardarRecordatorios({ hecha: ahoraLocal(), posponer: '' }); renderRecordatorio(); toast('Listo, hasta la próxima revisión'); });
$('#rec-luego').addEventListener('click', () => { guardarRecordatorios({ posponer: addDays(fmtISO(today()), 1) }); renderRecordatorio(); toast('Te lo recuerdo mañana'); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderRecordatorio(); });
setInterval(renderRecordatorio, 60000); // por si la hora llega con la app abierta

function abrirRecordatorios() {
  recForm = recordatorios.lista.map(r => ({ ...r }));
  renderRecForm();
  $('#rec-dlg').showModal();
  $('#rec-dlg').scrollTop = 0;
}
function renderRecForm() {
  const dias = [...Array.from({ length: 28 }, (_, i) => i + 1), REC_ULTIMO];
  $('#rec-lista').innerHTML = recForm.map((r, i) => `<li data-i="${i}">
    <label>Día del mes<select data-campo="dia">${dias.map(d => `<option value="${d}"${d === r.dia ? ' selected' : ''}>${d === REC_ULTIMO ? 'Último día' : d}</option>`).join('')}</select></label>
    <label>Hora<input type="time" data-campo="hora" value="${esc(r.hora)}" required></label>
    <button type="button" class="danger" data-quitar aria-label="Quitar el recordatorio: ${recNombre(r)}">✕</button></li>`).join('');
  $('#rec-vacio').hidden = recForm.length > 0;
  renderRecCalendario();
}
function renderRecCalendario() {
  $('#rec-error').textContent = '';
  $('#rec-cal').hidden = !recForm.length;
  $('#rec-cal-nota').hidden = !recordatorios.calendario || recordatorios.calendario === recFirma(recForm);
  $('#rec-google').innerHTML = recForm.map((r, i) => (r.hora ? `<a href="${esc(recGoogle(r))}" target="_blank" rel="noopener" data-i="${i}">${recNombre(r)}, ${esc(r.hora)}</a>` : '')).join('');
}
// Guarda lo editado; false si falta algo. A los que cambiaron se les reinicia `desde` para no avisar por una fecha pasada
function guardarRecForm() {
  const error = recForm.some(r => !r.hora) ? 'Falta la hora de un recordatorio.'
    : new Set(recForm.map(r => r.dia)).size < recForm.length ? 'Hay dos recordatorios para el mismo día.' : '';
  $('#rec-error').textContent = error;
  if (error) { $('#rec-error').scrollIntoView({ block: 'center' }); return false; }
  const igual = r => recordatorios.lista.find(v => v.dia === r.dia && v.hora === r.hora);
  recForm = recForm.map(r => ({ dia: r.dia, hora: r.hora, desde: igual(r)?.desde || ahoraLocal() }));
  guardarRecordatorios({ lista: recForm.map(r => ({ ...r })) });
  renderRecordatorio();
  return true;
}
function pasadoAlCalendario() {
  guardarRecordatorios({ calendario: recFirma(recForm) });
  $('#rec-cal-nota').hidden = true;
}
$('#rec-lista').addEventListener('input', e => {
  const campo = e.target.dataset.campo;
  if (!campo) return;
  recForm[e.target.closest('li').dataset.i][campo] = campo === 'dia' ? Number(e.target.value) : e.target.value;
  renderRecCalendario();
});
$('#rec-lista').addEventListener('click', e => {
  if (!e.target.closest('[data-quitar]')) return;
  recForm.splice(Number(e.target.closest('li').dataset.i), 1);
  renderRecForm();
  $('#rec-agregar').focus();
});
$('#rec-agregar').addEventListener('click', () => {
  const dia = [15, REC_ULTIMO, 1, 10, 20, ...Array.from({ length: 28 }, (_, i) => i + 1)].find(d => !recForm.some(r => r.dia === d));
  if (dia == null) return;
  recForm.push({ dia, hora: recForm.at(-1)?.hora || '10:00' });
  renderRecForm();
  $('#rec-lista li:last-child select').focus();
});
$('#rec-cancelar').addEventListener('click', () => $('#rec-dlg').close());
$('#rec-form').addEventListener('submit', e => {
  e.preventDefault();
  if (!guardarRecForm()) return;
  $('#rec-dlg').close();
  toast('Recordatorios guardados');
});

// Calendario: un evento mensual de 30 minutos por recordatorio, en la hora local del celular
const REC_TITULO = 'Revisar las cuentas';
function recDetalle() { return `En Resumen, tocar Nueva revisión y seguir los pasos.\n${location.origin}${location.pathname}`; }
function recRegla(r) { return `RRULE:FREQ=MONTHLY;BYMONTHDAY=${r.dia === REC_ULTIMO ? -1 : r.dia}`; }
function recInicioFin(r) {
  const inicio = [0, 1].map(m => recFecha(r, m)).find(f => f > ahoraLocal());
  const compacta = t => new Date(t).toISOString().slice(0, 19).replace(/[-:]/g, '');
  const t = Date.parse(`${inicio}:00Z`); // UTC solo para sumar; se escribe sin zona
  return [compacta(t), compacta(t + 30 * 60000)];
}
function recGoogle(r) {
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: REC_TITULO, details: recDetalle(), dates: recInicioFin(r).join('/'), recur: recRegla(r) })}`;
}
function recIcs(lista) {
  const texto = s => s.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
  // Las líneas de más de 75 bytes se parten, como pide el formato; se corta antes porque hay letras de más de un byte
  const linea = s => s.match(/.{1,50}/gu).join('\r\n ');
  const sello = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Al Día//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    ...lista.flatMap(r => {
      const [inicio, fin] = recInicioFin(r);
      // UID nuevo cada vez: con el de un evento ya borrado, algunos calendarios no lo vuelven a crear
      return ['BEGIN:VEVENT', `UID:${uid()}@resumen-de-cuentas`, `DTSTAMP:${sello}`, `DTSTART:${inicio}`, `DTEND:${fin}`, recRegla(r),
        `SUMMARY:${texto(REC_TITULO)}`, `DESCRIPTION:${texto(recDetalle())}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0M', `DESCRIPTION:${texto(REC_TITULO)}`, 'END:VALARM', 'END:VEVENT'];
    }), 'END:VCALENDAR'].map(linea).join('\r\n') + '\r\n';
}
$('#rec-ics').addEventListener('click', () => {
  if (!guardarRecForm()) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([recIcs(recForm)], { type: 'text/calendar' }));
  a.download = 'recordatorios-al-dia.ics';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  pasadoAlCalendario();
  toast('Abrí el archivo descargado para agregarlos');
});
$('#rec-google').addEventListener('click', e => {
  if (!e.target.closest('a')) return;
  if (guardarRecForm()) pasadoAlCalendario(); else e.preventDefault();
});

// ---------- Bloqueo con PIN o huella ----------
// Es una traba de pantalla: los datos siguen sin cifrar en localStorage. Se guarda aparte de los datos
// porque es de este dispositivo: no viaja en la copia ni se pierde al recuperar una.
const BLOQUEO_KEY = 'cuentas.bloqueo';
const BLOQUEO_RECARGA = 'cuentas.recarga'; // sessionStorage: la app se recargó sola para actualizarse
const BLOQUEO_ESPERA = 60000;   // al volver a la app después de este tiempo se pide de nuevo
const BLOQUEO_INTENTOS = 5;     // cada tantos errores seguidos hay que esperar
const BLOQUEO_PAUSA = 30000;    // primera espera; después se duplica
const BLOQUEO_PAUSA_MAX = 900000;
const PIN_VUELTAS = 200000;
let bloqueo = null; // { sal, hash, largo, huella, fallos, hasta }
try { bloqueo = JSON.parse(localStorage.getItem(BLOQUEO_KEY)); } catch (e) { /* ilegible: sin bloqueo */ }
if (!bloqueo?.hash) bloqueo = null;
let bloqueada = false;     // la app está tapada hasta que se ingrese el PIN o la huella
let alConfirmar = null;    // pedido de PIN desde el menú, para cambiar o quitar el bloqueo
let pinEscrito = '';
let verificando = false;
let huellaEnCurso = null;
let salio = 0;
let bloqueoPendiente = false; // falta pedir el PIN: se espera a que termine la pantalla de inicio
const lockDlg = $('#bl-lock');

function guardarBloqueo(nuevo) {
  if (nuevo) localStorage.setItem(BLOQUEO_KEY, JSON.stringify(nuevo));
  else localStorage.removeItem(BLOQUEO_KEY);
  bloqueo = nuevo;
  renderBloqueoMenu();
}
function aB64(buf) { return btoa(String.fromCharCode(...new Uint8Array(buf))); }
function deB64(s) { return Uint8Array.from(atob(s), ch => ch.charCodeAt(0)); }
async function hashPin(pin, sal) {
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return aB64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: PIN_VUELTAS }, clave, 256));
}

// Huella: la verifica el celular (WebAuthn). La app solo recibe si la persona pasó o no.
async function hayHuella() {
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}
async function registrarHuella() {
  const cred = await navigator.credentials.create({ publicKey: {
    rp: { name: 'Al Día' },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Al Día', displayName: 'Al Día' },
    challenge: crypto.getRandomValues(new Uint8Array(32)),
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
    timeout: 60000,
  } });
  return aB64(cred.rawId);
}
async function pedirHuella(automatico) {
  if (!bloqueo?.huella || huellaEnCurso) return;
  const control = huellaEnCurso = new AbortController();
  try {
    const cred = await navigator.credentials.get({ signal: control.signal, publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      allowCredentials: [{ type: 'public-key', id: deB64(bloqueo.huella), transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60000,
    } });
    // Bit 2 de los flags: el celular verificó a la persona (huella, cara o patrón)
    if (!(new Uint8Array(cred.response.authenticatorData)[32] & 4)) throw new Error('sin verificar');
    if (huellaEnCurso === control) desbloquear();
  } catch (e) {
    if (huellaEnCurso === control && !automatico) mensajeLock('No se pudo leer la huella. Probá otra vez o usá el PIN.');
  } finally {
    if (huellaEnCurso === control) huellaEnCurso = null;
  }
}

function mensajeLock(texto) { $('#bl-lock-msg').textContent = texto; }
function faltaEsperar() {
  // El tope evita quedar trabado de más si cambió la hora del celular
  return Math.min(Math.max(0, (bloqueo?.hasta || 0) - Date.now()), BLOQUEO_PAUSA_MAX);
}
function renderLock() {
  $('#bl-puntos').innerHTML = Array.from({ length: bloqueo?.largo || 4 }, (_, i) => `<i${i < pinEscrito.length ? ' class="lleno"' : ''}></i>`).join('');
  const espera = faltaEsperar() > 0;
  document.querySelectorAll('#bl-lock [data-tecla]').forEach(b => { b.disabled = espera; });
}
let relojEspera = 0;
function contarEspera() {
  clearTimeout(relojEspera);
  renderLock();
  const ms = faltaEsperar();
  if (!lockDlg.open) return;
  if (!ms) { mensajeLock(''); return; }
  const s = Math.ceil(ms / 1000);
  mensajeLock(`Muchos intentos seguidos. Esperá ${s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`}.`);
  relojEspera = setTimeout(contarEspera, 1000);
}
function mostrarLock() {
  pinEscrito = '';
  $('#bl-teclado').hidden = false;
  $('#bl-olvido').hidden = true;
  $('#bl-lock-titulo').textContent = bloqueada ? 'Ingresá tu PIN' : 'Confirmá que sos vos';
  $('#bl-lock-huella').hidden = !bloqueo.huella;
  $('#bl-lock-cancelar').hidden = bloqueada;
  // Al confirmar desde el menú, Atrás cancela; con la app bloqueada no hace nada
  lockDlg.setAttribute('closedby', bloqueada ? 'none' : 'closerequest');
  if (!lockDlg.open) lockDlg.showModal();
  contarEspera();
}
function bloquear() {
  if (!bloqueo || bloqueada) return;
  bloqueada = true;
  document.documentElement.classList.add('bloqueado');
  if (alConfirmar) { alConfirmar(false); alConfirmar = null; }
  // Cerrar y abrir la deja por encima de cualquier otra ventana abierta
  if (lockDlg.open) lockDlg.close();
  mostrarLock();
  const pedir = () => { if (bloqueada) pedirHuella(true); };
  if (document.hasFocus()) pedir(); else window.addEventListener('focus', pedir, { once: true });
}
function cerrarLock(ok) {
  huellaEnCurso?.abort();
  huellaEnCurso = null;
  clearTimeout(relojEspera);
  pinEscrito = '';
  bloqueada = false;
  document.documentElement.classList.remove('bloqueado');
  lockDlg.close();
  const fin = alConfirmar;
  alConfirmar = null;
  fin?.(ok);
}
function desbloquear() {
  if (bloqueo.fallos || bloqueo.hasta) guardarBloqueo({ ...bloqueo, fallos: 0, hasta: 0 });
  cerrarLock(true);
}
// Pide el PIN o la huella antes de cambiar o quitar el bloqueo
function confirmarIdentidad() {
  return new Promise(res => { alConfirmar = res; mostrarLock(); pedirHuella(true); });
}
async function teclaPin(t) {
  if (verificando || faltaEsperar() || $('#bl-teclado').hidden) return;
  if (t === 'borrar') pinEscrito = pinEscrito.slice(0, -1);
  else pinEscrito += t;
  mensajeLock('');
  renderLock();
  if (pinEscrito.length < bloqueo.largo) return;
  verificando = true;
  try {
    const bien = await hashPin(pinEscrito, deB64(bloqueo.sal)) === bloqueo.hash;
    if (!lockDlg.open) return; // entró con la huella mientras tanto
    if (bien) { desbloquear(); return; }
    const fallos = (bloqueo.fallos || 0) + 1;
    const tandas = fallos % BLOQUEO_INTENTOS ? 0 : fallos / BLOQUEO_INTENTOS;
    guardarBloqueo({ ...bloqueo, fallos, hasta: tandas ? Date.now() + Math.min(BLOQUEO_PAUSA * 2 ** (tandas - 1), BLOQUEO_PAUSA_MAX) : 0 });
    pinEscrito = '';
    contarEspera();
    if (!tandas) mensajeLock('Ese PIN no es. Probá otra vez.');
  } finally {
    verificando = false;
  }
}
lockDlg.addEventListener('click', e => {
  const t = e.target.closest('[data-tecla]');
  if (t) teclaPin(t.dataset.tecla);
});
lockDlg.addEventListener('keydown', e => {
  if ($('#bl-teclado').hidden) return;
  if (/^\d$/.test(e.key)) teclaPin(e.key);
  else if (e.key === 'Backspace') teclaPin('borrar');
});
// El botón Atrás de Android no puede cerrar el bloqueo; si el navegador lo cierra igual, se vuelve a abrir
lockDlg.addEventListener('cancel', e => {
  e.preventDefault();
  if (!bloqueada) cerrarLock(false);
});
lockDlg.addEventListener('close', () => {
  if (lockDlg.open) return;
  if (bloqueada) mostrarLock();
  else if (alConfirmar) cerrarLock(false);
});
$('#bl-lock-cancelar').addEventListener('click', () => cerrarLock(false));
$('#bl-lock-huella').addEventListener('click', () => { mensajeLock(''); pedirHuella(false); });

// Olvidé el PIN: con la app abierta todavía se puede guardar una copia; bloqueada, solo queda borrar
$('#bl-olvide').addEventListener('click', () => {
  $('#bl-teclado').hidden = true;
  $('#bl-olvido').hidden = false;
  $('#bl-borrado').hidden = !bloqueada;
  $('#bl-borrar-texto').value = '';
  $('#bl-borrar').disabled = true;
  const conHuella = bloqueo.huella ? 'Volvé y entrá con la huella: después podés poner otro PIN desde el menú ⋯. ' : '';
  $('#bl-olvido-texto').textContent = conHuella + (bloqueada
    ? `${conHuella ? 'Si tampoco podés con la huella,' : 'El PIN no se puede recuperar:'} hay que borrar los datos de este dispositivo y recuperar una copia. ${copia.fecha ? `Tu última copia es del ${fmtDate(copia.fecha)}.` : 'No hay registro de que hayas guardado una copia.'}`
    : 'Antes de cerrar la app, cancelá y guardá una copia desde el menú ⋯. Así vas a poder recuperar todo.');
});
$('#bl-volver').addEventListener('click', mostrarLock);
$('#bl-borrar-texto').addEventListener('input', e => { $('#bl-borrar').disabled = !escribioBorrar(e.target); });
$('#bl-borrar').addEventListener('click', () => {
  if (!bloqueada || $('#bl-borrar').disabled) return;
  Object.keys(localStorage).filter(k => k.startsWith('cuentas.')).forEach(k => localStorage.removeItem(k));
  location.reload();
});

// Al salir se tapa la pantalla, para que al volver no se alcance a ver nada antes del PIN
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    salio = Date.now();
    document.documentElement.classList.toggle('tapado', !!bloqueo);
    return;
  }
  const fuera = Date.now() - salio;
  if (salio && (fuera >= BLOQUEO_ESPERA || fuera < 0)) bloquear();
  document.documentElement.classList.remove('tapado');
});
// La recarga por una versión nueva llega apenas se entra: no hay que pedir el PIN dos veces
function recordarDesbloqueo() {
  if (bloqueo && !bloqueada && !bloqueoPendiente) sessionStorage.setItem(BLOQUEO_RECARGA, String(Date.now()));
}
function recienDesbloqueada() {
  const hace = Date.now() - Number(sessionStorage.getItem(BLOQUEO_RECARGA) || 0);
  sessionStorage.removeItem(BLOQUEO_RECARGA);
  return hace >= 0 && hace < 10000;
}

// Ventana para activar, cambiar o quitar
function renderBloqueoMenu() {
  $('#menu-bloqueo').hidden = !globalThis.crypto?.subtle;
  $('#menu-bloqueo-texto').textContent = bloqueo ? `Bloqueo: ${bloqueo.huella ? 'PIN y huella' : 'PIN'}` : 'Bloquear la app con PIN';
}
async function abrirBloqueoForm(cambiarPin) {
  const huella = await hayHuella();
  const crear = !bloqueo || cambiarPin === true;
  $('#bl-titulo').textContent = cambiarPin ? 'Cambiar el PIN' : bloqueo ? 'Bloqueo de la app' : 'Bloquear la app';
  $('#bl-activo').hidden = crear;
  $('#bl-crear').hidden = !crear;
  $('#bl-guardar').hidden = !crear;
  $('#bl-guardar').textContent = cambiarPin ? 'Guardar' : 'Activar';
  $('#bl-cancelar').textContent = crear ? 'Cancelar' : 'Cerrar';
  $('#bl-texto').hidden = !!cambiarPin;
  $('#bl-pin').value = $('#bl-pin2').value = '';
  $('#bl-error').textContent = '';
  $('#bl-huella-campo').hidden = !huella || !!bloqueo;
  $('#bl-huella').checked = huella && !bloqueo;
  $('#bl-copia').textContent = $('#copia-estado').textContent + '.';
  if (bloqueo) {
    $('#bl-activo-texto').textContent = `Activado con ${bloqueo.huella ? 'PIN y huella' : 'PIN'}. Se pide al abrir la app y al volver después de más de un minuto.`;
    $('#bl-huella-btn').textContent = bloqueo.huella ? 'Dejar de usar la huella' : 'Entrar también con la huella';
    $('#bl-huella-btn').hidden = !huella && !bloqueo.huella;
  }
  if (!$('#bl-dlg').open) $('#bl-dlg').showModal();
  $('#bl-dlg').scrollTop = 0;
  if (crear) $('#bl-pin').focus();
}
document.querySelectorAll('.bl-pin').forEach(i => i.addEventListener('input', () => { i.value = i.value.replace(/\D/g, ''); $('#bl-error').textContent = ''; }));
$('#bl-cancelar').addEventListener('click', () => $('#bl-dlg').close());
$('#bl-form').addEventListener('submit', async e => {
  e.preventDefault();
  if ($('#bl-crear').hidden || $('#bl-guardar').disabled) return;
  const pin = $('#bl-pin').value;
  if (!/^\d{4,6}$/.test(pin)) { $('#bl-error').textContent = 'El PIN tiene que tener de 4 a 6 números.'; return; }
  if (pin !== $('#bl-pin2').value) { $('#bl-error').textContent = 'Los dos PIN no coinciden.'; return; }
  $('#bl-guardar').disabled = true;
  try {
    const cambio = !!bloqueo;
    const quiereHuella = !cambio && $('#bl-huella').checked;
    const sal = crypto.getRandomValues(new Uint8Array(16));
    const hash = await hashPin(pin, sal);
    guardarBloqueo({ sal: aB64(sal), hash, largo: pin.length, huella: bloqueo?.huella || null, fallos: 0, hasta: 0 });
    let msg = cambio ? 'PIN cambiado' : 'Bloqueo activado';
    if (quiereHuella) {
      try { guardarBloqueo({ ...bloqueo, huella: await registrarHuella() }); } catch { msg = 'Bloqueo activado solo con PIN: no se pudo agregar la huella'; }
    }
    $('#bl-dlg').close();
    toast(msg);
  } catch {
    $('#bl-error').textContent = 'No se pudo guardar el PIN en este dispositivo.';
  } finally {
    $('#bl-guardar').disabled = false;
  }
});
$('#bl-huella-btn').addEventListener('click', async () => {
  if (!await confirmarIdentidad()) return;
  if (bloqueo.huella) {
    guardarBloqueo({ ...bloqueo, huella: null });
    toast('Ahora se entra solo con el PIN');
  } else {
    try { guardarBloqueo({ ...bloqueo, huella: await registrarHuella() }); toast('Huella agregada'); } catch { toast('No se pudo agregar la huella'); }
  }
  $('#bl-dlg').close();
});
$('#bl-cambiar').addEventListener('click', async () => { if (await confirmarIdentidad()) abrirBloqueoForm(true); });
$('#bl-quitar').addEventListener('click', async () => {
  if (!await confirmarIdentidad()) return;
  guardarBloqueo(null);
  $('#bl-dlg').close();
  toast('Bloqueo quitado');
});

renderBloqueoMenu();
// El PIN y la huella se piden al terminar la pantalla de inicio, que mientras tanto tapa todo
if (!recienDesbloqueada()) {
  bloqueoPendiente = !!bloqueo;
  window.finSplash.then(() => { bloqueoPendiente = false; bloquear(); });
}

// ---------- Sincronización entre dispositivos ----------
// Cada dispositivo guarda todo como siempre y además lo sube, cifrado, a un servicio propio en Cloudflare (servidor/).
// Del código salen dos cosas: la llave para entrar y la clave que cifra. Al servicio solo le llega la primera.
const SYNC_URL = 'https://al-dia-sync.brandaster.workers.dev'; // dirección del servicio; vacía = la opción no aparece
const SYNC_CADA = 20000; // con la app a la vista
const SYNC_LETRAS = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789'; // sin I, L, O ni U, que se confunden
let syncEstado = ''; // '' | 'cargando' | 'sinred' | 'caida' | 'error'
let syncReloj = 0, syncEnCurso = false, syncOtraVez = false;
const syncDlg = $('#sy-dlg');

const syncDir = () => SYNC_URL;
class SyncError extends Error { constructor(tipo) { super(tipo); this.tipo = tipo; } }
function codigoNuevo() {
  return [...crypto.getRandomValues(new Uint8Array(20))].map(b => SYNC_LETRAS[b % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');
}
function leerCodigo(t) {
  const c = t.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');
  return c.length === 20 && [...c].every(x => SYNC_LETRAS.includes(x)) ? c.replace(/(.{4})(?=.)/g, '$1-') : null;
}
const syncLlaves = {};
async function llavesDe(codigo) {
  if (syncLlaves[codigo]) return syncLlaves[codigo];
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(codigo.replace(/-/g, '')), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const alg = info => ({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('al-dia-sync'), info: enc.encode(info) });
  return (syncLlaves[codigo] = {
    entrar: aB64(await crypto.subtle.deriveBits(alg('entrar'), base, 256)),
    cifrar: await crypto.subtle.deriveKey(alg('cifrar'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']),
  });
}
async function pasarPor(bytes, transformador) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transformador)).arrayBuffer());
}
async function cifrar(codigo, objeto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const claro = await pasarPor(new TextEncoder().encode(JSON.stringify(objeto)), new CompressionStream('gzip'));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, (await llavesDe(codigo)).cifrar, claro));
  let s = '';
  for (const parte of [iv, cifrado]) for (let i = 0; i < parte.length; i += 8192) s += String.fromCharCode(...parte.subarray(i, i + 8192));
  return btoa(s);
}
async function descifrar(codigo, texto) {
  try {
    const b = deB64(texto);
    const claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, (await llavesDe(codigo)).cifrar, b.subarray(12));
    const r = JSON.parse(new TextDecoder().decode(await pasarPor(claro, new DecompressionStream('gzip'))));
    if (!Array.isArray(r?.datos?.conceptos)) throw new Error('formato');
    return { datos: normalizar(r.datos), sellos: r.sellos };
  } catch { throw new SyncError('error'); }
}
async function pedirSync(codigo, method, { desde, cuerpo } = {}) {
  let r;
  const { entrar } = await llavesDe(codigo);
  try {
    r = await fetch(`${syncDir()}/v1${desde ? `?desde=${desde}` : ''}`, {
      method, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${entrar}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
      body: cuerpo && JSON.stringify(cuerpo),
    });
    if (r.ok) return await r.json();
  } catch { throw new SyncError('sinred'); }
  throw new SyncError({ 403: 'codigo', 404: 'vacia', 409: 'version' }[r.status] || 'error');
}

// Con una ventana abierta no se tocan los datos: se podría pisar lo que se está editando. Se sigue al cerrarla.
function syncOcupada() { return ordenando || !!document.querySelector('dialog[open]:not(#sy-dlg)'); }
function programarSync(ms) {
  if (!conexion || !syncDir()) return;
  clearTimeout(syncReloj);
  syncReloj = setTimeout(sincronizar, ms);
}
async function sincronizar() {
  if (!conexion || !syncDir()) return;
  if (syncEnCurso) { syncOtraVez = true; return; }
  if (syncOcupada()) return;
  clearTimeout(syncReloj);
  syncEnCurso = true;
  syncOtraVez = false;
  const codigo = conexion.codigo;
  const vigente = () => conexion?.codigo === codigo; // se pudo desconectar mientras se esperaba la respuesta
  if (syncEstado !== '') { syncEstado = 'cargando'; renderSync(); }
  try {
    for (let intento = 0; ; intento++) {
      const r = await pedirSync(codigo, 'GET', { desde: conexion.version });
      const otro = r.datos ? await descifrar(codigo, r.datos) : null;
      if (!vigente()) return;
      if (otro) {
        if (syncOcupada()) return;
        const mio = { datos: JSON.parse(JSON.stringify(state)), sellos: conexion.sellos };
        const junto = Sync.unir(mio, otro);
        const cambio = Sync.texto(junto.datos) !== Sync.texto(mio.datos);
        if (cambio) {
          state = junto.datos;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); // sin sellar: los sellos ya vienen de la unión
          if (!copia.cambios) guardarCopiaInfo({ cambios: true });
        }
        guardarConexion({ version: r.version, sellos: junto.sellos, sucio: Sync.texto(junto) !== Sync.texto(otro) });
        if (cambio) { render(); renderCotiz(); renderCopia(); renderRecordatorio(); }
      }
      if (!conexion.sucio) break;
      const marca = syncCambios;
      const datos = await cifrar(codigo, { datos: state, sellos: conexion.sellos });
      if (!vigente()) return;
      try {
        const { version } = await pedirSync(codigo, 'PUT', { cuerpo: { version: conexion.version, datos } });
        if (!vigente()) return;
        guardarConexion({ version, sucio: marca !== syncCambios });
        if (marca !== syncCambios) syncOtraVez = true;
        break;
      } catch (e) {
        // El otro dispositivo subió algo en el medio: traerlo, unir y probar de nuevo
        if (e.tipo !== 'version' || intento >= 4) throw e;
      }
    }
    guardarConexion({ ultima: Date.now() });
    syncEstado = '';
  } catch (e) {
    if (vigente()) syncEstado = ['codigo', 'vacia'].includes(e.tipo) ? 'caida' : e.tipo === 'sinred' ? 'sinred' : 'error';
  } finally {
    syncEnCurso = false;
    if (syncEstado === 'cargando') syncEstado = '';
    renderSync();
    if (syncOtraVez) programarSync(500);
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) programarSync(0); });
window.addEventListener('online', () => programarSync(0));
document.addEventListener('close', () => programarSync(300), true); // al cerrar cualquier ventana
setInterval(() => { if (!document.hidden && syncEstado !== 'caida') programarSync(0); }, SYNC_CADA);

function syncTexto() {
  if (syncEstado === 'caida') return 'Se dejó de sincronizar: los datos de internet se borraron o el código cambió. Desconectá este dispositivo y conectalo otra vez.';
  if (syncEstado === 'sinred') return 'Sin conexión. Los cambios quedan guardados acá y se sincronizan solos cuando vuelva.';
  if (syncEstado === 'error') return 'No se pudo sincronizar. Se vuelve a intentar solo.';
  if (!conexion?.ultima) return 'Sincronizando…';
  const d = new Date(conexion.ultima);
  return `Última sincronización: ${fmtDate(fechaLocal(d))} ${d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })}.`;
}
function renderSync() {
  $('#menu-sync').hidden = !syncDir() || !globalThis.crypto?.subtle || !globalThis.CompressionStream;
  $('#menu-sync-texto').textContent = !conexion ? 'Sincronizar con otro dispositivo'
    : `Sincronización: ${syncEstado === 'caida' ? 'desconectada' : syncEstado === 'error' ? 'con problemas' : syncEstado === 'sinred' ? 'sin conexión' : 'activada'}`;
  $('#sy-estado').textContent = conexion ? syncTexto() : '';
}
function mostrarSync(paso) {
  for (const p of ['inicio', 'unir', 'elegir', 'activo']) $(`#sy-${p}`).hidden = p !== paso;
  $('#sy-titulo').textContent = paso === 'activo' ? 'Sincronización' : 'Sincronizar dispositivos';
  $('#sy-cancelar').textContent = paso === 'activo' ? 'Cerrar' : 'Cancelar';
  $('#sy-error').textContent = '';
  renderSync();
}
function abrirSync() {
  $('#sy-codigo-ver').hidden = true;
  $('#sy-ver').hidden = false;
  $('#sy-codigo').value = '';
  mostrarSync(conexion ? 'activo' : 'inicio');
  syncDlg.showModal();
  syncDlg.scrollTop = 0;
}
function mostrarCodigo() {
  $('#sy-codigo-texto').textContent = conexion.codigo;
  $('#sy-codigo-ver').hidden = false;
  $('#sy-ver').hidden = true;
}
// Traba los botones mientras espera a internet y muestra el error si falla
async function pasoSync(hacer) {
  const botones = [...syncDlg.querySelectorAll('button:not(#sy-cancelar)')];
  if (botones.some(b => b.disabled)) return;
  botones.forEach(b => { b.disabled = true; });
  $('#sy-error').textContent = '';
  try { await hacer(); } catch (e) {
    $('#sy-error').textContent = { sinred: 'No hay conexión con el servicio. Probá de nuevo.', codigo: 'Ese código no es. Fijate que esté igual que en el otro dispositivo.', vacia: 'Ese código no tiene datos. Primero activá la sincronización en el otro dispositivo.', ocupada: 'La sincronización ya está activada en otro dispositivo. Elegí “Ya tengo un código”.' }[e.tipo] || 'No se pudo. Probá de nuevo.';
  } finally { botones.forEach(b => { b.disabled = false; }); }
}
let syncOtro = null; // lo que hay en el otro dispositivo, mientras se elige qué hacer con lo de este

$('#sy-crear').addEventListener('click', () => pasoSync(async () => {
  const codigo = codigoNuevo(), marca = JSON.stringify(state);
  // Todo se sella ahora: si después se junta con otro dispositivo, ante un mismo dato distinto queda el de este
  const sellos = Sync.sellar({}, JSON.parse(marca), null, Date.now());
  const datos = await cifrar(codigo, { datos: JSON.parse(marca), sellos });
  let version;
  try { ({ version } = await pedirSync(codigo, 'PUT', { cuerpo: { version: 0, datos } })); } catch (e) {
    throw ['codigo', 'version'].includes(e.tipo) ? new SyncError('ocupada') : e;
  }
  conexion = null;
  // Si algo cambió mientras subía (una cotización), se sella y se sube después
  const ahora = JSON.parse(JSON.stringify(state)), igual = JSON.stringify(state) === marca;
  guardarConexion({ codigo, version, sellos: igual ? sellos : Sync.sellar(JSON.parse(marca), ahora, sellos, Date.now(), true), sucio: !igual, ultima: Date.now() });
  syncEstado = '';
  mostrarSync('activo');
  mostrarCodigo();
}));
$('#sy-tengo').addEventListener('click', () => { mostrarSync('unir'); $('#sy-codigo').focus(); });
$('#sy-form').addEventListener('submit', e => {
  e.preventDefault();
  if ($('#sy-unir').hidden) return;
  pasoSync(async () => {
    const codigo = leerCodigo($('#sy-codigo').value);
    if (!codigo) { $('#sy-error').textContent = 'El código tiene 20 letras y números. Revisá que esté completo.'; return; }
    const r = await pedirSync(codigo, 'GET');
    syncOtro = { codigo, version: r.version, ...(await descifrar(codigo, r.datos)) };
    if (!syncDlg.open) return;
    if (!hayDatos()) { conectarCon(false); return; }
    $('#sy-elegir-texto').textContent = `Este dispositivo tiene ${contar(state.conceptos.length)} y el otro, ${contar(syncOtro.datos.conceptos.length)}. ¿Qué hacemos con lo que hay acá?`;
    mostrarSync('elegir');
  });
});
function hayDatos() { return Object.values(state).some(v => Array.isArray(v) && v.length); }
function conectarCon(juntar) {
  const { codigo, version, datos, sellos } = syncOtro;
  const junto = juntar ? Sync.unir({ datos: JSON.parse(JSON.stringify(state)), sellos: null }, { datos, sellos }) : { datos, sellos };
  if (hayDatos()) descargarCopia();
  state = junto.datos;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  conexion = null;
  guardarConexion({ codigo, version, sellos: junto.sellos, sucio: juntar, ultima: Date.now() });
  syncOtro = null;
  syncEstado = '';
  guardarCopiaInfo({ cambios: true });
  render();
  renderCotiz();
  renderCopia();
  renderRecordatorio();
  mostrarSync('activo');
  toast('Dispositivos sincronizados');
  programarSync(0);
}
$('#sy-usar').addEventListener('click', () => conectarCon(false));
$('#sy-juntar').addEventListener('click', () => conectarCon(true));
$('#sy-ver').addEventListener('click', async () => { if (!bloqueo || await confirmarIdentidad()) mostrarCodigo(); });
$('#sy-copiar').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(conexion.codigo); toast('Código copiado'); } catch { toast('No se pudo copiar: anotalo a mano'); }
});
$('#sy-ahora').addEventListener('click', () => { if (syncEstado === '') syncEstado = 'cargando'; sincronizar(); });
$('#sy-salir').addEventListener('click', () => {
  if (!confirm('¿Dejar de sincronizar este dispositivo? Los datos quedan acá, pero los cambios ya no pasan de uno al otro.')) return;
  desconectar();
  toast('Este dispositivo ya no se sincroniza');
});
$('#sy-borrar').addEventListener('click', () => {
  if (!confirm('¿Borrar los datos de internet? Se deja de sincronizar en todos los dispositivos y el código deja de servir. Lo que hay en cada dispositivo no se borra.')) return;
  pasoSync(async () => {
    await pedirSync(conexion.codigo, 'DELETE').catch(e => { if (e.tipo !== 'codigo') throw e; });
    desconectar();
    toast('Datos de internet borrados');
  });
});
function desconectar() {
  localStorage.removeItem(SYNC_KEY);
  conexion = null;
  syncEstado = '';
  renderCopia();
  mostrarSync('inicio');
}
$('#sy-cancelar').addEventListener('click', () => syncDlg.close());
syncDlg.addEventListener('close', () => { syncOtro = null; });

// ---------- PWA ----------
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredPrompt = e;
  $('#btn-install').hidden = false;
});
$('#btn-install').addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  $('#btn-install').hidden = true;
});
window.addEventListener('appinstalled', () => { $('#btn-install').hidden = true; });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  // Cuando se activa una versión nueva del service worker, recargar una vez para usar los archivos nuevos.
  const habiaControlador = !!navigator.serviceWorker.controller;
  let recargando = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!habiaControlador || recargando) return;
    recargando = true;
    recordarDesbloqueo();
    location.reload();
  });
}

// ---------- Inicio ----------
fillTipos(F('tipo'));
fillTipos($('#filter'));
$('#bancos').innerHTML = BANCOS.map(b => `<option value="${esc(b)}">`).join('');
if (aplicarCotizaciones()) guardarEstado(true);
render();
renderCopia();
traerCotizaciones();
renderSync();
programarSync(0);
