import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatorio'),
  PORT: z.coerce.number().default(4000),
  // Cuántos proxies hay delante del backend (para leer la IP real del usuario).
  // 1 = solo el nginx de aaPanel. 2 = Netlify + nginx.
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
  NODE_ENV: z.string().default('development'),
  JWT_SECRET: z
    .string()
    .min(
      16,
      'JWT_SECRET es obligatorio y debe tener al menos 16 caracteres. Genera uno con: node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"'
    ),
  JWT_EXPIRES_IN: z.string().default('12h'),
  CORS_ORIGIN: z.string().optional(),
  // Avisos por WhatsApp: números que los reciben, separados por coma.
  // Si no se indica, se usan los números por defecto (DESTINOS_WHATSAPP).
  // Para apagar los avisos: WHATSAPP_DESTINOS= (vacío).
  WHATSAPP_DESTINOS: z.string().optional(),
  // Notificaciones push del navegador (opcional). Si faltan, se desactiva.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:sistemas@example.com'),
});

const parseList = (value) =>
  (value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

// Números que reciben los avisos de WhatsApp si no se configura otra cosa.
export const DESTINOS_WHATSAPP = '946928421,992778984,957251807';

const parseCorsOrigins = (value) =>
  (value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export function buildConfig(env = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) throw parsed.error;

  const corsOrigins = parseCorsOrigins(parsed.data.CORS_ORIGIN);
  if (parsed.data.NODE_ENV === 'production' && corsOrigins.length === 0) {
    throw new Error('CORS_ORIGIN es obligatorio en producción.');
  }

  return {
    databaseUrl: parsed.data.DATABASE_URL,
    port: parsed.data.PORT,
    trustProxy: parsed.data.TRUST_PROXY,
    nodeEnv: parsed.data.NODE_ENV,
    isProd: parsed.data.NODE_ENV === 'production',
    jwtSecret: parsed.data.JWT_SECRET,
    jwtExpiresIn: parsed.data.JWT_EXPIRES_IN,
    corsOrigin: corsOrigins.length > 0 ? corsOrigins : true,
    whatsapp: (() => {
      const destinos = parseList(parsed.data.WHATSAPP_DESTINOS ?? DESTINOS_WHATSAPP);
      return { enabled: destinos.length > 0, destinos };
    })(),
    push: {
      enabled: Boolean(parsed.data.VAPID_PUBLIC_KEY && parsed.data.VAPID_PRIVATE_KEY),
      publicKey: parsed.data.VAPID_PUBLIC_KEY || null,
      privateKey: parsed.data.VAPID_PRIVATE_KEY || null,
      subject: parsed.data.VAPID_SUBJECT,
    },
  };
}
