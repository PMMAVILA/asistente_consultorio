import { unzipSync, zipSync } from "fflate";
import { type Cdr, type Credentials, SunatError } from "./types";

export const ENDPOINTS = {
  beta: "https://e-beta.sunat.gob.pe/ol-ti-itcpfegem-beta/billService",
  prod: "https://e-factura.sunat.gob.pe/ol-ti-itcpfegem/billService",
} as const;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const tag = (xml: string, name: string) => new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`).exec(xml)?.[1];

/** Empaqueta el XML firmado en un ZIP con el nombre que exige SUNAT. */
export const zipXml = (baseName: string, xml: string) =>
  Buffer.from(zipSync({ [`${baseName}.xml`]: new TextEncoder().encode(xml) })).toString("base64");

export function envelope(ruc: string, c: Credentials, baseName: string, zipB64: string) {
  return `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:ser="http://service.sunat.gob.pe" xmlns:wsse="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd"><soapenv:Header><wsse:Security><wsse:UsernameToken><wsse:Username>${esc(ruc + c.solUser)}</wsse:Username><wsse:Password>${esc(c.solPass)}</wsse:Password></wsse:UsernameToken></wsse:Security></soapenv:Header><soapenv:Body><ser:sendBill><fileName>${baseName}.zip</fileName><contentFile>${zipB64}</contentFile></ser:sendBill></soapenv:Body></soapenv:Envelope>`;
}

/** Interpreta la respuesta: CDR (ZIP con R-*.xml) o Fault de SOAP. */
export function parseResponse(body: string): Cdr {
  const fault = tag(body, "faultstring");
  if (fault !== undefined) {
    const code = tag(body, "faultcode") ?? "";
    throw new SunatError(code.replace(/^.*\./, "") || "FAULT", fault);
  }
  const app = tag(body, "applicationResponse");
  if (!app) throw new SunatError("NO_CDR", "SUNAT no devolvió constancia (CDR)");
  const files = unzipSync(new Uint8Array(Buffer.from(app.trim(), "base64")));
  const name = Object.keys(files).find((n) => /\.xml$/i.test(n));
  if (!name) throw new SunatError("NO_CDR", "El CDR no trae XML");
  const xml = new TextDecoder().decode(files[name]);
  const code = tag(xml, "ResponseCode")?.trim() ?? "";
  const description = tag(xml, "Description")?.trim() ?? "";
  return { code, description, accepted: code === "0", xml };
}

export async function sendBill(ruc: string, c: Credentials, baseName: string, zipB64: string, fetchFn: typeof fetch = fetch): Promise<Cdr> {
  const res = await fetchFn(ENDPOINTS[c.env], {
    method: "POST",
    headers: { "Content-Type": "text/xml;charset=UTF-8", SOAPAction: "urn:sendBill" },
    body: envelope(ruc, c, baseName, zipB64),
    signal: AbortSignal.timeout(30_000),
  });
  return parseResponse(await res.text());
}
