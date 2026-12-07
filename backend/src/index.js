import { config } from './config/env.js';
import { createApp } from './app.js';
import { iniciarWhatsappWeb } from './lib/whatsappWeb.js';

const app = createApp();
app.listen(config.port, () => console.log(`✅ API de Inventario en http://localhost:${config.port}`));

if (config.whatsapp.enabled) iniciarWhatsappWeb();
