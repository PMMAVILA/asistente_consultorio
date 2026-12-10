// Agente de Windows de DentAssist — etapa 1: bandeja, arranque con Windows, sondeo y avisos.
const { app, Tray, Menu, Notification, nativeImage, shell } = require("electron");
const { APP_URL, PING_URL, INTERVAL_MS, TIMEOUT_MS, FAILS_TO_DROP } = require("./config");
const { probe } = require("./probe");
const { createMonitor } = require("./monitor");
const { onlinePng, offlinePng } = require("./icons");

if (!app.requestSingleInstanceLock()) app.quit();

let tray = null;
let monitor = null;
let since = new Date();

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
      { label: online ? "Abrir DentAssist" : "Abrir DentAssist (sin conexión)", click: () => shell.openExternal(APP_URL + "/intranet") },
      { type: "separator" },
      { label: "Salir", click: () => app.quit() },
    ]),
  );
}

function notify(title, body) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body });
  n.on("click", () => shell.openExternal(APP_URL + "/intranet"));
  n.show();
}

app.whenReady().then(() => {
  // Arranca con Windows, sin ventana.
  app.setLoginItemSettings({ openAtLogin: true });
  tray = new Tray(icon(onlinePng()));
  monitor = createMonitor({
    probe: () => probe(PING_URL, TIMEOUT_MS),
    intervalMs: INTERVAL_MS,
    failsToDrop: FAILS_TO_DROP,
    onChange: (online) => {
      since = new Date();
      refreshTray();
      if (online) notify("DentAssist: volvió el internet", "Se enviará lo registrado sin conexión.");
      else notify("DentAssist: sin internet", "Trabaja en modo offline. Haz clic para abrir DentAssist.");
    },
  });
  refreshTray();
  monitor.start();
});

// Aplicación sin ventanas: no se cierra al no haber ventanas.
app.on("window-all-closed", (e) => e.preventDefault());
