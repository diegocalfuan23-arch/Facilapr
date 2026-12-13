import { z } from "zod";

export const DEMO_ROLES = [
  "Presidente",
  "Tesorero",
  "Secretario",
  "Administrativo",
  "Otro",
] as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Celular o fijo chileno: +56 9 1234 5678, 912345678, 45 2 123456…
const PHONE = /^(\+?56)?\s*\d[\d\s-]{7,11}$/;

export const demoSchema = z.object({
  nombre: z.string().trim().min(2, "Escribe tu nombre.").max(80),
  cargo: z.enum(DEMO_ROLES, { message: "Elige un cargo." }),
  comite: z.string().trim().min(3, "Escribe el nombre del comité.").max(120),
  correo: z.string().trim().max(160).regex(EMAIL, "Escribe un correo válido."),
  telefono: z.string().trim().max(30).regex(PHONE, "Escribe un teléfono válido."),
  socios: z
    .string()
    .trim()
    .regex(/^\d{1,5}\+?$/, "Escribe solo números, por ejemplo 150.")
    .optional()
    .or(z.literal("")),
  mensaje: z.string().trim().max(1000, "Máximo 1.000 caracteres.").optional(),
});

export type DemoInput = z.infer<typeof demoSchema>;
export type DemoField = keyof DemoInput;

export type DemoState =
  | { status: "idle" }
  | { status: "ok" }
  | {
      status: "error";
      message: string;
      fields?: Partial<Record<DemoField, string>>;
      values?: Record<string, string>;
    };
