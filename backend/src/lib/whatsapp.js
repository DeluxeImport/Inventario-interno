import { config } from '../config/env.js';
import { enviarWhatsappWeb } from './whatsappWeb.js';

// Avisos por WhatsApp a los números configurados (por defecto 946928421, 992778984 y 957251807).
// Se envían desde el número vinculado con `npm run whatsapp:vincular`.
// Nunca lanza: una falla de notificación no debe romper la operación que la disparó.
// Devuelve la lista de números a los que no se pudo enviar.
export async function enviarWhatsapp(texto) {
  if (!config.whatsapp.enabled) return [];
  try {
    const fallidos = await enviarWhatsappWeb(config.whatsapp.destinos, texto);
    if (fallidos.length) console.error('[whatsapp] no llegó a:', fallidos.join(', '));
    return fallidos;
  } catch (e) {
    console.error('[whatsapp] fallo al notificar:', e.message);
    return config.whatsapp.destinos;
  }
}

// Dispara el envío sin bloquear al que llama.
export function notificarWhatsapp(texto) {
  enviarWhatsapp(texto);
}
