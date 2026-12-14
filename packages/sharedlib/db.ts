import { PrismaClient } from '@prisma/client';

/**
 * Cliente Prisma de la app: UNO por proceso (PLAN_TECNICO_PRISMA_7 · P2b, 14-dic).
 *
 * Next mete este módulo en cada chunk que lo usa (6–16 copias por app). Antes el cliente solo se guardaba en
 * `globalThis` fuera de producción, así que en producción cada copia creaba su propio cliente y su propio pool, y
 * `connection_limit` valía por copia y no por instancia (LOCAL: legifirma 21 conexiones con límite 10). Ahora se
 * guarda siempre: todas las copias del proceso comparten un cliente y un pool.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * Añade `application_name` a la URL de Postgres para contar conexiones por app en `pg_stat_activity`. El nombre es el
 * servicio de Cloud Run (`K_SERVICE`, lo pone Cloud Run) o `APP_NAME` si se define; sin ninguno, la URL no cambia.
 * Se añade como texto, sin reconstruir la URL: `URLSearchParams` codificaría el `host=/cloudsql/…` del socket.
 */
export function urlConNombreDeApp(
  url: string | undefined,
  nombre: string | undefined = process.env.APP_NAME || process.env.K_SERVICE,
): string | undefined {
  if (!url || !nombre || /[?&]application_name=/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}application_name=${encodeURIComponent(nombre)}`;
}

function crearCliente(): PrismaClient {
  const url = urlConNombreDeApp(process.env.DATABASE_URL);
  return url ? new PrismaClient({ datasourceUrl: url }) : new PrismaClient();
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? crearCliente();
globalForPrisma.prisma = prisma;
