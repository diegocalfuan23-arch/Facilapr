"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { aprs } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/apr-session";
import { cambiarSlug } from "@/lib/slug";
import { responderPendientesDelComite } from "@/lib/ia-chat";
import { puede, type Plan } from "@/lib/planes";

export type ResultadoAccion = { ok: true } | { ok: false; error: string };

/** Campo numérico opcional: acepta vacío y descarta lo que no sea número. */
function aEntero(valor: FormDataEntryValue | null): number | null {
  const texto = String(valor ?? "").replace(/[^\d]/g, "");
  return texto === "" ? null : Number(texto);
}

function aTexto(valor: FormDataEntryValue | null): string | null {
  const texto = String(valor ?? "").trim();
  return texto === "" ? null : texto;
}

const comiteSchema = z.object({
  nombre: z.string().trim().min(1, "El nombre del comité es obligatorio."),
  razonSocial: z.string().trim().max(160).nullable(),
  rut: z.string().trim().min(1, "El RUT es obligatorio."),
  comuna: z.string().trim().min(1, "La comuna es obligatoria."),
  region: z.string().trim().max(80).nullable(),
  direccion: z.string().trim().max(200).nullable(),
  telefono: z.string().trim().max(30).nullable(),
  email: z.string().trim().email("El correo no es válido.").nullable(),
  sitioWeb: z.string().trim().max(200).nullable(),
  horarioAtencion: z.string().trim().max(300).nullable(),
});

export async function guardarComite(
  _prev: ResultadoAccion | null,
  formData: FormData
): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();

  const parsed = comiteSchema.safeParse({
    nombre: formData.get("nombre"),
    razonSocial: aTexto(formData.get("razonSocial")),
    rut: formData.get("rut"),
    comuna: formData.get("comuna"),
    region: aTexto(formData.get("region")),
    direccion: aTexto(formData.get("direccion")),
    telefono: aTexto(formData.get("telefono")),
    email: aTexto(formData.get("email")),
    sitioWeb: aTexto(formData.get("sitioWeb")),
    horarioAtencion: aTexto(formData.get("horarioAtencion")),
  });

  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0].message };
  }

  try {
    await db
      .update(aprs)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(aprs.id, apr.id));
  } catch (e) {
    // El RUT es único entre comités: dos APR no pueden compartirlo.
    if (String(e).includes("Apr_rut_key")) {
      return { ok: false, error: "Ya existe otro comité con ese RUT." };
    }
    throw e;
  }

  revalidatePath("/panel/configuracion");
  revalidatePath("/panel");
  return { ok: true };
}

export async function guardarFacturacion(
  _prev: ResultadoAccion | null,
  formData: FormData
): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();

  const dia = aEntero(formData.get("diaGeneracionBoletas")) ?? 1;
  const dias = aEntero(formData.get("diasVencimiento")) ?? 15;
  const iva = aEntero(formData.get("porcentajeIva")) ?? 19;
  const prefijo = String(formData.get("prefijoBoleta") ?? "").trim();
  // Tarifa única: las boletas se calculan como cargo fijo + consumo x valor m³.
  const cargoFijo = aEntero(formData.get("tarifaCargoFijo"));
  const valorM3 = aEntero(formData.get("tarifaMetroCubico"));

  if ((cargoFijo === null) !== (valorM3 === null)) {
    return {
      ok: false,
      error: "Completa el cargo fijo y el valor por m³, o deja los dos vacíos.",
    };
  }

  // Tarifa de los arranques comerciales: opcional. Vacía = pagan la misma que todos.
  const cargoFijoComercial = aEntero(formData.get("tarifaCargoFijoComercial"));
  const valorM3Comercial = aEntero(formData.get("tarifaMetroCubicoComercial"));
  if ((cargoFijoComercial === null) !== (valorM3Comercial === null)) {
    return {
      ok: false,
      error: "En la tarifa comercial completa el cargo fijo y el valor por m³, o deja los dos vacíos.",
    };
  }

  if (dia < 1 || dia > 28) {
    return {
      ok: false,
      // Hasta 28 para que exista en febrero: un día 30 se saltaría ese mes.
      error: "El día de generación debe estar entre 1 y 28.",
    };
  }

  if (dias < 1 || dias > 120) {
    return { ok: false, error: "Los días de vencimiento deben ir de 1 a 120." };
  }

  if (iva < 0 || iva > 100) {
    return { ok: false, error: "El porcentaje de IVA no es válido." };
  }

  if (prefijo.length > 10) {
    return { ok: false, error: "El prefijo no puede superar 10 caracteres." };
  }

  // Sale en cada recibo y en el mensaje de WhatsApp ({como_pagar}).
  const infoPago = aTexto(formData.get("infoPago"));
  if (infoPago && infoPago.length > 600) {
    return { ok: false, error: "«Cómo y dónde pagar» no puede superar 600 caracteres." };
  }
  const campo = (n: string) => String(formData.get(n) ?? "").trim().slice(0, 80);
  const cuenta = {
    banco: campo("cuentaBanco"),
    tipo: campo("cuentaTipo"),
    numero: campo("cuentaNumero"),
    rut: campo("cuentaRut"),
    nombre: campo("cuentaNombre"),
    correo: campo("cuentaCorreo"),
  };
  const hayCuenta = Object.values(cuenta).some(Boolean);
  if (hayCuenta && !(cuenta.banco && cuenta.numero && cuenta.rut)) {
    return { ok: false, error: "De la cuenta para transferencias completa al menos banco, número y RUT." };
  }
  const notaSocios = aTexto(formData.get("notaSocios"));
  if (notaSocios && notaSocios.length > 200) {
    return { ok: false, error: "La nota para los socios no puede superar 200 caracteres." };
  }

  await db
    .update(aprs)
    .set({
      tarifaCargoFijo: cargoFijo,
      tarifaMetroCubico: valorM3,
      tarifaCargoFijoComercial: cargoFijoComercial,
      tarifaMetroCubicoComercial: valorM3Comercial,
      diaGeneracionBoletas: dia,
      diasVencimiento: dias,
      prefijoBoleta: prefijo || "BOL-",
      incluyeIva: formData.get("incluyeIva") === "on",
      porcentajeIva: iva,
      usaSubsidios: formData.get("usaSubsidios") === "on",
      // Sin cuenta en línea en el plan no hay QR que mostrar: se deja como estaba.
      ...(puede(apr.plan as Plan, "chat") ? { qrEnBoleta: formData.get("qrEnBoleta") === "on" } : {}),
      infoPago,
      cuentaTransferencia: hayCuenta ? cuenta : null,
      notaSocios,
      updatedAt: new Date(),
    })
    .where(eq(aprs.id, apr.id));

  revalidatePath("/panel/configuracion");
  // El menú lateral depende de «Trabaja con subsidios».
  revalidatePath("/panel", "layout");
  return { ok: true };
}

