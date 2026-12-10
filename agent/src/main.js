// Agente de Windows de DentAssist — etapa 1: bandeja, arranque con Windows, sondeo y avisos.
const { app, Tray, Menu, Notification, nativeImage, shell } = require("electron");
const path = require("node:path");
const { APP_URL, PING_URL, INTERVAL_MS, TIMEOUT_MS, FAILS_TO_DROP, LOCAL_PORT, LOCAL_URL, WARM_PATHS } = require("./config");
const { createProxy } = require("./proxy");
const { autoUpdater } = require("electron-updater");
const { probe } = require("./probe");
const { createMonitor } = require("./monitor");
const { onlinePng, offlinePng } = require("./icons");

if (!app.requestSingleInstanceLock()) app.quit();

let tray = null;
let monitor = null;
let since = new Date();
let proxy = null;
let localOk = false;

// Siempre se abre por el servidor local: con internet es transparente y sin internet sigue funcionando.
const openUrl = () => (localOk ? LOCAL_URL : APP_URL) + "/intranet";

const hora = (d) => d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });
const icon = (png) => nativeImage.createFromBuffer(png);

function refreshTray() {
  const online = monitor.isOnline();
  tray.setImage(icon(online ? onlinePng() : offlinePng()));
  tray.setToolTip(online ? "DentAssist: con internet" : "DentAssist: SIN internet (modo offline)");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: online ? `Con internet desde las ${hora(since)}` : `Sin internet desde las ${hora(since)}`, enabled: false },
      { type: "separator" },
      { label: online ? "Abrir DentAssist" : "Abrir DentAssist (sin conexión)", click: () => shell.openExternal(openUrl()) },
      { type: "separator" },
      { label: "Salir", click: () => app.quit() },
    ]),
  );
}

function notify(title, body) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body });
  n.on("click", () => shell.openExternal(openUrl()));
  n.show();
}

// Autoactualización: busca una versión nueva al iniciar y cada 4 h (solo con internet y ya instalado). Se instala al cerrar el agente.
function setupUpdates() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("update-downloaded", (info) => notify("DentAssist Agente: actualización lista", `La versión ${info.version} se instalará al reiniciar el equipo o al cerrar el agente.`));
  autoUpdater.on("error", () => {}); // sin internet o sin publicación: se reintenta después
  const check = () => monitor.isOnline() && autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 30_000);
  setInterval(check, 4 * 60 * 60_000);
}

app.whenReady().then(async () => {
  // Arranca con Windows, sin ventana.
  app.setLoginItemSettings({ openAtLogin: true });
  tray = new Tray(icon(onlinePng()));
  proxy = createProxy({ upstream: APP_URL, cacheDir: path.join(app.getPath("userData"), "web-cache"), isOnline: () => monitor.isOnline() });
  try {
    await proxy.listen(LOCAL_PORT);
    localOk = true;
  } catch {
    notify("DentAssist: no se pudo iniciar el modo local", `El puerto ${LOCAL_PORT} está ocupado. Se abrirá la web normal.`);
  }
  const warm = () => monitor.isOnline() && proxy.warm(WARM_PATHS).catch(() => {});
  setInterval(warm, 30 * 60_000);
  monitor = createMonitor({
    probe: () => probe(PING_URL, TIMEOUT_MS),
    intervalMs: INTERVAL_MS,
    failsToDrop: FAILS_TO_DROP,
    onChange: (online) => {
      since = new Date();
      refreshTray();
      if (online) warm();
      if (online) notify("DentAssist: volvió el internet", "Se enviará lo registrado sin conexión.");
      else notify("DentAssist: sin internet", "Trabaja en modo offline. Haz clic para abrir DentAssist.");
    },
  });
  refreshTray();
  monitor.start();
  warm();
  setupUpdates();
});

// Aplicación sin ventanas: no se cierra al no haber ventanas.
app.on("window-all-closed", (e) => e.preventDefault());
