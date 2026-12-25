import { OtraPantalla, Titulo } from "@/components/socio/acceso/piezas";

/** Lo que ve el socio cuando el enlace no sirve: dice por qué y qué hacer. */
export function EnlaceNoValido({ base, texto }: { base: string; texto: string }) {
  return (
    <>
      <Titulo titulo="Este enlace ya no sirve" texto={texto} />
      <OtraPantalla texto="¿Ya tienes clave?" href={`${base}/entrar`} enlace="Entra aquí" />
    </>
  );
}