const FRECUENCIAS = ["MENSUAL", "BIMENSUAL", "TRIMESTRAL"] as const;

export async function guardarMedidores(
  _prev: ResultadoAccion | null,
  formData: FormData
): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();

  const frecuencia = String(formData.get("frecuenciaLectura") ?? "");
  if (!FRECUENCIAS.includes(frecuencia as (typeof FRECUENCIAS)[number])) {
    return { ok: false, error: "La frecuencia de lectura no es válida." };
  }

  const tolerancia = aEntero(formData.get("toleranciaConsumoAnormal")) ?? 50;
  const fuga = aEntero(formData.get("alertaFugaConsumo")) ?? 100;

  if (tolerancia < 1 || tolerancia > 1000) {
    return { ok: false, error: "La tolerancia debe ir de 1% a 1000%." };
  }

  if (fuga <= tolerancia) {
    return {
      ok: false,
      error:
        "La alerta de fuga debe ser mayor que la tolerancia de consumo anormal.",
    };
  }

  await db
    .update(aprs)
    .set({
      frecuenciaLectura: frecuencia as (typeof FRECUENCIAS)[number],
      toleranciaConsumoAnormal: tolerancia,
      alertaFugaConsumo: fuga,
      requiereFotoLectura: formData.get("requiereFotoLectura") === "on",
      updatedAt: new Date(),
    })
    .where(eq(aprs.id, apr.id));

  revalidatePath("/panel/configuracion");
  return { ok: true };
}

export async function guardarCortes(
  _prev: ResultadoAccion | null,
  formData: FormData
): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();

  const gracia = aEntero(formData.get("diasGraciaCorte")) ?? 5;
  const aviso = aEntero(formData.get("diasAvisoCorte")) ?? 3;
  const costo = aEntero(formData.get("costoReconexion")) ?? 0;
  const boletas = aEntero(formData.get("boletasParaCorte")) ?? 1;

  if (boletas < 1 || boletas > 24) {
    return { ok: false, error: "Las boletas impagas para corte deben ir de 1 a 24." };
  }

  if (gracia < 0 || gracia > 180) {
    return { ok: false, error: "Los días de gracia deben ir de 0 a 180." };
  }

  if (aviso < 0 || aviso > 60) {
    return { ok: false, error: "Los días de aviso deben ir de 0 a 60." };
  }

  if (costo < 0) {
    return { ok: false, error: "El costo de reconexión no puede ser negativo." };
  }

  await db
    .update(aprs)
    .set({
      diasGraciaCorte: gracia,
      boletasParaCorte: boletas,
      diasAvisoCorte: aviso,
      costoReconexion: costo,
      updatedAt: new Date(),
    })
    .where(eq(aprs.id, apr.id));

  revalidatePath("/panel/configuracion");
  return { ok: true };
}

/** La dirección del comité (slug): la de su portal de socios. */
export async function guardarDireccion(
  _prev: ResultadoAccion | null,
  formData: FormData
): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();

  const resultado = await cambiarSlug(apr.id, String(formData.get("slug") ?? ""));
  if (!resultado.ok) return resultado;

  revalidatePath("/panel/configuracion");
  return { ok: true };
}

/** La IA dentro del chat con los socios (desde el plan Estándar): cuándo responde y con qué instrucciones. */
export async function guardarIaChat(
  _prev: ResultadoAccion | null,
  formData: FormData
): Promise<ResultadoAccion> {
  const { apr } = await requireAdmin();

  if (!puede(apr.plan as Plan, "iaChat")) {
    return { ok: false, error: "La IA en el chat es del plan Estándar o superior." };
  }

  const modo = String(formData.get("iaChatModo") ?? "APAGADO");
  if (modo !== "APAGADO" && modo !== "SIEMPRE") {
    return { ok: false, error: "Elige cuándo debe responder la IA." };
  }

  const instrucciones = aTexto(formData.get("iaChatInstrucciones"));
  if (instrucciones && instrucciones.length > 1500) {
    return { ok: false, error: "Las instrucciones no pueden superar 1.500 caracteres." };
  }

  await db
    .update(aprs)
    .set({ iaChatModo: modo, iaChatInstrucciones: instrucciones, updatedAt: new Date() })
    .where(eq(aprs.id, apr.id));

  // Recién encendida: contesta lo que los socios dejaron sin responder, en segundo plano.
  if (modo === "SIEMPRE" && apr.iaChatModo !== "SIEMPRE") after(() => responderPendientesDelComite(apr.id));

  revalidatePath("/panel/configuracion");
  return { ok: true };
}
