// Cuentas y solicitudes de demo, guardadas en Firebase.
// Sin librerías: se habla directamente con Firebase Authentication y Firestore.
import { config } from './config.js';

const raiz = `projects/${config.proyecto}/databases/(default)/documents`;

/** Un fallo con un texto que se puede enseñar tal cual. */
export class ErrorCuenta extends Error {}

const mensajes = {
  EMAIL_EXISTS: 'Ya hay una cuenta con ese correo.',
  INVALID_EMAIL: 'Ese correo no parece correcto.',
  WEAK_PASSWORD: 'La contraseña es demasiado corta. Usa al menos 8 caracteres.',
  INVALID_LOGIN_CREDENTIALS: 'El correo o la contraseña no son correctos.',
  INVALID_PASSWORD: 'El correo o la contraseña no son correctos.',
  EMAIL_NOT_FOUND: 'El correo o la contraseña no son correctos.',
  USER_DISABLED: 'Esta cuenta está desactivada.',
  TOO_MANY_ATTEMPTS_TRY_LATER: 'Demasiados intentos. Espera unos minutos.',
  ADMIN_ONLY_OPERATION: 'Ahora mismo no se pueden crear cuentas nuevas. Inténtalo más tarde.',
  OPERATION_NOT_ALLOWED: 'Ahora mismo no se pueden crear cuentas nuevas. Inténtalo más tarde.',
  PASSWORD_DOES_NOT_MEET_REQUIREMENTS: 'La contraseña no es lo bastante segura. Prueba con una más larga, con letras y números.',
  PERMISSION_DENIED: 'No se ha podido guardar la solicitud. Prueba otra vez.',
};

