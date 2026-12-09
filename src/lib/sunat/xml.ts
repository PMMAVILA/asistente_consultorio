import { amountInWords, computeTotals, round2, type LineCalc } from "./amount";
import { type Comprobante, type CreditNote, type Issuer, type Totals, SunatError } from "./types";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const f = (n: number) => n.toFixed(2);
const cur = 'currencyID="PEN"';

const TAX: Record<string, { id: string; name: string; code: string }> = {
  "10": { id: "1000", name: "IGV", code: "VAT" },
  "20": { id: "9997", name: "EXO", code: "VAT" },
  "30": { id: "9998", name: "INA", code: "FRE" },
};

/** Nombre de archivo SUNAT: RUC-TT-SERIE-NUMERO */
export const baseName = (ruc: string, c: { type: string; serie: string; numero: number }) => `${ruc}-${c.type}-${c.serie}-${c.numero}`;

export function validate(issuer: Issuer, c: Comprobante) {
  const bad = (m: string) => { throw new SunatError("VALIDATION", m); };
  if (!/^\d{11}$/.test(issuer.ruc)) bad("RUC del emisor inválido");
  if (c.type === "01" && !/^F[A-Z0-9]{3}$/.test(c.serie)) bad("Serie de factura debe ser F###");
  if (c.type === "03" && !/^B[A-Z0-9]{3}$/.test(c.serie)) bad("Serie de boleta debe ser B###");
  if (!Number.isInteger(c.numero) || c.numero < 1 || c.numero > 99999999) bad("Correlativo inválido");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date) || !/^\d{2}:\d{2}:\d{2}$/.test(c.time)) bad("Fecha u hora inválida");
  if (!c.items.length) bad("El comprobante no tiene ítems");
  if (c.items.some((i) => !(i.qty > 0) || !(i.unitPrice >= 0) || !i.description.trim())) bad("Ítem inválido");
  if (c.type === "01" && (c.customer.docType !== "6" || !/^\d{11}$/.test(c.customer.docNo))) bad("La factura exige RUC del cliente");
  if (c.customer.docType === "1" && !/^\d{8}$/.test(c.customer.docNo)) bad("DNI inválido");
  if (c.customer.docType === "6" && !/^\d{11}$/.test(c.customer.docNo)) bad("RUC del cliente inválido");
}

function lineXml(l: LineCalc, i: number, rate: number, note = false) {
  const [LN, QN] = note ? ["CreditNoteLine", "CreditedQuantity"] : ["InvoiceLine", "InvoicedQuantity"];
  const t = TAX[l.af];
  const it = l.item;
  return `<cac:${LN}><cbc:ID>${i + 1}</cbc:ID><cbc:${QN} unitCode="${it.unit ?? "ZZ"}">${it.qty}</cbc:${QN}><cbc:LineExtensionAmount ${cur}>${f(l.net)}</cbc:LineExtensionAmount><cac:PricingReference><cac:AlternativeConditionPrice><cbc:PriceAmount ${cur}>${f(it.unitPrice)}</cbc:PriceAmount><cbc:PriceTypeCode>01</cbc:PriceTypeCode></cac:AlternativeConditionPrice></cac:PricingReference><cac:TaxTotal><cbc:TaxAmount ${cur}>${f(l.igv)}</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount ${cur}>${f(l.net)}</cbc:TaxableAmount><cbc:TaxAmount ${cur}>${f(l.igv)}</cbc:TaxAmount><cac:TaxCategory><cbc:Percent>${l.af === "10" ? rate : 0}</cbc:Percent><cbc:TaxExemptionReasonCode>${l.af === "10" ? "10" : l.af === "20" ? "20" : "30"}</cbc:TaxExemptionReasonCode><cac:TaxScheme><cbc:ID>${t.id}</cbc:ID><cbc:Name>${t.name}</cbc:Name><cbc:TaxTypeCode>${t.code}</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal><cac:Item><cbc:Description>${esc(it.description)}</cbc:Description>${it.code ? `<cac:SellersItemIdentification><cbc:ID>${esc(it.code)}</cbc:ID></cac:SellersItemIdentification>` : ""}</cac:Item><cac:Price><cbc:PriceAmount ${cur}>${f(l.unitNet)}</cbc:PriceAmount></cac:Price></cac:${LN}>`;
}

