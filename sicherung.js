import { heute, tagVon, zeitpunkt } from './format.js';

const APP = 'gym-aufzeichnung';
const FORMAT = 1; // erhöhen, wenn sich der Aufbau der Datei ändert, und alte Formate weiter lesen

export function sicherungsDatei({ uebungen, saetze, letzteUebung }) {
  const inhalt = { app: APP, format: FORMAT, erstellt: new Date().toISOString(), letzteUebung, uebungen, saetze };
  return new File([JSON.stringify(inhalt)], `gym-sicherung-${heute()}.json`, { type: 'application/json' });
}

// Fehler mit einem Text, der so in der App angezeigt wird.
export class DateiFehler extends Error {}

const pruefen = (ok, text = 'Die Datei ist beschädigt oder unvollständig. Deine Daten sind unverändert.') => {
  if (!ok) throw new DateiFehler(text);
};
const istText = wert => typeof wert === 'string' && wert.length > 0;
const istTag = wert => /^\d{4}-\d{2}-\d{2}$/.test(wert) && tagVon(new Date(zeitpunkt(wert))) === wert;
const eindeutig = liste => new Set(liste.map(e => e.id)).size === liste.length;

// Prüft die ganze Datei, bevor irgendetwas ersetzt wird, und übernimmt nur bekannte Felder.
export function sicherungLesen(text) {
  let d;
  try { d = JSON.parse(text); } catch { /* unten gemeldet */ }
  pruefen(d?.app === APP, 'Das ist keine Sicherung von Gym Aufzeichnung. Deine Daten sind unverändert.');
  pruefen(Number.isInteger(d.format) && d.format >= 1);
  pruefen(d.format <= FORMAT, 'Die Sicherung stammt aus einer neueren Version der App. Aktualisiere zuerst die App.');
  pruefen(Array.isArray(d.uebungen) && Array.isArray(d.saetze));

  const uebungen = d.uebungen.map((u, i) => {
    pruefen(istText(u?.id) && istText(u.name) && u.name.length <= 40);
    const uebung = { id: u.id, name: u.name, position: Number.isFinite(u.position) ? u.position : i };
    // Notiz und Pause fehlen in Sicherungen vor Version 1.2.0.
    if (istText(u.notiz)) uebung.notiz = u.notiz.slice(0, 200);
    if (Number.isInteger(u.pause) && u.pause >= 15 && u.pause <= 600) uebung.pause = u.pause;
    return uebung;
  });
  const bekannt = new Set(uebungen.map(u => u.id));
  const saetze = d.saetze.map(s => {
    pruefen(istText(s?.id) && bekannt.has(s.uebungId) && istTag(s.datum)
      && Number.isFinite(s.gewicht) && s.gewicht >= 0 && s.gewicht < 1000
      && Number.isInteger(s.wiederholungen) && s.wiederholungen > 0 && s.wiederholungen < 1000
      && Number.isFinite(s.erstellt));
    return { id: s.id, uebungId: s.uebungId, datum: s.datum, gewicht: s.gewicht, wiederholungen: s.wiederholungen, erstellt: s.erstellt };
  });
  pruefen(eindeutig(uebungen) && eindeutig(saetze));
  const zeit = new Date(d.erstellt);
  return { uebungen, saetze, letzteUebung: bekannt.has(d.letzteUebung) ? d.letzteUebung : null, vom: isNaN(zeit) ? null : tagVon(zeit), zeitpunkt: isNaN(zeit) ? null : zeit.getTime() };
}
