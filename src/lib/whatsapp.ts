import { formatearPeriodo, saldo } from "@/lib/boletas";

/**
 * Mensajes por WhatsApp con link wa.me: armamos el mensaje ya escrito y la
 * directiva solo toca "enviar" en WhatsApp. Es el envío manual, que sigue
 * sirviendo a los comités sin envío automático.
 *
 * El envío automático por la API oficial (plantillas aprobadas por Meta) vive
 * en `whatsapp-api.ts`; el panel de boletas lo usa cuando está activado.
 *
 * El texto es una plantilla editable con variables entre llaves.
 */

const DOMINIO_RAIZ = process.env.NEXT_PUBLIC_DOMINIO_RAIZ ?? "facilapr.cl";

const clp = new Intl.NumberFormat("es-CL", {
  style: "currency",
  currency: "CLP",
  maximumFractionDigits: 0,
});

const diaMes = new Intl.DateTimeFormat("es-CL", {
  day: "numeric",
  month: "long",
});

/**
 * Primer nombre del socio, para saludar. Se saltan los artículos del inicio:
 * un socio cargado como "el Oliver Machuca" se saluda "Oliver", no "el".
 */
export function primerNombre(nombre: string) {
  const palabras = nombre.trim().split(/\s+/);
  while (palabras.length > 1 && /^(el|la|los|las)$/i.test(palabras[0])) palabras.shift();
  return palabras[0] ?? "";
}

/** Variables que la directiva puede usar al editar el mensaje. */
export const VARIABLES_PLANTILLA = [
  { nombre: "nombre", ayuda: "Primer nombre del socio" },
  { nombre: "comite", ayuda: "Nombre del comité" },
  { nombre: "periodo", ayuda: "Mes de la boleta" },
  { nombre: "consumo", ayuda: "Consumo en m³" },
  { nombre: "monto", ayuda: "Total de la boleta" },
  { nombre: "saldo", ayuda: "Lo que queda por pagar (solo si hubo abono)" },
  { nombre: "vence", ayuda: "Fecha de vencimiento" },
  { nombre: "como_pagar", ayuda: "Dónde y cómo pagar (de Configuración)" },
  { nombre: "recibo", ayuda: "Enlace al recibo en PDF" },
  { nombre: "link", ayuda: "Enlace al panel del socio" },
] as const;

/**
 * Una línea que usa una variable sin valor (p. ej. {consumo} cuando la boleta
 * no tiene lecturas) se omite entera, para no mandar "• Consumo: " vacío.
 */
export const PLANTILLA_POR_DEFECTO = `Hola {nombre}, te escribe {comite}.

Tu recibo de agua de {periodo} está listo:
• Consumo: {consumo}
• Monto: {monto}
• Te quedan por pagar: {saldo}
• Vence el {vence}

Descárgalo en PDF: {recibo}

Cómo pagar: {como_pagar}

Cuando pagues, envíanos el comprobante por este mismo WhatsApp y lo registramos.

Tu cuenta en línea: {link}`;

/** El teléfono se guarda en E.164 (+56912345678). Cualquier otra cosa no sirve para wa.me. */
export function telefonoValidoParaWhatsApp(telefono: string | null | undefined) {
  return Boolean(telefono && /^\+\d{8,15}$/.test(telefono));
}

/**
 * La firma discreta al final de cada mensaje que sale del panel. WhatsApp no deja achicar la letra:
 * va en cursiva (entre guiones bajos), separada del texto, para que se vea pequeña y no estorbe.
 */
export const MARCA_WHATSAPP = "_Enviado con Facilapr · facilapr.cl_";

/** El texto con la firma al final (una sola vez, aunque ya la traiga). */
export function conMarcaWhatsApp(texto: string) {
  const limpio = texto.trimEnd();
  return limpio.includes(MARCA_WHATSAPP) ? limpio : `${limpio}

${MARCA_WHATSAPP}`;
}

/** Con el teléfono vacío, WhatsApp deja elegir a quién mandarlo. Todo mensaje sale con la firma de Facilapr al final. */
export function enlaceWhatsApp(telefono: string, texto: string) {
  return `https://wa.me/${telefono.replace(/\D/g, "")}?text=${encodeURIComponent(conMarcaWhatsApp(texto))}`;
}

