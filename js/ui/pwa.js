/**
 * Optional install and offline support on HTTPS / localhost; file:// stays unchanged.
 */
(function (root) {
  'use strict';

  if (!root.isSecureContext || !/^https?:$/.test(root.location.protocol) || !('serviceWorker' in root.navigator)) return;
  const { toast } = root.AISBP.Dom;
  const button = root.document.getElementById('install-app');
  let installPrompt;

  root.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    button.hidden = false;
  });
  root.addEventListener('appinstalled', () => {
    installPrompt = null;
    button.hidden = true;
    toast('AIS BluePrinter installed.');
  });
  button.addEventListener('click', async () => {
    if (!installPrompt) return;
    const prompt = installPrompt;
    installPrompt = null;
    button.hidden = true;
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch (e) {
      toast('App installation failed: ' + e.message, 'error');
    }
  });

  root.navigator.serviceWorker.register('service-worker.js', { updateViaCache: 'none' }).then((registration) => {
    const notify = () => toast('An app update is ready. Close all AIS BluePrinter tabs and reopen to use it.', 'info', 10000);
    let watched;
    const watch = () => {
      const worker = registration.installing;
      if (!worker || worker === watched) return;
      watched = worker;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && root.navigator.serviceWorker.controller) notify();
        if (worker.state === 'redundant') toast('Offline app setup/update failed. Check your connection and that all app files are deployed.', 'error', 8000);
      });
    };
    if (registration.waiting) notify();
    watch();
    registration.addEventListener('updatefound', watch);
  }).catch((e) => toast('Offline app setup failed: ' + e.message, 'error', 8000));
})(typeof globalThis !== 'undefined' ? globalThis : this);
