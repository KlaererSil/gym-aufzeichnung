import * as db from './db.js';
import { heute, tagKurz, tagLang, vorMonaten, kg, satzText, gewichtLesen, wiederholungenLesen } from './format.js';
import { sicherungsDatei, sicherungLesen, DateiFehler } from './sicherung.js';
import * as pause from './pause.js';
import { besteJeTag, istBestwert, steigerung, miniLinie, zeichnen } from './verlauf.js';

const $ = id => document.getElementById(id);

const state = {
  uebungen: [],     // in der selbst gewählten Reihenfolge
  uebungId: null,   // ausgewählte Übung
  datum: null,      // geänderter Trainingstag, null bedeutet heute
  getippt: null,    // Übung und Tag, für die ungespeicherte Werte in den Feldern stehen
  saetze: [],       // Sätze der Übung am gewählten Tag
  ansicht: 'log',   // 'log' (Erfassen) oder 'history' (Verlauf)
  detail: false,    // im Verlauf: eine Übung statt der Übersicht
  monate: 6,        // Zeitraum im Verlauf, 0 bedeutet alles
  punkte: [],       // bester Satz je Trainingstag im Zeitraum
  gewaehlt: null,   // im Diagramm gewählter Trainingstag
  bearbeiten: null, // Übung, deren Name gerade geändert wird
};

const tag = () => state.datum ?? heute();
const aktuelle = () => state.uebungen.find(u => u.id === state.uebungId);

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function toast(text, bestwert = false) {
  $('toast').classList.toggle('best', bestwert);
  $('toast').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $('toast').classList.remove('on'), bestwert ? 4000 : 1600);
}

// Zeigt Fehler an, statt sie zu verschlucken: Nichts gilt als gespeichert, was es nicht ist.
const sicher = work => async (...args) => {
  try {
    $('error').textContent = '';
    await work(...args);
  } catch (e) {
    console.error(e);
    const text = 'Das hat nicht geklappt, es wurde nichts gespeichert. Schließe die App und öffne sie neu.';
    if ($('confirm').open) $('confirm').close();
    ($('noteDialog').open ? $('nError') : $('edit').open ? $('edError') : $('dayDialog').open ? $('ddError') : $('tone').open ? $('tError') : $('backup').open ? $('bError') : $('exercises').open ? $('exError') : $('error')).textContent = text;
  }
};

function rueckfrage(titel, text, ausfuehren, ja = 'Löschen', nein = 'Behalten') {
  $('cYes').textContent = ja;
  $('cNo').textContent = nein;
  $('cTitle').textContent = titel;
  $('cText').textContent = text;
  $('cYes').onclick = sicher(async () => {
    await ausfuehren();
    $('confirm').close();
  });
  $('confirm').showModal();
}

/* ---------- Anzeige ---------- */

