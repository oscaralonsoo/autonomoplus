// Datos de la web. Es lo único que cambia entre este ordenador y la web publicada.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);

export const config = {
  // De Firebase: "Configuración del proyecto". No son secretos.
  proyecto: local ? 'demo-mi-negocio' : 'project-auto-26319',
  clave: local ? 'demo' : 'AIzaSyAl3Zz8YJccC8cAoBOeIe132pWTjfJtLaA',
  firestore: local ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com',
  cuentas: local ? 'http://127.0.0.1:9099/identitytoolkit.googleapis.com' : 'https://identitytoolkit.googleapis.com',
  sesiones: local ? 'http://127.0.0.1:9099/securetoken.googleapis.com' : 'https://securetoken.googleapis.com',
  // La última versión de la app que se ha publicado.
  descarga: 'https://github.com/oscaralonsoo/autonomoplus/releases/latest/download/AutonomoPlus.apk',
};
