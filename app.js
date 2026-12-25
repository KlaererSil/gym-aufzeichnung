import * as db from './db.js';

const $ = id => document.getElementById(id);

const state = {
  uebungen: [],     // alphabetisch sortiert
  uebungId: null,   // ausgewählte Übung
  bearbeiten: null, // Übung, deren Name gerade geändert wird
};

const aktuelle = () => state.uebungen.find(u => u.id === state.uebungId);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $('toast').classList.remove('on'), 1600);
}

// Zeigt Fehler an, statt sie zu verschlucken: Nichts gilt als gespeichert, was es nicht ist.
const sicher = work => async (...args) => {
  try {
    $('error').textContent = '';
    await work(...args);
  } catch (e) {
    console.error(e);
    const text = 'Das hat nicht geklappt, es wurde nichts gespeichert. Schließe die App und öffne sie neu.';
    $($('exercises').open ? 'exError' : 'error').textContent = text;
    if ($('confirm').open) $('confirm').close();
  }
};

/* ---------- Anzeige ---------- */

function render() {
  const u = aktuelle();
  $('pick').hidden = $('log').hidden = !u;
  $('title').hidden = $('empty').hidden = !!u;
  $('name').textContent = u?.name ?? '';
}

function renderUebungen() {
  $('exError').textContent = '';
  $('exList').replaceChildren(...state.uebungen.map(u => {
    if (u.id === state.bearbeiten) {
      const input = el('input', { id: 'editName', value: u.name, maxLength: 40, autocomplete: 'off', enterKeyHint: 'done', ariaLabel: 'Neuer Name' });
      const form = el('form', { className: 'inline' }, input, el('button', { textContent: 'Sichern' }),
        el('button', { type: 'button', className: 'danger', textContent: 'Löschen', onclick: sicher(() => loeschenFragen(u)) }));
      form.onsubmit = e => { e.preventDefault(); umbenennen(u, input.value); };
      return el('li', {}, form);
    }
    const item = el('button', { className: 'item', textContent: u.name, onclick: () => auswaehlen(u.id) });
    if (u.id === state.uebungId) item.setAttribute('aria-current', 'true');
    const edit = el('button', { className: 'act', textContent: 'Bearbeiten', ariaLabel: `${u.name} bearbeiten`, onclick: () => { state.bearbeiten = u.id; renderUebungen(); $('editName').focus(); } });
    return el('li', {}, item, edit);
  }));
}

function uebungenOeffnen() {
  state.bearbeiten = null;
  $('newName').value = '';
  renderUebungen();
  $('exercises').showModal();
}

/* ---------- Übungen ---------- */

async function uebungenLaden() {
  state.uebungen = (await db.uebungen()).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
  if (!aktuelle()) state.uebungId = state.uebungen[0]?.id ?? null;
}

function namePruefen(name, id) {
  if (!name) return 'Bitte einen Namen eingeben.';
  const gleich = state.uebungen.find(u => u.id !== id && u.name.toLowerCase() === name.toLowerCase());
  return gleich ? `„${gleich.name}“ gibt es schon.` : '';
}

const auswaehlen = sicher(async id => {
  await db.einstellungSpeichern('letzteUebung', id);
  state.uebungId = id;
  render();
  $('exercises').close();
});

const anlegen = sicher(async eingabe => {
  const name = eingabe.trim(), fehler = namePruefen(name);
  $('exError').textContent = fehler;
  if (fehler) return;
  const uebung = { id: crypto.randomUUID(), name };
  await db.uebungSpeichern(uebung);
  await uebungenLaden();
  await auswaehlen(uebung.id);
  toast('Übung angelegt');
  // Bittet iOS, die Daten dauerhaft zu behalten. Kein Versprechen, deshalb gibt es später die Sicherung.
  navigator.storage?.persist?.().catch(() => {});
});

const umbenennen = sicher(async (uebung, eingabe) => {
  const name = eingabe.trim(), fehler = namePruefen(name, uebung.id);
  $('exError').textContent = fehler;
  if (fehler) return;
  await db.uebungSpeichern({ ...uebung, name });
  state.bearbeiten = null;
  await uebungenLaden();
  renderUebungen();
  render();
});

async function loeschenFragen(uebung) {
  const n = await db.anzahlSaetze(uebung.id);
  $('cTitle').textContent = `„${uebung.name}“ löschen?`;
  $('cText').textContent = n === 0 ? 'Die Übung hat noch keine Einträge.'
    : n === 1 ? 'Auch ihr Eintrag wird endgültig gelöscht.'
    : `Auch alle ${n} Einträge werden endgültig gelöscht.`;
  $('cYes').onclick = sicher(async () => {
    await db.uebungLoeschen(uebung.id);
    $('confirm').close();
    state.bearbeiten = null;
    await uebungenLaden();
    renderUebungen();
    render();
    toast('Übung gelöscht');
  });
  $('confirm').showModal();
}

/* ---------- Bedienung ---------- */

$('pick').onclick = uebungenOeffnen;
$('first').onclick = () => { uebungenOeffnen(); $('newName').focus(); };
$('exNew').onsubmit = e => { e.preventDefault(); anlegen($('newName').value); };
for (const dialog of document.querySelectorAll('dialog'))
  dialog.addEventListener('click', e => {
    if (e.target === dialog || 'close' in e.target.dataset) dialog.close();
  });

// iOS verkleinert die Seite nicht, wenn die Tastatur erscheint. Dialoge sitzen deshalb über ihr.
const view = window.visualViewport;
const tastatur = () => document.documentElement.style.setProperty('--kb',
  Math.max(0, Math.round(innerHeight - view.height - view.offsetTop)) + 'px');
view?.addEventListener('resize', tastatur);
view?.addEventListener('scroll', tastatur);

/* ---------- Offline-Betrieb und Updates ---------- */

async function offline() {
  if (!('serviceWorker' in navigator)) return;
  // Liegt beim Start schon eine geladene neue Version bereit, sofort auf sie wechseln.
  // Allein darauf zu warten, dass iOS die alte Seite ganz beendet, ist unzuverlässig.
  const bereit = (await navigator.serviceWorker.getRegistration())?.waiting;
  if (bereit) {
    navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
    bereit.postMessage('aktivieren');
    return;
  }
  navigator.serviceWorker.ready.then(({ active }) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = e => { $('version').textContent = e.data; };
    active.postMessage('version', [channel.port2]);
  });
  // updateViaCache: sw.js immer frisch prüfen, sonst kämen Updates verspätet an.
  const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  // iOS lässt die App oft im Hintergrund weiterlaufen, deshalb auch beim Zurückkehren prüfen.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) reg.update().catch(() => {});
  });
}

/* ---------- Start ---------- */

$('safari').hidden = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
offline().catch(() => {}); // Ohne Netz schlägt nur die Update-Prüfung fehl.

sicher(async () => {
  state.uebungId = await db.einstellung('letzteUebung') ?? null;
  await uebungenLaden();
  render();
})();
