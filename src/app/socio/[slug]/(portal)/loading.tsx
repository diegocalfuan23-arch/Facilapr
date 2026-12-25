import { Skeleton } from "@/components/ui/skeleton";

/** Lo que se ve al instante al cambiar de pantalla, mientras llegan los datos. Sin esto, el toque queda «colgado». */
export default function CargandoPortal() {
  return (
    <div role="status" aria-label="Cargando" className="grid gap-4">
      <Skeleton className="h-9 w-44" />
      <Skeleton className="h-40 rounded-2xl" />
      <Skeleton className="h-20 rounded-2xl" />
      <Skeleton className="h-20 rounded-2xl" />
      <Skeleton className="h-20 rounded-2xl" />
    </div>
  );
}
