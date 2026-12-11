// Sondeo real de internet: pide /api/ping al servidor de la app. Responde true solo si el servidor contesta.
async function probe(url, timeoutMs, fetchImpl = fetch) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { method: "GET", cache: "no-store", signal: ctl.signal });
    return res.status >= 200 && res.status < 500;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}
module.exports = { probe };