/** Sin destinatario: WhatsApp pregunta a qué contacto mandarlo. */
export function enlaceWhatsAppSinNumero(texto: string) {
  return `https://wa.me/?text=${encodeURIComponent(texto)}`;
}

export type DatosComiteWhatsApp = {
  nombre: string;
  slug: string | null;
  infoPago: string | null;
  /** El comprobante sale solo por WhatsApp al registrar un pago (interruptor prendido y envío activo). */
  comprobanteAutomatico?: boolean;
};

export type DatosBoletaWhatsApp = {
  socioNombre: string;
  periodo: string;
  montoTotal: number;
  montoPagado: number;
  fechaVencimiento: Date;
  consumoM3: number | null;
  /** Enlace firmado al recibo en PDF (ver lib/recibo-enlace.ts). */
  reciboUrl?: string;
};

function valoresDe(comite: DatosComiteWhatsApp, boleta: DatosBoletaWhatsApp) {
  const porPagar = saldo(boleta.montoTotal, boleta.montoPagado);
  const abonada = boleta.montoPagado > 0 && porPagar > 0;

  return {
    nombre: primerNombre(boleta.socioNombre),
    comite: comite.nombre,
    periodo: formatearPeriodo(boleta.periodo),
    consumo: boleta.consumoM3 !== null ? `${boleta.consumoM3} m³` : "",
    monto: clp.format(boleta.montoTotal),
    saldo: abonada ? clp.format(porPagar) : "",
    vence: diaMes.format(boleta.fechaVencimiento),
    como_pagar: comite.infoPago?.trim() ?? "",
    recibo: boleta.reciboUrl ?? "",
    link: comite.slug ? `https://${DOMINIO_RAIZ}/${comite.slug}/cuenta/entrar` : "",
  } as Record<string, string>;
}

