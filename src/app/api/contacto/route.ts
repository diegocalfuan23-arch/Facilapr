import { enviarConsulta } from "@/app/actions-contacto";

/** El formulario de la portada: «Email o teléfono», cargo y cantidad de socios. */
export async function POST(peticion: Request) {
  const entrada = new URLSearchParams(await peticion.text());
  const campo = (nombre: string) => String(entrada.get(nombre) ?? "").trim();

  const contacto = campo("e");
  const datos = new FormData();
  datos.set("nombre", campo("n"));
  datos.set("apr", campo("c"));
  datos.set(contacto.includes("@") ? "correo" : "telefono", contacto);
  const mensaje = [campo("r") && `Cargo: ${campo("r")}`, campo("s") && `Socios: ${campo("s")}`, campo("m")].filter(Boolean).join("\n");
  datos.set("mensaje", mensaje.slice(0, 2000));
  datos.set("origenCliente", campo("origenCliente").slice(0, 300));
  datos.set("sitioWeb", campo("sitioWeb"));

  return Response.json(await enviarConsulta(null, datos));
}
