// Vigila la conexión: llama onChange(online) solo cuando el estado cambia.
// Para pasar a "sin internet" exige varios fallos seguidos; para volver a "con internet" basta un éxito.
function createMonitor({ probe, intervalMs, failsToDrop = 2, onChange, setTimer = setInterval, clearTimer = clearInterval }) {
  let online = true;
  let fails = 0;
  let timer = null;
  let busy = false;

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const ok = await probe();
      if (ok) {
        fails = 0;
        if (!online) {
          online = true;
          onChange(true);
        }
      } else {
        fails += 1;
        if (online && fails >= failsToDrop) {
          online = false;
          onChange(false);
        }
      }
    } finally {
      busy = false;
    }
  }

  return {
    tick,
    start() {
      if (timer) return;
      tick();
      timer = setTimer(tick, intervalMs);
    },
    stop() {
      if (timer) clearTimer(timer);
      timer = null;
    },
    isOnline: () => online,
  };
}
module.exports = { createMonitor };
