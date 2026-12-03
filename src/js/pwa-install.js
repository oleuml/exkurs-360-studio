(() => {
  'use strict';
  const banner = document.getElementById('pwa-install-banner');
  const button = document.getElementById('pwa-install-button');
  const help = document.getElementById('pwa-install-help');
  const message = document.getElementById('pwa-install-message');
  const display = window.matchMedia('(display-mode: standalone)');
  const secure = location.protocol !== 'file:' && window.isSecureContext;
  let deferredPrompt = null;
  let installed = false;

  function updateBanner() {
    banner.hidden = Boolean(installed || display.matches || navigator.standalone);
    button.hidden = !deferredPrompt;
  }
  if (!secure) {
    message.textContent = 'Zur Installation brauchst du HTTPS oder localhost.';
    help.querySelector('p').textContent = 'Öffne den Editor über einen lokalen Webserver (localhost) oder eine HTTPS-Adresse. Gehe anschließend im Browsermenü auf „App installieren“.';
  }
  display.addEventListener?.('change',updateBanner);
  window.addEventListener('beforeinstallprompt',event => {
    event.preventDefault();
    deferredPrompt = event;
    updateBanner();
  });
  window.addEventListener('appinstalled',() => {
    installed = true;
    deferredPrompt = null;
    updateBanner();
  });
  button.addEventListener('click',async () => {
    if (!deferredPrompt) return;
    const prompt = deferredPrompt;
    deferredPrompt = null;
    button.disabled = true;
    try {
      const result = await prompt.prompt();
      const choice = result?.outcome ? result : await prompt.userChoice;
      if (choice?.outcome === 'accepted') installed = true;
      else if (!installed) help.open = true;
    } catch {
      if (!installed) help.open = true;
    } finally {
      button.disabled = false;
      updateBanner();
    }
  });
  updateBanner();

})();
