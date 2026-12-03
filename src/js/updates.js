async function setupAppUpdates() {
  if (location.protocol === 'file:' || !window.isSecureContext || !('serviceWorker' in navigator)) return;
  const serviceWorker = navigator.serviceWorker;
  const banner = $('pwa-update-banner');
  const message = $('pwa-update-message');
  const button = $('pwa-update-button');
  const availableText = 'Eine neue Version von Exkurs Studio ist verfügbar.';
  let registration;
  let controller = serviceWorker.controller;
  let available = null;
  let applying = false;
  let approvedUnstoredUpdate = false;
  let timeout;
  let lastCheck = 0;

  function showUpdate(kind) {
    if (kind === 'reload' || (available !== 'reload' && (kind === 'worker' || !available))) available = kind;
    if (banner.hidden) message.textContent = availableText;
    banner.hidden = false;
  }
  function finishApplying(text) {
    applying = false;
    approvedUnstoredUpdate = false;
    clearTimeout(timeout);
    button.disabled = false;
    message.textContent = text;
  }
  async function readyToReload() {
    if (writingProjects.size || projectBusy || exporting) {
      finishApplying('Warte, bis der aktuelle Datei- oder Exportvorgang abgeschlossen ist.');
      return false;
    }
    let queue;
    let saved;
    do {
      queue = saveQueue;
      saved = await queue;
    } while (queue !== saveQueue);
    if (saved === false && !approvedUnstoredUpdate) {
      if (!confirm('Der Browser konnte die letzten Änderungen nicht speichern. Trotzdem aktualisieren?')) {
        finishApplying('Sichere dein Projekt als Projektdatei und versuche es erneut.');
        return false;
      }
      approvedUnstoredUpdate = true;
    }
    return true;
  }
  async function reload() {
    if (await readyToReload()) location.reload();
  }
  serviceWorker.addEventListener('controllerchange',() => {
    const hadController = Boolean(controller);
    controller = serviceWorker.controller;
    if (applying) {
      available = 'reload';
      clearTimeout(timeout);
      reload();
    } else if (hadController) {
      showUpdate('reload');
    } else {
      check(true);
    }
  });
  serviceWorker.addEventListener('message',event => {
    if (event.source !== serviceWorker.controller) return;
    if (event.data?.type === 'UPDATE_AVAILABLE') showUpdate('shell');
    if (event.data?.type === 'UPDATE_APPLIED') {
      available = 'reload';
      if (applying) {
        clearTimeout(timeout);
        reload();
      } else showUpdate('reload');
    }
    if (event.data?.type === 'UPDATE_UNAVAILABLE' && applying) {
      finishApplying('Aktualisierung gerade nicht möglich. Die App prüft erneut auf eine neue Version.');
      check(true);
    }
  });
  button.onclick = async () => {
    if (applying || !available) return;
    applying = true;
    button.disabled = true;
    if (!await readyToReload()) return;
    message.textContent = 'Exkurs Studio wird aktualisiert …';
    if (available === 'reload') {
      location.reload();
      return;
    }
    const waiting = registration?.waiting;
    const target = waiting ?? serviceWorker.controller;
    if (!target) {
      finishApplying('Aktualisierung gerade nicht möglich. Versuche es erneut.');
      return;
    }
    timeout = setTimeout(() => finishApplying('Die Aktualisierung dauert länger. Versuche es erneut.'),15000);
    target.postMessage({type:waiting ? 'ACTIVATE_UPDATE' : 'APPLY_UPDATE'});
  };

  async function check(force = false) {
    if (!registration || applying || document.hidden || (!force && Date.now()-lastCheck < 30000)) return;
    lastCheck = Date.now();
    try {await registration.update();}
    catch {
      // The active worker may already have downloaded a shell update.
    }
    if (registration.waiting && serviceWorker.controller) showUpdate('worker');
    else serviceWorker.controller?.postMessage({type:'CHECK_UPDATE'});
  }
  try {
    registration = await serviceWorker.register('./sw.js',{updateViaCache:'none'});
    function watchInstallingWorker() {
      const worker = registration.installing;
      const inspect = () => {
        if (worker?.state === 'installed' && serviceWorker.controller) showUpdate('worker');
      };
      worker?.addEventListener('statechange',inspect);
      inspect();
    }
    registration.addEventListener('updatefound',watchInstallingWorker);
    watchInstallingWorker();
    if (registration.waiting && serviceWorker.controller) showUpdate('worker');
    check(true);
    window.addEventListener('online',() => check(true));
    window.addEventListener('focus',() => check());
    document.addEventListener('visibilitychange',() => {if (!document.hidden) check();});
    setInterval(() => check(),180000);
  } catch {
    $('pwa-install-message').textContent = 'Der Offline-Modus ist gerade nicht verfügbar.';
  }
}
