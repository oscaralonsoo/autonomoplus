// El panel de control: quien administra ve las solicitudes y da o quita acceso a la app.
import { ErrorCuenta, cambiarEstado, darmeAcceso, entrar, listarCuentas } from './cuenta.js';

const $ = (s) => document.querySelector(s);
const GUARDADA = 'autonomoplus-panel';
const oficios = { electricista: 'Electricista', fontaneria: 'Fontanería', reformas: 'Reformas', peluqueria: 'Peluquería', estetica: 'Estética', otro: 'Otro oficio' };
const fecha = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

let sesion = JSON.parse(sessionStorage.getItem(GUARDADA) ?? 'null');
let cuentas = [];
let filtro = 'pendiente';

function crear(etiqueta, atributos = {}, ...hijos) {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos)) {
    if (k in e) e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...hijos);
  return e;
}

function verLista(si) {
  $('#entrar').hidden = si;
  $('#lista').hidden = !si;
  $('#salir').hidden = !si;
  $('#quien').hidden = !si;
  $('#quien').textContent = si ? sesion.correo : '';
}

function salir() {
  sesion = null;
  sessionStorage.removeItem(GUARDADA);
  cuentas = [];
  verLista(false);
  $('#correo').focus();
}

async function cargar() {
  const fallo = $('#fallo-lista');
  fallo.hidden = true;
  try {
    cuentas = await listarCuentas(sesion);
    sessionStorage.setItem(GUARDADA, JSON.stringify(sesion));
    pintar();
  } catch (e) {
    if (e.estado === 403) {
      salir();
      const aviso = $('#form-entrar .aviso-fallo');
      aviso.textContent = 'Esta cuenta no tiene permiso para usar el panel.';
      aviso.hidden = false;
      return;
    }
    fallo.textContent = e instanceof ErrorCuenta ? e.message : 'No se han podido cargar las solicitudes.';
    fallo.hidden = false;
  }
}

const acciones = {
  pendiente: [['Dar acceso', 'aprobada', ''], ['Rechazar', 'rechazada', 'suave']],
  aprobada: [['Quitar acceso', 'rechazada', 'suave']],
  rechazada: [['Dar acceso', 'aprobada', '']],
};

function pintar() {
  for (const b of document.querySelectorAll('[data-filtro]')) {
    b.setAttribute('aria-selected', String(b.dataset.filtro === filtro));
    b.querySelector('span').textContent = cuentas.filter((c) => c.estado === b.dataset.filtro).length;
  }
  const visibles = cuentas.filter((c) => c.estado === filtro);
  const vacio = { pendiente: 'No hay solicitudes por revisar.', aprobada: 'Nadie tiene acceso todavía.', rechazada: 'No hay cuentas sin acceso.' };
  $('#cuentas').replaceChildren(...(visibles.length ? visibles.map(fila) : [crear('li', { className: 'vacio' }, vacio[filtro])]));
}

function fila(c) {
  const tuya = c.id === sesion.correo;
  const botones = tuya
    ? [crear('span', { className: 'tuya' }, 'Es tu cuenta')]
    : acciones[c.estado].map(([texto, nuevo, clase]) => {
      const b = crear('button', { type: 'button', className: `boton pequeno ${clase}` }, texto);
      b.setAttribute('aria-label', `${texto} a ${c.nombre}`);
      b.addEventListener('click', () => cambiar(c, nuevo, b));
      return b;
    });
  const tel = c.telefono.replace(/\s/g, '');
  return crear('li', {},
    crear('div', { className: 'quien-es' },
      crear('b', {}, c.nombre),
      crear('span', {}, `${c.nombreNegocio}, ${oficios[c.oficio] ?? c.oficio}`),
      crear('span', { className: 'contacto' },
        ...(tel ? [crear('a', { href: `tel:${tel.startsWith('+') ? tel : `+34${tel}`}` }, c.telefono), ' '] : []),
        crear('a', { href: `mailto:${c.correo}` }, c.correo)),
      crear('small', {}, c.fechaSolicitud instanceof Date ? `Pidió la demo el ${fecha.format(c.fechaSolicitud)}` : '')),
    crear('div', { className: 'botones' }, ...botones));
}

async function cambiar(c, nuevo, boton) {
  if (nuevo === 'rechazada' && c.estado === 'aprobada'
    && !confirm(`${c.nombre} ya no podrá entrar en la app. ¿Quitarle el acceso?`)) return;
  for (const b of boton.parentElement.querySelectorAll('button')) b.disabled = true;
  try {
    await cambiarEstado(sesion, c.id, nuevo);
    c.estado = nuevo;
    pintar();
  } catch (e) {
    const fallo = $('#fallo-lista');
    fallo.textContent = e instanceof ErrorCuenta ? e.message : 'No se ha podido cambiar. Prueba otra vez.';
    fallo.hidden = false;
    for (const b of boton.parentElement.querySelectorAll('button')) b.disabled = false;
  }
}

$('#form-entrar').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const form = ev.target;
  const aviso = form.querySelector('.aviso-fallo');
  const boton = form.querySelector('button');
  aviso.hidden = true;
  boton.disabled = true;
  try {
    sesion = await entrar(form.elements.correo.value.trim().toLowerCase(), form.elements.clave.value);
    form.elements.clave.value = '';
    verLista(true);
    await cargar();
    // Quien administra también usa la app.
    if (sesion) await darmeAcceso(sesion).then(cargar).catch(() => {});
  } catch (e) {
    aviso.textContent = e instanceof ErrorCuenta ? e.message : 'No se ha podido entrar.';
    aviso.hidden = false;
  } finally {
    boton.disabled = false;
  }
});

for (const b of document.querySelectorAll('[data-filtro]')) {
  b.addEventListener('click', () => { filtro = b.dataset.filtro; pintar(); });
}
$('#recargar').addEventListener('click', cargar);
$('#salir').addEventListener('click', salir);

if (sesion) {
  verLista(true);
  cargar();
}
