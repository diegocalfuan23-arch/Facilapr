import { redirect } from "next/navigation";

/** El módulo ahora se llama Sectores: los enlaces viejos siguen funcionando. */
export default function ArranquesPage() {
  redirect("/panel/sectores");
}
