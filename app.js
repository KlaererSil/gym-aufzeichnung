const $ = id => document.getElementById(id);

const show = (id, text, ok) => {
  $(id).textContent = text;
  $(id).classList.toggle('ok', ok);
};

const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
show('standalone', standalone ? 'Ja' : 'Nein', standalone);
$('hint').hidden = standalone;

async function startOffline() {
  if (!('serviceWorker' in navigator)) return show('offline', 'Nein', false);
  try {
    // updateViaCache: sw.js immer frisch prüfen, sonst kämen Updates verspätet an.
    const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const { active } = await navigator.serviceWorker.ready;
    const channel = new MessageChannel();
    channel.port1.onmessage = e => show('version', e.data, false);
    active.postMessage('version', [channel.port2]);
    show('offline', 'Ja', true);
    // iOS lässt die App oft im Hintergrund weiterlaufen, deshalb auch beim Zurückkehren prüfen.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) reg.update().catch(() => {});
    });
  } catch {
    // Ohne Netz schlägt nur die Update-Prüfung fehl; ein aktiver Worker funktioniert weiter.
    const active = !!navigator.serviceWorker.controller;
    show('offline', active ? 'Ja' : 'Nein', active);
  }
}
startOffline();
