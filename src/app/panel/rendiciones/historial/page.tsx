import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { ArrowLeft, Download, FileText } from "lucide-react";
import { db } from "@/lib/db";
import { rendicionesGeneradas } from "@/lib/db/schema";
import { requireFinanzas } from "@/lib/apr-session";
import { puede, type Plan } from "@/lib/planes";
import { periodoBienFormado, rangoDe, type PeriodoRendicion } from "@/lib/rendicion-periodo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = {
  title: "Historial de rendiciones",
};

const ROL: Record<string, string> = { ADMIN: "Administrador", TESORERO: "Tesorero", REVISOR: "Revisor de cuentas", SECRETARIO: "Secretario" };

const fechaHora = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" });

const GRIS = "text-[#5B5970]";

/** Las rendiciones que se han bajado (PDF y Excel), la más reciente primero. */
export default async function HistorialRendicionesPage() {
  const { apr } = await requireFinanzas({ lectura: true });
  if (!puede(apr.plan as Plan, "finanzas")) redirect("/panel");

  const filas = await db
    .select()
    .from(rendicionesGeneradas)
    .where(eq(rendicionesGeneradas.aprId, apr.id))
    .orderBy(desc(rendicionesGeneradas.createdAt))
    .limit(200);

  return (
    <div className="mx-auto w-full max-w-[1376px]">
      <Link href="/panel/rendiciones" className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#2A07A8] hover:underline">
        <ArrowLeft className="size-3.5" aria-hidden />
        Rendiciones
      </Link>
      <h1 className="mt-2 text-[24px] leading-tight font-semibold tracking-tight sm:text-[28px]">Historial de rendiciones</h1>
      <p className={`mt-0.5 text-[14px] sm:text-[15px] ${GRIS}`}>Cada PDF o Excel que se ha bajado</p>

      <Card className="mt-5 rounded-2xl border-0 shadow-[0_8px_24px_rgba(58,12,227,0.08)]">
        {filas.length === 0 ? (
          <p className={`px-5 py-10 text-center text-sm ${GRIS}`}>Aún no se baja ninguna rendición.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Período</TableHead>
                <TableHead>Formato</TableHead>
                <TableHead>Quién</TableHead>
                <TableHead className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filas.map((f) => {
                const periodo = { tipo: f.tipo, anio: f.anio, numero: f.numero };
                const valido = periodoBienFormado(periodo);
                const etiqueta = valido ? rangoDe(periodo as PeriodoRendicion).etiqueta : `${f.tipo} ${f.anio}`;
                const q = new URLSearchParams({ tipo: f.tipo, anio: String(f.anio), numero: String(f.numero) }).toString();
                return (
                  <TableRow key={f.id}>
                    <TableCell className="whitespace-nowrap">{fechaHora.format(f.createdAt)}</TableCell>
                    <TableCell className="font-medium">{etiqueta}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center gap-1.5">
                        {f.formato === "PDF" ? <FileText className="size-4 text-[#6B46F5]" aria-hidden /> : <Download className="size-4 text-[#6B46F5]" aria-hidden />}
                        {f.formato === "PDF" ? "PDF" : "Excel"}
                      </span>
                    </TableCell>
                    <TableCell>
                      {f.persona}
                      <span className={`block text-xs ${GRIS}`}>{ROL[f.rol] ?? f.rol}</span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        render={<Link href={f.formato === "PDF" ? `/panel/rendiciones/pdf?${q}` : `/panel/rendiciones?${q}`} {...(f.formato === "PDF" ? { target: "_blank" } : {})} />}
                        nativeButton={false}
                        variant="outline"
                        size="sm"
                        className="rounded-lg border-[#E4E1F0] bg-white font-semibold"
                      >
                        Abrir
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>
      <p className={`mt-3 text-xs ${GRIS}`}>Al abrir una rendición se arma con los datos de hoy.</p>
    </div>
  );
}
