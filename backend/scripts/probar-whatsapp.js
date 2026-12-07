// Manda un aviso de prueba por WhatsApp a los números configurados.
// Uso (con el backend DETENIDO, para no abrir dos conexiones con la misma sesión):
//   npm run whatsapp:probar
import { config } from '../src/config/env.js';
import { estaVinculado, normalizarNumero } from '../src/lib/whatsappWeb.js';
import { enviarWhatsapp } from '../src/lib/whatsapp.js';

const destinos = config.whatsapp.destinos.map(normalizarNumero);
console.log('Destinos:', destinos.join(', ') || '(ninguno)');

if (!estaVinculado()) {
  console.error('\nFalta vincular el número que envía. Ejecuta: npm run whatsapp:vincular -- 51XXXXXXXXX');
  process.exit(1);
}

console.log('Enviando...');
const hora = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
const fallidos = await enviarWhatsapp(`✅ Prueba de avisos del Inventario (${hora}).`);
for (const n of destinos) console.log(`  ${fallidos.includes(n) ? '❌ no llegó' : '✅ enviado'}  ${n}`);

// Deja salir los últimos mensajes antes de cerrar.
setTimeout(() => process.exit(0), 3000);
