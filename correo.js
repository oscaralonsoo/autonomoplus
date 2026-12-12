// Correos automáticos con EmailJS: salen desde el Gmail de AutonomoPlus.
// Si EmailJS no está configurado (config.correos vacío), no se envía nada.
import { config } from './config.js?v=10';

const DIRECCION = 'https://api.emailjs.com/api/v1.0/email/send';

async function enviar(plantilla, datos) {
  const c = config.correos;
  if (!c?.servicio || !c?.clavePublica || !c[plantilla]) return false;
  const r = await fetch(DIRECCION, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      service_id: c.servicio,
      template_id: c[plantilla],
      user_id: c.clavePublica,
      template_params: datos,
    }),
  });
  if (!r.ok) throw new Error(`EmailJS: ${r.status}`);
  return true;
}

/** A quien pide la demo: "Hemos recibido tu solicitud". Tu copia va en Bcc. */
export const correoSolicitud = ({ nombre, correo, negocio }) =>
  enviar('solicitud', { nombre, correo, negocio, web: config.web });

/** Cuando le das acceso en el panel: "Ya puedes entrar". */
export const correoAcceso = ({ nombre, correo }) =>
  enviar('acceso', { nombre, correo, descarga: config.descarga, web: config.web });
