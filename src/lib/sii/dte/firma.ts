import { createHash, createPrivateKey, createPublicKey, createSign, X509Certificate } from "node:crypto";
import { enLineas } from "@/lib/sii/dte/xml";

/**
 * Firma XML (XMLDSig, RSA-SHA1, como la exige el SII) con el certificado digital del representante. Trabaja sobre el
 * XML que escribe este mismo motor, que ya sale en forma canónica: canonizar es solo agregar al primer elemento los
 * espacios de nombres que hereda. La forma canónica se mide en UTF-8, aunque el archivo se envíe en ISO-8859-1.
 */

export type Firmante = {
  /** PEM. */
  llave: string;
  /** PEM. */
  certificado: string;
};

const NS_FIRMA = "http://www.w3.org/2000/09/xmldsig#";
const C14N = "http://www.w3.org/TR/2001/REC-xml-c14n-20010315";

/** El elemento tal como lo ve la canonización: con los espacios de nombres heredados en su etiqueta de apertura. */
function canonico(elemento: string, espacios: string) {
  if (!espacios) return elemento;
  const fin = elemento.search(/[\s>]/);
  return `${elemento.slice(0, fin)} ${espacios}${elemento.slice(fin)}`;
}

const resumir = (canonizado: string) => createHash("sha1").update(canonizado, "utf8").digest("base64");

/**
 * La `<Signature>` de un elemento con atributo `ID`.
 * @param heredados Las declaraciones `xmlns` vigentes sobre ese elemento, la por defecto primero; vacío si ninguna.
 */
export function firmar(elemento: string, id: string, firmante: Firmante, heredados: string[]) {
  return firma(`#${id}`, C14N, resumir(canonico(elemento, heredados.join(" "))), firmante, heredados);
}

/**
 * El documento completo con su firma adentro («enveloped»), como lo pide el SII para dar el token. La raíz no puede
 * declarar espacios de nombres: así, sin la firma, ya está en forma canónica.
 */
export function firmarDocumento(raiz: string, firmante: Firmante) {
  const cierre = raiz.lastIndexOf("</");
  const bloque = firma("", `${NS_FIRMA}enveloped-signature`, resumir(raiz), firmante, []);
  return `${raiz.slice(0, cierre)}${bloque}${raiz.slice(cierre)}`;
}

function firma(uri: string, transformacion: string, resumen: string, firmante: Firmante, heredados: string[]) {
  const info = `<SignedInfo><CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod><SignatureMethod Algorithm="${NS_FIRMA}rsa-sha1"></SignatureMethod><Reference URI="${uri}"><Transforms><Transform Algorithm="${transformacion}"></Transform></Transforms><DigestMethod Algorithm="${NS_FIRMA}sha1"></DigestMethod><DigestValue>${resumen}</DigestValue></Reference></SignedInfo>`;
  // Dentro de <Signature> el espacio por defecto pasa a ser el de la firma; los demás heredados se mantienen.
  const dentro = [`xmlns="${NS_FIRMA}"`, ...heredados.filter((h) => !h.startsWith("xmlns="))].join(" ");
  const valor = createSign("RSA-SHA1").update(canonico(info, dentro), "utf8").sign(createPrivateKey(firmante.llave), "base64");

  const publica = createPublicKey(firmante.certificado).export({ format: "jwk" });
  const normal = (base64url: string) => Buffer.from(base64url, "base64url").toString("base64");
  const certificado = new X509Certificate(firmante.certificado).raw.toString("base64");

  return `<Signature xmlns="${NS_FIRMA}">${info}<SignatureValue>\n${enLineas(valor)}\n</SignatureValue><KeyInfo><KeyValue><RSAKeyValue><Modulus>\n${enLineas(
    normal(publica.n!)
  )}\n</Modulus><Exponent>${normal(publica.e!)}</Exponent></RSAKeyValue></KeyValue><X509Data><X509Certificate>\n${enLineas(
    certificado
  )}\n</X509Certificate></X509Data></KeyInfo></Signature>`;
}
