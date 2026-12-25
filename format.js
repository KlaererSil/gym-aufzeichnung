// Tage sind Text im Format JJJJ-MM-TT in Ortszeit. So verschiebt keine Zeitzone einen Eintrag.
export const heute = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const alsDatum = tag => {
  const [j, m, t] = tag.split('-').map(Number);
  return new Date(j, m - 1, t, 12);
};
const format = (tag, optionen) => alsDatum(tag).toLocaleDateString('de-DE', optionen);

export const tagKurz = tag => format(tag, { day: 'numeric', month: 'short' });
export const tagLang = tag => format(tag, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export const kg = zahl => zahl.toLocaleString('de-DE', { maximumFractionDigits: 2, useGrouping: false });
export const satzText = satz => `${kg(satz.gewicht)} kg × ${satz.wiederholungen}`;

// Beide liefern null, wenn die Eingabe ungültig ist.
export const gewichtLesen = text =>
  /^\d{1,3}([.,]\d{1,2})?$/.test(text.trim()) ? Number(text.trim().replace(',', '.')) : null;
export const wiederholungenLesen = text =>
  /^\d{1,3}$/.test(text.trim()) && Number(text) > 0 ? Number(text) : null;