function taxSubtotal(af: "10" | "20" | "30", base: number, igv: number) {
  const t = TAX[af];
  return `<cac:TaxSubtotal><cbc:TaxableAmount ${cur}>${f(base)}</cbc:TaxableAmount><cbc:TaxAmount ${cur}>${f(igv)}</cbc:TaxAmount><cac:TaxCategory><cac:TaxScheme><cbc:ID>${t.id}</cbc:ID><cbc:Name>${t.name}</cbc:Name><cbc:TaxTypeCode>${t.code}</cbc:TaxTypeCode></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal>`;
}

/** XML UBL 2.1 sin firmar (con el hueco ext:ExtensionContent donde va la firma). */
export function buildInvoiceXml(issuer: Issuer, c: Comprobante): { xml: string; totals: Totals } {
  validate(issuer, c);
  const rate = c.igvRate ?? 18;
  const { lines, totals } = computeTotals(c.items, rate);
  const id = `${c.serie}-${c.numero}`;
  const subs = [
    totals.gravado > 0 ? taxSubtotal("10", totals.gravado, totals.igv) : "",
    totals.exonerado > 0 ? taxSubtotal("20", totals.exonerado, 0) : "",
    totals.inafecto > 0 ? taxSubtotal("30", totals.inafecto, 0) : "",
  ].join("");
  const sale = round2(totals.gravado + totals.exonerado + totals.inafecto);
  const cust = c.customer;
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?><Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"><ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions><cbc:UBLVersionID>2.1</cbc:UBLVersionID><cbc:CustomizationID>2.0</cbc:CustomizationID><cbc:ID>${id}</cbc:ID><cbc:IssueDate>${c.date}</cbc:IssueDate><cbc:IssueTime>${c.time}</cbc:IssueTime><cbc:InvoiceTypeCode listAgencyName="PE:SUNAT" listID="0101" listName="Tipo de Documento" listURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo01" name="Tipo de Operacion" listSchemeURI="urn:pe:gob:sunat:cpe:see:gem:catalogos:catalogo51">${c.type}</cbc:InvoiceTypeCode><cbc:Note languageLocaleID="1000">${amountInWords(totals.total)}</cbc:Note><cbc:DocumentCurrencyCode>PEN</cbc:DocumentCurrencyCode><cac:Signature><cbc:ID>${issuer.ruc}</cbc:ID><cac:SignatoryParty><cac:PartyIdentification><cbc:ID>${issuer.ruc}</cbc:ID></cac:PartyIdentification><cac:PartyName><cbc:Name>${esc(issuer.razonSocial)}</cbc:Name></cac:PartyName></cac:SignatoryParty><cac:DigitalSignatureAttachment><cac:ExternalReference><cbc:URI>#SignatureSP</cbc:URI></cac:ExternalReference></cac:DigitalSignatureAttachment></cac:Signature><cac:AccountingSupplierParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="6">${issuer.ruc}</cbc:ID></cac:PartyIdentification><cac:PartyName><cbc:Name>${esc(issuer.nombreComercial ?? issuer.razonSocial)}</cbc:Name></cac:PartyName><cac:PartyLegalEntity><cbc:RegistrationName>${esc(issuer.razonSocial)}</cbc:RegistrationName><cac:RegistrationAddress><cbc:AddressTypeCode>${issuer.codLocal ?? "0000"}</cbc:AddressTypeCode></cac:RegistrationAddress></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty><cac:AccountingCustomerParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="${cust.docType}">${esc(cust.docNo || "-")}</cbc:ID></cac:PartyIdentification><cac:PartyLegalEntity><cbc:RegistrationName>${esc(cust.name || "CLIENTES VARIOS")}</cbc:RegistrationName>${cust.address ? `<cac:RegistrationAddress><cac:AddressLine><cbc:Line>${esc(cust.address)}</cbc:Line></cac:AddressLine></cac:RegistrationAddress>` : ""}</cac:PartyLegalEntity></cac:Party></cac:AccountingCustomerParty>${c.type === "01" ? `<cac:PaymentTerms><cbc:ID>FormaPago</cbc:ID><cbc:PaymentMeansID>Contado</cbc:PaymentMeansID></cac:PaymentTerms>` : ""}<cac:TaxTotal><cbc:TaxAmount ${cur}>${f(totals.igv)}</cbc:TaxAmount>${subs}</cac:TaxTotal><cac:LegalMonetaryTotal><cbc:LineExtensionAmount ${cur}>${f(sale)}</cbc:LineExtensionAmount><cbc:TaxInclusiveAmount ${cur}>${f(totals.total)}</cbc:TaxInclusiveAmount><cbc:PayableAmount ${cur}>${f(totals.total)}</cbc:PayableAmount></cac:LegalMonetaryTotal>${lines.map((l, i) => lineXml(l, i, rate)).join("")}</Invoice>`;
  return { xml, totals };
}

