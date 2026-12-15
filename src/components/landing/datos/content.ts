// Contenido de la landing: preguntas frecuentes, casos de WhatsApp y datos estructurados.
// Se edita aquí sin tocar los componentes.

export type FaqCategory = { id: string; label: string };
export type FaqItem = { c: string; q: string; a: string };
export type ChatMessage = {
  me: boolean;
  html: string;
  time: string;
  template: boolean;
  buttons: string[];
};
export type ChatCase = {
  kicker: string;
  title: string;
  who: string;
  sub: string;
  business: boolean;
  messages: ChatMessage[];
};

export const FAQ_CATEGORIES: FaqCategory[] = [
  {
    id: "all",
    label: "Todas",
  },
  {
    id: "g",
    label: "General",
  },
  {
    id: "c",
    label: "Lecturas y cobro",
  },
  {
    id: "w",
    label: "WhatsApp e IA",
  },
  {
    id: "s",
    label: "Socios",
  },
  {
    id: "p",
    label: "Precios",
  },
];

export const FAQ: FaqItem[] = [
  {
    c: "g",
    q: "¿Qué es un software para APR y qué hace Facilapr?",
    a: "Es un sistema para administrar un comité de Agua Potable Rural (APR o SSR) sin planillas sueltas: se cargan los socios y las lecturas de los medidores, el sistema calcula y emite las boletas, registra los pagos con su comprobante, lleva la morosidad y los cortes, y cada socio tiene su cuenta en línea para ver lo que debe.",
  },
  {
    c: "g",
    q: "¿Dónde quedan guardados los datos de nuestros socios?",
    a: "En la nube. Cada comité entra por su propia dirección y solo su directiva ve sus datos.",
  },
  {
    c: "g",
    q: "¿Cómo pasamos a Facilapr lo que ya tenemos en Excel?",
    a: "En el plan Estándar te cargamos el padrón sin costo. En el Pequeño lo subes tú con nuestra plantilla de Excel. En el Grande, la migración de datos e historial se cotiza aparte.",
  },
  {
    c: "g",
    q: "¿Sirve también para la caja, las compras y el personal del comité?",
    a: "Sí. Tiene caja, compras, giros y rendiciones, y en el plan Grande también sueldos, vacaciones y asistencia del personal.",
  },
  {
    c: "g",
    q: "¿Qué es un APR o SSR?",
    a: "Es el comité o cooperativa que administra el agua potable de una localidad rural. Desde la Ley 20.998 se llaman servicios sanitarios rurales (SSR), aunque en el día a día se les sigue diciendo APR.",
  },
  {
    c: "g",
    q: "¿Cada comité tiene su propia página?",
    a: "Sí. Cada comité tiene su propio subdominio, y los socios pueden buscar su comité desde la página de Facilapr para entrar a su cuenta.",
  },
  {
    c: "g",
    q: "¿Cómo se registra un comité en Facilapr?",
    a: "Pides el registro con un email válido. Cuando lo aprobamos, te llegan a ese correo las credenciales para entrar al panel de tu comité.",
  },
  {
    c: "c",
    q: "¿Cómo funcionan las rutas y labores del operador?",
    a: "Cada operador tiene su ruta del día: una lista de labores ordenadas por recorrido, con las urgentes primero y un mapa con cada arranque. Las labores pueden ser lectura, corte, reposición, revisión o cambio de medidor, y registra lo que hizo aunque no haya señal. La foto del medidor solo se activa a menos de 100 metros del arranque. Si una labor no se pudo hacer, elige el motivo (pagó en el momento, sin acceso, el socio se opuso u otro) y le llega al comité para que decida. En su historial ve lo que ya envió y lo que sigue guardado en el teléfono.",
  },
  {
    c: "c",
    q: "¿Facilapr emite boleta electrónica del SII?",
    a: "Sí. El motor ya emite boletas afectas (39) y exentas (41) con timbre y firma, y pide los folios automáticamente; hoy funciona en el ambiente de pruebas del SII y estamos certificando el primer comité. Para activarla en tu comité se necesita inicio de actividades, el certificado digital del representante legal y su firma en la declaración de cumplimiento del SII. Te acompañamos en el trámite. Disponible en los planes Estándar y Grande.",
  },
  {
    c: "c",
    q: "¿Se pueden registrar lecturas de medidor y ver la morosidad?",
    a: "Sí. El operador registra las lecturas desde su celular en terreno, el comité las aprueba y la morosidad se actualiza sola con cada boleta y cada pago.",
  },
  {
    c: "c",
    q: "¿Cómo se manejan los cortes por morosidad?",
    a: "En Cortes ves a los socios morosos con su deuda y sus días de atraso. Puedes avisarles antes y generar la orden de corte para el operador.",
  },
  {
    c: "c",
    q: "¿Cómo registran los pagos los socios?",
    a: "El socio transfiere a la cuenta del comité (CuentaRUT, cuenta vista o cuenta corriente) y manda su comprobante por WhatsApp o desde su portal. También puede pagar en efectivo o en Caja Vecina. La directiva registra el pago con un clic.",
  },
  {
    c: "c",
    q: "¿Se puede cobrar una tarifa distinta a los comercios?",
    a: "Sí. Puedes crear tarifas residenciales y comerciales, y asignar a cada arranque la que corresponde.",
  },
  {
    c: "c",
    q: "¿Qué pasa si un medidor no tiene lectura ese mes?",
    a: "La boleta de ese mes se emite solo con el cargo fijo.",
  },
  {
    c: "c",
    q: "¿Cómo funciona la aplicación del operador?",
    a: "El operador tiene su propio modo terreno con las tareas del día y la ruta en el mapa: sabe qué arranques le tocan y dónde están. Al llegar a cada arranque marca su ubicación, que queda guardada, y registra ahí la lectura, el estado del medidor, la foto y los cortes. Funciona en celular, tablet y computador.",
  },
  {
    c: "c",
    q: "¿Puedo ver quiénes deben más y quiénes están al día?",
    a: "Sí. El panel muestra los 5 socios que más deben y los 5 que más pagan o están más al día.",
  },
  {
    c: "w",
    q: "¿Los socios pueden escribirle al comité?",
    a: "Sí, en los planes Estándar y Grande: desde su portal o por WhatsApp, y el comité responde desde Conversaciones o con su asistente con IA.",
  },
  {
    c: "w",
    q: "¿Cómo funciona el agente de IA en WhatsApp?",
    a: "Responde a los socios con los datos reales de su cuenta: cuánto deben, qué boletas tienen pendientes y cómo pagar. El comité le da sus propias instrucciones, y cuando hace falta una persona, la conversación pasa a la directiva.",
  },
  {
    c: "w",
    q: "¿Tengo que conectar el WhatsApp del comité?",
    a: "No es obligatorio. Sin conectarlo, Facilapr envía los avisos a nombre de tu comité y cada uno se descuenta de la cuota mensual de plantillas de tu plan. Si conectas el número del comité, conversas directo con tus socios o dejas que responda tu agente de IA, y el comité paga a Meta sus mensajes.",
  },
  {
    c: "w",
    q: "¿El socio puede mandar su comprobante por WhatsApp?",
    a: "Sí, en los planes Estándar y Grande. El comprobante llega a Conversaciones y la directiva registra el pago con un clic.",
  },
  {
    c: "w",
    q: "¿Qué puede pedir un socio por WhatsApp o desde su portal?",
    a: "Puede consultar su deuda, pedir acceso a su cuenta, solicitar la reparación de su medidor o la baja del servicio. Esas solicitudes se convierten en órdenes de trabajo.",
  },
  {
    c: "s",
    q: "¿El socio necesita instalar algo?",
    a: "No. El socio entra a su cuenta desde el navegador de su celular o computador.",
  },
  {
    c: "s",
    q: "¿Puedo enviar comunicados a los socios?",
    a: "Sí, por WhatsApp. Puedes enviar un comunicado a un socio en particular o a todos, por ejemplo para avisar un corte programado o citar a asamblea. Los mensajes salen del cupo de mensajes de tu plan.",
  },
  {
    c: "s",
    q: "¿Los socios pueden postular a beneficios?",
    a: "Sí. El comité crea beneficios dentro del sistema, el socio postula desde su cuenta y la directiva aprueba o rechaza cada solicitud.",
  },
  {
    c: "p",
    q: "¿Sirve para un APR pequeño?",
    a: "Sí. El plan Pequeño es para comités de hasta 200 socios y cuesta 0,7 UF al mes más IVA.",
  },
  {
    c: "p",
    q: "¿El precio incluye IVA?",
    a: "No. Los precios se muestran en UF más IVA.",
  },
  {
    c: "p",
    q: "¿Hay contrato de permanencia mínima?",
    a: "No. Pagando por mes no hay permanencia. Si pagas el año, tienes 1 mes gratis.",
  },
  {
    c: "p",
    q: "¿Tiene costo de instalación?",
    a: "No. Pagas solo la mensualidad de tu plan.",
  },
];

