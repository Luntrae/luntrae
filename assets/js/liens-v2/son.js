/* Page de liens, refonte : le son (étape D, cadrage §14).
   Rôle : l'ambiance musicale (Debussy, « Clair de lune », interprété par Laurens Goedhart) et le son d'alerte des
   notifications (une note de kalimba), coupés par défaut. La musique ne se charge qu'à l'activation du son.
   L'enregistrement n'est pas modifié : seulement la lecture en boucle et un fondu à l'activation et à l'arrêt. */

const MUSIQUE = '/assets/audio/liens-v2/clair-de-lune.mp3';
const ALERTE = '/assets/audio/liens-v2/kalimba-sol.mp3';
const VOLUME_MUSIQUE = 0.5;
const VOLUME_ALERTE = 0.25;      // volume bas
const FONDU_ENTREE = 2000;       // millisecondes
const FONDU_SORTIE = 800;

let actif = false;
let musique = null, alerte = null, minuterie = null;

function fondu(audio, vers, duree, fin) {
  clearInterval(minuterie);
  const depart = audio.volume, debut = performance.now();
  minuterie = setInterval(() => {
    const t = Math.min(1, (performance.now() - debut) / duree);
    audio.volume = depart + (vers - depart) * t;
    if (t >= 1) { clearInterval(minuterie); fin?.(); }
  }, 40);
}

/* Active ou coupe le son. Rend le nouvel état ; surRefus est appelé si le navigateur refuse la lecture. */
export function basculerSon(surRefus) {
  actif = !actif;
  if (actif) {
    if (!musique) { musique = new Audio(MUSIQUE); musique.loop = true; musique.preload = 'auto'; }
    musique.volume = 0;
    musique.play().then(() => fondu(musique, VOLUME_MUSIQUE, FONDU_ENTREE)).catch(() => { actif = false; surRefus?.(); });
  } else if (musique) {
    fondu(musique, 0, FONDU_SORTIE, () => musique.pause());
  }
  return actif;
}

export const sonActif = () => actif;

/* La note de kalimba d'une notification, seulement si le son est activé. */
export function jouerAlerte() {
  if (!actif) return;
  alerte ??= Object.assign(new Audio(ALERTE), { volume: VOLUME_ALERTE });
  alerte.currentTime = 0;
  alerte.play().catch(() => {});
}

/* La page passe en arrière-plan : la musique se tait, et reprend au retour si le son est activé. */
document.addEventListener('visibilitychange', () => {
  if (!musique || !actif) return;
  if (document.hidden) musique.pause(); else musique.play().catch(() => {});
});
