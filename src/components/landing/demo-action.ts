"use server";

import { enviarConsulta } from "@/app/actions-contacto";
import { demoSchema, type DemoField, type DemoState } from "./datos/demo-schema";

/** El formulario de la portada: valida cada campo y guarda la consulta igual que el resto del sitio. */
export async function requestDemo(_prev: DemoState, form: FormData): Promise<DemoState> {
  const raw = {
    nombre: String(form.get("nombre") ?? ""),
    cargo: String(form.get("cargo") ?? ""),
    comite: String(form.get("comite") ?? ""),
    contacto: String(form.get("contacto") ?? ""),
    socios: String(form.get("socios") ?? ""),
    mensaje: String(form.get("mensaje") ?? ""),
  };

  const parsed = demoSchema.safeParse(raw);
  if (!parsed.success) {
    const fields: Partial<Record<DemoField, string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as DemoField;
      fields[key] ??= issue.message;
    }
    return { status: "error", message: "Revisa los datos marcados.", fields, values: raw };
  }

  const d = parsed.data;
  const datos = new FormData();
  datos.set("nombre", d.nombre);
  datos.set("apr", d.comite);
  datos.set(d.contacto.includes("@") ? "correo" : "telefono", d.contacto);
  const mensaje = [`Cargo: ${d.cargo}`, d.socios && `Socios: ${d.socios}`, d.mensaje].filter(Boolean).join("\n");
  datos.set("mensaje", mensaje.slice(0, 2000));
  // Campo trampa de la portada: si un bot lo llena, la consulta se descarta sin avisarle.
  datos.set("sitioWeb", String(form.get("website") ?? ""));
  // El origen lo escribe el cliente (document.referrer); el servidor usa la cabecera si falta.
  datos.set("origenCliente", String(form.get("origenCliente") ?? "").slice(0, 300));

  const resultado = await enviarConsulta(null, datos);
  if (!resultado.ok) return { status: "error", message: resultado.error, values: raw };
  return { status: "ok" };
}
