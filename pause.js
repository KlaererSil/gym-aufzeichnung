// Pausentimer: Zeit, Ton und wacher Bildschirm. Die Anzeige liegt in app.js.
let ende = 0;       // Zeitpunkt, an dem die Pause vorbei ist, 0 bedeutet kein Timer
let vorbei = false;
let takt = null;
let anzeigen = () => {};
let audio = null;
let wach = null;

// Muss direkt beim Antippen laufen, sonst erlaubt iOS später keinen Ton.
export function tonVorbereiten() {
  try {
    // "ambient" lässt laufende Musik weiterspielen. Der Lautlos-Modus schaltet den Ton dann mit ab.
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    audio ??= new AudioContext();
    if (audio.state !== 'running') audio.resume().catch(() => {});
  } catch { audio = null; }
}

// iOS hält den Ton nach einer Weile Stille an. Dann erst wieder starten, aber nicht zu spät klingeln.
async function ton() {
  if (!audio) return;
  const frist = Date.now() + 3000;
  if (audio.state !== 'running') await audio.resume().catch(() => {});
  if (audio.state !== 'running' || Date.now() > frist) return;
  for (const [versatz, hoehe] of [[0, 880], [0.25, 880], [0.5, 1175]]) {
    const start = audio.currentTime + versatz, klang = audio.createOscillator(), laut = audio.createGain();
    klang.frequency.value = hoehe;
    laut.gain.setValueAtTime(0.0001, start);
    laut.gain.exponentialRampToValueAtTime(0.5, start + 0.02);
    laut.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
    klang.connect(laut).connect(audio.destination);
    klang.start(start);
    klang.stop(start + 0.22);
  }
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

export function starten(sekunden, callback) {
  beenden();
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
