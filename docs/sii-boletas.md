# Boletas electrónicas al SII: estado y pasos

Revisar este archivo **antes** de proponer o construir algo del SII. Actualizarlo al terminar cada paso.
Última actualización: 03-12-2026 (noche).

## Hecho y probado contra el SII de pruebas (certificación)

| Qué | Dónde / commit | Probado |
|---|---|---|
| Documento boleta 39 (afecta) y 41 (exenta), timbre con CAF, firma, sobre | `src/lib/sii/dte/` | Aceptadas por el SII (30-11) |
| Firma sin espacios de nombres en cada `<Documento>` | bf67089 | Arregló «Firma DTE Incorrecta» |
| Certificado .pfx del comité (cifrado, nunca al navegador) | `dte/certificado.ts` | Con .pfx real |
| PDF con PDF417 y hoja de cobro nueva | `dte/impreso.ts`, `lib/hoja-agua.ts`, 4dc2692 | PDF revisado |
| Conexión: semilla y token | `conexion.ts` | Token entregado por el SII |
| Envío y consulta de respuesta | `envio.ts` | 5 boletas del set aceptadas; 20 exentas de agua aceptadas |
| Emitir por mes y «Emitir al aprobar lecturas» | `emision.ts`, `automatico.ts` | En el demo |
| Subsidio como `DescuentoMonto` por línea | ff72f24 | Aceptadas sin reparos (01-12) |
| Bloqueo de boletas emitidas, «Anular», «Volver a emitir» rechazadas | `bloqueo.ts` | Con PGlite |
| No borrar comités con boletas enviadas (guardar 6 años) | grupo 2 | Con PGlite |
| Ambiente pruebas / producción con folios separados | 7d59962 | Con PGlite |
| Set de certificación: pegar set, enviar, reporte de consumo de folios | `set.ts`, `certificacion.ts`, `dte/consumo.ts` | Set aceptado |
| «Pide factura» en la ficha del socio (no se le emite boleta) | 43a51f0 | — |
| El socio recibe la boleta electrónica (o el recibo si no hay) | cb27e24, `entrega.ts` | — |
| **Pedido automático de folios** con el certificado del comité | 27e3a92, `pedido-folios.ts` | Folios reales de pruebas (01-12) |
| Aviso por correo cuando quedan pocos folios | e7145b4, 2a20c7e | — |
| Quitar tramos de folios usados (solo pruebas) | 62450ef | — |
| Boleta impresa dice PAGADA / VENCIDA | 53c99f6 | — |
| Reintento diario en Vercel (`/api/cron/sii`) y al abrir Boletas SII | ca657a4 | — |
| **Reloj de Vercel cada hora**, de 08:00 a 24:00 (`/api/cron/sii`); folios bajos aparte, una vez al día (`/api/cron/folios`) | 26-12, `vercel.json` | Sin ver correr aún |
| Reloj de GitHub Actions cada 15 min | 707e915 | Corre cada 2 a 9 horas: queda de respaldo |
| **Reloj en el servidor de chat** (Railway), cada 15 min de 08:00 a 24:00 | Facilapr-chat fda2f35, `src/reloj-sii.ts` | Sin uso: Railway pausado |
| Talonario del período: un PDF con la hoja de cada socio (boleta electrónica o recibo) | 1d90964, `/recibos/periodo/[periodo]/pdf` | — |
| Nota para los socios en la hoja (Configuración) | 0e1438f | — |

## Pendiente

1. **Reparo del reporte de consumo de folios — CERRADO por ahora (07-12).** Las boletas están limpias: el envío 34534582 volvió EPR con 45 aceptadas, 0 rechazadas, 0 reparos (visible en el recuadro «Respuesta del SII» de Boletas SII). El reporte figura aceptado; no hay evidencia de que bloquee. No seguir investigándolo salvo que el SII lo objete en la revisión de un comité real. Historial de lo que se intentó:
   Sigue «Aceptado con Reparos []» sin detalle. Se envió la Secuencia 3 (01-12) con todo lo emitido en los días del set (966b44f). **Falta: que Diego mire el estado de la Secuencia 3.** No reenviar sin el detalle del SII.
   **Dónde se consulta (06-12, comprobado):** en el sitio de **certificación** (`maullin.sii.cl`, NO `palena`, que es producción y da «error de comunicaciones»): Sistema de facturación de mercado → Ambiente de Certificación y Prueba → Envío de DTE y libros → «Consultar estado de un envío de un DTE», con el RUT de la SpA y el identificador. El reporte de la 1.ª secuencia (30-11) es `0264810520` y hoy sigue «Aceptado con Reparos []», sin detalle. Falta el identificador de la Secuencia 3 (01-12). Si el SII no da detalle: «Enviar Correo» de esa pantalla o la mesa de ayuda del SII.
