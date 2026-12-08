import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * La portada es el diseño tal cual (src/portada/index.html): trae sus propios estilos y guion, así que se sirve
 * como HTML, sin los estilos del panel que lo deformarían. Se arma una vez, al publicar.
 */
export const dynamic = "force-static";

export function GET() {
  return new Response(readFileSync(join(process.cwd(), "src/portada/index.html"), "utf8"), {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}
