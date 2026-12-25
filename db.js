// Lokale Datenbank auf dem Gerät (IndexedDB).
//
// Regel für Änderungen am Datenmodell: DB_VERSION erhöhen und unten einen weiteren
// Schritt "if (alt < n)" anhängen. Bestehende Schritte nie ändern, Tabellen nie löschen.
const DB_NAME = 'gym-aufzeichnung';
const DB_VERSION = 1;

let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = e => {
      const db = req.result, alt = e.oldVersion;
      if (alt < 1) {
        db.createObjectStore('uebungen', { keyPath: 'id' });
        const saetze = db.createObjectStore('saetze', { keyPath: 'id' });
        saetze.createIndex('uebungDatum', ['uebungId', 'datum']);
        db.createObjectStore('einstellungen', { keyPath: 'schluessel' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // iOS kann die Verbindung im Hintergrund trennen, dann beim nächsten Zugriff neu öffnen.
      db.onclose = () => { opening = null; };
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    req.onerror = () => { opening = null; reject(req.error); };
  });
  return opening;
}

const result = req => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

// Führt work in einer Transaktion aus und ist erst fertig, wenn alles gespeichert ist.
async function tx(stores, mode, work) {
  let t;
  try {
    t = (await open()).transaction(stores, mode);
  } catch (e) {
    if (e.name !== 'InvalidStateError') throw e;
    opening = null;
    t = (await open()).transaction(stores, mode);
  }
  const done = new Promise((resolve, reject) => {
    t.oncomplete = resolve;
    t.onabort = () => reject(t.error);
  });
  let value;
  try {
    value = work(t);
  } catch (e) {
    // Ohne Abbruch würde IndexedDB die bis hierhin ausgeführten Schritte speichern.
    done.catch(() => {});
    t.abort();
    throw e;
  }
  await done;
  return value;
}

const uebungSaetze = id => IDBKeyRange.bound([id], [id, []]);

export const uebungen = () =>
  tx('uebungen', 'readonly', t => result(t.objectStore('uebungen').getAll()));

export const uebungenSpeichern = liste =>
  tx('uebungen', 'readwrite', t => { for (const u of liste) t.objectStore('uebungen').put(u); });

// Löscht die Übung samt allen Sätzen, ganz oder gar nicht.
export const uebungLoeschen = id =>
  tx(['uebungen', 'saetze'], 'readwrite', t => {
    t.objectStore('uebungen').delete(id);
    t.objectStore('saetze').index('uebungDatum').openCursor(uebungSaetze(id)).onsuccess = e => {
      const cursor = e.target.result;
      if (cursor) { cursor.delete(); cursor.continue(); }
    };
  });

export const anzahlSaetze = id =>
  tx('saetze', 'readonly', t => result(t.objectStore('saetze').index('uebungDatum').count(uebungSaetze(id))));

// Sätze einer Übung an einem Tag, in der Reihenfolge des Speicherns.
export const saetzeAm = async (uebungId, datum) =>
  (await tx('saetze', 'readonly', t => result(t.objectStore('saetze').index('uebungDatum').getAll([uebungId, datum]))))
    .sort((a, b) => a.erstellt - b.erstellt);

// Alle Sätze einer Übung ab dem Datum, ohne Datum die gesamte Historie.
export const saetzeSeit = (uebungId, von = '') =>
  tx('saetze', 'readonly', t => result(t.objectStore('saetze').index('uebungDatum').getAll(IDBKeyRange.bound([uebungId, von], [uebungId, []]))));

// Letzter Trainingstag der Übung vor dem angegebenen Datum, sonst undefined.
export const letzterTag = (uebungId, vorDatum) =>
  tx('saetze', 'readonly', async t => {
    const bereich = IDBKeyRange.bound([uebungId], [uebungId, vorDatum], false, true);
    return (await result(t.objectStore('saetze').index('uebungDatum').openKeyCursor(bereich, 'prev')))?.key[1];
  });

// Zeitpunkt des zuerst gespeicherten Satzes, ohne Sätze Infinity.
export const ersterSatz = async () =>
  (await tx('saetze', 'readonly', t => result(t.objectStore('saetze').getAll()))).reduce((m, s) => Math.min(m, s.erstellt), Infinity);

export const satzSpeichern = satz =>
  tx('saetze', 'readwrite', t => { t.objectStore('saetze').put(satz); });

export const satzLoeschen = id =>
  tx('saetze', 'readwrite', t => { t.objectStore('saetze').delete(id); });

const ALLE = ['uebungen', 'saetze', 'einstellungen'];

export const allesLesen = async () => {
  const [uebungen, saetze, letzte] = await tx(ALLE, 'readonly', t => Promise.all([
    result(t.objectStore('uebungen').getAll()),
    result(t.objectStore('saetze').getAll()),
    result(t.objectStore('einstellungen').get('letzteUebung')),
  ]));
  return { uebungen, saetze, letzteUebung: letzte?.wert ?? null };
};

// Ersetzt alle Daten in einer Transaktion: Schlägt etwas fehl, bleibt der alte Stand vollständig erhalten.
export const allesErsetzen = ({ uebungen, saetze, letzteUebung }) =>
  tx(ALLE, 'readwrite', t => {
    // Übrige Einstellungen gehören zum Gerät und bleiben.
    t.objectStore('uebungen').clear();
    t.objectStore('saetze').clear();
    t.objectStore('einstellungen').delete('letzteUebung');
    for (const u of uebungen) t.objectStore('uebungen').put(u);
    for (const s of saetze) t.objectStore('saetze').put(s);
    if (letzteUebung) t.objectStore('einstellungen').put({ schluessel: 'letzteUebung', wert: letzteUebung });
  });

export const einstellung = async schluessel =>
  (await tx('einstellungen', 'readonly', t => result(t.objectStore('einstellungen').get(schluessel))))?.wert;

export const einstellungSpeichern = (schluessel, wert) =>
  tx('einstellungen', 'readwrite', t => { t.objectStore('einstellungen').put({ schluessel, wert }); });
