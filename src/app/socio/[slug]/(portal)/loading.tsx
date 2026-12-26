import { Skeleton } from "@/components/ui/skeleton";

/** Lo que se ve al instante al cambiar de pantalla, mientras llegan los datos. Sin esto, el toque queda «colgado». */
export default function CargandoPortal() {
  return (
    <div role="status" aria-label="Cargando">
      <Skeleton className="mb-6 h-8 w-40 rounded-lg bg-[#ecebf2]" />
      <Skeleton className="mb-4 h-28 rounded-[14px] bg-[#ecebf2]" />
      <Skeleton className="h-72 rounded-[14px] bg-[#ecebf2]" />
    </div>
  );
}
