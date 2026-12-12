// Cuentas y solicitudes de demo, guardadas en Firebase.
// Sin librerías: se habla directamente con Firebase Authentication y Firestore.
import { config } from './config.js?v=10';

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

// --- Webs: cada una es un negocio, con su dueño ---

const aValorTodo = (v) => {
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aValorTodo) } };
  if (v !== null && typeof v === 'object') return { mapValue: { fields: aCamposTodo(v) } };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return { integerValue: String(v) };
  return { stringValue: v };
};
const aCamposTodo = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, aValorTodo(v)]));
const negocioDoc = (id) => `${raiz}/negocios/${id}`;

/** Todas las webs, con su dirección. */
export async function listarWebs(sesion) {
  const token = await pase(sesion);
  const r = await pedir(`${config.firestore}/v1/${raiz}:runQuery?key=${config.clave}`, {
    token, cuerpo: { structuredQuery: { from: [{ collectionId: 'negocios' }], limit: 500 } },
  });
  const webs = r.filter((x) => x.document).map((x) => deDocumento(x.document));
  await Promise.all(webs.map(async (w) => {
    try {
      const d = await pedir(`${config.firestore}/v1/${negocioDoc(w.id)}/publico/web?key=${config.clave}&mask.fieldPaths=enlace`, { metodo: 'GET', token });
      w.enlace = d.fields?.enlace?.stringValue ?? '';
    } catch {
      w.enlace = '';
    }
  }));
  return webs.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

/**
 * Lee una web ya publicada: a qué negocio escribe (su config.js) y qué se puede
 * cambiar desde la app (su negocio.js). Si trae calculadoras, hace presupuestos.
 */
export async function leerWeb(direccion) {
  let url;
  try {
    url = new URL(direccion.trim());
  } catch {
    throw new ErrorCuenta('Esa dirección no parece correcta. Cópiala entera, con https://');
  }
  if (!config.webs.includes(url.origin)) {
    throw new ErrorCuenta(`Solo se pueden añadir webs publicadas en ${config.webs.join(' o ')}.`);
  }
  if (!url.pathname.endsWith('/')) url.pathname = url.pathname.replace(/\/[^/]*\.html?$/, '') + '/';
  let web, negocio, ficha;
  try {
    [{ config: web }, negocio, ficha] = await Promise.all(['config.js', 'negocio.js', 'ficha.js'].map((f) => import(new URL(f, url).href)));
  } catch {
    throw new ErrorCuenta('No se ha podido leer esa web. Comprueba que está publicada y que es una web de AutonomoPlus.');
  }
  if (!web?.negocio || !negocio.apartados || !ficha.documentoInicial) {
    throw new ErrorCuenta('Esa web no es de AutonomoPlus, o le falta su config.js.');
  }
  if (!/^[a-z0-9-]{1,60}$/.test(web.negocio)) throw new ErrorCuenta('El nombre de negocio de su config.js solo puede llevar minúsculas, números y guiones.');
  const calculadora = await fetch(new URL('calculadoras.js', url), { method: 'HEAD' }).then((r) => r.ok).catch(() => false);
  return { id: web.negocio, enlace: url.href, calculadora, documento: ficha.documentoInicial(negocio.apartados) };
}

/** Da de alta una web leída con leerWeb y se la asigna a una cuenta. */
export async function altaWeb(sesion, web, nombre, dueno) {
  try {
    await escribir(sesion, [
      {
        update: { name: negocioDoc(web.id), fields: aCamposTodo({ nombre, calculadora: web.calculadora, idDueno: dueno.idUsuario, correoDueno: dueno.correo }) },
        currentDocument: { exists: false },
      },
      {
        // La dirección solo se guarda si es segura (https): la app la abre.
        update: { name: `${negocioDoc(web.id)}/publico/web`, fields: aCamposTodo({ ...web.documento, ...(web.enlace.startsWith('https://') && { enlace: web.enlace }) }) },
        currentDocument: { exists: false },
      },
    ]);
  } catch (e) {
    if (e.estado === 409 || e.codigo === 'ALREADY_EXISTS') throw new ErrorCuenta('Esa web ya está dada de alta. Búscala en la lista para cambiar de quién es.');
    if (e.codigo === 'PERMISSION_DENIED') throw new ErrorCuenta('Firebase no ha dejado guardar la web. Comprueba que tu cuenta es la de administración.');
    throw e;
  }
}

/**
 * Pasa una web a otra cuenta. Los móviles del dueño anterior dejan de recibir
 * sus avisos.
 */
export async function asignarWeb(sesion, id, dueno) {
  const r = await pedir(`${config.firestore}/v1/${raiz}:runQuery?key=${config.clave}`, {
    token: await pase(sesion),
    cuerpo: { structuredQuery: { from: [{ collectionId: 'moviles' }], where: { fieldFilter: { field: { fieldPath: 'negocio' }, op: 'EQUAL', value: { stringValue: id } } }, limit: 100 } },
  });
  await escribir(sesion, [
    {
      update: { name: negocioDoc(id), fields: aCamposTodo({ idDueno: dueno.idUsuario, correoDueno: dueno.correo }) },
      updateMask: { fieldPaths: ['idDueno', 'correoDueno'] },
      currentDocument: { exists: true },
    },
    ...r.filter((x) => x.document).map((x) => ({ delete: x.document.name })),
  ]);
}

/** Pone o cambia la dirección de una web: la app la abre en "Ver mi web". */
export async function cambiarEnlace(sesion, id, direccion) {
  let url;
  try {
    url = new URL(direccion.trim());
  } catch {
    throw new ErrorCuenta('Esa dirección no parece correcta. Cópiala entera, con https://');
  }
  if (url.protocol !== 'https:') throw new ErrorCuenta('La dirección tiene que empezar por https://');
  if (url.href.length > 200) throw new ErrorCuenta('Esa dirección es demasiado larga.');
  await escribir(sesion, [{
    update: { name: `${negocioDoc(id)}/publico/web`, fields: { enlace: { stringValue: url.href } } },
    updateMask: { fieldPaths: ['enlace'] },
    currentDocument: { exists: true },
  }]);
  return url.href;
}