2. **Reloj — resuelto con Vercel (26-12):** corre una vez por hora, en cualquier minuto de esa hora, así que entre dos vueltas pueden pasar casi dos horas. GitHub (`reloj-sii.yml`) sigue de respaldo, irregular. **Decidido (26-12): Diego pagará Railway**, donde el servidor de chat ya trae el reloj de cada 15 min. Falta: activarlo y cargar `SII_RELOJ_SECRET` en sus Variables. No volver a proponer cron-job.org.
3. **Certificar el primer comité real (piloto: APR Remolino, desde 2027).** **El SII autoriza al contribuyente, no al software** (ya no certifica programas; fuente: ruraldte-engine de Comunidad Rural, github.com/happier-milo/ruraldte-engine, Apache-2.0, que emite en producción desde 06-2026 y es la referencia real de los formatos del SII; si hay dudas de formato, leerlo ahí). Una nota anterior hablaba de «sistema autorizado» (Res. 74): estaba equivocada, no usarla. Cada RUT que emite recorre el proceso:
   1. El comité necesita inicio de actividades en 1.ª categoría y certificado digital del representante legal.
   2. El representante postula en el sitio de certificación de boleta electrónica y da permiso de **Firmar y Enviar** al usuario que opera (Mantención de usuarios autorizados).
   3. En Facilapr: cargar certificado, pedir folios de pruebas (automático), pegar el set, «Enviar al SII de pruebas».
   4. Subir el reporte de consumo de folios.
   5. Solicitud de revisión con el track ID.
   6. **La declaración de cumplimiento la firma el comité, no Facilapr ni Diego.**
   7. «Pasar a producción» con la resolución, pedir folios de producción.
4. **Hoja de cobro:** talonario y nota para socios hechos. **Cargos adicionales construidos (06-12, rama `cargos-adicionales`, espera «sql ejecutado»):** a mano desde Boletas → «Cargos y descuentos»; tabla `BoletaCargo` y `Boleta.montoCargos` (el total ya los incluye). En el SII, cada cargo es una línea más y los descuentos se rebajan por línea (`descuento` en `DatosBoleta`, como el subsidio). **Sin probar contra el SII de pruebas.** Falta decidir con un contador si multas y cuotas van afectas a IVA como el agua (hoy sí en la afecta).
5. **Facturas (33):** bloqueadas por el SII hasta la verificación de actividades de la SpA (N.º 5083654). **15-12-2026: llegó correo del SII (maullin03, «Postulación DTE»): la SpA quedó inscrita y el proceso de certificación de factura electrónica de mercado «iniciado» (4 etapas, ver sitio del SII → Ambiente de certificación y prueba). Mesa de ayuda +56 2 2395 1115, DTE_certificacion@sii.cl. **Construido 15-12 (sin probar contra el SII; sin pantalla ni base de datos):** `dte/factura.ts` (33, 34, notas 56 y 61, descuento por línea y global, referencias SET), `dte/sobre-dte.ts` (EnvioDTE) y `conexion-dte.ts` (canal antiguo: semilla SOAP comprobada en vivo; token, `DTEUpload` y `QueryEstUp` por comprobar). Probado solo con folios y certificado falsos (XML bien formado, totales cuadran). Faltan: el set de factura del SII (pegarlo y leerlo, formato distinto al de boletas), cargar el .pfx de la SpA como emisor, folios 33 de pruebas (`pedido-folios.ts` ya acepta el tipo), pantalla de envío, y las etapas siguientes (simulación, intercambio, muestras impresas).** El motor de Comunidad Rural (Apache-2.0) sirve de base cuando se desbloquee.