export const CHAT_CASES: ChatCase[] = [
  {
    kicker: "Sin WhatsApp Business",
    title:
      "¿Tu comité no tiene WhatsApp Business? Facilapr envía los avisos por ti",
    who: "Facilapr",
    sub: "Cuenta de empresa",
    business: true,
    messages: [
      {
        me: false,
        html: '<span class="tt2">Boleta de noviembre</span>Hola Marta, tu boleta del Comité APR El Arrayán es de <b>$8.400</b> y vence el 10 de diciembre.<span class="ft">Enviado por Facilapr a nombre de tu comité</span>',
        time: "9:02",
        template: true,
        buttons: ["Ver mi boleta", "Datos para transferir"],
      },
      {
        me: true,
        html: "Gracias, la pago hoy",
        time: "9:15",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: '<span class="tt2">Corte programado</span>Mañana entre 9:00 y 13:00 h no habrá agua en el Sector norte por mantención de la red.<span class="ft">Enviado por Facilapr a nombre de tu comité</span>',
        time: "18:30",
        template: true,
        buttons: [],
      },
    ],
  },
  {
    kicker: "Agente de IA · Deuda",
    title: "“¿Cuánto debo?” y la boleta en PDF, a las 11 de la noche",
    who: "Comité APR El Arrayán",
    sub: "en línea",
    business: false,
    messages: [
      {
        me: true,
        html: "Hola, cuánto debo?",
        time: "23:04",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Hola Jorge. Tienes 1 boleta pendiente: noviembre, por <b>$8.400</b>. Vence el 10 de diciembre.",
        time: "23:04",
        template: false,
        buttons: ["Datos para transferir"],
      },
      {
        me: true,
        html: "y la de octubre la pagué?",
        time: "23:05",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Sí, la pagaste el 6 de noviembre por transferencia.",
        time: "23:05",
        template: false,
        buttons: [],
      },
      {
        me: true,
        html: "me mandas la boleta?",
        time: "23:05",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: '<span class="doc"><i>PDF</i>Boleta_noviembre.pdf</span>Aquí está tu boleta de noviembre.',
        time: "23:05",
        template: false,
        buttons: [],
      },
    ],
  },
  {
    kicker: "Agente de IA · Consumo alto",
    title: "“¿Por qué me llegó tan alta?” Detecta la posible filtración",
    who: "Comité APR El Arrayán",
    sub: "en línea",
    business: false,
    messages: [
      {
        me: true,
        html: "Por qué me llegó tan alta la boleta este mes??",
        time: "10:21",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Tu consumo de noviembre fue <b>31 m³</b>, el doble de tu promedio de los últimos 6 meses (15 m³).",
        time: "10:21",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Puede ser una filtración dentro de tu casa. ¿Quieres que un operador revise tu medidor?",
        time: "10:21",
        template: false,
        buttons: ["Sí, que lo revisen", "No, gracias"],
      },
      {
        me: true,
        html: "Sí, que lo revisen",
        time: "10:22",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Listo. Creé la orden de trabajo <b>N.º 215</b>. Te avisamos cuando el operador vaya en camino.",
        time: "10:22",
        template: false,
        buttons: [],
      },
    ],
  },
  {
    kicker: "Agente de IA · Corte",
    title: "“No tengo agua” respondido con el aviso del comité",
    who: "Comité APR El Arrayán",
    sub: "en línea",
    business: false,
    messages: [
      {
        me: true,
        html: "Buenos días, no tengo agua desde temprano",
        time: "9:40",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Hola Luis. Hay un corte programado en el Sector norte hasta las 13:00 h por mantención de la red.",
        time: "9:40",
        template: false,
        buttons: [],
      },
      {
        me: true,
        html: "ah ya, gracias",
        time: "9:41",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Te aviso por aquí cuando vuelva el agua.",
        time: "9:41",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "El agua ya volvió en tu sector. Gracias por la paciencia.",
        time: "12:52",
        template: false,
        buttons: [],
      },
    ],
  },
  {
    kicker: "Agente de IA · Pago",
    title: "Llega el comprobante, la directiva registra el pago con un clic",
    who: "Comité APR El Arrayán",
    sub: "en línea",
    business: false,
    messages: [
      {
        me: true,
        html: '<span class="doc"><i>PDF</i>Comprobante_transferencia.pdf</span>Ahí va el pago de noviembre',
        time: "12:03",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Recibí tu comprobante por <b>$8.400</b> de la boleta de noviembre. Ya está en el panel para que la directiva lo registre.",
        time: "12:03",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Tu pago quedó registrado. Boleta de noviembre pagada.",
        time: "12:05",
        template: false,
        buttons: [],
      },
      {
        me: true,
        html: "gracias!",
        time: "12:06",
        template: false,
        buttons: [],
      },
    ],
  },
  {
    kicker: "Agente de IA · Reparación",
    title: "Una fuga en el medidor se convierte en orden de trabajo",
    who: "Comité APR El Arrayán",
    sub: "en línea",
    business: false,
    messages: [
      {
        me: true,
        html: "Buenas, el medidor está goteando desde ayer",
        time: "8:11",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Gracias por avisar, Rosa. ¿Me mandas una foto del medidor?",
        time: "8:11",
        template: false,
        buttons: [],
      },
      {
        me: true,
        html: '<span class="doc"><i>JPG</i>medidor.jpg</span>',
        time: "8:13",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Creé la orden de trabajo <b>N.º 214</b> con tu foto para revisar el medidor.",
        time: "8:13",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "El operador pasará hoy en la tarde. Te avisamos cuando vaya en camino.",
        time: "8:13",
        template: false,
        buttons: [],
      },
    ],
  },
  {
    kicker: "Agente de IA · Trámites",
    title: "Cambio de titular y acceso al portal, sin ir a la oficina",
    who: "Comité APR El Arrayán",
    sub: "en línea",
    business: false,
    messages: [
      {
        me: true,
        html: "Compré la casa de la esquina, cómo paso el agua a mi nombre?",
        time: "17:02",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Creé tu solicitud de cambio de titular. La directiva te contactará para revisar los documentos.",
        time: "17:02",
        template: false,
        buttons: [],
      },
      {
        me: true,
        html: "y puedo ver mis boletas por internet?",
        time: "17:03",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Sí. Envié tu solicitud de acceso al portal de socios. Te avisaré aquí cuando esté aprobada.",
        time: "17:03",
        template: false,
        buttons: [],
      },
      {
        me: false,
        html: "Tu acceso fue aprobado. Entra con tu RUT en el portal de socios.",
        time: "18:47",
        template: false,
        buttons: ["Abrir portal"],
      },
    ],
  },
];

