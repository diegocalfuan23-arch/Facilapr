import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { socios, solicitudesAcceso, solicitudesClave } from "@/lib/db/schema";
import { normalizarRut } from "@/lib/formato";
import { anotarMotivo, anotarPedido, MINUTOS_PARA_INSISTIR } from "@/lib/pedidos-acceso";
import type { MotivoAcceso } from "@/lib/solicitudes-comun";
import { cuentaDeSocio } from "@/lib/socios-acceso";
import { avisarSolicitudDeSocio } from "@/lib/correo/solicitud-socio";

/**
 * Un socio que no puede entrar avisa a su comité. Es pública: quien la usa no
 * ha iniciado sesión, así que solo escribe un RUT, y la respuesta es la misma
 * exista o no (nunca se confirma quién es socio). La directiva recibe la
 * solicitud y es ella quien manda el enlace al teléfono que tiene registrado
 * del socio: eso es lo que confirma que es la persona.
 *
 * Si el RUT es de un socio con cuenta, es una SolicitudClave. Si no está en el padrón o no tiene cuenta, va como
 * PedidoAcceso, salvo que ya tenga un acceso esperando aprobación. No puede haber dos pendientes del mismo RUT.
 */
export async function pedirRestablecerClave({ aprId, rut, motivo }: { aprId: string; rut: string; motivo: MotivoAcceso }): Promise<void> {
  const delRut = await db.query.socios.findMany({
    where: and(eq(socios.aprId, aprId), eq(socios.rut, normalizarRut(rut))),
    columns: { id: true, userId: true },
  });

  // Una persona con varios arranques comparte una sola cuenta.
  const conCuenta = delRut.find((s) => s.userId);
  if (!conCuenta) {
    // Si ya pidió acceso, no puede entrar porque falta aprobarlo: esa solicitud ya está a la vista de la directiva.
    const ids = delRut.map((s) => s.id);
    const esperando = ids.length
      ? await db.query.solicitudesAcceso.findFirst({ where: and(inArray(solicitudesAcceso.socioId, ids), eq(solicitudesAcceso.estado, "PENDIENTE")), columns: { id: true } })
      : undefined;
    if (esperando) return;
    if ((await anotarPedido({ aprId, tipo: "clave", rut, motivo })) === "anotado") {
      await avisarSolicitudDeSocio(ids[0] ? { aprId, socioId: ids[0], tipo: "CLAVE" } : { aprId, rut, tipo: "CLAVE" });
    }
    return;
  }
  // Se anota en el registro del servidor (sin el RUT) por qué no se creó la solicitud: a quien la pide se le responde igual siempre.
  if (!(await cuentaDeSocio(conCuenta.id, aprId))) {
    console.log(`Clave nueva: el socio ${conCuenta.id} no tiene una cuenta válida; no se creó la solicitud.`);
    return;
  }

  // Ya hay una pendiente: no se crea otra, pero quien insiste actualiza el motivo y vuelve a avisar en la campana.
  const suya = and(eq(solicitudesClave.socioId, conCuenta.id), eq(solicitudesClave.estado, "PENDIENTE"));
  const previa = await db.query.solicitudesClave.findFirst({ where: suya, columns: { id: true, updatedAt: true } });
  if (previa) {
    if (Date.now() - previa.updatedAt.getTime() < MINUTOS_PARA_INSISTIR * 60_000) return;
    await db.update(solicitudesClave).set({ updatedAt: new Date() }).where(and(suya, eq(solicitudesClave.id, previa.id)));
    await anotarMotivo({ aprId, rut, solicitudClaveId: previa.id, motivo });
    return;
  }

  try {
    const [creada] = await db.insert(solicitudesClave).values({ aprId, socioId: conCuenta.id }).returning({ id: solicitudesClave.id });
    await anotarMotivo({ aprId, rut, solicitudClaveId: creada.id, motivo });
    // Recién creada (no una repetida): se avisa por correo a la directiva, además del número que ve en el panel.
    await avisarSolicitudDeSocio({ aprId, socioId: conCuenta.id, tipo: "CLAVE" });
  } catch (e) {
    // El índice único: ya hay una pendiente de este socio. No es un error para quien la pide.
    const texto = `${e instanceof Error ? e.message : ""} ${(e as { cause?: Error }).cause?.message ?? ""}`;
    if (!/SolicitudClave_socio_pendiente_key|duplicate key/.test(texto)) throw e;
    console.log(`Clave nueva: el socio ${conCuenta.id} ya tenía una solicitud pendiente; no se creó otra ni se envió otro correo.`);
  }
}