/** Rellena la plantilla para una boleta. Variables desconocidas quedan tal cual. */
export function mensajeBoleta(
  comite: DatosComiteWhatsApp,
  boleta: DatosBoletaWhatsApp,
  plantilla: string = PLANTILLA_POR_DEFECTO
) {
  const valores = valoresDe(comite, boleta);

  const lineas = plantilla
    .split("\n")
    .flatMap((linea) => {
      let sinValor = false;
      const resuelta = linea.replace(/\{(\w+)\}/g, (completo, clave: string) => {
        if (!(clave in valores)) return completo;
        if (valores[clave] === "") sinValor = true;
        return valores[clave];
      });
      return sinValor ? [] : [resuelta];
    });

  // Si se omitieron líneas entre párrafos pueden quedar varios saltos seguidos.
  return lineas.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Plantillas aprobadas por Meta del envío automático de la boleta. Las dos
 * llevan además un botón de pago cuya dirección es https://facilapr.cl/pagar/{{1}}.
 *  - `boleta_disponible`: {{1}}…{{6}}, sin consumo ni cómo pagar.
 *  - `boleta_disponible_v2`: {{1}}…{{8}}, con consumo y cómo pagar.
 */
export type PlantillaBoleta = "boleta_disponible" | "boleta_disponible_v2";

/** Meta no acepta variables vacías ni con saltos de línea o espacios repetidos: las líneas se unen con " · ". */
function paraVariable(texto: string, respaldo: string) {
  return texto.trim().replace(/\s*\n\s*/g, " · ").replace(/\s+/g, " ").slice(0, 300) || respaldo;
}

/** Los valores de {{1}}, {{2}}… de la plantilla de la boleta, en ese orden. */
export function parametrosBoletaApi(
  comite: DatosComiteWhatsApp,
  boleta: DatosBoletaWhatsApp,
  plantilla: PlantillaBoleta
) {
  const v = valoresDe(comite, boleta);
  const total = clp.format(saldo(boleta.montoTotal, boleta.montoPagado));
  if (plantilla === "boleta_disponible") {
    return [v.nombre, v.comite, v.periodo, total, v.vence, v.recibo];
  }
  return [
    v.nombre,
    v.comite,
    v.periodo,
    paraVariable(v.consumo, "Sin lectura"),
    total,
    v.vence,
    v.recibo,
    paraVariable(v.como_pagar, "Consulta en la oficina del comité"),
  ];
}

/** El texto de la plantilla ya relleno: lo que recibe el socio y lo que muestra la vista previa. */
export function textoBoletaApi(
  comite: DatosComiteWhatsApp,
  boleta: DatosBoletaWhatsApp,
  plantilla: PlantillaBoleta
) {
  const p = parametrosBoletaApi(comite, boleta, plantilla);
  if (plantilla === "boleta_disponible") {
    return `Hola ${p[0]}, te escribe ${p[1]}. Tu boleta de agua de ${p[2]} ya está disponible por un total de ${p[3]}, con vencimiento el ${p[4]}. Descarga tu recibo en PDF aquí: ${p[5]}\n\nGracias por tu pago.`;
  }
  return [
    `Hola ${p[0]}, te escribe ${p[1]}. Tu boleta de agua de ${p[2]} ya está disponible:`,
    "",
    `Consumo: ${p[3]}`,
    `Total a pagar: ${p[4]}`,
    `Vence el ${p[5]}`,
    "",
    `Descarga tu recibo en PDF: ${p[6]}`,
    "",
    `Cómo pagar: ${p[7]}`,
    "",
    "Gracias por tu pago.",
  ].join("\n");
}

/**
 * Plantilla `boleta_vencida`: el recordatorio de una boleta que ya pasó su vencimiento. Se usa apenas Meta la aprueba
 * (ver lib/whatsapp-plantillas-activas.ts); mientras no, se manda la de siempre.
 */
export const PLANTILLA_BOLETA_VENCIDA = "estado_boleta_vencida";

/** Los valores de {{1}}…{{6}} de `boleta_vencida`, en ese orden. */
export function parametrosBoletaVencidaApi(comite: DatosComiteWhatsApp, boleta: DatosBoletaWhatsApp) {
  const v = valoresDe(comite, boleta);
  return [
    v.nombre,
    v.comite,
    v.periodo,
    clp.format(saldo(boleta.montoTotal, boleta.montoPagado)),
    v.vence,
    paraVariable(v.como_pagar, "Consulta en la oficina del comité"),
  ];
}

/** ¿La boleta ya pasó su vencimiento y todavía tiene saldo? Es la que recibe el recordatorio en vez de «ya está disponible». */
export const boletaEstaVencida = (b: { fechaVencimiento: Date; montoTotal: number; montoPagado: number }, ahora: number) =>
  b.fechaVencimiento.getTime() < ahora && b.montoPagado < b.montoTotal;

/** El texto de `boleta_vencida` ya relleno: lo que recibe el socio y lo que muestra la vista previa. */
export function textoBoletaVencidaApi(comite: DatosComiteWhatsApp, boleta: DatosBoletaWhatsApp) {
  const p = parametrosBoletaVencidaApi(comite, boleta);
  return [
    `Hola ${p[0]}, ${p[1]} te informa el estado de tu boleta de agua.`,
    "",
    `Período: ${p[2]}`,
    `Saldo pendiente: ${p[3]}`,
    `Fecha de vencimiento: ${p[4]}`,
    `Formas de pago: ${p[5]}`,
    "",
    "Si ya realizaste el pago, no necesitas hacer nada más.",
  ].join("\n");
}

/**
 * Plantillas del aviso de corte por la API: llevan la deuda, el plazo y cómo pagar, con las mismas variables. La v3 solo
 * cambia la última línea (no pide responder, porque no todos los comités reciben respuestas) y se usa apenas Meta la
 * aprueba como utilidad (ver lib/whatsapp-plantillas-activas.ts).
 */
export type PlantillaAvisoCorte = "aviso_corte_v2" | "aviso_corte_v3";

/** Los valores de {{1}}…{{6}} de `aviso_corte_v2`, en ese orden. */
export function parametrosAvisoCorteApi(
  comite: DatosComiteWhatsApp,
  d: { socioNombre: string; deuda: number; diasVencida: number; diasAviso: number }
) {
  return [
    primerNombre(d.socioNombre),
    comite.nombre,
    clp.format(d.deuda),
    String(d.diasVencida),
    String(d.diasAviso),
    paraVariable(comite.infoPago ?? "", "Consulta en la oficina del comité"),
  ];
}

/** El texto de `aviso_corte_v2` ya relleno: lo que recibe el socio y lo que muestra la vista previa. */
export function textoAvisoCorteApi(
  comite: DatosComiteWhatsApp,
  d: { socioNombre: string; deuda: number; diasVencida: number; diasAviso: number },
  plantilla: PlantillaAvisoCorte
) {
  const p = parametrosAvisoCorteApi(comite, d);
  return [
    `Hola ${p[0]}, te escribe ${p[1]}. Tu cuenta de agua tiene ${p[2]} vencidos hace ${p[3]} días. Para evitar el corte del servicio, regulariza tu deuda dentro de los próximos ${p[4]} días.`,
    "",
    `Cómo pagar: ${p[5]}`,
    "",
    // La v2 ya se editó en Meta con esta línea; la v3 lleva la misma.
    "Si ya pagaste, ignora este mensaje.",
  ].join("\n");
}

/** Días que dura el enlace de invitación al portal (ver lib/invitacion-socio.ts). */
export const DIAS_VIGENCIA_INVITACION = 14;

/** El mensaje con el que la directiva invita a un socio a su cuenta en línea. */
export function mensajeInvitacionPortal(
  comite: string,
  nombreSocio: string,
  url: string
) {
  const nombre = primerNombre(nombreSocio);
  return [
    `Hola ${nombre}, te escribe ${comite}.`,
    "",
    "Ya puedes ver tu cuenta, tus boletas y tus recibos en línea. Crea tu clave aquí:",
    url,
    "",
    `El enlace es personal y vence en ${DIAS_VIGENCIA_INVITACION} días.`,
  ].join("\n");
}

/** Días que dura el enlace de invitación a un operador (ver generarInvitacionOperador). */
export const DIAS_VIGENCIA_INVITACION_TECNICO = 7;

/** El mensaje con el que la directiva invita a un operador a cargar lecturas en terreno. */
export function mensajeInvitacionTecnico(comite: string, url: string, rol: "OPERADOR" | "TESORERO" | "REVISOR" | "SECRETARIO" = "OPERADOR") {
  return [
    `Hola, te escribe ${comite}.`,
    "",
    rol === "TESORERO"
      ? "Te invitamos a Facilapr para llevar las finanzas del comité: pagos, caja y compras. Crea tu cuenta aquí:"
      : rol === "SECRETARIO"
        ? "Te invitamos a Facilapr como secretario(a) del comité: calendario, conversaciones con los socios, pagos y boletas. Crea tu cuenta aquí:"
        : rol === "REVISOR"
        ? "Te invitamos a Facilapr para revisar las cuentas del comité: pagos, caja, compras y rendiciones. Crea tu cuenta aquí:"
        : "Te invitamos a Facilapr para cargar las lecturas de los medidores desde tu celular. Crea tu cuenta aquí:",
    url,
    "",
    `El enlace sirve una sola vez y vence en ${DIAS_VIGENCIA_INVITACION_TECNICO} días.`,
  ].join("\n");
}

/** Horas que dura el enlace para crear una clave nueva (ver lib/invitacion-socio.ts). */
export const HORAS_VIGENCIA_RESTABLECER = 48;

/** El mensaje con el que la directiva le manda al socio el enlace para elegir una clave nueva. */
export function mensajeRestablecerClave(
  comite: string,
  nombreSocio: string,
  url: string
) {
  const nombre = primerNombre(nombreSocio);
  return [
    `Hola ${nombre}, te escribe ${comite}.`,
    "",
    "Para cambiar tu clave de la cuenta en línea, elige una nueva aquí:",
    url,
    "",
    `El enlace es personal, sirve una sola vez y vence en ${HORAS_VIGENCIA_RESTABLECER / 24} días. Si tú no lo pediste, ignora este mensaje.`,
  ].join("\n");
}

/** El mensaje con el que la directiva le manda al socio el comprobante de un pago que acaba de registrar. */
export function mensajeComprobantePago(
  comite: string,
  datos: {
    socioNombre: string;
    periodo: string;
    monto: number;
    montoTotal: number;
    montoPagado: number;
    comprobanteUrl: string;
    /** Si pagó otra persona, a ella se le habla y se aclara de quién es la cuenta. */
    pagadoPor?: string | null;
  }
) {
  const nombre = primerNombre(datos.pagadoPor || datos.socioNombre);
  const porPagar = saldo(datos.montoTotal, datos.montoPagado);
  return [
    `Hola ${nombre}, te escribe ${comite}.`,
    "",
    datos.pagadoPor
      ? `Registramos tu pago de ${clp.format(datos.monto)} por la cuenta de ${datos.socioNombre}, boleta de ${formatearPeriodo(datos.periodo)}.`
      : `Registramos tu pago de ${clp.format(datos.monto)} de la boleta de ${formatearPeriodo(datos.periodo)}.`,
    porPagar > 0
      ? `Quedan ${clp.format(porPagar)} por pagar.`
      : "Con esto la boleta queda pagada completa. ¡Gracias!",
    "",
    `Descarga tu comprobante: ${datos.comprobanteUrl}`,
  ].join("\n");
}

/** El comprobante de un cobro que no es una boleta (reposición, reparación, otro). */
export function mensajeComprobanteCobro(
  comite: string,
  datos: {
    socioNombre: string;
    concepto: string;
    descripcion: string | null;
    monto: number;
    comprobanteUrl: string;
    /** Si pagó otra persona, a ella se le habla y se aclara de quién es la cuenta. */
    pagadoPor?: string | null;
  }
) {
  const nombre = primerNombre(datos.pagadoPor || datos.socioNombre);
  const detalle = datos.descripcion ? ` (${datos.descripcion})` : "";
  return [
    `Hola ${nombre}, te escribe ${comite}.`,
    "",
    datos.pagadoPor
      ? `Registramos tu pago de ${clp.format(datos.monto)} por ${datos.concepto.toLowerCase()}${detalle}, de la cuenta de ${datos.socioNombre}.`
      : `Registramos tu pago de ${clp.format(datos.monto)} por ${datos.concepto.toLowerCase()}${detalle}.`,
    "",
    `Descarga tu comprobante: ${datos.comprobanteUrl}`,
    "",
    "¡Gracias!",
  ].join("\n");
}

/** El comprobante de lo que el socio pagó de su acuerdo de repactación. */
export function mensajeComprobanteCuota(
  comite: string,
  datos: {
    socioNombre: string;
    monto: number;
    /** Lo que falta del acuerdo; 0 si ya quedó cumplido. */
    restante: number;
    comprobanteUrl: string;
    pagadoPor?: string | null;
  }
) {
  const nombre = primerNombre(datos.pagadoPor || datos.socioNombre);
  return [
    `Hola ${nombre}, te escribe ${comite}.`,
    "",
    datos.pagadoPor
      ? `Registramos tu pago de ${clp.format(datos.monto)} del acuerdo de pago de ${datos.socioNombre}.`
      : `Registramos tu pago de ${clp.format(datos.monto)} de tu acuerdo de pago.`,
    datos.restante > 0
      ? `Te quedan ${clp.format(datos.restante)} por pagar del acuerdo.`
      : "Con esto tu acuerdo queda cumplido. ¡Gracias por regularizar tu cuenta!",
    "",
    `Descarga tu comprobante: ${datos.comprobanteUrl}`,
  ].join("\n");
}

const enlaceCuenta = (comite: DatosComiteWhatsApp) =>
  comite.slug ? `https://${DOMINIO_RAIZ}/${comite.slug}/cuenta/entrar` : "";

/** Aviso antes de cortar: lo que debe, hace cuánto, y cuánto tiempo tiene para regularizar. */
export function mensajeAvisoCorte(
  comite: DatosComiteWhatsApp,
  d: { socioNombre: string; deuda: number; diasVencida: number; diasAviso: number }
) {
  const lineas = [
    `Hola ${primerNombre(d.socioNombre)}, te escribe ${comite.nombre}.`,
    "",
    `Tu cuenta de agua tiene ${clp.format(d.deuda)} vencidos hace ${d.diasVencida} días. Para evitar el corte del servicio, regulariza tu deuda dentro de los próximos ${d.diasAviso} días.`,
  ];
  if (comite.infoPago?.trim()) lineas.push("", `Cómo pagar: ${comite.infoPago.trim()}`);
  lineas.push("", "Si ya pagaste, envíanos el comprobante por este mismo WhatsApp y lo registramos.");
  return lineas.join("\n");
}

/** El corte ya se hizo: por qué, y cómo pedir la reposición. */
export function mensajeCorteRealizado(
  comite: DatosComiteWhatsApp,
  d: { socioNombre: string; deuda: number | null; costoReconexion: number | null }
) {
  const link = enlaceCuenta(comite);
  return [
    `Hola ${primerNombre(d.socioNombre)}, te escribe ${comite.nombre}.`,
    "",
    `Te informamos que el servicio de agua de tu arranque fue cortado por morosidad${d.deuda ? ` (deuda de ${clp.format(d.deuda)})` : ""}.`,
    "",
    `Cuando regularices tu situación, pide la reposición ${link ? `desde tu cuenta en línea (${link}) o ` : ""}respondiendo este mensaje.${d.costoReconexion ? ` La reconexión tiene un costo de ${clp.format(d.costoReconexion)}.` : ""}`,
  ].join("\n");
}

export function mensajeCuotaAcuerdo(
  comite: DatosComiteWhatsApp,
  d: { socioNombre: string; cuota: number; cuotas: number; monto: number; vence: string }
) {
  return [
    `Hola ${primerNombre(d.socioNombre)}, te escribe ${comite.nombre}.`,
    "",
    `Te recordamos la cuota ${d.cuota} de ${d.cuotas} de tu acuerdo de pago: $${d.monto.toLocaleString("es-CL")}, con vencimiento el ${d.vence}.`,
  ].join("\n");
}

/** Para el operador: qué hay que hacer y dónde. */
export function mensajeOrdenOperador(
  comite: DatosComiteWhatsApp,
  d: { tipo: string; socioNombre: string; direccion: string | null; detalle: string | null; mapa: string | null }
) {
  return [`${comite.nombre}: orden pendiente`, "", `${d.tipo} · ${d.socioNombre}`, d.direccion, d.detalle, d.mapa, "", "Falta subir la foto en Facilapr."]
    .filter((l) => l !== null)
    .join("\n");
}

export function mensajeReposicion(comite: DatosComiteWhatsApp, d: { socioNombre: string }) {
  return [
    `Hola ${primerNombre(d.socioNombre)}, te escribe ${comite.nombre}.`,
    "",
    "Tu servicio de agua fue repuesto. ¡Gracias por regularizar tu cuenta!",
  ].join("\n");
}

/** La respuesta a algo que el socio pidió (reclamo, reparación, baja…). */
export function mensajeRespuestaSolicitud(
  comite: DatosComiteWhatsApp,
  d: { socioNombre: string; tipo: string; aprobada: boolean; respuesta: string | null }
) {
  const link = enlaceCuenta(comite);
  const lineas = [
    `Hola ${primerNombre(d.socioNombre)}, te escribe ${comite.nombre}.`,
    "",
    `Revisamos tu solicitud de ${d.tipo.toLowerCase()}: ${d.aprobada ? "quedó aprobada" : "no pudimos aprobarla"}.`,
  ];
  if (d.respuesta) lineas.push("", d.respuesta);
  if (link) lineas.push("", `Puedes ver el detalle en tu cuenta: ${link}`);
  return lineas.join("\n");
}

export function mensajeReanudacion(comite: DatosComiteWhatsApp, d: { socioNombre: string }) {
  return [
    `Hola ${primerNombre(d.socioNombre)}, te escribe ${comite.nombre}.`,
    "",
    "Aprobamos la reanudación de tu servicio de agua: tu arranque volvió a estar activo. Si hace falta reconectarlo en terreno, te avisaremos.",
  ].join("\n");
}
