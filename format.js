// Tage sind Text im Format JJJJ-MM-TT in Ortszeit. So verschiebt keine Zeitzone einen Eintrag.
export const tagVon = d =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const heute = () => tagVon(new Date());

const alsDatum = tag => {
  const [j, m, t] = tag.split('-').map(Number);
  return new Date(j, m - 1, t, 12);
};
export const zeitpunkt = tag => alsDatum(tag).getTime();
export const tagFormat = (tag, optionen) => alsDatum(tag).toLocaleDateString('de-DE', optionen);

// Derselbe Tag vor n Monaten. Gibt es ihn nicht, zählt der Monatsletzte (31. März wird 28. Februar).
export const vorMonaten = (tag, n) => {
  const d = alsDatum(tag), ziel = new Date(d.getFullYear(), d.getMonth() - n, 1, 12);
  ziel.setDate(Math.min(d.getDate(), new Date(ziel.getFullYear(), ziel.getMonth() + 1, 0).getDate()));
  return tagVon(ziel);
};

export const tagKurz = tag => tagFormat(tag, { day: 'numeric', month: 'short' });
export const tagLang = tag => tagFormat(tag, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export const kg = zahl => zahl.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false });
export const satzText = satz => `${kg(satz.gewicht)} kg × ${satz.wiederholungen}`;

// Beide liefern null, wenn die Eingabe ungültig ist.
export const gewichtLesen = text =>
  /^\d{1,3}([.,]\d{1,2})?$/.test(text.trim()) ? Number(text.trim().replace(',', '.')) : null;
export const wiederholungenLesen = text =>
  /^\d{1,3}$/.test(text.trim()) && Number(text) > 0 ? Number(text) : null;
