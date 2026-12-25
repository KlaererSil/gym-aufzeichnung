// Pausentimer: Zeit, Ton und wacher Bildschirm. Die Anzeige liegt in app.js.
let ende = 0;       // Zeitpunkt, an dem die Pause vorbei ist, 0 bedeutet kein Timer
let vorbei = false;
let takt = null;
let anzeigen = () => {};
let audio = null;
let wach = null;

const warten = ms => new Promise(r => setTimeout(r, ms));

// iOS kennt für Web-Apps nur zwei Arten: "ambient" lässt Musik weiterspielen, ist aber bei
// Lautlos stumm. "playback" ist immer hörbar, unterbricht dafür andere Musik.
let immerHoerbar = false;
export const tonArt = wert => { immerHoerbar = wert; };
const sitzung = art => { if (navigator.audioSession) navigator.audioSession.type = art; };

// Muss direkt beim Antippen laufen, sonst erlaubt iOS später keinen Ton. Jede Pause bekommt eine
// neue Audio-Verbindung, weil eine alte nach Unterbrechungen dauerhaft hängen bleiben kann.
export function tonVorbereiten() {
  audio?.close().catch(() => {});
  audio = null;
  try {
    sitzung('ambient');
    audio = new AudioContext();
    audio.resume().catch(() => {});
    // Ein unhörbar leiser Ton hält die Verbindung bis zum Pausenende wach.
    const leise = audio.createOscillator(), pegel = audio.createGain();
    leise.frequency.value = 30;
    pegel.gain.value = 0.001;
    leise.connect(pegel).connect(audio.destination);
    leise.start();
  } catch { audio = null; }
}

function tonFreigeben(verbindung) {
  verbindung?.close().catch(() => {});
  if (audio === verbindung) audio = null;
}

// Liefert true, wenn iOS den Ton angenommen hat.
async function ton() {
  const verbindung = audio;
  if (!verbindung) return false;
  const frist = Date.now() + 3000;
  if (immerHoerbar) { sitzung('playback'); await warten(150); }
  // resume() kann auf iOS endlos offen bleiben, deshalb nur kurz warten.
  if (verbindung.state !== 'running') await Promise.race([verbindung.resume().catch(() => {}), warten(1000)]);
  const spielt = verbindung.state === 'running' && Date.now() < frist;
  if (spielt) {
    for (const [versatz, hoehe] of [[0, 880], [0.3, 880], [0.6, 1175]]) {
      const start = verbindung.currentTime + 0.05 + versatz, klang = verbindung.createOscillator(), laut = verbindung.createGain();
      klang.type = 'triangle';
      klang.frequency.value = hoehe;
      laut.gain.setValueAtTime(0.0001, start);
      laut.gain.exponentialRampToValueAtTime(0.9, start + 0.02);
      laut.gain.setValueAtTime(0.9, start + 0.15);
      laut.gain.exponentialRampToValueAtTime(0.0001, start + 0.27);
      klang.connect(laut).connect(verbindung.destination);
      klang.start(start);
      klang.stop(start + 0.28);
    }
    await warten(1300);
  }
  // Läuft inzwischen schon die nächste Pause, gehört ihr die Tonsitzung.
  if (audio === verbindung) sitzung('ambient');
  tonFreigeben(verbindung);
  return spielt;
}

// Nimmt denselben Weg wie eine echte Pause, nur mit 3 Sekunden Wartezeit.
export async function tonTesten() {
  beenden();
  tonVorbereiten();
  await warten(3000);
  return ton();
}

async function wachHalten() {
  try {
    const sperre = await navigator.wakeLock?.request('screen');
    // Während der Anfrage kann die Pause schon beendet worden sein.
    if (ende && !vorbei && !wach) wach = sperre; else sperre?.release();
  } catch { /* nicht unterstützt oder Stromsparmodus */ }
}

function wachLoesen() {
  wach?.release().catch(() => {});
  wach = null;
}

function pruefen() {
  const rest = Math.ceil((ende - Date.now()) / 1000);
  if (rest < -600) return beenden(); // längst vorbei, etwa nach langer Zeit im Hintergrund
  if (rest <= 0 && !vorbei) {
    vorbei = true;
    // Kein verspäteter Ton, wenn die Pause schon im Hintergrund abgelaufen ist.
    if (rest > -3) ton();
    wachLoesen();
  }
  anzeigen({ rest: Math.max(0, rest), vorbei });
}

// tonVorbereiten() muss vorher beim Antippen gelaufen sein.
export function starten(sekunden, callback) {
  clearInterval(takt);
  wachLoesen();
  anzeigen = callback;
  ende = Date.now() + sekunden * 1000;
  vorbei = false;
  takt = setInterval(pruefen, 250);
  pruefen();
  wachHalten();
}

export function verlaengern(sekunden) {
  if (!ende || vorbei) return;
  ende += sekunden * 1000;
  pruefen();
}

export function beenden() {
  clearInterval(takt);
  ende = 0;
  if (!vorbei) tonFreigeben(audio); // nach Ablauf räumt ton() selbst auf
  vorbei = false;
  wachLoesen();
  anzeigen(null);
}

// Jede Berührung während der Pause gibt dem Ton eine neue Chance, falls iOS ihn angehalten hat.
document.addEventListener('pointerup', () => {
  if (ende && audio && audio.state !== 'running') audio.resume().catch(() => {});
});

// iOS hebt die Bildschirmsperre beim Verlassen der App auf, deshalb bei Rückkehr neu anfordern.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { wach = null; return; }
  if (!ende) return;
  if (audio && audio.state !== 'running') audio.resume().catch(() => {});
  pruefen();
  if (ende && !vorbei) wachHalten();
});
