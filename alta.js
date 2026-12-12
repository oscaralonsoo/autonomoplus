// La página principal: el enlace de descarga y el formulario para pedir una demo.
import { config } from './config.js?v=10';
import { ErrorCuenta, crearCuenta, entrar, leerSolicitud, pedirDemo } from './cuenta.js?v=10';
import { correoSolicitud } from './correo.js?v=10';

for (const a of document.querySelectorAll('a[data-descarga]')) a.href = config.descarga;

const form = document.querySelector('#form-demo');

const reglas = {
  nombre: (v) => (v ? '' : 'Escribe tu nombre.'),
  negocio: (v) => (v ? '' : 'Escribe el nombre de tu negocio.'),
  oficio: (v) => (v ? '' : 'Elige a qué te dedicas.'),
  telefono: (v) => (/^\+?\d{9,15}$/.test(v.replace(/[\s.\-()]/g, '')) ? '' : 'Escribe un móvil de 9 cifras.'),
  correo: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Escribe un correo como nombre@ejemplo.com.'),
  clave: (v) => (v.length >= 8 ? '' : 'Usa al menos 8 caracteres.'),
  acepto: (v) => (v ? '' : 'Tienes que aceptar la política de privacidad.'),
};

function marcar(nombre, fallo) {
  const entrada = form.elements[nombre];
  const p = entrada.closest('.campo').querySelector('.fallo');
  p.id ||= `${nombre}-fallo`;
  entrada.setAttribute('aria-describedby', [entrada.closest('.campo').querySelector('.ayuda')?.id, p.id].filter(Boolean).join(' '));
  entrada.setAttribute('aria-invalid', String(Boolean(fallo)));
  p.textContent = fallo;
  p.hidden = !fallo;
}

form?.addEventListener('input', (ev) => { if (ev.target.name in reglas) marcar(ev.target.name, ''); });

const leer = (n) => (form.elements[n].type === 'checkbox' ? form.elements[n].checked : form.elements[n].value.trim());

/** Si la persona ya tenía cuenta, entra con ella; si no, la crea. */
async function sesionPara(correo, clave) {
  try {
    return await crearCuenta(correo, clave);
  } catch (e) {
    if (e.codigo !== 'EMAIL_EXISTS') throw e;
    try {
      return await entrar(correo, clave);
    } catch {
      throw new ErrorCuenta('Ya hay una cuenta con ese correo. Si es tuya, escribe su contraseña.');
    }
  }
}

const textos = {
  pendiente: 'Ya habías pedido una demo con este correo. La estamos revisando; podrás entrar en la app en cuanto te demos acceso.',
  aprobada: 'Ya tienes acceso. Descarga la app y entra con este correo y tu contraseña.',
  rechazada: 'Ya habías pedido una demo con este correo y de momento no tienes acceso.',
};

form?.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  let primero;
  for (const n of Object.keys(reglas)) {
    const fallo = reglas[n](leer(n));
    marcar(n, fallo);
    if (fallo) primero ??= form.elements[n];
  }
  if (primero) return primero.focus();

  const boton = form.querySelector('button[type=submit]');
  const aviso = form.querySelector('.aviso-fallo');
  boton.disabled = true;
  boton.textContent = 'Enviando…';
  aviso.hidden = true;
  try {
    const sesion = await sesionPara(leer('correo').toLowerCase(), form.elements.clave.value);
    let texto;
    const antes = await leerSolicitud(sesion);
    if (antes) {
      texto = textos[antes.estado] ?? textos.pendiente;
    } else {
      await pedirDemo(sesion, {
        nombre: leer('nombre'),
        negocio: leer('negocio'),
        oficio: leer('oficio'),
        telefono: leer('telefono').replace(/[^\d+]/g, '').replace(/(\d{3})(\d{3})(\d{3})$/, ' $1 $2 $3').trim(),
      });
      // Si el correo falla, la solicitud ya está guardada: no se avisa de error.
      correoSolicitud({ nombre: leer('nombre'), correo: leer('correo').toLowerCase(), negocio: leer('negocio') })
        .catch((e) => console.warn('No se ha enviado el correo de solicitud', e));
    }
    form.hidden = true;
    const hecho = document.querySelector('#hecho');
    if (texto) document.querySelector('#hecho-texto').textContent = texto;
    hecho.hidden = false;
    hecho.focus();
  } catch (e) {
    aviso.textContent = e instanceof ErrorCuenta ? e.message : 'No se ha podido enviar. Prueba otra vez.';
    aviso.hidden = false;
  } finally {
    boton.disabled = false;
    boton.textContent = 'Pedir la demo';
  }
});