export const REGIONS: string[] = [
  "APR en Arica y Parinacota",
  "APR en Tarapacá",
  "APR en Antofagasta",
  "APR en Atacama",
  "APR en Coquimbo",
  "APR en Valparaíso",
  "APR en Metropolitana",
  "APR en O’Higgins",
  "APR en Maule",
  "APR en Ñuble",
  "APR en Biobío",
  "APR en La Araucanía",
  "APR en Los Ríos",
  "APR en Los Lagos",
  "APR en Aysén",
  "APR en Magallanes",
];

export const WHATSAPP_URL = "https://wa.me/56942506724";
export const LOGIN_URL = "https://facilapr.cl/login";

export const JSON_LD = [
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Facilapr",
    alternateName: "Facil APR",
    url: "https://facilapr.cl/",
    inLanguage: "es-CL",
  },
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "Facilapr",
    url: "https://facilapr.cl",
    legalName: "DESARROLLO DE SOFTWARES A MEDIDAS SpA",
    taxID: "78.324.975-8",
    email: "contacto@facilapr.cl",
    telephone: "+56942506724",
    address: {
      "@type": "PostalAddress",
      streetAddress: "Vicuña Mackenna 678, oficina 307",
      addressLocality: "Temuco",
      addressRegion: "La Araucanía",
      addressCountry: "CL",
    },
    sameAs: [
      "https://www.instagram.com/facilapr2026",
      "https://maps.app.goo.gl/oeCNCzDJgr9i1T2b9",
    ],
    areaServed: "CL",
    foundingLocation: "Temuco, Chile",
  },
  {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Facilapr",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: "https://facilapr.cl",
    description:
      "Sistema y software para comités de agua potable rural (APR/SSR) en Chile: lecturas, boletas, pagos y cortes, y la cuenta en línea de cada socio.",
    areaServed: { "@type": "Country", name: "Chile" },
    offers: [
      {
        "@type": "Offer",
        name: "Pequeño",
        price: "28900",
        priceCurrency: "CLP",
        description: "Hasta 200 socios. 0,7 UF al mes + IVA",
      },
      {
        "@type": "Offer",
        name: "Estándar",
        price: "61900",
        priceCurrency: "CLP",
        description: "Hasta 800 socios. 1,5 UF al mes + IVA",
      },
      {
        "@type": "Offer",
        name: "Grande",
        price: "247500",
        priceCurrency: "CLP",
        description: "Más de 800 socios. Desde 6 UF al mes + IVA",
      },
    ],
    featureList: [
      "Rutas del operador con labores en cada arranque: lectura, corte, reposición, revisión y cambio de medidor",
      "Foto del medidor que solo se activa a menos de 100 metros del arranque",
      "Motivo obligatorio cuando una labor no se pudo hacer",
      "Boletas con cargo fijo y consumo",
      "Boleta electrónica del SII, afecta y exenta (en certificación)",
      "Pagos por transferencia, efectivo y Caja Vecina",
      "Comprobantes por WhatsApp registrados con un clic",
      "Agente de IA para socios en WhatsApp",
      "Caja, compras y rendiciones",
      "Cortes por morosidad",
      "Tarifas residenciales y comerciales",
      "Subsidios",
      "Inventario y activos fijos",
      "Órdenes de trabajo",
      "Remuneraciones y asistencia",
    ],
    audience: {
      "@type": "Audience",
      audienceType: "Comités y cooperativas de agua potable rural (APR/SSR)",
    },
  },
  {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: [
      {
        "@type": "Question",
        name: "¿Cómo funcionan las rutas y labores del operador?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Cada operador tiene su ruta del día: una lista de labores ordenadas por recorrido, con las urgentes primero y un mapa con cada arranque. Las labores pueden ser lectura, corte, reposición, revisión o cambio de medidor, y registra lo que hizo aunque no haya señal. La foto del medidor solo se activa a menos de 100 metros del arranque. Si una labor no se pudo hacer, elige el motivo (pagó en el momento, sin acceso, el socio se opuso u otro) y le llega al comité para que decida. En su historial ve lo que ya envió y lo que sigue guardado en el teléfono.",
        },
      },
      {
        "@type": "Question",
        name: "¿Facilapr emite boleta electrónica del SII?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Sí. El motor ya emite boletas afectas (39) y exentas (41) con timbre y firma, y pide los folios automáticamente; hoy funciona en el ambiente de pruebas del SII y estamos certificando el primer comité. Para activarla en tu comité se necesita inicio de actividades, el certificado digital del representante legal y su firma en la declaración de cumplimiento del SII. Te acompañamos en el trámite. Disponible en los planes Estándar y Grande.",
        },
      },
      {
        "@type": "Question",
        name: "¿Qué es un software para APR y qué hace Facilapr?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Es un sistema para administrar un comité de Agua Potable Rural (APR o SSR) sin planillas sueltas: se cargan los socios y las lecturas de los medidores, el sistema calcula y emite las boletas, registra los pagos con su comprobante, lleva la morosidad y los cortes, y cada socio tiene su cuenta en línea para ver lo que debe.",
        },
      },
      {
        "@type": "Question",
        name: "¿Dónde quedan guardados los datos de nuestros socios?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "En la nube. Cada comité entra por su propia dirección y solo su directiva ve sus datos.",
        },
      },
      {
        "@type": "Question",
        name: "¿Cómo pasamos a Facilapr lo que ya tenemos en Excel?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "En el plan Estándar te cargamos el padrón sin costo. En el Pequeño lo subes tú con nuestra plantilla de Excel. En el Grande, la migración de datos e historial se cotiza aparte.",
        },
      },
      {
        "@type": "Question",
        name: "¿Sirve también para la caja, las compras y el personal del comité?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Sí. Tiene caja, compras, giros y rendiciones, y en el plan Grande también sueldos, vacaciones y asistencia del personal.",
        },
      },
      {
        "@type": "Question",
        name: "¿Qué es un APR o SSR?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Es el comité o cooperativa que administra el agua potable de una localidad rural. Desde la Ley 20.998 se llaman servicios sanitarios rurales (SSR), aunque en el día a día se les sigue diciendo APR.",
        },
      },
      {
        "@type": "Question",
        name: "¿Cada comité tiene su propia página?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Sí. Cada comité tiene su propio subdominio, y los socios pueden buscar su comité desde la página de Facilapr para entrar a su cuenta.",
        },
      },
      {
        "@type": "Question",
        name: "¿Cómo se registra un comité en Facilapr?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Pides el registro con un email válido. Cuando lo aprobamos, te llegan a ese correo las credenciales para entrar al panel de tu comité.",
        },
      },
      {
        "@type": "Question",
        name: "¿Se pueden registrar lecturas de medidor y ver la morosidad?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Sí. El operador registra las lecturas desde su celular en terreno, el comité las aprueba y la morosidad se actualiza sola con cada boleta y cada pago.",
        },
      },
      {
        "@type": "Question",
        name: "¿Cómo se manejan los cortes por morosidad?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "En Cortes ves a los socios morosos con su deuda y sus días de atraso. Puedes avisarles antes y generar la orden de corte para el operador.",
        },
      },
      {
        "@type": "Question",
        name: "¿Cómo registran los pagos los socios?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "El socio transfiere a la cuenta del comité (CuentaRUT, cuenta vista o cuenta corriente) y manda su comprobante por WhatsApp o desde su portal. También puede pagar en efectivo o en Caja Vecina. La directiva registra el pago con un clic.",
        },
      },
      {
        "@type": "Question",
        name: "¿Se puede cobrar una tarifa distinta a los comercios?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Sí. Puedes crear tarifas residenciales y comerciales, y asignar a cada arranque la que corresponde.",
        },
      },
      {
        "@type": "Question",
        name: "¿Qué pasa si un medidor no tiene lectura ese mes?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "La boleta de ese mes se emite solo con el cargo fijo.",
        },
      },
      {
        "@type": "Question",
        name: "¿Cómo funciona la aplicación del operador?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "El operador tiene su propio modo terreno con las tareas del día y la ruta en el mapa: sabe qué arranques le tocan y dónde están. Al llegar a cada arranque marca su ubicación, que queda guardada, y registra ahí la lectura, el estado del medidor, la foto y los cortes. Funciona en celular, tablet y computador.",
        },
      },
      {
        "@type": "Question",
        name: "¿Puedo ver quiénes deben más y quiénes están al día?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Sí. El panel muestra los 5 socios que más deben y los 5 que más pagan o están más al día.",
        },
      },
      {
        "@type": "Question",
        name: "¿Los socios pueden escribirle al comité?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Sí, en los planes Estándar y Grande: desde su portal o por WhatsApp, y el comité responde desde Conversaciones o con su asistente con IA.",
        },
      },
      {
        "@type": "Question",
        name: "¿Cómo funciona el agente de IA en WhatsApp?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Responde a los socios con los datos reales de su cuenta: cuánto deben, qué boletas tienen pendientes y cómo pagar. El comité le da sus propias instrucciones, y cuando hace falta una persona, la conversación pasa a la directiva.",
        },
      },
      {
        "@type": "Question",
        name: "¿Tengo que conectar el WhatsApp del comité?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "No es obligatorio. Sin conectarlo, Facilapr envía los avisos a nombre de tu comité y cada uno se descuenta de la cuota mensual de plantillas de tu plan. Si conectas el número del comité, conversas directo con tus socios o dejas que responda tu agente de IA, y el comité paga a Meta sus mensajes.",
        },
      },
      {
        "@type": "Question",
        name: "¿El socio puede mandar su comprobante por WhatsApp?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Sí, en los planes Estándar y Grande. El comprobante llega a Conversaciones y la directiva registra el pago con un clic.",
        },
      },
      {
        "@type": "Question",
        name: "¿Qué puede pedir un socio por WhatsApp o desde su portal?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Puede consultar su deuda, pedir acceso a su cuenta, solicitar la reparación de su medidor o la baja del servicio. Esas solicitudes se convierten en órdenes de trabajo.",
        },
      },
      {
        "@type": "Question",
        name: "¿El socio necesita instalar algo?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "No. El socio entra a su cuenta desde el navegador de su celular o computador.",
        },
      },
      {
        "@type": "Question",
        name: "¿Puedo enviar comunicados a los socios?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Sí, por WhatsApp. Puedes enviar un comunicado a un socio en particular o a todos, por ejemplo para avisar un corte programado o citar a asamblea. Los mensajes salen del cupo de mensajes de tu plan.",
        },
      },
      {
        "@type": "Question",
        name: "¿Los socios pueden postular a beneficios?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Sí. El comité crea beneficios dentro del sistema, el socio postula desde su cuenta y la directiva aprueba o rechaza cada solicitud.",
        },
      },
      {
        "@type": "Question",
        name: "¿Sirve para un APR pequeño?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "Sí. El plan Pequeño es para comités de hasta 200 socios y cuesta 0,7 UF al mes más IVA.",
        },
      },
      {
        "@type": "Question",
        name: "¿El precio incluye IVA?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "No. Los precios se muestran en UF más IVA.",
        },
      },
      {
        "@type": "Question",
        name: "¿Hay contrato de permanencia mínima?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "No. Pagando por mes no hay permanencia. Si pagas el año, tienes 1 mes gratis.",
        },
      },
      {
        "@type": "Question",
        name: "¿Tiene costo de instalación?",
        acceptedAnswer: {
          "@type": "Answer",
          text: "No. Pagas solo la mensualidad de tu plan.",
        },
      },
    ],
  },
];
