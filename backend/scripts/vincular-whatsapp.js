// Vincula el número de WhatsApp que ENVIARÁ los avisos (se hace una sola vez).
//
// Opción A — con código (recomendada en la terminal web de aaPanel):
//   npm run whatsapp:vincular -- 51987654321
//   En el celular de ese número: WhatsApp → Dispositivos vinculados →
//   Vincular un dispositivo → "Vincular con el número de teléfono" → escribe el código.
//
// Opción B — con QR:
//   npm run whatsapp:vincular
//   En el celular: WhatsApp → Dispositivos vinculados → Vincular un dispositivo → escanea el QR.
//
// Para cambiar de número:  npm run whatsapp:vincular -- --reset [numero]
// El backend debe estar detenido mientras se vincula.
import fs from 'node:fs';
import qrcode from 'qrcode-terminal';
import { DisconnectReason } from '@whiskeysockets/baileys';
import { AUTH_DIR, conectar, estaVinculado, normalizarNumero } from '../src/lib/whatsappWeb.js';

const args = process.argv.slice(2);
if (args.includes('--reset') && fs.existsSync(AUTH_DIR)) {
  fs.rmSync(AUTH_DIR, { recursive: true, force: true });
  console.log('Sesión anterior borrada.');
}

const numeroArg = args.find((a) => !a.startsWith('--'));
const numero = numeroArg ? normalizarNumero(numeroArg) : null;
if (numeroArg && !numero) {
  console.error(`"${numeroArg}" no parece un número válido. Ejemplo: 51987654321`);
  process.exit(1);
}

if (estaVinculado()) {
  console.log('Ya hay un número vinculado. Para cambiarlo: npm run whatsapp:vincular -- --reset');
  process.exit(0);
}

let codigoPedido = false;

function intentar() {
  conectar({
    onQr: async (qr, sock) => {
      if (numero) {
        if (codigoPedido) return;
        codigoPedido = true;
        try {
          const codigo = await sock.requestPairingCode(numero);
          console.log('\n==============================================');
          console.log(`  Código de vinculación:  ${codigo.match(/.{1,4}/g).join('-')}`);
          console.log('==============================================');
          console.log(`En el celular del número ${numero}:`);
          console.log('  WhatsApp → Dispositivos vinculados → Vincular un dispositivo');
          console.log('  → "Vincular con el número de teléfono" → escribe el código.\n');
        } catch (e) {
          console.error('No se pudo pedir el código:', e.message);
          process.exit(1);
        }
        return;
      }
      console.clear();
      console.log('Escanea este QR con WhatsApp → Dispositivos vinculados → Vincular un dispositivo:\n');
      qrcode.generate(qr, { small: true });
    },
    onOpen: (sock) => {
      console.log(`\n✅ Vinculado como ${sock.user?.id?.split(':')[0] || 'número'}.`);
      console.log('Ya puedes iniciar el backend (y probar con: npm run whatsapp:probar).');
      // Deja tiempo a que se guarden las credenciales antes de salir.
      setTimeout(() => process.exit(0), 3000);
    },
    onClose: (code) => {
      if (code === DisconnectReason.loggedOut) {
        // Código vencido o rechazado: se borra el intento para poder pedir otro de inmediato.
        fs.rmSync(AUTH_DIR, { recursive: true, force: true });
        console.error('\nEl código venció o se canceló (hay que escribirlo en el celular en 1-2 minutos).');
        console.error(`Pide uno nuevo con: npm run whatsapp:vincular -- ${numero || ''}`.trim());
        process.exit(1);
      }
      // Tras vincular, WhatsApp pide reiniciar la conexión: es normal.
      intentar();
    },
  }).catch((e) => {
    console.error('Error:', e.message);
    process.exit(1);
  });
}

intentar();
