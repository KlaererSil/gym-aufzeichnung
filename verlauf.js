import { heute, zeitpunkt, tagVon, tagFormat, kg } from './format.js';

// Bester Satz je Trainingstag: höchstes Gewicht, bei Gleichstand die meisten Wiederholungen.
export function besteJeTag(saetze) {
  const beste = new Map();
  for (const s of saetze) {
    const b = beste.get(s.datum);
    if (!b || s.gewicht > b.gewicht || (s.gewicht === b.gewicht && s.wiederholungen > b.wiederholungen)) beste.set(s.datum, s);
  }
  return [...beste.values()].sort((a, b) => (a.datum < b.datum ? -1 : 1));
}

// Mehr Gewicht als je zuvor oder mehr Wiederholungen mit dem bisherigen Höchstgewicht.
// Am ersten Trainingstag einer Übung gibt es noch nichts zu übertreffen.
export function istBestwert(satz, bisher) {
  if (!bisher.some(s => s.datum < satz.datum)) return false;
  const gewicht = Math.max(...bisher.map(s => s.gewicht));
  const wiederholungen = Math.max(...bisher.filter(s => s.gewicht === gewicht).map(s => s.wiederholungen));
  return satz.gewicht > gewicht || (satz.gewicht === gewicht && satz.wiederholungen > wiederholungen);
}

// Vergleicht den ersten mit dem letzten Trainingstag im Zeitraum: zuerst das Gewicht,
// bei gleichem Gewicht die Wiederholungen. Ohne zweiten Trainingstag gibt es nichts zu vergleichen.
export function steigerung(punkte) {
  if (punkte.length < 2) return null;
  const a = punkte[0], b = punkte.at(-1);
  const wert = a.gewicht === b.gewicht ? 'wiederholungen' : 'gewicht';
  // Runden entfernt Rechenreste wie 0,30000000000000004.
  return { wert, differenz: Math.round((b[wert] - a[wert]) * 100) / 100 };
}

// Kleine Linie ohne Achsen. Zeigt das Gewicht oder, wenn es immer gleich ist, die Wiederholungen.
export function miniLinie(punkte) {
  const wert = punkte.every(p => p.gewicht === punkte[0].gewicht) ? 'wiederholungen' : 'gewicht';
  const zeiten = punkte.map(p => zeitpunkt(p.datum)), werte = punkte.map(p => p[wert]);
  const min = Math.min(...werte), max = Math.max(...werte), start = zeiten[0], dauer = zeiten.at(-1) - start;
  const ecken = punkte.map((p, i) =>
    `${(zeiten[i] - start) / dauer * 100},${max === min ? 20 : 37 - (werte[i] - min) / (max - min) * 34}`);
  return `<svg class="mini" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${ecken.join(' ')}" fill="none" stroke="var(--${wert === 'gewicht' ? 'l1' : 'l2'})" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

const HOEHE = 300, TAG = 864e5;

// Zeichnet Gewicht und Wiederholungen untereinander mit gemeinsamer Zeitachse.
// Liefert eine Funktion, die zu einer x-Koordinate den nächsten Trainingstag findet.
export function zeichnen(svg, punkte, gewaehlt, von) {
  const breite = svg.clientWidth, auswahl = punkte.find(p => p.datum === gewaehlt);
  if (!breite || !auswahl) return null;
  const bis = zeitpunkt(heute()), start = Math.min(zeitpunkt(von || punkte[0].datum), bis - TAG);
  const links = 44, rechts = breite - 12;
  const x = datum => links + 8 + (zeitpunkt(datum) - start) / (bis - start) * (rechts - links - 8);

  const feld = (wert, titel, farbe, oben, unten, schritte) => {
    const werte = punkte.map(p => p[wert]);
    let min = Math.min(...werte), max = Math.max(...werte);
    const schritt = schritte.find(s => (max - min) / s <= 2.5) ?? 500;
    min = Math.floor(min / schritt) * schritt;
    max = Math.ceil(max / schritt) * schritt;
    if (max === min) max += schritt;
    const y = n => unten - (n - min) / (max - min) * (unten - oben);
    const punkt = (p, r) => `<circle cx="${x(p.datum)}" cy="${y(p[wert])}" r="${r}" fill="${farbe}" stroke="var(--bg)" stroke-width="2"/>`;
    let out = `<text class="titel" x="0" y="${oben - 14}">${titel}</text>`;
    for (let n = min; n <= max; n += schritt)
      out += `<line x1="${links}" x2="${breite}" y1="${y(n)}" y2="${y(n)}" stroke="var(--line)"/><text x="${links - 8}" y="${y(n) + 4}" text-anchor="end">${kg(n)}</text>`;
    out += `<line x1="${x(gewaehlt)}" x2="${x(gewaehlt)}" y1="${oben}" y2="${unten}" stroke="var(--mute)"/>`;
    out += `<polyline points="${punkte.map(p => `${x(p.datum)},${y(p[wert])}`).join(' ')}" fill="none" stroke="${farbe}" stroke-width="2" stroke-linejoin="round"/>`;
    if (punkte.length <= 30) out += punkte.map(p => punkt(p, 4)).join('');
    return out + punkt(auswahl, 7);
  };

  let out = feld('gewicht', 'Gewicht in kg', 'var(--l1)', 30, 140, [2.5, 5, 10, 20, 50, 100, 200])
    + feld('wiederholungen', 'Wiederholungen', 'var(--l2)', 192, 268, [1, 2, 5, 10, 20, 50, 100, 200]);

  const tage = (bis - start) / TAG;
  const format = tage < 70 ? { day: 'numeric', month: 'short' } : tage < 200 ? { month: 'short' } : { month: '2-digit', year: '2-digit' };
  let vorige = '';
  for (let i = 0; i < 4; i++) {
    const datum = tagVon(new Date(start + (bis - start) * i / 3)), text = tagFormat(datum, format);
    if (text !== vorige) out += `<text x="${x(datum)}" y="${HOEHE - 6}" text-anchor="${['start', 'middle', 'middle', 'end'][i]}">${text}</text>`;
    vorige = text;
  }
  svg.innerHTML = out;
  return px => punkte.reduce((m, p) => (Math.abs(x(p.datum) - px) < Math.abs(x(m.datum) - px) ? p : m)).datum;
}
