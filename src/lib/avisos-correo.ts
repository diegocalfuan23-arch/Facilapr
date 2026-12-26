import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { user as userTable } from "@/lib/db/auth-schema";
import { aprs, preferenciasAviso, socios } from "@/lib/db/schema";
import { diaChile, enSilencio, horaChile } from "@/lib/avisos-comun";
import { datosCampana, type Rol } from "@/lib/campana";
import { enviarCorreoAvisos } from "@/lib/correo/avisos";
import { completar } from "@/lib/estado-avisos";

const ROLES: readonly string[] = ["ADMIN", "OPERADOR", "TESORERO", "SECRETARIO"] satisfies Rol[];

/** Los mensajes y las lecturas llegan de a muchos: no abren un correo nuevo antes de este rato. */
const PAUSA = 15 * 60_000;

/**
 * Manda por correo lo nuevo y el resumen del día a quienes lo pidieron: a todos cuando lo llama el reloj de cada hora, o
 * solo a los de un comité apenas pasa algo.
 */
export async function mandarAvisosPorCorreo(de?: { aprId: string } | { socioId: string }) {
  const alMomento = de !== undefined;
  const personas = await db
    .select({
      userId: preferenciasAviso.userId,
      datos: preferenciasAviso.datos,
      correoHasta: preferenciasAviso.correoHasta,
      resumenDia: preferenciasAviso.resumenDia,
      correo: userTable.email,
      rol: userTable.rol,
      apr: { id: aprs.id, plan: aprs.plan, nombre: aprs.nombre, email: aprs.email },
    })
    .from(preferenciasAviso)
    .innerJoin(userTable, eq(userTable.id, preferenciasAviso.userId))
    .innerJoin(aprs, eq(aprs.id, userTable.aprId))
    .where(!de ? undefined : "aprId" in de ? eq(aprs.id, de.aprId) : inArray(aprs.id, db.select({ id: socios.aprId }).from(socios).where(eq(socios.id, de.socioId))));

  let avisos = 0;
  let resumenes = 0;
  for (const p of personas) {
    try {
      const datos = completar(p.datos);
      const ahora = new Date();
      const conCorreo = Object.values(datos.tipos).some((t) => t.correo);
      const hoy = diaChile(ahora.getTime());
      const tocaResumen = !alMomento && datos.resumen && p.resumenDia !== hoy && horaChile(ahora.getTime()) >= datos.resumenHora;
      if (!ROLES.includes(p.rol) || (!conCorreo && !tocaResumen) || enSilencio(datos, ahora.getTime())) continue;

      const campana = await datosCampana({ apr: p.apr, rol: p.rol as Rol, userId: p.userId, todos: true });
      const suyo = eq(preferenciasAviso.userId, p.userId);

      if (conCorreo) {
        // Los accesos ya le llegan en el momento al correo del comité: si es el mismo, no se repiten.
        const mismoCorreo = p.apr.email?.trim().toLowerCase() === p.correo.toLowerCase();
        const nuevos = campana.avisos.filter((a) => !a.leida && a.cuando > p.correoHasta.getTime() && datos.tipos[a.cat].correo && !(a.cat === "accesos" && mismoCorreo));
        // Lo que queda esperando no se pierde: va con el próximo correo o con el reloj.
        const esperar = alMomento && ahora.getTime() - p.correoHasta.getTime() < PAUSA && nuevos.every((a) => !a.urgente && (a.cat === "mensajes" || a.cat === "lecturas"));
        if (nuevos.length > 0 && !esperar) {
          const hasta = new Date(Math.max(ahora.getTime(), ...nuevos.map((a) => a.cuando)));
          // Se aparta antes de mandar: si dos relojes coinciden, solo uno manda el correo.
          const mio = await db.update(preferenciasAviso).set({ correoHasta: hasta }).where(and(suyo, eq(preferenciasAviso.correoHasta, p.correoHasta))).returning({ id: preferenciasAviso.userId });
          if (mio.length > 0) {
            if (await enviarCorreoAvisos({ destinatario: p.correo, comite: p.apr.nombre, avisos: nuevos, resumen: false })) avisos++;
            else await db.update(preferenciasAviso).set({ correoHasta: p.correoHasta }).where(and(suyo, eq(preferenciasAviso.correoHasta, hasta)));
          }
        }
      }

      if (tocaResumen) {
        const mio = await db
          .update(preferenciasAviso)
          .set({ resumenDia: hoy })
          .where(and(suyo, p.resumenDia === null ? isNull(preferenciasAviso.resumenDia) : eq(preferenciasAviso.resumenDia, p.resumenDia)))
          .returning({ id: preferenciasAviso.userId });
        const pendientes = campana.avisos.filter((a) => !a.evento);
        if (mio.length > 0 && pendientes.length > 0) {
          if (await enviarCorreoAvisos({ destinatario: p.correo, comite: p.apr.nombre, avisos: pendientes, resumen: true })) resumenes++;
          else await db.update(preferenciasAviso).set({ resumenDia: p.resumenDia }).where(suyo);
        }
      }
    } catch (e) {
      // Lo de una persona no debe frenar a las demás.
      console.error("[avisos por correo]", e instanceof Error ? e.message.split("\n")[0] : "error");
    }
  }
  return { avisos, resumenes };
}
