// El panel de control: quien administra ve las solicitudes, da o quita acceso a la app
// y decide de quién es cada web.
import { ErrorCuenta, altaWeb, asignarWeb, cambiarEnlace, cambiarEstado, darmeAcceso, entrar, leerWeb, listarCuentas, listarWebs } from './cuenta.js?v=8';

const $ = (s) => document.querySelector(s);
const GUARDADA = 'autonomoplus-panel';
const oficios = { electricista: 'Electricista', fontaneria: 'Fontanería', reformas: 'Reformas', peluqueria: 'Peluquería', estetica: 'Estética', otro: 'Otro oficio' };
const fecha = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

let sesion = JSON.parse(sessionStorage.getItem(GUARDADA) ?? 'null');
let cuentas = [];
let webs = [];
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
  $('#webs').hidden = !si;
  $('#salir').hidden = !si;
  $('#quien').hidden = !si;
  $('#quien').textContent = si ? sesion.correo : '';
}

function salir() {
  sesion = null;
  sessionStorage.removeItem(GUARDADA);
  cuentas = [];
  webs = [];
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
    await cargarWebs();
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
    pintarWebs();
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

// --- Webs ---

const conAcceso = () => cuentas.filter((c) => c.estado === 'aprobada' && c.idUsuario);
const nombreDe = (c) => (c.id === sesion.correo ? 'Tú (sin asignar a nadie)' : `${c.nombre}, ${c.nombreNegocio} (${c.correo})`);

/** Las cuentas con acceso, para elegir de quién es una web. Una web por cuenta. */
function opciones(select, actual = '') {
  const tienen = new Set(webs.map((w) => w.idDueno));
  const lista = conAcceso().sort((a, b) => (a.id === sesion.correo) - (b.id === sesion.correo) || a.nombre.localeCompare(b.nombre, 'es'));
  select.replaceChildren(
    crear('option', { value: '' }, 'Elige una cuenta'),
    ...lista.map((c) => {
      const ocupada = tienen.has(c.idUsuario) && c.idUsuario !== actual && c.id !== sesion.correo;
      return crear('option', { value: c.correo, disabled: ocupada }, nombreDe(c) + (ocupada ? ' · ya tiene una web' : ''));
    }),
  );
  const suya = lista.find((c) => c.idUsuario === actual);
  select.value = suya ? suya.correo : '';
  return suya;
}

async function cargarWebs() {
  const fallo = $('#fallo-webs');
  fallo.hidden = true;
  try {
    webs = await listarWebs(sesion);
  } catch (e) {
    fallo.textContent = e instanceof ErrorCuenta ? e.message : 'No se han podido cargar las webs.';
    fallo.hidden = false;
  }
  pintarWebs();
}

function pintarWebs() {
  opciones($('#dueno-web'));
  const filas = webs.map((w) => {
    const select = crear('select', { 'aria-label': `De quién es ${w.nombre}` });
    const suya = opciones(select, w.idDueno);
    // Si su dueño ya no tiene acceso, se ve igualmente quién es.
    if (!suya && w.correoDueno) select.options[0].textContent = `${w.correoDueno} (sin acceso)`;
    const antes = select.value;
    const boton = crear('button', { type: 'button', className: 'boton pequeno' }, 'Cambiar');
    boton.disabled = true;
    select.addEventListener('change', () => { boton.disabled = !select.value || select.value === antes; });
    boton.addEventListener('click', () => pasar(w, select, boton));
    const tuya = w.idDueno === sesion.uid;
    return crear('li', {},
      crear('div', { className: 'quien-es' },
        crear('b', {}, w.nombre),
        direccion(w),
        crear('small', {}, tuya ? 'Sin asignar: ahora es tuya' : `De ${w.correoDueno}`)),
      crear('div', { className: 'botones' }, select, boton));
  });
  $('#lista-webs').replaceChildren(...(filas.length ? filas : [crear('li', { className: 'vacio' }, 'Todavía no hay webs.')]));
}

async function pasar(w, select, boton) {
  const dueno = cuentas.find((c) => c.correo === select.value);
  if (!dueno || !confirm(`${w.nombre} pasará a ser de ${dueno.nombre}. Lo que llegue desde la web le llegará a su app. ¿Seguir?`)) return;
  boton.disabled = select.disabled = true;
  try {
    await asignarWeb(sesion, w.id, dueno);
    Object.assign(w, { idDueno: dueno.idUsuario, correoDueno: dueno.correo });
  } catch (e) {
    const fallo = $('#fallo-webs');
    fallo.textContent = e instanceof ErrorCuenta ? e.message : 'No se ha podido cambiar. Prueba otra vez.';
    fallo.hidden = false;
  }
  pintarWebs();
}

$('#form-web').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const form = ev.target;
  const aviso = form.querySelector('.aviso-fallo');
  const hecho = form.querySelector('.hecho-web');
  const boton = form.querySelector('button');
  aviso.hidden = hecho.hidden = true;
  const dueno = cuentas.find((c) => c.correo === form.elements.dueno.value);
  if (!form.elements.direccion.value.trim() || !dueno) {
    aviso.textContent = !dueno ? 'Elige para quién es la web.' : 'Pega la dirección de la web.';
    aviso.hidden = false;
    return;
  }
  boton.disabled = true;
  try {
    const web = await leerWeb(form.elements.direccion.value);
    const nombre = form.elements.nombre.value.trim() || dueno.nombreNegocio;
    await altaWeb(sesion, web, nombre, dueno);
    form.reset();
    hecho.textContent = `Hecho: ${nombre} ya es de ${dueno.correo}.`;
    hecho.hidden = false;
    await cargarWebs();
  } catch (e) {
    aviso.textContent = e instanceof ErrorCuenta ? e.message : 'No se ha podido añadir la web.';
    aviso.hidden = false;
  } finally {
    boton.disabled = false;
  }
});