/** XML UBL 2.1 de una nota de crédito (CreditNote) sin firmar. */
export function buildCreditNoteXml(issuer: Issuer, n: CreditNote): { xml: string; totals: Totals } {
  const bad = (m: string) => { throw new SunatError("VALIDATION", m); };
  const want = n.ref.type === "01" ? /^F[A-Z0-9]{3}$/ : /^B[A-Z0-9]{3}$/;
  if (!want.test(n.serie)) bad(n.ref.type === "01" ? "Serie de la nota debe ser F###" : "Serie de la nota debe ser B###");
  // Se reutilizan las validaciones del comprobante con una serie válida de su tipo.
  validate(issuer, { type: n.ref.type, serie: n.ref.serie, numero: n.numero, date: n.date, time: n.time, customer: n.customer, items: n.items });
  const rate = n.igvRate ?? 18;
  const { xml: inv, totals } = buildInvoiceXml(issuer, { type: n.ref.type, serie: n.ref.serie, numero: n.numero, date: n.date, time: n.time, customer: n.customer, items: n.items, igvRate: rate });
  const { lines } = computeTotals(n.items, rate);
  const id = `${n.serie}-${n.numero}`;
  const refId = `${n.ref.serie}-${n.ref.numero}`;
  const head = `<cbc:ID>${id}</cbc:ID><cbc:IssueDate>${n.date}</cbc:IssueDate><cbc:IssueTime>${n.time}</cbc:IssueTime><cbc:Note languageLocaleID="1000">${amountInWords(totals.total)}</cbc:Note><cbc:DocumentCurrencyCode>PEN</cbc:DocumentCurrencyCode><cac:DiscrepancyResponse><cbc:ReferenceID>${refId}</cbc:ReferenceID><cbc:ResponseCode>${n.reason ?? "01"}</cbc:ResponseCode><cbc:Description>${esc(n.description ?? "ANULACION DE LA OPERACION")}</cbc:Description></cac:DiscrepancyResponse><cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>${refId}</cbc:ID><cbc:DocumentTypeCode>${n.ref.type}</cbc:DocumentTypeCode></cac:InvoiceDocumentReference></cac:BillingReference>`;
  const grab = (re: RegExp) => re.exec(inv)?.[0] ?? "";
  const sig = grab(/<cac:Signature>[\s\S]*?<\/cac:Signature>/);
  const parties = grab(/<cac:AccountingSupplierParty>[\s\S]*?<\/cac:AccountingCustomerParty>/);
  const tax = grab(/<cac:TaxTotal><cbc:TaxAmount[^>]*>[^<]*<\/cbc:TaxAmount><cac:TaxSubtotal>[\s\S]*?<\/cac:TaxTotal>(?=<cac:LegalMonetaryTotal>)/);
  const legal = `<cac:LegalMonetaryTotal><cbc:PayableAmount ${cur}>${f(totals.total)}</cbc:PayableAmount></cac:LegalMonetaryTotal>`;
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?><CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"><ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions><cbc:UBLVersionID>2.1</cbc:UBLVersionID><cbc:CustomizationID>2.0</cbc:CustomizationID>${head}${sig}${parties}${tax}${legal}${lines.map((l, i) => lineXml(l, i, rate, true)).join("")}</CreditNote>`;
  return { xml, totals };
}
