export type PlanFeature = { text: string; included: boolean; certifying?: boolean };
export type Plan = {
  max: number;
  name: string;
  fits: string;
  uf: string;
  clp: string;
  features: PlanFeature[];
  cta: string;
};

const yes = (text: string, certifying = false): PlanFeature => ({ text, included: true, certifying });
const no = (text: string): PlanFeature => ({ text, included: false });

const BASE = ["Boletas y recibos en PDF", "Portal para cada socio", "1 operador en terreno", "Soporte por correo"];

export const PLANS: Plan[] = [
  {
    max: 200,
    name: "Pequeño",
    fits: "Hasta 200 socios",
    uf: "0,7 UF",
    clp: "Unos $28.900 + IVA",
    features: [
      ...BASE.map((t) => yes(t)),
      no("Boleta electrónica SII"),
      no("Asistente con IA y WhatsApp"),
      no("Caja, compras y reportes"),
    ],
    cta: "Pedir una demo",
  },
  {
    max: 800,
    name: "Estándar",
    fits: "Hasta 800 socios",
    uf: "1,5 UF",
    clp: "Unos $61.900 + IVA",
    features: [
      yes("Todo lo del Pequeño"),
      yes("Asistente con IA: unas 1.500 respuestas al mes"),
      yes("Chat con tus socios y WhatsApp"),
      yes("Comprobantes por WhatsApp, con un clic"),
      yes("Caja, compras, reportes e informes"),
      yes("Inventario, labores y activos fijos"),
      yes("3 operadores en terreno"),
      yes("Te cargamos tu padrón"),
      yes("Boleta electrónica SII, afecta y exenta", true),
    ],
    cta: "Pedir una demo",
  },
  {
    max: Infinity,
    name: "Grande",
    fits: "Más de 800 socios",
    uf: "Desde 6 UF",
    clp: "Unos $247.500 + IVA",
    features: [
      yes("Todo lo del Estándar, salvo la carga del padrón"),
      yes("Socios y operadores sin tope"),
      yes("RR.HH.: sueldos, vacaciones y asistencia"),
      yes("Incidentes y arranques"),
      yes("Asistente: unas 5.000 respuestas al mes"),
      yes("Administradores con roles"),
      yes("Soporte prioritario"),
      yes("Migración de datos e historial: se cotiza aparte"),
    ],
    cta: "Conversemos",
  },
];

export const planFor = (socios: number) => PLANS.find((p) => socios <= p.max) ?? PLANS[PLANS.length - 1];