/** La dirección de una web, con un botón para ponerla o cambiarla ahí mismo. */
function direccion(w) {
  const caja = crear('span', { className: 'direccion' });
  const ver = () => {
    const editar = crear('button', { type: 'button', className: 'enlace-boton' }, w.enlace ? 'Cambiar' : 'Poner la dirección');
    editar.setAttribute('aria-label', `${w.enlace ? 'Cambiar' : 'Poner'} la dirección de ${w.nombre}`);
    editar.addEventListener('click', escribirla);
    caja.replaceChildren(
      ...(w.enlace ? [crear('a', { href: w.enlace, target: '_blank', rel: 'noopener' }, w.enlace.replace(/^https:\/\//, '')), ' '] : [crear('span', {}, 'Sin dirección '), ]),
      editar,
    );
  };
  const escribirla = () => {
    const campo = crear('input', { type: 'url', inputMode: 'url', value: w.enlace || 'https://', placeholder: 'https://oscaralonsoo.github.io/…' });
    campo.setAttribute('aria-label', `Dirección de ${w.nombre}`);
    const guardar = crear('button', { type: 'submit', className: 'boton pequeno' }, 'Guardar');
    const cancelar = crear('button', { type: 'button', className: 'boton pequeno suave' }, 'Cancelar');
    const fallo = crear('span', { className: 'fallo', role: 'alert' });
    const form = crear('form', { className: 'editar-direccion', noValidate: true }, campo, guardar, cancelar, fallo);
    cancelar.addEventListener('click', ver);
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      guardar.disabled = cancelar.disabled = true;
      fallo.textContent = '';
      try {
        w.enlace = await cambiarEnlace(sesion, w.id, campo.value);
        ver();
      } catch (e) {
        fallo.textContent = e instanceof ErrorCuenta ? e.message : 'No se ha podido guardar. Prueba otra vez.';
        guardar.disabled = cancelar.disabled = false;
      }
    });
    caja.replaceChildren(form);
    campo.focus();
  };
  ver();
  return caja;
}