function render() {
  const u = aktuelle();
  const uebersicht = !!u && state.ansicht === 'history' && !state.detail;
  $('tabs').hidden = !u;
  $('pick').hidden = !u || uebersicht;
  $('back').hidden = $('detail').hidden = uebersicht;
  $('overview').hidden = !uebersicht;
  $('log').hidden = !u || state.ansicht !== 'log';
  $('history').hidden = !u || state.ansicht !== 'history';
  for (const b of $('tabs').children) {
    if (b.dataset.tab === state.ansicht) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  $('empty').hidden = !!u;
  $('title').hidden = !!u && !uebersicht;
  $('title').textContent = uebersicht ? 'Alle Übungen' : 'Gym Aufzeichnung';
  $('name').textContent = u?.name ?? '';
  $('note').textContent = u?.notiz || '+ Notiz';
  $('note').classList.toggle('leer', !u?.notiz);
}

const satzZeilen = saetze => saetze.map((s, i) =>
  el('li', {}, el('button', { className: 'item', onclick: () => satzOeffnen(s) },
    el('span', { textContent: `Satz ${i + 1}` }), el('b', { textContent: satzText(s) }))));

// Bringt nach jeder Änderung alles Sichtbare auf den Stand der Datenbank.
async function datenLaden() {
  await erfassungLaden();
  if (state.ansicht === 'history') await (state.detail ? verlaufLaden() : uebersichtLaden());
  if ($('dayDialog').open) await tagLaden($('dayDialog').dataset.datum);
}

// Lädt den gewählten Tag der Übung und füllt die Felder für den nächsten Satz aus.
async function erfassungLaden() {
  const uebungId = state.uebungId, datum = tag();
  if (!uebungId) return;
  const [saetze, letzter] = await Promise.all([db.saetzeAm(uebungId, datum), db.letzterTag(uebungId, datum)]);
  const frueher = letzter ? await db.saetzeAm(uebungId, letzter) : [];
  // Inzwischen wurde Übung oder Tag gewechselt, dann ist dieses Ergebnis veraltet.
  if (uebungId !== state.uebungId || datum !== tag()) return;
  state.saetze = saetze;

  // Satz n vom letzten Training, sonst der vorige Satz von diesem Tag, sonst 0.
  const passend = frueher[saetze.length], vorlage = passend ?? saetze.at(-1);
  // Selbst getippte Werte bleiben stehen, wenn nur ein anderer Satz geändert oder gelöscht wurde.
  if (state.getippt !== `${uebungId} ${datum}`) {
    state.getippt = null;
    $('weight').value = vorlage ? kg(vorlage.gewicht) : '0';
    $('reps').value = vorlage ? vorlage.wiederholungen : '0';
    $('entryError').textContent = '';
  }

  const istHeute = datum === heute();
  $('date').value = datum;
  $('date').max = heute();
  $('dateText').textContent = istHeute ? `Heute, ${tagKurz(datum)}` : tagLang(datum);
  $('dateBox').classList.toggle('other', !istHeute);
  $('nth').textContent = `Satz ${saetze.length + 1}`;
  $('last').textContent = !letzter ? 'Noch kein früheres Training'
    : passend ? `Letztes Mal: ${satzText(passend)} (${tagKurz(letzter)})`
    : `Letztes Mal ${frueher.length} ${frueher.length === 1 ? 'Satz' : 'Sätze'} (${tagKurz(letzter)})`;
  $('dayTitle').textContent = !saetze.length ? '' : istHeute ? 'Heute' : tagLang(datum);
  $('day').replaceChildren(...satzZeilen(saetze));
  $('prevTitle').textContent = letzter ? `Letztes Training, ${tagLang(letzter)}` : '';
  $('prev').replaceChildren(...satzZeilen(frueher));
}

/* ---------- Verlauf ---------- */

let naechsterTag = null; // findet zu einer Stelle im Diagramm den Trainingstag

function zeitraumMarkieren() {
  for (const b of $('ranges').children) b.setAttribute('aria-pressed', Number(b.dataset.monate) === state.monate);
}

function karte(uebung, punkte) {
  const kopf = el('span', { className: 'row' }, el('strong', { textContent: uebung.name }));
  const inhalt = el('button', { className: 'card', onclick: () => detailOeffnen(uebung.id) }, kopf);
  const plus = steigerung(punkte);
  if (plus) {
    const { wert, differenz } = plus;
    kopf.append(el('span', {
      className: differenz > 0 ? 'plus' : 'minus',
      textContent: differenz === 0 ? 'gleich' : `${differenz > 0 ? '+' : '−'}${kg(Math.abs(differenz))} ${wert === 'gewicht' ? 'kg' : 'Wdh.'}`,
    }));
  }
  inhalt.append(el('span', {
    className: 'mute',
    textContent: !punkte.length ? 'Keine Einträge in diesem Zeitraum'
      : !plus ? `${satzText(punkte[0])}, erst ein Trainingstag`
      : `${satzText(punkte[0])} → ${satzText(punkte.at(-1))}`,
  }));
  if (plus) inhalt.insertAdjacentHTML('beforeend', miniLinie(punkte));
  return el('li', {}, inhalt);
}

async function uebersichtLaden() {
  const monate = state.monate, von = monate ? vorMonaten(heute(), monate) : '';
  const karten = await Promise.all(state.uebungen.map(async u => karte(u, besteJeTag(await db.saetzeSeit(u.id, von)))));
  if (monate !== state.monate) return;
  zeitraumMarkieren();
  $('overview').replaceChildren(...karten);
}

const detailOeffnen = sicher(async id => {
  await db.einstellungSpeichern('letzteUebung', id);
  state.uebungId = id;
  state.detail = true;
  render();
  scrollTo(0, 0);
  await datenLaden();
});

async function verlaufLaden() {
  const uebungId = state.uebungId, monate = state.monate;
  if (!uebungId) return;
  const von = monate ? vorMonaten(heute(), monate) : '';
  const saetze = await db.saetzeSeit(uebungId, von);
  if (uebungId !== state.uebungId || monate !== state.monate) return;
  const punkte = state.punkte = besteJeTag(saetze);
  if (!punkte.some(p => p.datum === state.gewaehlt)) state.gewaehlt = punkte.at(-1)?.datum ?? null;

  zeitraumMarkieren();
  $('read').hidden = $('daysTitle').hidden = !punkte.length;
  $('chart').style.display = punkte.length ? '' : 'none';
  $('noData').hidden = !!punkte.length;
  $('noData').textContent = monate ? 'Keine Einträge in diesem Zeitraum.' : 'Noch keine Einträge für diese Übung.';
  $('days').replaceChildren(...punkte.toReversed().map(p =>
    el('li', {}, el('button', { className: 'item', onclick: () => tagOeffnen(p.datum) },
      el('span', { textContent: tagLang(p.datum) }), el('b', { textContent: satzText(p) })))));
  diagramm();
}

function diagramm() {
  const p = state.punkte.find(p => p.datum === state.gewaehlt);
  $('readValue').textContent = p ? satzText(p) : '';
  $('readDay').textContent = p ? `${tagLang(p.datum)}, höchstes Gewicht des Tages` : '';
  naechsterTag = zeichnen($('chart'), state.punkte, state.gewaehlt, state.monate ? vorMonaten(heute(), state.monate) : '');
}

function punktWaehlen(datum) {
  if (!datum || datum === state.gewaehlt) return;
  state.gewaehlt = datum;
  diagramm();
}

async function tagLaden(datum) {
  const saetze = await db.saetzeAm(state.uebungId, datum);
  if (!saetze.length) return $('dayDialog').close();
  $('ddTitle').textContent = tagLang(datum);
  $('ddError').textContent = '';
  $('ddList').replaceChildren(...satzZeilen(saetze));
}

const tagOeffnen = sicher(async datum => {
  $('dayDialog').dataset.datum = datum;
  await tagLaden(datum);
  $('dayDialog').showModal();
});

const ansichtWechseln = sicher(async ansicht => {
  state.ansicht = ansicht;
  state.detail = false;
  render();
  scrollTo(0, 0);
  await datenLaden();
});

function renderUebungen() {
  $('exError').textContent = '';
  $('exList').replaceChildren(...state.uebungen.map((u, i) => {
    if (u.id === state.bearbeiten) {
      const input = el('input', { id: 'editName', value: u.name, maxLength: 40, autocomplete: 'off', enterKeyHint: 'done', ariaLabel: 'Neuer Name' });
      const knopf = (textContent, onclick, extra) => el('button', { type: 'button', textContent, onclick, ...extra });
      const form = el('form', { className: 'edit' },
        el('div', { className: 'inline' }, input, el('button', { textContent: 'Sichern' })),
        el('div', { className: 'tools' },
          knopf('↑ Hoch', () => verschieben(u, -1), { disabled: i === 0 }),
          knopf('↓ Runter', () => verschieben(u, 1), { disabled: i === state.uebungen.length - 1 }),
          knopf('Löschen', sicher(() => loeschenFragen(u)), { className: 'danger' })));
      form.onsubmit = e => { e.preventDefault(); umbenennen(u, input.value); };
      return el('li', {}, form);
    }
    const item = el('button', { className: 'item', textContent: u.name, onclick: () => auswaehlen(u.id) });
    if (u.id === state.uebungId) item.setAttribute('aria-current', 'true');
    const edit = el('button', { className: 'act', textContent: 'Bearbeiten', ariaLabel: `${u.name} bearbeiten`, onclick: () => { state.bearbeiten = u.id; renderUebungen(); } });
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
  const alle = await db.uebungen();
  // Übungen aus Version 0.2.0 haben noch keine Position. Sie behalten ihre alphabetische Reihenfolge.
  alle.sort((a, b) => (a.position ?? 1e9) - (b.position ?? 1e9) || a.name.localeCompare(b.name, 'de', { numeric: true }));
  if (alle.some(u => u.position === undefined)) {
    alle.forEach((u, i) => { u.position = i; });
    await db.uebungenSpeichern(alle);
  }
  state.uebungen = alle;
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
  await datenLaden();
  $('exercises').close();
});

const anlegen = sicher(async eingabe => {
  const name = eingabe.trim(), fehler = namePruefen(name);
  $('exError').textContent = fehler;
  if (fehler) return;
  const uebung = { id: crypto.randomUUID(), name, position: (state.uebungen.at(-1)?.position ?? -1) + 1 };
  await db.uebungenSpeichern([uebung]);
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
  await db.uebungenSpeichern([{ ...uebung, name }]);
  state.bearbeiten = null;
  await uebungenLaden();
  renderUebungen();
  render();
});

const verschieben = sicher(async (uebung, schritt) => {
  const liste = [...state.uebungen], von = liste.indexOf(uebung);
  liste.splice(von, 1);
  liste.splice(von + schritt, 0, uebung);
  await db.uebungenSpeichern(liste.map((u, position) => ({ ...u, position })));
  await uebungenLaden();
  const entwurf = $('editName').value;
  renderUebungen();
  $('editName').value = entwurf;
  $('editName').closest('li').scrollIntoView({ block: 'nearest' });
});

// Ändert einzelne Felder einer Übung, ohne die übrigen anzufassen.
async function uebungAendern(id, felder) {
  const uebung = state.uebungen.find(u => u.id === id);
  if (!uebung) return;
  await db.uebungenSpeichern([{ ...uebung, ...felder }]);
  Object.assign(uebung, felder);
}

const notizSichern = sicher(async () => {
  await uebungAendern(state.uebungId, { notiz: $('noteText').value.trim() });
  $('noteDialog').close();
  render();
});

async function loeschenFragen(uebung) {
  const n = await db.anzahlSaetze(uebung.id);
  const folge = n === 0 ? 'Die Übung hat noch keine Einträge.'
    : n === 1 ? 'Auch ihr Eintrag wird endgültig gelöscht.'
    : `Auch alle ${n} Einträge werden endgültig gelöscht.`;
  rueckfrage(`„${uebung.name}“ löschen?`, folge, async () => {
    await db.uebungLoeschen(uebung.id);
    if (pauseUebung === uebung.id) pause.beenden();
    state.bearbeiten = null;
    await uebungenLaden();
    renderUebungen();
    render();
    await datenLaden();
    toast('Übung gelöscht');
  });
}

/* ---------- Sätze ---------- */

// Liest Gewicht und Wiederholungen. Bei ungültiger Eingabe erscheint ein Hinweis und null kommt zurück.
function werteLesen(gewichtFeld, wdhFeld, hinweis) {
  const gewicht = gewichtLesen($(gewichtFeld).value), wiederholungen = wiederholungenLesen($(wdhFeld).value);
  $(hinweis).textContent = gewicht === null ? 'Gewicht bitte als Zahl eingeben, zum Beispiel 22,5.'
    : wiederholungen === null ? 'Bitte mindestens 1 Wiederholung eingeben.' : '';
  return gewicht === null || wiederholungen === null ? null : { gewicht, wiederholungen };
}

let speichertGerade = false;

const satzErfassen = sicher(async () => {
  if (speichertGerade) return; // Ein doppelter Tap soll keinen zweiten Satz anlegen.
  const werte = werteLesen('weight', 'reps', 'entryError');
  if (!werte) return;
  speichertGerade = true;
  if (!state.datum) pause.tonVorbereiten();
  try {
    // Immer größer als beim vorigen Satz, damit die Reihenfolge auch bei verstellter Uhr stimmt.
    const erstellt = Math.max(Date.now(), (state.saetze.at(-1)?.erstellt ?? 0) + 1);
    const satz = { id: crypto.randomUUID(), uebungId: state.uebungId, datum: tag(), ...werte, erstellt };
    const bestwert = istBestwert(satz, await db.saetzeSeit(satz.uebungId));
    await db.satzSpeichern(satz);
    state.getippt = null;
    // Beim Nachtragen früherer Tage gibt es keine Pause.
    if (satz.datum === heute()) pauseStarten(satz.uebungId);
    document.activeElement?.blur();
    await datenLaden();
    toast(`${bestwert ? 'Neuer Bestwert' : 'Gespeichert'}: ${satzText(satz)}`, bestwert);
  } finally {
    setTimeout(() => { speichertGerade = false; }, 500);
  }
});

/* ---------- Pause ---------- */

const PAUSE = 120; // Sekunden, solange für die Übung nichts eingestellt ist
let pauseUebung = null;

function pauseStarten(uebungId) {
  pauseUebung = uebungId;
  pause.starten(state.uebungen.find(u => u.id === uebungId)?.pause ?? PAUSE, stand => {
    $('timer').hidden = !stand;
    if (!stand) return;
    const { rest, vorbei } = stand;
    $('timer').classList.toggle('vorbei', vorbei);
    $('timerLess').hidden = $('timerMore').hidden = vorbei;
    $('timerText').textContent = vorbei ? 'Pause vorbei' : `Pause ${Math.floor(rest / 60)}:${String(rest % 60).padStart(2, '0')}`;
  });
}

function tonArtZeigen(immer) {
  pause.tonArt(immer);
  for (const b of $('toneKinds').children) b.setAttribute('aria-pressed', b.dataset.immer === String(immer));
}

const tonArtWaehlen = sicher(async immer => {
  await db.einstellungSpeichern('tonImmer', immer);
  tonArtZeigen(immer);
});

async function tonTesten() {
  $('toneTest').disabled = true;
  $('toneState').textContent = 'Gleich kommt der Ton …';
  const gespielt = await pause.tonTesten();
  $('toneTest').disabled = false;
  $('toneState').textContent = gespielt
    ? 'Der Ton wurde abgespielt. Nichts gehört? Dreh die Lautstärke hoch, solange die App offen ist, oder wähle „Immer hörbar“.'
    : 'iOS hat den Ton blockiert. Schließe die App ganz und versuche es noch einmal.';
}

// Ändert die laufende Pause und merkt sich die Länge für diese Übung.
const pauseAnpassen = sicher(async sekunden => {
  const alt = state.uebungen.find(u => u.id === pauseUebung)?.pause ?? PAUSE;
  const neu = Math.min(600, Math.max(15, alt + sekunden));
  if (neu === alt) return;
  pause.verlaengern(neu - alt);
  await uebungAendern(pauseUebung, { pause: neu });
});

function editDatum(wert) {
  const datum = !wert || wert > heute() ? heute() : wert;
  $('edDate').value = datum;
  $('edDateText').textContent = tagLang(datum);
}

function satzOeffnen(satz) {
  $('edName').textContent = aktuelle().name;
  $('edDate').max = heute();
  editDatum(satz.datum);
  $('edWeight').value = kg(satz.gewicht);
  $('edReps').value = satz.wiederholungen;
  $('edError').textContent = '';
  $('edForm').onsubmit = e => { e.preventDefault(); satzAendern(satz); };
  $('edDelete').onclick = () => rueckfrage('Satz löschen?',
    `${satzText(satz)} vom ${tagLang(satz.datum)} wird endgültig gelöscht.`, async () => {
      await db.satzLoeschen(satz.id);
      $('edit').close();
      await datenLaden();
      toast('Satz gelöscht');
    });
  $('edit').showModal();
}

const satzAendern = sicher(async satz => {
  const werte = werteLesen('edWeight', 'edReps', 'edError');
  if (!werte) return;
  await db.satzSpeichern({ ...satz, ...werte, datum: $('edDate').value });
  $('edit').close();
  await datenLaden();
  toast('Satz geändert');
});

const datumWaehlen = sicher(async wert => {
  state.datum = !wert || wert >= heute() ? null : wert;
  await datenLaden();
});

// iOS hält die App oft lange im Hintergrund, statt sie neu zu starten. Damit kein Satz am
// falschen Tag landet, zählt die Rückkehr nach einer Stunde oder an einem neuen Tag als Neustart.
let verlassen = null;
const zurueckkehren = sicher(async () => {
  if (document.hidden) { verlassen = { zeit: Date.now(), tag: heute() }; return; }
  if (!verlassen) return;
  const neu = verlassen.tag !== heute() || Date.now() - verlassen.zeit > 3600000;
  verlassen = null;
  if (!neu) return;
  // Wartet schon eine neue Version, gilt sie jetzt. Der Start schaltet auf sie um.
  if ((await navigator.serviceWorker?.getRegistration())?.waiting) return location.reload();
  state.datum = null;
  await datenLaden();
  await erinnerungPruefen();
});

/* ---------- Sicherung ---------- */

const TAG = 864e5;

// Hinweis nach 30 Tagen ohne Sicherung. Wer noch nie gesichert hat, sieht ihn eine Woche nach dem ersten Satz.
async function erinnerungPruefen() {
  const [letzte, spaeter] = await Promise.all([db.einstellung('letzteSicherung'), db.einstellung('sicherungSpaeter')]);
  const jetzt = Date.now();
  const faellig = !(jetzt < spaeter) && (letzte ? jetzt - letzte > 30 * TAG : jetzt - await db.ersterSatz() > 7 * TAG);
  $('remind').hidden = !faellig;
  $('remindText').textContent = letzte
    ? `Deine letzte Sicherung ist ${Math.floor((jetzt - letzte) / TAG)} Tage alt.`
    : 'Du hast deine Daten noch nie gesichert. Ohne Sicherung sind sie weg, wenn das iPhone verloren geht.';
}

const sicherungMerken = sicher(async zeitpunkt => {
  await db.einstellungSpeichern('letzteSicherung', zeitpunkt);
  await erinnerungPruefen();
});

const sicherungVerschieben = sicher(async () => {
  await db.einstellungSpeichern('sicherungSpaeter', Date.now() + 7 * TAG);
  await erinnerungPruefen();
});

const anzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
const umfang = d => `${anzahl(d.uebungen.length, 'Übung', 'Übungen')} und ${anzahl(d.saetze.length, 'Satz', 'Sätze')}`;

let sicherung = null; // Daten und fertige Datei, solange der Dialog offen ist

const sicherungOeffnen = sicher(async () => {
  // Die Datei entsteht schon hier: iOS öffnet das Teilen-Menü nur direkt nach dem Antippen.
  const daten = await db.allesLesen();
  sicherung = { daten, datei: sicherungsDatei(daten) };
  $('bCount').textContent = `In der App: ${umfang(daten)}`;
  $('bError').textContent = '';
  $('bSave').hidden = !daten.uebungen.length;
  if (!$('backup').open) $('backup').showModal();
});

async function sicherungSpeichern() {
  const { datei } = sicherung;
  $('bError').textContent = '';
  if (navigator.canShare?.({ files: [datei] })) {
    try {
      await navigator.share({ files: [datei] });
      toast('Sicherung übergeben');
      sicherungMerken(Date.now());
    } catch (e) {
      if (e.name !== 'AbortError') $('bError').textContent = 'Das Teilen hat nicht geklappt. Bitte versuche es noch einmal.';
    }
    return;
  }
  const url = URL.createObjectURL(datei);
  el('a', { href: url, download: datei.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  sicherungMerken(Date.now());
}

const sicherungEinlesen = sicher(async datei => {
  $('bError').textContent = '';
  let neu;
  try {
    neu = sicherungLesen(await datei.text());
  } catch (e) {
    if (!(e instanceof DateiFehler)) throw e;
    $('bError').textContent = e.message;
    return;
  }
  const ersetzen = async () => {
    await db.allesErsetzen(neu);
    pause.beenden();
    // Die Datei selbst ist jetzt die jüngste bekannte Sicherung.
    await sicherungMerken(neu.zeitpunkt ?? Date.now());
    state.uebungId = neu.letzteUebung;
    state.datum = state.gewaehlt = state.bearbeiten = state.getippt = null;
    await uebungenLaden();
    render();
    await datenLaden();
    $('backup').close();
    if ($('exercises').open) $('exercises').close();
    toast('Sicherung wiederhergestellt');
  };
  rueckfrage('Alle Daten ersetzen?',
    `Die Sicherung${neu.vom ? ` vom ${tagLang(neu.vom)}` : ''} enthält ${umfang(neu)}. Sie ersetzt alles, was jetzt in der App ist: ${umfang(sicherung.daten)}.`,
    ersetzen, 'Ersetzen', 'Abbrechen');
});

/* ---------- Bedienung ---------- */

$('openTone').onclick = () => { $('toneState').textContent = 'Der Ton kommt nach 3 Sekunden.'; $('tone').showModal(); };
$('toneTest').onclick = tonTesten;
for (const b of $('toneKinds').children) b.onclick = () => tonArtWaehlen(b.dataset.immer === 'true');
$('note').onclick = () => {
  $('nTitle').textContent = `Notiz zu ${aktuelle().name}`;
  $('noteText').value = aktuelle().notiz ?? '';
  $('nError').textContent = '';
  $('noteDialog').showModal();
};
$('noteForm').onsubmit = e => { e.preventDefault(); notizSichern(); };
$('timerLess').onclick = () => pauseAnpassen(-15);
$('timerMore').onclick = () => pauseAnpassen(15);
$('timerStop').onclick = () => pause.beenden();
$('remindNow').onclick = () => sicherungOeffnen();
$('remindLater').onclick = sicherungVerschieben;
$('openBackup').onclick = $('firstBackup').onclick = sicherungOeffnen;
$('bSave').onclick = sicherungSpeichern;
$('bLoad').onclick = () => $('bFile').click();
$('bFile').onchange = e => {
  const datei = e.target.files[0];
  e.target.value = ''; // damit dieselbe Datei erneut gewählt werden kann
  if (datei) sicherungEinlesen(datei);
};

$('entry').oninput = e => { if (e.target !== $('date')) state.getippt = `${state.uebungId} ${tag()}`; };
$('entry').onsubmit = e => { e.preventDefault(); satzErfassen(); };
for (const b of $('tabs').children) b.onclick = () => ansichtWechseln(b.dataset.tab);
for (const b of $('ranges').children) b.onclick = sicher(() => { state.monate = Number(b.dataset.monate); return state.detail ? verlaufLaden() : uebersichtLaden(); });
$('back').onclick = () => ansichtWechseln('history');
const zeigen = e => punktWaehlen(naechsterTag?.(e.clientX - $('chart').getBoundingClientRect().left));
$('chart').onpointerdown = zeigen;
$('chart').onpointermove = e => { if (e.pointerType !== 'mouse' || e.buttons) zeigen(e); };
$('chart').onmousedown = e => e.preventDefault(); // kein Fokusrahmen beim Antippen
$('chart').onkeydown = e => {
  const schritt = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (schritt) punktWaehlen(state.punkte[state.punkte.findIndex(p => p.datum === state.gewaehlt) + schritt]?.datum);
};
new ResizeObserver(() => { if (state.ansicht === 'history' && state.detail) diagramm(); }).observe($('history'));
$('date').onchange = e => datumWaehlen(e.target.value);
$('edDate').onchange = e => editDatum(e.target.value);
for (const id of ['weight', 'reps', 'edWeight', 'edReps'])
  $(id).onfocus = e => requestAnimationFrame(() => { if (document.activeElement === e.target) e.target.select(); }); // Antippen und direkt überschreiben
document.addEventListener('visibilitychange', zurueckkehren);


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

// Schaltet auf eine fertig geladene Version um. Die Daten bleiben dabei unberührt.
function umschalten(worker) {
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  worker.postMessage('aktivieren');
}

function updateAnbieten(reg) {
  if (!reg.waiting || !navigator.serviceWorker.controller) return;
  $('update').hidden = false;
  $('updateNow').onclick = () => {
    $('updateNow').disabled = true;
    // Der Worker kann inzwischen schon umgeschaltet haben, dann genügt neu laden.
    if (reg.waiting) umschalten(reg.waiting); else location.reload();
  };
}

async function offline() {
  if (!('serviceWorker' in navigator)) return;
  // Liegt beim Start schon eine geladene neue Version bereit, sofort auf sie wechseln.
  // Allein darauf zu warten, dass iOS die alte Seite ganz beendet, ist unzuverlässig.
  const bereit = (await navigator.serviceWorker.getRegistration())?.waiting;
  if (bereit) return umschalten(bereit);
  navigator.serviceWorker.ready.then(({ active }) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = e => { $('version').textContent = e.data; };
    active.postMessage('version', [channel.port2]);
  });
  // updateViaCache: sw.js immer frisch prüfen, sonst kämen Updates verspätet an.
  const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  const beobachten = worker => worker?.addEventListener('statechange', () => updateAnbieten(reg));
  beobachten(reg.installing);
  reg.addEventListener('updatefound', () => beobachten(reg.installing));
  updateAnbieten(reg);
  // iOS lässt die App oft im Hintergrund weiterlaufen, deshalb auch beim Zurückkehren prüfen.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) reg.update().catch(() => {});
  });
}

/* ---------- Start ---------- */

$('safari').hidden = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
offline().catch(() => {}); // Ohne Netz schlägt nur die Update-Prüfung fehl.

sicher(async () => {
  tonArtZeigen(await db.einstellung('tonImmer') ?? false);
  state.uebungId = await db.einstellung('letzteUebung') ?? null;
  await uebungenLaden();
  render();
  await datenLaden();
  await erinnerungPruefen();
})();
