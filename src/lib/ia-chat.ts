import { and, desc, eq, gt, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { boletas, lecturas, mensajesSocio, pagos, socios } from "@/lib/db/schema";
import { usoIaChat } from "@/lib/ia-chat-cuota";
import { responder, type ImagenIa, type Mensaje } from "@/lib/ia";
import { direccionEnAlmacen } from "@/lib/adjuntos";
import { enviarMensajeChat } from "@/lib/chat-socio";
import { formatearRut, formatearTelefono } from "@/lib/formato";
import { cuentasDelSocio } from "@/lib/socio-session";
import { textoMedioPago } from "@/lib/pagos";
import { cortadosActuales, ordenesDeSocios } from "@/lib/ordenes-datos";
import { ESTADOS_ORDEN, TIPOS_ORDEN } from "@/lib/ordenes";
import { formatearPeriodo, saldo } from "@/lib/boletas";
import { puede, type Plan } from "@/lib/planes";
import { momentoParaPrompt } from "@/lib/ia-momento";
import { textoDeAdjunto } from "@/lib/adjuntos-comun";
import { MAXIMO_DOCUMENTOS, separarDocumentos, type DocumentoIa } from "@/lib/ia-documentos";
import { inArray } from "drizzle-orm";

/**
 * Asistente de IA dentro del chat del socio con su comité (desde el plan Estándar).
 *
 * Responde en segundos las consultas de dato (cuánto debo, cuándo vence, cómo
 * pago) y le pasa la conversación a una persona cuando no sabe o se trata de
 * algo delicado. Solo lee: no promete plazos ni descuentos y no toca datos.
 */

/**
 * Si la directiva escribió hace menos de esto, la IA se queda callada: hay una
 * persona atendiendo. Pasado ese rato vuelve a responder sola, para que un socio
 * nunca quede esperando.
 */
const PAUSA_MINUTOS = 10;
/** Marca con la que el modelo avisa que necesita una persona. */
const MARCA_HUMANO = "[HUMANO]";

const clp = new Intl.NumberFormat("es-CL", {
  style: "currency",
  currency: "CLP",
  maximumFractionDigits: 0,
});
const fecha = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long" });

/** Se llama después de guardar el mensaje de un socio. Nunca lanza: el chat sigue igual si la IA falla. */
export async function responderConIaSiCorresponde(socioId: string) {
  try {
    await intentar(socioId);
  } catch (e) {
    console.error("IA del chat:", e);
  }
}

/** Hasta cuántos días atrás se buscan mensajes sin responder al encender la IA: más antiguos ya no tiene sentido contestarlos. */
const DIAS_PENDIENTES = 3;
/** Tope de conversaciones que se atienden de una vez al encender la IA. */
const MAX_PENDIENTES = 15;

/**
 * Al encender la IA, contesta los mensajes de socios que quedaron sin respuesta (el último de la conversación es del socio,
 * de los últimos días). Cada conversación pasa por las mismas reglas de siempre: pausa de la directiva, cuota y tokens.
 * Nunca lanza.
 */
export async function responderPendientesDelComite(aprId: string) {
  try {
    const desde = new Date(Date.now() - DIAS_PENDIENTES * 24 * 60 * 60_000);
    const filas = await db
      .select({ socioId: mensajesSocio.socioId, remitente: mensajesSocio.remitente })
      .from(mensajesSocio)
      .innerJoin(socios, eq(socios.id, mensajesSocio.socioId))
      .where(and(eq(socios.aprId, aprId), gt(mensajesSocio.createdAt, desde)))
      .orderBy(desc(mensajesSocio.createdAt));
    // Lo más nuevo primero: el primer mensaje de cada socio es el último de su conversación.
    const vistos = new Set<string>();
    const pendientes: string[] = [];
    for (const f of filas) {
      if (vistos.has(f.socioId)) continue;
      vistos.add(f.socioId);
      if (f.remitente === "SOCIO") pendientes.push(f.socioId);
    }
    for (const socioId of pendientes.slice(0, MAX_PENDIENTES)) await responderConIaSiCorresponde(socioId);
  } catch (e) {
    console.error("IA del chat (pendientes):", e);
  }
}

/**
 * Por qué la IA no respondió (o no va a responder todavía) al último mensaje de un socio, en palabras para la directiva.
 * Null si la IA contestaría con normalidad o si el último mensaje no espera respuesta. No llama al modelo.
 */
export async function motivoIaCallada(socioId: string): Promise<string | null> {
  const socio = await db.query.socios.findFirst({ where: eq(socios.id, socioId), with: { apr: true } });
  if (!socio) return null;
  const apr = socio.apr;
  if (!puede(apr.plan as Plan, "iaChat") || apr.iaChatModo !== "SIEMPRE") return null;

  const ultimos = await db.query.mensajesSocio.findMany({
    where: eq(mensajesSocio.socioId, socioId),
    orderBy: [desc(mensajesSocio.createdAt)],
    limit: 1,
    columns: { remitente: true },
  });
  if (ultimos.length === 0 || ultimos[0].remitente !== "SOCIO") return null;

  if (socio.iaPausada) return "La IA está pausada en esta conversación. Cámbiala a «IA» para que responda.";
  if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return "Faltan las claves del proveedor de IA en el servidor.";

  const ultimaDirectiva = await db.query.mensajesSocio.findFirst({
    where: and(eq(mensajesSocio.socioId, socioId), eq(mensajesSocio.remitente, "DIRECTIVA")),
    orderBy: [desc(mensajesSocio.createdAt)],
    columns: { createdAt: true },
  });
  if (ultimaDirectiva) {
    const faltan = Math.ceil((ultimaDirectiva.createdAt.getTime() + PAUSA_MINUTOS * 60_000 - Date.now()) / 60_000);
    if (faltan > 0) return `Escribiste hace poco en esta conversación: la IA espera ${faltan} ${faltan === 1 ? "minuto" : "minutos"} antes de responder sola.`;
  }

  const uso = await usoIaChat(apr.id, apr.plan as Plan);
  if (uso.disponible <= 0) return "Se acabaron los tokens de IA del mes. Responde tú o compra un pack.";
  return null;
}

/** Deja en el registro del servidor por qué la IA no respondió: así se ve en los logs qué la detuvo. */
const callar = (socioId: string, motivo: string) => console.log(`IA del chat: no responde (socio ${socioId}): ${motivo}`);

async function intentar(socioId: string) {
  const socio = await db.query.socios.findFirst({
    where: eq(socios.id, socioId),
    with: { apr: true },
  });
  if (!socio) return;

  // La directiva pausó la IA en esta conversación: responde solo una persona.
  if (socio.iaPausada) return callar(socioId, "la IA está pausada en esta conversación");

  const apr = socio.apr;
  if (!puede(apr.plan as Plan, "iaChat")) return callar(socioId, "el plan no incluye la IA del chat");
  if (apr.iaChatModo !== "SIEMPRE") return callar(socioId, `el modo de la IA es ${apr.iaChatModo}, no SIEMPRE`);
  if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return callar(socioId, "faltan las claves del proveedor de IA en el servidor");

  const recientes = await db.query.mensajesSocio.findMany({
    where: eq(mensajesSocio.socioId, socioId),
    orderBy: [desc(mensajesSocio.createdAt)],
    limit: 12,
    columns: { id: true, remitente: true, contenido: true, adjuntoClave: true, adjuntoTipo: true },
  });
  // Solo se responde a un mensaje del socio, y una sola vez.
  if (recientes.length === 0 || recientes[0].remitente !== "SOCIO") return callar(socioId, "el último mensaje no es del socio");
  const respondidoA = recientes[0].id;

  // Si una persona de la directiva escribió hace poco, ella lleva la conversación.
  const desde = new Date(Date.now() - PAUSA_MINUTOS * 60_000);
  const humano = await db.query.mensajesSocio.findFirst({
    where: and(
      eq(mensajesSocio.socioId, socioId),
      eq(mensajesSocio.remitente, "DIRECTIVA"),
      gt(mensajesSocio.createdAt, desde)
    ),
    columns: { id: true },
  });
  if (humano) return callar(socioId, `la directiva escribió hace menos de ${PAUSA_MINUTOS} minutos`);

  // Sin tokens (cuota del mes y packs agotados) la IA calla y responde la directiva.
  const uso = await usoIaChat(apr.id, apr.plan as Plan);
  if (uso.disponible <= 0) return callar(socioId, "se acabaron los tokens de IA del mes");

  // Las boletas de todos los arranques de la persona.
  const cuentas = await cuentasDelSocio(socio);
  const listaBoletas = await db.query.boletas.findMany({
    where: inArray(
      boletas.socioId,
      cuentas.map((c) => c.id)
    ),
    orderBy: [desc(boletas.fechaEmision)],
    limit: 6 * cuentas.length,
    with: { socio: { columns: { nombre: true } } },
  });

  const ctx = await contextoServicioSocio(socio, apr);
  const idsCuentas = ctx.idsCuentas;

  const pagosRecientes = listaBoletas.length
    ? await db
        .select({
          id: pagos.id,
          boletaId: pagos.boletaId,
          monto: pagos.monto,
          fecha: pagos.fecha,
          medio: pagos.medio,
        })
        .from(pagos)
        .where(inArray(pagos.boletaId, listaBoletas.map((b) => b.id)))
        .orderBy(desc(pagos.fecha))
        .limit(6)
    : [];
  const periodoDe = new Map(listaBoletas.map((b) => [b.id, b.periodo]));

  const lecturasRecientes = await db.query.lecturas.findMany({
    where: and(inArray(lecturas.socioId, idsCuentas), eq(lecturas.estado, "APROBADA")),
    orderBy: [desc(lecturas.createdAt)],
    limit: 4 * idsCuentas.length,
    columns: { socioId: true, valor: true, periodo: true },
  });
  const nombreDe = new Map(ctx.nombres);

  // Los PDF que la IA puede adjuntar: solo boletas y comprobantes de esta misma persona.
  const deArranque = (nombre: string) => (cuentas.length > 1 ? ` [${nombre}]` : "");
  const documentos: DocumentoIa[] = [
    ...listaBoletas
      .filter((b) => b.estado !== "ANULADA")
      .map((b, i) => ({
        codigo: `B${i + 1}`,
        descripcion: `Boleta de ${formatearPeriodo(b.periodo)}${deArranque(b.socio.nombre)}`,
        nombre: `Boleta ${formatearPeriodo(b.periodo)}.pdf`,
        clave: `recibo:${b.id}`,
      })),
    ...pagosRecientes.map((p, i) => {
      const periodo = formatearPeriodo((p.boletaId && periodoDe.get(p.boletaId)) || "");
      return {
        codigo: `C${i + 1}`,
        descripcion: `Comprobante del pago de ${clp.format(p.monto)} del ${fecha.format(p.fecha)}, boleta de ${periodo}`,
        nombre: `Comprobante ${periodo}.pdf`,
        clave: `comprobante:${p.id}`,
      };
    }),
  ];

  const system = construirPrompt({
    documentos,
    comite: {
      nombre: apr.nombre,
      infoPago: apr.infoPago,
      telefono: apr.telefono,
      horario: apr.horarioAtencion,
      instrucciones: apr.iaChatInstrucciones,
    },
    nombreSocio: socio.nombre,
    variosArranques: cuentas.length > 1,
    servicio: ctx.servicio,
    fichas: ctx.fichas,
    pagos: pagosRecientes.map((p) => ({
      periodo: (p.boletaId && periodoDe.get(p.boletaId)) || "",
      monto: p.monto,
      fecha: p.fecha,
      medio: textoMedioPago(p.medio),
    })),
    lecturas: lecturasRecientes.map((l) => ({
      arranque: nombreDe.get(l.socioId) ?? "",
      valor: l.valor,
      periodo: l.periodo,
    })),
    boletas: listaBoletas.map((b) => ({ ...b, arranque: b.socio.nombre })),
  });

  // Las fotos de lo que el socio acaba de mandar (por ejemplo, un comprobante de transferencia) van con su mensaje.
  const mensajes = historial(recientes.slice().reverse());
  const fotos = await fotosPendientes(recientes);
  if (fotos.length > 0 && mensajes.at(-1)?.rol === "user") mensajes[mensajes.length - 1].imagenes = fotos;

  const { stream, proveedor } = await responder({
    system,
    mensajes,
    maxTokens: 400,
    forzarSimple: true,
    respuestaEnlatada: "",
    aprId: apr.id,
    origen: "chat-ia",
  });
  // Si ningún proveedor respondió, mejor callar que mandar un texto genérico.
  if (proveedor === "enlatada") return callar(socioId, "ningún proveedor de IA respondió (error de la clave, cuota o conexión)");

  let texto = (await new Response(stream).text()).trim();
  if (!texto) return callar(socioId, "el modelo devolvió una respuesta vacía");

  const separado = separarDocumentos(texto, documentos);
  texto = separado.texto;
  const adjuntar = separado.documentos;

  // El modelo a veces pone la marca al final o en otra línea: se busca en todo el texto y nunca llega al socio.
  let requiereHumano = false;
  if (texto.includes(MARCA_HUMANO)) {
    requiereHumano = true;
    texto = texto.replaceAll(MARCA_HUMANO, "").trim() || "Le avisé a la directiva para que te responda personalmente.";
  }
  if (!texto) texto = adjuntar.length > 0 ? "Aquí va lo que pediste." : "Le avisé a la directiva para que te responda personalmente.";

  // Se envía bajo un candado por conversación: si el socio manda dos mensajes
  // seguidos se disparan dos respuestas a la vez, y sin esto recibiría las dos.
  // La segunda ve que ya hay respuesta y se va.
  await db.transaction(async (tx) => {
    const { rows } = await tx.execute<{ ok: boolean }>(
      sql`select pg_try_advisory_xact_lock(hashtext(${socioId})) as ok`
    );
    if (!rows[0]?.ok) return;

    // Si mientras la IA pensaba entró otro mensaje (del socio o de la directiva),
    // esta respuesta ya no corresponde.
    const ultimo = await tx.query.mensajesSocio.findFirst({
      where: eq(mensajesSocio.socioId, socioId),
      orderBy: [desc(mensajesSocio.createdAt)],
      columns: { id: true },
    });
    if (ultimo?.id !== respondidoA) return;

    // Al pasarle la conversación a una persona, la IA se pausa ahí: no sigue contestando hasta que la directiva la vuelva a activar.
    if (requiereHumano) await tx.update(socios).set({ iaPausada: true, updatedAt: new Date() }).where(eq(socios.id, socioId));

    await enviarMensajeChat({
      socioId,
      remitente: "IA",
      autorId: null,
      contenido: texto,
      requiereHumano,
    });
    for (const d of adjuntar) {
      await enviarMensajeChat({
        socioId,
        remitente: "IA",
        autorId: null,
        contenido: textoDeAdjunto(d.nombre),
        archivo: { clave: d.clave, nombre: d.nombre, tipo: "application/pdf", tamano: null },
      });
    }
  });
}

const MAX_FOTOS = 2;
/** El modelo no acepta fotos de más de 5 MB. */
const MAX_BYTES_FOTO = 4.5 * 1024 * 1024;
const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"] as const;

/**
 * Las fotos de los últimos mensajes del socio que aún no tienen respuesta, de la más antigua a la más nueva. Las que no
 * se pueden bajar se saltan: la IA responde igual con el texto.
 */
async function fotosPendientes(recientes: { remitente: string; adjuntoClave: string | null; adjuntoTipo: string | null }[]): Promise<ImagenIa[]> {
  const claves: { clave: string; tipo: ImagenIa["tipo"] }[] = [];
  for (const m of recientes) {
    if (m.remitente !== "SOCIO") break;
    const tipo = TIPOS_FOTO.find((t) => t === m.adjuntoTipo);
    if (tipo && m.adjuntoClave?.startsWith("ut:")) claves.unshift({ clave: m.adjuntoClave, tipo });
  }
  const fotos: ImagenIa[] = [];
  for (const { clave, tipo } of claves.slice(-MAX_FOTOS)) {
    try {
      const url = await direccionEnAlmacen(clave);
      if (!url) continue;
      const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
      if (!r.ok) continue;
      const bytes = Buffer.from(await r.arrayBuffer());
      if (bytes.length > MAX_BYTES_FOTO) continue;
      fotos.push({ tipo, base64: bytes.toString("base64") });
    } catch (e) {
      console.error("IA del chat: no se pudo bajar una foto:", e instanceof Error ? e.message : "error");
    }
  }
  return fotos;
}

/** El modelo exige que la conversación empiece con el usuario y alterne los turnos. */
function historial(
  mensajes: { remitente: "SOCIO" | "DIRECTIVA" | "IA"; contenido: string }[]
): Mensaje[] {
  const salida: Mensaje[] = [];
  for (const m of mensajes) {
    const rol = m.remitente === "SOCIO" ? "user" : "assistant";
    const anterior = salida.at(-1);
    if (anterior && anterior.rol === rol) anterior.texto += `\n${m.contenido}`;
    else salida.push({ rol, texto: m.contenido });
  }
  while (salida.length > 0 && salida[0].rol === "assistant") salida.shift();
  return salida;
}

export function construirPrompt(d: {
  comite: {
    nombre: string;
    infoPago: string | null;
    telefono: string | null;
    horario: string | null;
    instrucciones: string | null;
  };
  nombreSocio: string;
  variosArranques: boolean;
  /** Cortes por morosidad y solicitudes del socio, y las reglas del comité. */
  servicio: {
    diasGracia: number;
    diasAviso: number;
    costoReconexion: number | null;
    cortados: { arranque: string; desde: Date }[];
    solicitudes: { arranque: string; tipo: string; estado: string; creada: Date; respuesta: string | null }[];
  };
  /** Sus datos personales, uno por arranque. */
  fichas: {
    nombre: string;
    tipo: string;
    rut: string | null;
    numeroCliente: string | null;
    direccion: string | null;
    telefono: string | null;
    activo: boolean;
  }[];
  pagos: { periodo: string; monto: number; fecha: Date; medio: string }[];
  /** Lecturas del medidor aprobadas, de la más nueva a la más antigua. */
  lecturas: { arranque: string; valor: number; periodo: string }[];
  boletas: {
    arranque: string;
    periodo: string;
    montoTotal: number;
    montoPagado: number;
    estado: string;
    fechaVencimiento: Date;
    consumoM3: number | null;
  }[];
  /** Los PDF que se pueden adjuntar a la respuesta. */
  documentos?: DocumentoIa[];
}) {
  const partes: string[] = [];

  partes.push(
    `Eres el asistente de IA del ${d.comite.nombre}, un comité de Agua Potable Rural chileno. Atiendes por el chat a ${d.nombreSocio}, que ya inició sesión con su RUT y clave: su identidad está verificada. Detrás del chat hay una directiva de personas que puede tomar la conversación.

Háblale en español chileno, cercano y directo, en dos a cuatro frases. Si repite una pregunta, respóndela otra vez con amabilidad: nunca le reproches ni le digas «ya te lo dije».`
  );
  partes.push(momentoParaPrompt());

  const datosComite = [
    `Nombre del comité: ${d.comite.nombre}`,
    d.comite.infoPago && `Cómo y dónde pagar: ${d.comite.infoPago}`,
    d.comite.telefono && `Teléfono del comité: ${d.comite.telefono}`,
    d.comite.horario && `Horario de atención: ${d.comite.horario}`,
  ].filter(Boolean);
  if (datosComite.length > 0) partes.push(`Datos del comité:\n${datosComite.join("\n")}`);

  partes.push(...seccionFichas(d));

  if (d.lecturas.length > 0) {
    const filas = d.lecturas.map(
      (l) => `- ${d.variosArranques ? `[${l.arranque}] ` : ""}${formatearPeriodo(l.periodo)}: ${l.valor} m³ en el medidor`
    );
    partes.push(`Lecturas de su medidor (las más recientes primero):\n${filas.join("\n")}`);
  }

  if (d.pagos.length > 0) {
    const filas = d.pagos.map(
      (p) => `- ${fecha.format(p.fecha)}: ${clp.format(p.monto)} (${p.medio}) por la boleta de ${formatearPeriodo(p.periodo)}`
    );
    partes.push(`Pagos que ya registró el comité (los más recientes primero):\n${filas.join("\n")}`);
  }

  partes.push(...seccionesServicio(d));

  if (d.boletas.length === 0) {
    partes.push("Este socio todavía no tiene boletas emitidas.");
  } else {
    const lista = d.boletas.map((b) => {
      const deuda = saldo(b.montoTotal, b.montoPagado);
      const campos = [
        `- ${d.variosArranques ? `[${b.arranque}] ` : ""}${formatearPeriodo(b.periodo)}: total ${clp.format(b.montoTotal)}, estado ${b.estado.toLowerCase()}, vence ${fecha.format(b.fechaVencimiento)}`,
      ];
      if (deuda > 0) campos.push(`  Saldo pendiente: ${clp.format(deuda)}`);
      if (b.consumoM3 !== null) campos.push(`  Consumo: ${b.consumoM3} m³`);
      return campos.join("\n");
    });
    partes.push(`Sus boletas (las más recientes primero):\n${lista.join("\n")}`);
  }

  if (d.documentos?.length) {
    partes.push(
      `Documentos en PDF que puedes adjuntar (código: qué es):\n${d.documentos.map((x) => `- ${x.codigo}: ${x.descripcion}`).join("\n")}`
    );
  }

  if (d.comite.instrucciones?.trim()) {
    partes.push(
      `Instrucciones del comité (síguelas mientras no contradigan las reglas de abajo):\n${d.comite.instrucciones.trim()}`
    );
  }

  partes.push(`Reglas:
- Responde solo con los datos de arriba. Nunca inventes montos, fechas, plazos ni teléfonos.
- Eres una IA y, si te lo preguntan, lo dices. No finjas ser una persona.
- No prometas plazos, descuentos, repactaciones, reconexiones ni condonaciones: eso lo decide la directiva.
- Sus datos personales de arriba son suyos: si los pide, se los das. No hables de otros socios ni de datos que no aparezcan arriba. Si pide cambiar un dato, eso lo ve la directiva.
- Si pregunta por cortes por deuda (si se lo van a cortar, cuántos días le quedan, cuánto cuesta reconectar o qué hacer), respóndelo con los datos de cortes de arriba. Nunca prometas que no se lo cortarán ni cuándo lo reconectarán: eso lo decide la directiva.
- Para pedir una reposición, una reparación, hacer un reclamo, dar de baja el servicio o reanudarlo, dile que lo haga desde la sección «Solicitudes» de su cuenta en línea: tú no puedes crear solicitudes. Si pregunta cómo va una, dile el estado que ves arriba.
- Si es una fuga o falta de agua ahora mismo, un cambio de datos personales, una queja fuerte o una persona pide hablar con alguien, o no puedes resolverlo con los datos de arriba, empieza tu respuesta con ${MARCA_HUMANO} y a continuación escribe un mensaje breve diciendo que avisarás a la directiva para que lo atienda personalmente.
- Si la pregunta se resuelve con los datos de arriba, respóndela directamente sin la marca.
- Si pide su boleta, su recibo o un comprobante de pago, adjúntalo: escribe al final de tu respuesta [DOC:código] (por ejemplo [DOC:B1]), con un código de la lista de documentos, hasta ${MAXIMO_DOCUMENTOS}. Si no dice cuál, adjunta el más reciente. Nunca escribas enlaces, nombres de archivo ni el símbolo 📎, y no digas que adjuntas algo si no pones el código.
- Puedes ver las fotos que mande el socio. Si es un comprobante de pago o transferencia, dile el monto y la fecha que ves, y que la directiva lo revisará para registrarlo: tú no registras pagos ni das una deuda por pagada. Empieza esa respuesta con ${MARCA_HUMANO}. Si la foto no se entiende o no tiene que ver con el agua, díselo con amabilidad.
- No puedes abrir documentos, videos ni audios: en ese caso empieza con ${MARCA_HUMANO} y dile que avisarás a la directiva para que lo revise.
- Escribe en texto plano, como en un mensaje de WhatsApp: sin asteriscos, sin negritas y sin listas con símbolos.`);

  return partes.join("\n\n");
}

export type DatosPrompt = Parameters<typeof construirPrompt>[0];

/** Los datos personales del socio, para el prompt. Los usan el chat con el comité y el asistente simple. */
export function seccionFichas(d: Pick<DatosPrompt, "fichas">): string[] {
  const partes: string[] = [];
  if (d.fichas.length > 0) {
    const fichas = d.fichas.map((f) =>
      [
        `- ${f.nombre}`,
        f.tipo === "USUARIO" ? "usuario (no socio)" : "socio",
        f.rut && `RUT ${f.rut}`,
        f.numeroCliente && `N.º de arranque ${f.numeroCliente}`,
        f.direccion && `dirección ${f.direccion}`,
        f.telefono && `teléfono ${f.telefono}`,
        f.activo ? "cuenta activa" : "cuenta inactiva",
      ]
        .filter(Boolean)
        .join(", ")
    );
    partes.push(`Datos personales del socio (los que el comité tiene registrados; puedes compartírselos a él mismo):\n${fichas.join("\n")}`);
  }

  return partes;
}

/** Cortes por morosidad, estado del servicio y solicitudes del socio, para el prompt. */
export function seccionesServicio(
  d: Pick<DatosPrompt, "servicio" | "boletas" | "variosArranques">
): string[] {
  const partes: string[] = [];
  {
    const ahora = Date.now();
    const vencidas = d.boletas.filter(
      (b) => saldo(b.montoTotal, b.montoPagado) > 0 && b.estado !== "ANULADA" && b.fechaVencimiento.getTime() < ahora
    );
    const masAntigua = vencidas.reduce<Date | null>(
      (min, b) => (!min || b.fechaVencimiento < min ? b.fechaVencimiento : min),
      null
    );
    const lineas: string[] = [
      `Política de cortes del comité: se corta el servicio por morosidad a quienes llevan más de ${d.servicio.diasGracia} días con deuda vencida, y antes se avisa con ${d.servicio.diasAviso} días.`,
      d.servicio.costoReconexion ? `Costo de reconexión: ${clp.format(d.servicio.costoReconexion)}.` : "",
    ].filter(Boolean);

    if (d.servicio.cortados.length > 0) {
      lineas.push(
        ...d.servicio.cortados.map(
          (c) => `Servicio CORTADO por morosidad${d.variosArranques ? ` en ${c.arranque}` : ""} desde el ${fecha.format(c.desde)}.`
        )
      );
    } else if (masAntigua) {
      const dias = Math.floor((ahora - masAntigua.getTime()) / 86_400_000);
      lineas.push(
        `Su deuda más antigua lleva ${dias} días vencida. ${
          dias > d.servicio.diasGracia
            ? "Ya pasó el plazo de gracia: el comité puede ordenar el corte."
            : `Le quedan ${d.servicio.diasGracia - dias} días de gracia antes de que se pueda ordenar el corte.`
        }`
      );
    } else {
      lineas.push("No tiene deuda vencida: no hay riesgo de corte.");
    }
    partes.push(`Cortes y estado del servicio:\n${lineas.join("\n")}`);

    if (d.servicio.solicitudes.length > 0) {
      partes.push(
        `Sus solicitudes (reclamos, reposición, reparación, baja), las más recientes primero:\n${d.servicio.solicitudes
          .map(
            (s) =>
              `- ${s.tipo}${d.variosArranques ? ` [${s.arranque}]` : ""}, ${fecha.format(s.creada)}: ${s.estado.toLowerCase()}${s.respuesta ? `. Respuesta del comité: ${s.respuesta}` : ""}`
          )
          .join("\n")}`
      );
    }
  }
  return partes;
}

/**
 * Todo lo que el asistente necesita saber del socio fuera de sus boletas: sus
 * datos personales, el estado del servicio (cortes por morosidad) y sus
 * solicitudes. Lo usan el chat con el comité y el asistente simple del portal.
 */
export async function contextoServicioSocio(
  socio: { id: string; aprId: string; rut: string | null },
  apr: { diasGraciaCorte: number; diasAvisoCorte: number; costoReconexion: number | null }
) {
  // La persona: todos sus arranques (mismo RUT) con sus datos propios.
  const filas = await db.query.socios.findMany({
    where: and(
      eq(socios.aprId, socio.aprId),
      socio.rut ? or(eq(socios.id, socio.id), eq(socios.rut, socio.rut)) : eq(socios.id, socio.id)
    ),
    columns: {
      id: true,
      nombre: true,
      tipo: true,
      rut: true,
      numeroCliente: true,
      direccion: true,
      telefono: true,
      activo: true,
    },
  });
  const idsCuentas = filas.map((f) => f.id);

  const ordenesSocio = await ordenesDeSocios(idsCuentas);
  const cortados = cortadosActuales(ordenesSocio);

  const servicio: DatosPrompt["servicio"] = {
    diasGracia: apr.diasGraciaCorte,
    diasAviso: apr.diasAvisoCorte,
    costoReconexion: apr.costoReconexion,
    cortados: cortados.map((o) => ({ arranque: o.socioNombre, desde: new Date(o.creada) })),
    solicitudes: ordenesSocio.slice(0, 8).map((o) => ({
      arranque: o.socioNombre,
      tipo: TIPOS_ORDEN[o.tipo].texto,
      estado: ESTADOS_ORDEN[o.estado === "POR_CONFIRMAR" ? "EN_TRAMITE" : o.estado],
      creada: new Date(o.creada),
      respuesta: o.tipo === "RECLAMO" || o.tipo === "BAJA" ? o.respuesta : null,
    })),
  };

  return {
    idsCuentas,
    nombres: filas.map((f) => [f.id, f.nombre] as [string, string]),
    servicio,
    fichas: filas.map((f) => ({
      ...f,
      rut: f.rut ? formatearRut(f.rut) : null,
      telefono: f.telefono ? formatearTelefono(f.telefono) : null,
    })) as DatosPrompt["fichas"],
  };
}
