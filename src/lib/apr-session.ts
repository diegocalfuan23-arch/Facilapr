import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, isNull, lt, or } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { aprs } from "@/lib/db/schema";
import { session as sessionTable, user as userTable } from "@/lib/db/auth-schema";
import { basePortal } from "@/lib/portal-socio";
import { cerrarPruebaSiVencio } from "@/lib/prueba";

export type RolPanel = "ADMIN" | "OPERADOR" | "TESORERO" | "REVISOR" | "SECRETARIO";

/**
 * Los roles que el administrador invita desde Equipo. El revisor de cuentas ve Finanzas sin poder cambiar nada.
 * El secretario trabaja en Resumen, Calendario, Conversaciones, Pagos, Boletas, Lecturas e Inventario.
 */
export const ROLES_EQUIPO = ["OPERADOR", "TESORERO", "REVISOR", "SECRETARIO"] as const;
export type RolEquipo = (typeof ROLES_EQUIPO)[number];

/**
 * Un usuario desactivado por la directiva. Se guarda el rol que tenía en el propio valor
 * (DESACTIVADO es el operador; DESACTIVADO_TESORERO, DESACTIVADO_REVISOR), para devolvérselo al reactivarlo.
 */
export const estaDesactivado = (rol: string | null | undefined) => !!rol?.startsWith("DESACTIVADO");
export const rolDesactivado = (rol: RolEquipo) => (rol === "OPERADOR" ? "DESACTIVADO" : `DESACTIVADO_${rol}`);
export const ROLES_DESACTIVADOS = ROLES_EQUIPO.map(rolDesactivado);
/** El rol de equipo que tenía (o tiene) una cuenta, esté activa o desactivada. */
export const rolDeEquipo = (rol: string): RolEquipo =>
  rol.endsWith("TESORERO") ? "TESORERO" : rol.endsWith("REVISOR") ? "REVISOR" : rol.endsWith("SECRETARIO") ? "SECRETARIO" : "OPERADOR";
/** Los que solo entran a Finanzas: el tesorero y el revisor de cuentas. */
const soloFinanzas = (rol: string | null | undefined) => rol === "TESORERO" || rol === "REVISOR";
/** La directiva dentro de las pantallas que comparte con el secretario (lecturas, boletas…): aprueba y gestiona como el administrador. */
export const esDirectiva = (rol: string | null | undefined) => rol === "ADMIN" || rol === "SECRETARIO";

/** Pantallas que, además del administrador, abren otros roles. Sin la opción, ese rol vuelve a su inicio. */
type Acceso = { tesorero?: boolean; secretario?: boolean; operador?: boolean };

/**
 * Devuelve la sesión y el APR al que pertenece el usuario. Redirige a /login
 * si no hay sesión, de modo que toda página del panel quede protegida. Un
 * socio (rol SOCIO) no entra al panel: se le lleva a su portal.
 *
 * Cada consulta del panel debe filtrar por el `aprId` que devuelve esta
 * función: es lo que impide que un comité vea los datos de otro.
 */
export async function requireApr(opciones: Acceso = {}) {
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    redirect("/login");
  }

  const { user } = session;

  // Un operador desactivado por la directiva: se cierran sus sesiones y vuelve al
  // inicio de sesión. Se revisa aquí porque toda página del panel pasa por aquí.
  if (estaDesactivado(user.rol)) {
    await db.delete(sessionTable).where(eq(sessionTable.userId, user.id));
    redirect("/login?cuenta=desactivada");
  }

  // El «último acceso» de Equipo: se anota como máximo cada 5 minutos. Con el filtro, casi siempre no escribe nada.
  await db
    .update(userTable)
    .set({ ultimoAcceso: new Date() })
    .where(and(eq(userTable.id, user.id), or(isNull(userTable.ultimoAcceso), lt(userTable.ultimoAcceso, new Date(Date.now() - 5 * 60_000)))))
    .catch(() => {});

  if (user.aprId) {
    const apr = await db.query.aprs.findFirst({
      where: eq(aprs.id, user.aprId),
    });

    if (apr) {
      // Un socio inició sesión en el portal con este mismo navegador: el panel
      // de la directiva no es suyo. Sin esta barrera podía abrir pantallas que
      // solo piden "pertenecer al comité" (lecturas, modo terreno).
      if (user.rol === "SOCIO") {
        redirect(apr.slug ? await basePortal(apr.slug) : "/login");
      }
      // El tesorero y el revisor solo entran a Finanzas: todo lo demás los devuelve a la Caja.
      if (soloFinanzas(user.rol) && !opciones.tesorero) redirect("/panel/caja");
      // El secretario solo entra a sus módulos: lo demás lo devuelve al Resumen.
      if (user.rol === "SECRETARIO" && !opciones.secretario) redirect("/panel");
      // Si la prueba gratuita ya terminó, el comité vuelve a su plan antes de mostrar nada.
      return { user, apr: await cerrarPruebaSiVencio(apr) };
    }
  }

  // Usuarios creados antes de que existiera la tabla Apr: los vinculamos
  // ahora usando los datos que declararon al registrarse.
  const existente = await db.query.aprs.findFirst({
    where: eq(aprs.rut, user.rutComite),
  });

  const apr =
    existente ??
    (
      await db
        .insert(aprs)
        .values({
          nombre: user.apr,
          rut: user.rutComite,
          comuna: user.comuna,
        })
        .returning()
    )[0];

  await db
    .update(userTable)
    .set({ aprId: apr.id })
    .where(eq(userTable.id, user.id));

  return { user, apr };
}

/**
 * Igual que requireApr(), pero además exige rol ADMIN. Úsala en cualquier
 * página que un OPERADOR no deba ver: socios, boletas, configuración
 * público y la aprobación de lecturas. Un operador que intente entrar por
 * URL directa queda igual bloqueado, no solo oculto en el menú.
 * Con `secretario` o `tesorero`, esos roles también pasan (Calendario, Conversaciones, Boletas…).
 */
export async function requireAdmin(opciones: Acceso = {}) {
  const { user, apr } = await requireApr(opciones);

  const pasa =
    user.rol === "ADMIN" ||
    (user.rol === "SECRETARIO" && opciones.secretario) ||
    (user.rol === "TESORERO" && opciones.tesorero) ||
    (user.rol === "OPERADOR" && opciones.operador);
  if (!pasa) {
    redirect(soloFinanzas(user.rol) ? "/panel/caja" : user.rol === "SECRETARIO" ? "/panel" : "/panel/lecturas");
  }

  return { user, apr };
}

/**
 * Para las pantallas y acciones de Finanzas (pagos, caja, compras, reportes, inventario): las puede
 * usar el administrador y el tesorero. Un operador vuelve a sus lecturas.
 * El revisor de cuentas solo pasa con `lectura: true` (pantallas, PDF y consultas). Todo lo que
 * guarda, edita o borra llama sin esa opción, así que el revisor nunca puede cambiar nada.
 */
export async function requireFinanzas(opciones: { lectura?: boolean; secretario?: boolean } = {}) {
  const { user, apr } = await requireApr({ tesorero: true, secretario: opciones.secretario });

  // El secretario solo llega aquí desde Pagos, Boletas e Inventario (`secretario: true`).
  if (user.rol === "SECRETARIO") return { user, apr };

  if (user.rol === "REVISOR") {
    if (!opciones.lectura) throw new Error("El revisor de cuentas solo puede ver, no hacer cambios.");
    return { user, apr };
  }

  if (user.rol !== "ADMIN" && user.rol !== "TESORERO") {
    redirect("/panel/lecturas");
  }

  return { user, apr };
}