## Reglas

- **Quién tiene Boletas SII (06-12):** los planes Estándar y Grande (capacidad `sii` en `lib/planes.ts`); el Pequeño trabaja con recibos. `SII_COMITES` queda como activación manual extra para cualquier plan (pruebas). Un comité en prueba gratuita tiene las funciones del Grande, así que también la ve. No hay enlace en el menú lateral: se entra por `/panel/sii`.

- Pruebas solo en certificación, nunca en producción.
- El socio recibe la boleta electrónica solo ya aceptada; antes, el recibo. Antes de reintentar un envío se pregunta al SII por el folio (`FAU` = no la tiene; sin probar en vivo). Descartar devuelve los folios del final del tramo.
- Nada sale solo al SII (08-12): «Emitir al aprobar» deja las boletas sin enviar; se envían tras «Revisar y enviar». Solo se reintenta lo que alguien ya mandó a enviar.
- La nota de crédito (61) se hace en sii.cl; generarla desde Facilapr va junto con la factura (33), pendiente.
- Las boletas de pruebas nunca llegan al socio.
- «Deuda anterior» no se emite a propósito.
- Certificado, clave y CAF: cifrados, nunca al navegador, nunca en registros.

## Facturas y notas de crédito (15-12-2026, rama main, SIN PROBAR contra el SII)

- Emisión: `lib/sii/factura-emision.ts`. Los socios con «Pide factura» y datos de empresa (`SocioFactura`) reciben factura 33 (si el comité da boletas afectas) o 34 (exentas). Los montos se pasan a neto línea por línea y el total coincide con la boleta. Las notas de crédito (61) anulan una factura o boleta ACEPTADA; el original pasa a «Anulada» solo cuando el SII acepta la nota.
- Envío y respuesta: `lib/sii/envio-dte.ts` por el canal antiguo (`conexion-dte.ts`, formatos de ruraldte-engine). Un documento por sobre. Sin reintento automático.
- Mismo almacén (`SiiDocumento`): el `datos` de una factura es `FotoFactura` (`{factura, emisor, resolucion, anulaId?}`), el de una boleta `FotoDocumento`. Todo código de boletas filtra por tipo 39/41.
- Pantalla: Boletas SII → bloque «Facturas» (emitir, enviar, consultar) y botón «Emitir nota de crédito» al anular un documento aceptado.
- Necesita en la base: `ALTER TABLE "SiiConfig" ADD COLUMN IF NOT EXISTS "acteco" integer;` y el código de actividad en Datos del emisor. Folios de 33/34/61/56 se piden o cargan igual que los de boleta.
- PDF impreso de factura y nota hecho (16-12, `hojaDeFactura` en `dte/impreso.ts`, misma hoja de la boleta; generado con datos de prueba pero sin verlo dibujado). Falta: set de certificación de facturas, probar todo contra maullin con el set real, correo de la factura al socio.

### Set de certificación de facturas (16-12-2026)
- El set se baja en maullin.sii.cl → «Generación de nuevo set de pruebas» (cada vez que se baja reemplaza al vigente y reinicia la postulación: bajarlo UNA vez). Trae Set Básico (4 facturas, 3 NC, 1 ND), Libro de ventas y Libro de compras.
- Hecho: lector `lib/sii/set-factura.ts` (probado con el set real: 8 casos), emisión `lib/sii/certificacion-factura.ts` (cada caso lleva referencia «SET» + la del documento corregido; receptores de prueba distintos; NC que corrige giro y ND que anula la NC van en cero con una línea con el texto de la razón), envío de todos en UN sobre, tarjeta «Set de facturas» en Boletas SII (solo en pruebas). Los montos del set se comprobaron a mano.
- Línea de factura: MontoItem = bruto − DescuentoMonto, con el descuento redondeado sobre el bruto (así lo valida el SII; el motor de Comunidad Rural lo documenta).
- FALTA: Libro de ventas y Libro de compras (XML LibroCompraVenta firmado, también por el canal antiguo), muestras impresas (tributario y cedible), simulación, intercambio, declaración de cumplimiento; y probar el envío contra maullin: nada se ha enviado todavía. El veredicto del set llega por correo del SII.

