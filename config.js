// Datos de la web. Es lo único que cambia entre este ordenador y la web publicada.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);

export const config = {
  // De Firebase: "Configuración del proyecto". No son secretos.
  proyecto: local ? 'demo-mi-negocio' : 'project-auto-26319',
  clave: local ? 'demo' : 'AIzaSyAl3Zz8YJccC8cAoBOeIe132pWTjfJtLaA',
  firestore: local ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com',
  cuentas: local ? 'http://127.0.0.1:9099/identitytoolkit.googleapis.com' : 'https://identitytoolkit.googleapis.com',
  sesiones: local ? 'http://127.0.0.1:9099/securetoken.googleapis.com' : 'https://securetoken.googleapis.com',
  // De dónde pueden ser las webs que se dan de alta en el panel. El panel
  // ejecuta su código para leerlas, así que solo webs nuestras.
  webs: local ? ['http://localhost:5000', 'http://localhost:5002'] : ['https://oscaralonsoo.github.io'],
  // La última versión de la app que se ha publicado.
  descarga: 'https://github.com/oscaralonsoo/autonomoplus/releases/latest/download/AutonomoPlus.apk',
  web: 'https://oscaralonsoo.github.io/autonomoplus/',
  // EmailJS (emailjs.com): "Email Services", "Email Templates" y "Account".
  // No son secretos: EmailJS está pensado para usarse desde la web.
  // En este ordenador no se envía nada, para no mandar correos de prueba.
  correos: local ? {} : {
    servicio: '',
    clavePublica: '',
    solicitud: '',
    acceso: '',
  },
};