async function pedir(url, { cuerpo, token, metodo = 'POST', formulario = false } = {}) {
  let r;
  try {
    r = await fetch(url, {
      method: metodo,
      headers: {
        'Content-Type': formulario ? 'application/x-www-form-urlencoded' : 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: cuerpo === undefined ? undefined : formulario ? new URLSearchParams(cuerpo) : JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new ErrorCuenta('No hay conexión. Comprueba internet y prueba otra vez.');
  }
  const datos = await r.json().catch(() => ({}));
  if (r.ok) return datos;
  const error = datos.error ?? datos[0]?.error ?? {};
  const codigo = error.status === 'PERMISSION_DENIED' ? 'PERMISSION_DENIED' : String(error.message ?? '').split(' ')[0].split(':')[0];
  // Para poder averiguar qué ha pasado si alguien nos lo cuenta.
  console.warn('Firebase respondió', r.status, error.message ?? datos);
  const e = new ErrorCuenta(mensajes[codigo] ?? `No se ha podido hacer. Prueba otra vez. (Código: ${codigo || r.status})`);
  e.codigo = codigo;
  e.estado = r.status;
  throw e;
}

// --- La sesión ---

const deSesion = (d) => ({
  uid: d.localId ?? d.user_id,
  correo: d.email,
  token: d.idToken ?? d.id_token,
  renovar: d.refreshToken ?? d.refresh_token,
  caduca: Date.now() + Number(d.expiresIn ?? d.expires_in ?? 3600) * 1000,
});

export async function crearCuenta(correo, clave) {
  const d = await pedir(`${config.cuentas}/v1/accounts:signUp?key=${config.clave}`, {
    cuerpo: { email: correo, password: clave, returnSecureToken: true },
  });
  return deSesion(d);
}

export async function entrar(correo, clave) {
  const d = await pedir(`${config.cuentas}/v1/accounts:signInWithPassword?key=${config.clave}`, {
    cuerpo: { email: correo, password: clave, returnSecureToken: true },
  });
  return deSesion(d);
}

export async function recuperarClave(correo) {
  await pedir(`${config.cuentas}/v1/accounts:sendOobCode?key=${config.clave}`, {
    cuerpo: { requestType: 'PASSWORD_RESET', email: correo },
  });
}

/** El pase de la sesión, renovado si está a punto de caducar. */
async function pase(sesion) {
  if (sesion.caduca - Date.now() > 60000) return sesion.token;
  const d = await pedir(`${config.sesiones}/v1/token?key=${config.clave}`, {
    cuerpo: { grant_type: 'refresh_token', refresh_token: sesion.renovar },
    formulario: true,
  });
  Object.assign(sesion, deSesion({ ...d, email: sesion.correo }));
  return sesion.token;
}

// --- Firestore ---

const aValor = (v) => (typeof v === 'string' ? { stringValue: v } : { booleanValue: v });
const deValor = (v) => {
  if ('mapValue' in v) return deCampos(v.mapValue.fields);
  if ('timestampValue' in v) return new Date(v.timestampValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('nullValue' in v) return null;
  return Object.values(v)[0];
};
const deCampos = (campos = {}) => Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, deValor(v)]));
// Cada cuenta se guarda con su correo como nombre, para encontrarla a simple vista.
const deDocumento = (d) => ({ id: decodeURIComponent(d.name.split('/').at(-1)), ...deCampos(d.fields) });
const ficha = (correo) => `${raiz}/cuentas/${correo}`;

async function escribir(sesion, writes) {
  await pedir(`${config.firestore}/v1/${raiz}:commit?key=${config.clave}`, { cuerpo: { writes }, token: await pase(sesion) });
}

/** La solicitud de demo de esta cuenta, o undefined si aún no hay. */
export async function leerSolicitud(sesion) {
  try {
    const d = await pedir(`${config.firestore}/v1/${raiz}/cuentas/${encodeURIComponent(sesion.correo)}?key=${config.clave}`, {
      metodo: 'GET', token: await pase(sesion),
    });
    return deDocumento(d);
  } catch (e) {
    if (e.estado === 404) return undefined;
    throw e;
  }
}

/** Siempre empieza pendiente: solo el administrador puede dar acceso. */
export async function pedirDemo(sesion, { nombre, negocio, oficio, telefono }) {
  await guardarCuenta(sesion, { nombre, nombreNegocio: negocio, oficio, telefono, estado: 'pendiente' });
}

function guardarCuenta(sesion, datos) {
  const campos = { ...datos, correo: sesion.correo, idUsuario: sesion.uid };
  return escribir(sesion, [{
    update: { name: ficha(sesion.correo), fields: Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, aValor(v)])) },
    updateTransforms: [{ fieldPath: 'fechaSolicitud', setToServerValue: 'REQUEST_TIME' }],
    currentDocument: { exists: false },
  }]);
}

// --- Para el panel ---

export async function listarCuentas(sesion) {
  const r = await pedir(`${config.firestore}/v1/${raiz}:runQuery?key=${config.clave}`, {
    token: await pase(sesion),
    cuerpo: { structuredQuery: { from: [{ collectionId: 'cuentas' }], orderBy: [{ field: { fieldPath: 'fechaSolicitud' }, direction: 'DESCENDING' }], limit: 500 } },
  });
  return r.filter((x) => x.document).map((x) => deDocumento(x.document));
}

export async function cambiarEstado(sesion, correo, estado) {
  await escribir(sesion, [{
    update: { name: ficha(correo), fields: { estado: aValor(estado) } },
    updateMask: { fieldPaths: ['estado'] },
    updateTransforms: [{ fieldPath: 'fechaRevision', setToServerValue: 'REQUEST_TIME' }],
    currentDocument: { exists: true },
  }]);
}

/** El administrador también usa la app: su propia cuenta, con acceso. */
export async function darmeAcceso(sesion) {
  try {
    await guardarCuenta(sesion, { nombre: 'Administración', nombreNegocio: 'AutonomoPlus', oficio: 'otro', telefono: '', estado: 'aprobada' });
  } catch (e) {
    // 409: ya la tenía.
    if (e.estado !== 409) throw e;
  }
}
