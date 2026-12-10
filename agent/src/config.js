// Configuración del agente. APP_URL se puede cambiar con la variable de entorno DENTASSIST_URL.
const APP_URL = (process.env.DENTASSIST_URL || "https://www.dentalmavila.app").replace(/\/$/, "");
module.exports = {
  APP_URL,
  PING_URL: `${APP_URL}/api/ping`,
  INTERVAL_MS: 10_000, // cada cuánto se sondea
  TIMEOUT_MS: 5_000, // tiempo máximo de cada sondeo
  FAILS_TO_DROP: 2, // sondeos fallidos seguidos para declarar "sin internet" (evita falsas alarmas)
};
