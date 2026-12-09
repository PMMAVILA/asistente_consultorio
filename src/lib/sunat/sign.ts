import { SignedXml } from "xml-crypto";

const pemBody = (pem: string) => pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");

/** Firma XMLDSig enveloped (RSA-SHA256, C14N) dentro de ext:ExtensionContent. Devuelve el XML firmado y el DigestValue. */
export function signXml(xml: string, keyPem: string, certPem: string): { xml: string; digest: string } {
  const sig = new SignedXml({
    privateKey: keyPem,
    publicCert: certPem,
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm: "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
    getKeyInfoContent: () => `<ds:X509Data><ds:X509Certificate>${pemBody(certPem)}</ds:X509Certificate></ds:X509Data>`,
  });
  sig.addReference({
    xpath: "/*",
    transforms: ["http://www.w3.org/2000/09/xmldsig#enveloped-signature"],
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
    isEmptyUri: true,
  });
  sig.computeSignature(xml, {
    prefix: "ds",
    attrs: { Id: "SignatureSP" },
    location: { reference: "//*[local-name(.)='ExtensionContent']", action: "append" },
  });
  const signed = sig.getSignedXml();
  const digest = /<ds:DigestValue>([^<]+)<\/ds:DigestValue>/.exec(signed)?.[1] ?? "";
  return { xml: signed, digest };
}
