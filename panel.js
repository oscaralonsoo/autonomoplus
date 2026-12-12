// El panel de control: quien administra ve las solicitudes, da o quita acceso a la app
// y decide de quién es cada web.
import { ErrorCuenta, altaWeb, asignarWeb, cambiarEnlace, cambiarEstado, darmeAcceso, entrar, leerWeb, listarCuentas, listarWebs } from './cuenta.js?v=10';
import { correoAcceso } from './correo.js?v=10';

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
  const vacio = { pendiente: 'No hay solicitudes de demo por revisar.', aprobada: 'Nadie tiene acceso todavía.', rechazada: 'No hay cuentas sin acceso.' };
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
    crear('div', { className: 'botones' }, ...botones),
    ...[!tuya && lineaWeb(c)].filter(Boolean));
}

async function cambiar(c, nuevo, boton) {
  if (nuevo === 'rechazada' && c.estado === 'aprobada'
    && !confirm(`${c.nombre} ya no podrá entrar en la app. ¿Quitarle el acceso?`)) return;
  for (const b of boton.parentElement.querySelectorAll('button')) b.disabled = true;
  try {
    await cambiarEstado(sesion, c.id, nuevo);
    const antes = c.estado;
    c.estado = nuevo;
    pintar();
    if (nuevo === 'aprobada' && antes !== 'aprobada') avisarPorCorreo(c);
  } catch (e) {
    const fallo = $('#fallo-lista');
    fallo.textContent = e instanceof ErrorCuenta ? e.message : 'No se ha podido cambiar. Prueba otra vez.';
    fallo.hidden = false;
    for (const b of boton.parentElement.querySelectorAll('button')) b.disabled = false;
  }
}

/** Le manda el correo de "ya tienes acceso" y dice en el panel si ha salido. */
async function avisarPorCorreo(c) {
  const nota = $('#nota-correo');
  try {
    const enviado = await correoAcceso(c);
    nota.textContent = enviado ? `Le hemos enviado un correo a ${c.correo} para avisarle.` : '';
    nota.classList.remove('fallo');
  } catch {
    nota.textContent = `No se ha podido enviar el correo a ${c.correo}. Avísale tú.`;
    nota.classList.add('fallo');
  }
  nota.hidden = !nota.textContent;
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

const libres = () => webs.filter((w) => w.idDueno === sesion.uid);
const webDe = (c) => webs.find((w) => w.idDueno === c.idUsuario);
const yo = () => ({ idUsuario: sesion.uid, correo: sesion.correo });
const fallarWebs = (e, texto) => {
  const fallo = $('#fallo-lista');
  fallo.textContent = e instanceof ErrorCuenta ? e.message : texto;
  fallo.hidden = false;
};

async function cargarWebs() {
  try {
    webs = await listarWebs(sesion);
  } catch (e) {
    fallarWebs(e, 'No se han podido cargar las webs.');
  }
  pintar();
  pintarWebs();
}

/** En la fila de cada autónomo: su web, o elegir una de las libres. */
function lineaWeb(c) {
  const w = webDe(c);
  if (w) {
    const quitar = crear('button', { type: 'button', className: 'enlace-boton' }, 'Quitarle la web');
    quitar.addEventListener('click', () => pasar(w, yo(), `${c.nombre} dejará de ver ${w.nombre} en su app. ¿Quitársela?`));
    return crear('div', { className: 'su-web' }, crear('b', {}, `Web: ${w.nombre}`), direccion(w), quitar);
  }
  if (c.estado !== 'aprobada') return null;
  const disponibles = libres();
  if (!disponibles.length) return crear('div', { className: 'su-web' }, crear('span', {}, 'Sin web. Añade una abajo para poder dársela.'));
  const select = crear('select', { 'aria-label': `Web para ${c.nombre}` },
    crear('option', { value: '' }, 'Sin web: elige una'),
    ...disponibles.map((x) => crear('option', { value: x.id }, x.nombre)));
  const dar = crear('button', { type: 'button', className: 'boton pequeno' }, 'Dársela');
  dar.disabled = true;
  select.addEventListener('change', () => { dar.disabled = !select.value; });
  dar.addEventListener('click', () => {
    const x = webs.find((y) => y.id === select.value);
    pasar(x, c, `${x.nombre} pasará a ser de ${c.nombre}. Podrá cambiarla desde su app y le llegará lo que le pidan en ella. ¿Seguir?`);
  });
  return crear('div', { className: 'su-web elegir' }, select, dar);
}

function pintarWebs() {
  const filas = libres().map((w) => crear('li', {},
    crear('div', { className: 'quien-es' }, crear('b', {}, w.nombre), direccion(w))));
  $('#lista-webs').replaceChildren(...(filas.length ? filas : [crear('li', { className: 'vacio' }, 'Todas las webs tienen dueño.')]));
}

async function pasar(w, dueno, pregunta) {
  if (!confirm(pregunta)) return;
  try {
    await asignarWeb(sesion, w.id, dueno);
    Object.assign(w, { idDueno: dueno.idUsuario, correoDueno: dueno.correo });
  } catch (e) {
    fallarWebs(e, 'No se ha podido cambiar. Prueba otra vez.');
  }
  pintar();
  pintarWebs();
}

$('#form-web').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const form = ev.target;
  const aviso = form.querySelector('.aviso-fallo');
  const hecho = form.querySelector('.hecho-web');
  const boton = form.querySelector('button');
  aviso.hidden = hecho.hidden = true;
  const nombre = form.elements.nombre.value.trim();
  if (!form.elements.direccion.value.trim() || !nombre) {
    aviso.textContent = !nombre ? 'Pon el nombre del negocio.' : 'Pega la dirección de la web.';
    aviso.hidden = false;
    return;
  }
  boton.disabled = true;
  try {
    const web = await leerWeb(form.elements.direccion.value);
    await altaWeb(sesion, web, nombre, yo());
    form.reset();
    hecho.textContent = `Hecho: ${nombre} está en la lista. Ya puedes dársela a un autónomo.`;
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
