import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
  Browsers,
} from '@whiskeysockets/baileys';
import pino from 'pino';

// WhatsApp con NÚMERO PROPIO, "como WhatsApp Web": un número (ideal: un chip
// aparte) se vincula UNA vez como dispositivo vinculado (`npm run whatsapp:vincular`)
// y desde ahí el backend escribe a los números de WHATSAPP_DESTINOS.
// La sesión se guarda en backend/whatsapp-auth/ (es como una contraseña: no subir a git).

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const AUTH_DIR = path.resolve(__dirname, '../../whatsapp-auth');

const logger = pino({ level: 'silent' });

// libsignal (dentro de Baileys) imprime con console.info cada sesión de cifrado que abre
// o cierra, con sus claves incluidas: llena el log y deja material criptográfico en disco.
const infoOriginal = console.info.bind(console);
console.info = (...args) => {
  if (typeof args[0] === 'string' && /^(Closing|Opening|Removing old closed) session/.test(args[0])) return;
  infoOriginal(...args);
};
const PAUSA_ENTRE_MENSAJES_MS = 1500; // evita ráfagas (WhatsApp las penaliza)
const ESPERA_CONEXION_MS = 60000;

// creds.json se crea apenas se intenta conectar. Ojo: al pedir un código de vinculación
// Baileys ya escribe `me` aunque nunca se escriba el código; `account` solo aparece
// cuando el celular confirma la vinculación.
export function estaVinculado() {
  try {
    const creds = JSON.parse(fs.readFileSync(path.join(AUTH_DIR, 'creds.json'), 'utf8'));
    return Boolean(creds.me?.id && creds.account);
  } catch {
    return false;
  }
}

// Normaliza un número a solo dígitos con código de país.
// Un celular peruano de 9 dígitos (empieza con 9) recibe el 51 automáticamente:
//   "946928421" → "51946928421"   |   "+51 992 778 984" → "51992778984"
// Devuelve null si no parece un número válido.
export function normalizarNumero(numero) {
  let d = String(numero ?? '').replace(/\D/g, '');
  if (d.length === 9 && d.startsWith('9')) d = '51' + d;
  return d.length >= 10 && d.length <= 15 ? d : null;
}

export const aJid = (numero) => `${normalizarNumero(numero)}@s.whatsapp.net`;

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Abre una conexión. `onQr` se llama si hace falta vincular.
export async function conectar({ onQr, onOpen, onClose } = {}) {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));
  const sock = makeWASocket({
    auth: state,
    logger,
    version,
    browser: Browsers.macOS('Chrome'), // WhatsApp solo acepta vincular por código con un navegador conocido
    markOnlineOnConnect: false,
    syncFullHistory: false,
  });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr && onQr) onQr(qr, sock);
    if (connection === 'open' && onOpen) onOpen(sock);
    if (connection === 'close' && onClose) onClose(lastDisconnect?.error?.output?.statusCode);
  });
  return sock;
}

// ---- Conexión persistente que usa el servidor para enviar ----

let sock = null;
let listo = null; // Promise que se resuelve cuando la conexión está abierta
let reintentoMs = 2000;
let sesionCerrada = false;
const verificados = new Map(); // número → true/false (¿tiene WhatsApp?)

function iniciar() {
  if (listo) return listo;
  listo = new Promise((resolve) => {
    conectar({
      onQr: () => {
        console.error('[whatsapp] La sesión no está vinculada o expiró. Ejecuta: npm run whatsapp:vincular');
      },
      onOpen: (s) => {
        sock = s;
        reintentoMs = 2000;
        sesionCerrada = false;
        console.log(`[whatsapp] conectado ✅ (enviando desde ${s.user?.id?.split(':')[0] || 'número vinculado'})`);
        resolve(s);
      },
      onClose: (code) => {
        sock = null;
        listo = null;
        if (code === DisconnectReason.loggedOut) {
          sesionCerrada = true;
          console.error('[whatsapp] Se cerró la sesión desde el celular. Vincula de nuevo: npm run whatsapp:vincular -- --reset');
          return;
        }
        // Caída de red u otra causa: reintenta con espera creciente (máx. 1 min).
        setTimeout(iniciar, reintentoMs);
        reintentoMs = Math.min(reintentoMs * 2, 60000);
      },
    }).catch((e) => {
      console.error('[whatsapp] no se pudo conectar:', e.message);
      listo = null;
      setTimeout(iniciar, reintentoMs);
      reintentoMs = Math.min(reintentoMs * 2, 60000);
    });
  });
  return listo;
}

async function conexionLista() {
  if (sock) return sock;
  return Promise.race([
    iniciar(),
    esperar(ESPERA_CONEXION_MS).then(() => {
      throw new Error('sin conexión con WhatsApp (tiempo agotado)');
    }),
  ]);
}

// Arranca la conexión al levantar el servidor (si está configurado).
export function iniciarWhatsappWeb() {
  if (!estaVinculado()) {
    console.warn('[whatsapp] Número no vinculado todavía. Ejecuta: npm run whatsapp:vincular');
    return;
  }
  iniciar();
}

// Confirma (una vez por número) que el destino tiene WhatsApp.
async function tieneWhatsapp(s, numero) {
  if (verificados.has(numero)) return verificados.get(numero);
  try {
    const [r] = await s.onWhatsApp(numero);
    const ok = Boolean(r?.exists);
    verificados.set(numero, ok);
    if (!ok) console.error(`[whatsapp] el número ${numero} no tiene WhatsApp: no se le enviarán avisos.`);
    return ok;
  } catch {
    return true; // si la verificación falla, se intenta enviar igual
  }
}

// Cola: los avisos se envían de a uno, en orden, aunque lleguen varios a la vez.
let cola = Promise.resolve();

// Envía `texto` a cada número. Nunca lanza.
// Devuelve la lista de números a los que NO se pudo enviar (para usar un respaldo).
export function enviarWhatsappWeb(numeros, texto) {
  const tarea = cola.then(() => enviarAhora(numeros, texto));
  cola = tarea.catch(() => {});
  return tarea;
}

async function enviarAhora(numeros, texto) {
  const destinos = [...new Set(numeros.map(normalizarNumero).filter(Boolean))];
  if (destinos.length === 0) return [];
  if (!estaVinculado() || sesionCerrada) return destinos;

  let s;
  try {
    s = await conexionLista();
  } catch (e) {
    console.error('[whatsapp] no se pudo enviar:', e.message);
    return destinos;
  }

  const fallidos = [];
  for (const [i, n] of destinos.entries()) {
    if (i > 0) await esperar(PAUSA_ENTRE_MENSAJES_MS);
    if (!(await tieneWhatsapp(s, n))) {
      fallidos.push(n);
      continue;
    }
    try {
      await s.sendMessage(`${n}@s.whatsapp.net`, { text: texto });
    } catch (e) {
      // Un reintento tras una pausa (p. ej. si la conexión se estaba recuperando).
      try {
        await esperar(3000);
        await (sock || (await conexionLista())).sendMessage(`${n}@s.whatsapp.net`, { text: texto });
      } catch {
        console.error(`[whatsapp] no se pudo enviar a ${n}:`, e.message);
        fallidos.push(n);
      }
    }
  }
  return fallidos;
}
