import { and, asc, eq, inArray, isNotNull, ne, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { aprs, boletaCargos, boletas, rutaParadas, rutas, socios } from "@/lib/db/schema";
import { cortadosActuales, ordenesDeSocios } from "@/lib/ordenes-datos";
import { puede, type Plan } from "@/lib/planes";
import { qrComoImagen } from "@/lib/qr";
import { formatearPeriodo, saldo } from "@/lib/boletas";

/**
 * Todo lo que necesita imprimir un recibo, ya resuelto. El recibo es el
 * comprobante de cobro del comité (lo que antes iba en el talonario); no es un
 * documento tributario del SII.
 */
export type ReciboDatos = {
  id: string;
  comite: {
    nombre: string;
    razonSocial: string | null;
    rut: string | null;
    direccion: string | null;
    comuna: string;
    telefono: string | null;
    infoPago: string | null;
    notaSocios: string | null;
    /** El logo del comité (PNG incrustado), si lo subió. */
    logo: string | null;
  };
  socio: {
    nombre: string;
    rut: string | null;
    numeroCliente: string | null;
    direccion: string | null;
    tipo: "SOCIO" | "USUARIO";
    uso: "RESIDENCIAL" | "COMERCIAL";
  };
  /** La ruta de lectura en que está el arranque. */
  ruta: string | null;
  /** El consumo de hasta seis meses, del más antiguo a este. */
  historial: { periodo: string; m3: number }[];
  /** Si hay un corte hecho o en trámite. */
  avisoCorte: string | null;
  periodo: string;
  fechaEmision: Date;
  fechaVencimiento: Date;
  lecturaAnterior: number | null;
  lecturaActual: number | null;
  consumoM3: number | null;
  cargoFijo: number | null;
  valorM3: number | null;
  /** Lo que paga la municipalidad; el total ya lo trae descontado. */
  montoSubsidio: number;
  /** Multas, cuota de incorporación y otros cargos (+) o descuentos (−) que el comité agregó; el total ya los trae. */
  cargos: { concepto: string; monto: number }[];
  montoTotal: number;
  montoPagado: number;
  estado: "PENDIENTE" | "PAGADA" | "VENCIDA" | "ANULADA";
  /**
   * El QR que lleva al socio a su cuenta en línea, con la dirección corta para quien no
   * tenga cámara. Solo en comités con chat (Estándar y Grande) y con dirección propia.
   */
  portal: { url: string; corta: string; qr: string } | null;
  /** Lo que el socio aún debe de meses anteriores a este, del más antiguo al más reciente. */
  deudaAnterior: { periodo: string; monto: number }[];
};

/** Hasta cuántos meses atrasados se listan uno por uno; si son más, se muestran juntos en una sola línea. */
const MAX_MESES_LISTADOS = 3;

/**
 * La deuda de meses anteriores lista para imprimir: una línea por mes (o una sola si son muchos) y el total
 * a pagar, que suma lo que falta de esta boleta. Sin deuda anterior devuelve null y el recibo queda como siempre.
 */
export function resumenDeudaAnterior(r: Pick<ReciboDatos, "deudaAnterior" | "montoTotal" | "montoPagado" | "estado">) {
  if (r.deudaAnterior.length === 0 || r.estado === "ANULADA") return null;
  const suma = r.deudaAnterior.reduce((s, d) => s + d.monto, 0);
  const lineas =
    r.deudaAnterior.length <= MAX_MESES_LISTADOS
      ? r.deudaAnterior.map((d) => ({ etiqueta: formatearPeriodo(d.periodo), monto: d.monto }))
      : [{ etiqueta: `Meses anteriores (${r.deudaAnterior.length})`, monto: suma }];
  return { lineas, suma, totalAPagar: suma + saldo(r.montoTotal, r.montoPagado) };
}

async function consultar(condicion: SQL | undefined): Promise<ReciboDatos[]> {
  const filas = await db
    .select({
      id: boletas.id,
      socioId: boletas.socioId,
      periodo: boletas.periodo,
      fechaEmision: boletas.fechaEmision,
      fechaVencimiento: boletas.fechaVencimiento,
      lecturaAnterior: boletas.lecturaAnterior,
      lecturaActual: boletas.lecturaActual,
      consumoM3: boletas.consumoM3,
      cargoFijo: boletas.cargoFijo,
      valorM3: boletas.valorM3,
      montoSubsidio: boletas.montoSubsidio,
      montoTotal: boletas.montoTotal,
      montoPagado: boletas.montoPagado,
      estado: boletas.estado,
      socioNombre: sql<string>`coalesce(${boletas.titularNombre}, ${socios.nombre})`,
      socioRut: sql<string | null>`coalesce(${boletas.titularRut}, ${socios.rut})`,
      socioNumero: socios.numeroCliente,
      socioDireccion: socios.direccion,
      socioTipo: socios.tipo,
      socioUso: socios.uso,
      comiteNombre: aprs.nombre,
      comiteRazonSocial: aprs.razonSocial,
      comiteRut: aprs.rut,
      comiteDireccion: aprs.direccion,
      comiteComuna: aprs.comuna,
      comiteTelefono: aprs.telefono,
      comiteInfoPago: aprs.infoPago,
      comiteNotaSocios: aprs.notaSocios,
      comiteLogo: aprs.logoUrl,
      comiteSlug: aprs.slug,
      comitePlan: aprs.plan,
      comiteQr: aprs.qrEnBoleta,
    })
    .from(boletas)
    .innerJoin(socios, eq(boletas.socioId, socios.id))
    .innerJoin(aprs, eq(socios.aprId, aprs.id))
    .where(condicion)
    .orderBy(asc(socios.nombre));

  // Lo que cada socio debe de otros meses: una consulta para todos los recibos.
  const idsSocio = [...new Set(filas.map((f) => f.socioId))];
  const pendientes = idsSocio.length
    ? await db
        .select({ socioId: boletas.socioId, periodo: boletas.periodo, montoTotal: boletas.montoTotal, montoPagado: boletas.montoPagado })
        .from(boletas)
        .where(and(inArray(boletas.socioId, idsSocio), ne(boletas.estado, "ANULADA"), sql`${boletas.montoTotal} > ${boletas.montoPagado}`))
        .orderBy(asc(boletas.periodo))
    : [];

  const idsBoleta = filas.map((f) => f.id);
  const cargos = idsBoleta.length
    ? await db
        .select({ boletaId: boletaCargos.boletaId, concepto: boletaCargos.concepto, monto: boletaCargos.monto })
        .from(boletaCargos)
        .where(inArray(boletaCargos.boletaId, idsBoleta))
        .orderBy(asc(boletaCargos.createdAt), asc(boletaCargos.id))
    : [];

  const consumos = idsSocio.length
    ? await db
        .select({ socioId: boletas.socioId, periodo: boletas.periodo, m3: boletas.consumoM3 })
        .from(boletas)
        .where(and(inArray(boletas.socioId, idsSocio), ne(boletas.estado, "ANULADA"), isNotNull(boletas.consumoM3)))
        .orderBy(asc(boletas.periodo))
    : [];
  const paradas = idsSocio.length
    ? await db
        .select({ socioId: rutaParadas.socioId, nombre: rutas.nombre })
        .from(rutaParadas)
        .innerJoin(rutas, eq(rutas.id, rutaParadas.rutaId))
        .where(and(inArray(rutaParadas.socioId, idsSocio), eq(rutas.aprobada, true), eq(rutas.archivada, false), eq(rutas.labor, "LECTURAS")))
        .orderBy(asc(rutas.nombre))
    : [];
  const ordenesSocios = await ordenesDeSocios(idsSocio);
  const cortados = new Set(cortadosActuales(ordenesSocios).map((o) => o.socioId));
  const porCortar = new Set(
    ordenesSocios.filter((o) => o.tipo === "CORTE" && ["SOLICITADA", "EN_TRAMITE", "POR_CONFIRMAR"].includes(o.estado)).map((o) => o.socioId)
  );

  const dominio = process.env.NEXT_PUBLIC_DOMINIO_RAIZ ?? "facilapr.cl";
  const portales = new Map<string, ReciboDatos["portal"]>();
  for (const f of filas) {
    if (!f.comiteSlug || !f.comiteQr || !puede(f.comitePlan as Plan, "chat") || portales.has(f.comiteSlug)) continue;
    const url = `https://${dominio}/${f.comiteSlug}/cuenta/entrar`;
    portales.set(f.comiteSlug, {
      url,
      corta: `${dominio}/${f.comiteSlug}/cuenta`,
      qr: await qrComoImagen(url),
    });
  }

  return filas.map((f) => ({
    id: f.id,
    comite: {
      nombre: f.comiteNombre,
      razonSocial: f.comiteRazonSocial,
      rut: f.comiteRut,
      direccion: f.comiteDireccion,
      comuna: f.comiteComuna,
      telefono: f.comiteTelefono,
      infoPago: f.comiteInfoPago,
      notaSocios: f.comiteNotaSocios,
      logo: f.comiteLogo,
    },
    socio: {
      nombre: f.socioNombre,
      rut: f.socioRut,
      numeroCliente: f.socioNumero,
      direccion: f.socioDireccion,
      tipo: f.socioTipo,
      uso: f.socioUso,
    },
    ruta: paradas.find((p) => p.socioId === f.socioId)?.nombre ?? null,
    historial: consumos
      .filter((c) => c.socioId === f.socioId && c.periodo <= f.periodo)
      .slice(-6)
      .map((c) => ({ periodo: c.periodo, m3: c.m3! })),
    avisoCorte: cortados.has(f.socioId) ? "SERVICIO CORTADO" : porCortar.has(f.socioId) ? "CORTE EN TRÁMITE" : null,
    periodo: f.periodo,
    fechaEmision: f.fechaEmision,
    fechaVencimiento: f.fechaVencimiento,
    lecturaAnterior: f.lecturaAnterior,
    lecturaActual: f.lecturaActual,
    consumoM3: f.consumoM3,
    cargoFijo: f.cargoFijo,
    valorM3: f.valorM3,
    montoSubsidio: f.montoSubsidio,
    cargos: cargos.filter((c) => c.boletaId === f.id).map(({ concepto, monto }) => ({ concepto, monto })),
    montoTotal: f.montoTotal,
    montoPagado: f.montoPagado,
    estado: f.estado,
    portal: f.comiteSlug ? (portales.get(f.comiteSlug) ?? null) : null,
    deudaAnterior: pendientes
      .filter((p) => p.socioId === f.socioId && p.periodo < f.periodo)
      .map((p) => ({ periodo: p.periodo, monto: saldo(p.montoTotal, p.montoPagado) })),
  }));
}

/** Un recibo del comité (la directiva puede ver cualquier estado, incluso anulada). */
export async function reciboDeComite(aprId: string, boletaId: string) {
  const [recibo] = await consultar(
    and(eq(socios.aprId, aprId), eq(boletas.id, boletaId))
  );
  return recibo ?? null;
}

/** Un recibo por id, sin filtrar por comité: solo para el enlace firmado (/r/<código>). */
export async function reciboPorId(boletaId: string) {
  const [recibo] = await consultar(eq(boletas.id, boletaId));
  return recibo ?? null;
}

/** La hoja de talonario de un período: todas las boletas no anuladas. */
export function recibosDelPeriodo(aprId: string, periodo: string) {
  return consultar(
    and(
      eq(socios.aprId, aprId),
      eq(boletas.periodo, periodo),
      ne(boletas.estado, "ANULADA")
    )
  );
}

/** Un recibo de una de las cuentas de la persona: el filtro por ids impide ver el de otro. */
export async function reciboDeSocio(socioIds: string[], boletaId: string) {
  const [recibo] = await consultar(
    and(inArray(boletas.socioId, socioIds), eq(boletas.id, boletaId))
  );
  return recibo ?? null;
}
