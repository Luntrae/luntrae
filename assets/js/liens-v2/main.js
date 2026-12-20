/* Page de liens, refonte : point d'entrée.
   Rôle : l'accueil (déjà complet en HTML), le préchargement du jeu et les états de la page.
   La page ne dépend pas de ce script : sans lui, ou s'il échoue, les trois liens restent en place et fonctionnent.

   États de la page : « accueil » (image fixe, les waypoints ouvrent directement leur destination),
   « chargement » (le visiteur a lancé le jeu avant la fin du préchargement), « jeu » (toucher un waypoint envoie
   la loutre), « indisponible » (pas d'affichage 3D ou erreur : l'accueil reste, le bouton de lancement disparaît). */

const zone = document.getElementById('zone-jeu');
const conteneurScene = document.getElementById('scene');
const plan = zone?.querySelector('.plan');
const reperes = zone ? [...zone.querySelectorAll('.repere')] : [];
const invitation = zone?.querySelector('.invitation');
const menu = document.querySelector('.menu');
const chargement = zone?.querySelector('.chargement');
const barre = chargement?.querySelector('.chargement__barre span');
const boutonLancerMenu = menu?.querySelector('.menu__lancer');
const boutonReprendre = menu?.querySelector('.menu__reprendre');
const boutonAide = menu?.querySelector('.menu__aide');

const mouvementReduit = window.matchMedia('(prefers-reduced-motion: reduce)');
const economieDonnees = navigator.connection?.saveData === true;
const mobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 760;
// Les contours encrés coûtent environ 3 ms par image sur un téléphone lent : ils sont retirés en économie de données
// et sur les appareils lents (peu de cœurs ou peu de mémoire), sans rien changer d'autre.
const appareilLent = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4;
const contours = !economieDonnees && !appareilLent;

let etat = 'accueil';
let partie = null;
let donnees = null;
let promesseModules = null;
let avancement = 0;

/* --- La partie sauvegardée pour cet onglet (stockage de session, sans cookie), s'il y en a une. ---------------- */
let sauvegarde = null;
try {
  const brut = JSON.parse(sessionStorage.getItem('luntrae-liens-v2-partie'));
  if (brut?.version === 1) sauvegarde = brut;
} catch { sauvegarde = null; }

/* --- L'affichage 3D est-il possible ? On essaie de créer un contexte, puis on le libère aussitôt. ----------- */
function webglDisponible() {
  try {
    const toile = document.createElement('canvas');
    const ctx = toile.getContext('webgl2') || toile.getContext('webgl');
    if (!ctx) return false;
    ctx.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/* --- Les destinations : le fichier de données règle le repère du Q selon la variante active. ------------- */
const promesseDonnees = fetch('/assets/data/liens-v2-destinations.json')
  .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`destinations : ${r.status}`))))
  .then((d) => { donnees = d; appliquerDestinations(d); return d; });

/* Variante active de la première quête ; repli sur la première variante complète si elle n'a pas d'adresse. */
function varianteActive(destination) {
  if (!destination.variantes) return destination;
  const v = destination.variantes.find((x) => x.identifiant === destination.variante_active);
  if (v?.adresse) return v;
  console.warn('Variante de la première quête sans adresse : repli sur la première variante complète.');
  return destination.variantes.find((x) => x.adresse);
}

/* Destinations actives, par identifiant (q, site, projets). */
const destinationsActives = (d) => Object.fromEntries(d.destinations.map((dest) => [dest.identifiant, varianteActive(dest)]));

function appliquerDestinations(d) {
  for (const [id, v] of Object.entries(destinationsActives(d))) {
    if (!v?.adresse) continue;
    for (const lien of document.querySelectorAll(`[data-destination="${id}"]`)) {
      lien.href = v.adresse;
      const titre = lien.querySelector('.repere__titre');
      if (titre) titre.textContent = v.libelle; else lien.textContent = v.libelle;
    }
  }
}

/* --- Préchargement : les modules du jeu et les deux fichiers 3D (la loutre, les petits éléments), téléchargés en
   même temps. L'avancement suit les octets reçus des fichiers 3D et l'arrivée des modules. ----------------------- */
const FICHIERS_3D = ['/assets/3d/liens-v2/loutre.glb', '/assets/3d/liens-v2/petits.glb', '/assets/3d/liens-v2/film.glb'];
const POIDS_3D = [542000, 220000, 3180000];          // octets, si le serveur ne donne pas la taille
const PART_MODULES = 0.4;                   // part des modules (Three.js surtout) dans la barre

async function telecharger(url, i, recus) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} : ${r.status}`);
  const total = Number(r.headers.get('Content-Length')) || POIDS_3D[i];
  if (!r.body?.getReader) { const b = await r.arrayBuffer(); recus[i] = total; return b; }
  const lecteur = r.body.getReader();
  const morceaux = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    morceaux.push(value);
    n += value.length;
    recus[i] = Math.min(n, total);
    majAvancement();
  }
  const octets = new Uint8Array(n);
  let k = 0;
  for (const m of morceaux) { octets.set(m, k); k += m.length; }
  return octets.buffer;
}

let modulesPrets = 0;
const recus = [0, 0, 0];
function majAvancement() {
  const fichiers = recus.reduce((a, b) => a + b, 0) / POIDS_3D.reduce((a, b) => a + b, 0);
  avancer(0.04 + PART_MODULES * modulesPrets + (0.96 - PART_MODULES) * Math.min(1, fichiers));
}

function precharger() {
  if (!promesseModules) {
    promesseModules = (async () => {
      avancer(0.04);
      const octets = Promise.all(FICHIERS_3D.map((url, i) => telecharger(url, i, recus)));
      octets.catch(() => {});
      // étape D : les caméras du film (le chemin de la caméra est dégagé avant la construction du monde)
      const cameras = fetch('/assets/3d/liens-v2/cameras.json').then((r) => r.json());
      cameras.catch(() => {});
      await import('three');               // la bibliothèque 3D : l'essentiel du poids des modules
      modulesPrets = 0.8; majAvancement();
      const [quetes, , , personnages] = await Promise.all([import('./quetes.js'), import('./scene.js'), import('./hud.js'), import('./personnages.js')]);
      modulesPrets = 1; majAvancement();
      const [loutre, petits, film] = await octets;
      const modeles = await personnages.lireModeles({ loutre, petits });
      const cams = await cameras;
      const { definirDegagements } = await import('./monde.js');
      definirDegagements([...cams.cameras.paysage, ...cams.cameras.portrait].filter((_, i) => i % 4 === 0).map((c) => [c[0], c[2]]));
      avancer(1);
      return { quetes, modeles, film: { octets: film, cams } };
    })();
    promesseModules.catch(() => {});
  }
  return promesseModules;
}

function avancer(v) {
  avancement = v;
  if (barre) barre.style.transform = `scaleX(${v})`;
}

/* L'invitation passe de « Le mini-jeu se charge… » à « Toucher pour lancer ». */
function marquerPret() {
  if (!invitation?.isConnected) return;
  invitation.classList.remove('invitation--chargement');
  invitation.querySelector('.invitation__attente').hidden = true;
  invitation.querySelector('.invitation__pret').hidden = false;
}

/* Le préchargement attend que l'accueil soit affiché et que le navigateur soit inactif. Quand le jeu est prêt,
   l'invitation le dit ; s'il ne peut pas se charger, la page se replie sur son accueil.
   En mode économie de données, rien n'est préchargé : le jeu ne se charge qu'au toucher de « lancer ». */
function prechargerQuandInactif() {
  if (economieDonnees) return;
  const lancerPrechargement = () => precharger().then(() => promesseDonnees).then(marquerPret).catch(echec);
  if ('requestIdleCallback' in window) requestIdleCallback(lancerPrechargement, { timeout: 2500 });
  else setTimeout(lancerPrechargement, 600);
}

/* --- Lancement du jeu ---------------------------------------------------------------------------------- */
/* reprise : vrai pour reprendre la partie sauvegardée de cet onglet (retour sur la page après un lien). */
async function lancer({ reprise = false } = {}) {
  if (etat !== 'accueil') return;
  etat = 'chargement';
  invitation.hidden = true;
  if (boutonLancerMenu) boutonLancerMenu.hidden = true;
  if (menu?.open) menu.open = false;
  const pret = avancement >= 1 && donnees;
  const minuterie = setTimeout(() => { if (!pret) chargement.hidden = false; }, pret ? 0 : 120);
  try {
    const { quetes, modeles, film } = await precharger();
    const d = await promesseDonnees;
    if (!partie) {
      partie = quetes.creerPartie({
        zone, conteneurScene, plan, modeles, film, contours, reperes, menu, textes: d.interface, destinations: destinationsActives(d), sauvegarde, mobile, mouvementReduit,
        surRetour: () => { etat = 'accueil'; invitation.hidden = false; if (boutonReprendre) boutonReprendre.hidden = true; if (boutonAide) boutonAide.hidden = true; },
        surErreur: echec
      });
    }
    clearTimeout(minuterie);
    chargement.hidden = true;
    await partie.lancer({ reprise: reprise ? sauvegarde : null });
    etat = 'jeu';
    if (boutonReprendre) boutonReprendre.hidden = false;
    if (boutonAide) boutonAide.hidden = false;
  } catch (erreur) {
    clearTimeout(minuterie);
    echec(erreur);
  }
}

/* --- Repli : l'accueil reste affiché, les trois liens marchent, le bouton de lancement disparaît. --------- */
function echec(erreur) {
  if (etat === 'indisponible') return;
  console.warn('Jeu indisponible : la page reste sur son accueil.', erreur);
  etat = 'indisponible';
  try { partie?.detruire(); } catch { /* rien de plus à défaire */ }
  partie = null;
  conteneurScene.replaceChildren();
  zone.classList.remove('en-jeu');
  zone.classList.add('sans-jeu');
  if (chargement) chargement.hidden = true;
  if (invitation) invitation.remove();
  boutonLancerMenu?.remove();
  boutonReprendre?.remove();
  boutonAide?.remove();
  for (const a of reperes) { a.removeAttribute('data-bord'); a.dataset.etat = ['atteint', 'decouvert'].includes(a.dataset.etat) ? a.dataset.etat : 'repos'; }
}

/* --- Mise en route ------------------------------------------------------------------------------------- */
if (zone && conteneurScene && plan && invitation && chargement) {
  if (!webglDisponible()) {
    echec(new Error('WebGL indisponible'));
  } else {
    invitation.hidden = false;
    // En économie de données, rien ne se charge d'avance : l'invitation propose tout de suite de lancer,
    // et l'attente habillée prend le relais au toucher.
    if (economieDonnees) marquerPret();
    invitation.querySelector('.invitation__lancer').addEventListener('click', () => lancer());
    // « Passer l'animation » : l'invitation s'efface, les waypoints restent seuls. Le menu permet de lancer plus tard.
    invitation.querySelector('.invitation__passer').addEventListener('click', () => {
      invitation.hidden = true;
      if (boutonLancerMenu) boutonLancerMenu.hidden = false;
    });
    boutonLancerMenu?.addEventListener('click', () => lancer());
    boutonReprendre?.addEventListener('click', () => { menu.open = false; });
    boutonAide?.addEventListener('click', () => { menu.open = false; partie?.commentJouer(); });
    // Le son (coupé par défaut) : la musique ne se charge qu'à l'activation
    const boutonSon = menu?.querySelector('.menu__son');
    if (boutonSon) {
      boutonSon.disabled = false;
      boutonSon.addEventListener('click', async () => {
        const { basculerSon } = await import('./son.js');
        const afficher = (actif) => { boutonSon.setAttribute('aria-pressed', String(actif)); boutonSon.textContent = actif ? 'Son : activé' : 'Son : coupé'; };
        afficher(basculerSon(() => afficher(false)));
      });
    }

    // Pendant le jeu, toucher un waypoint envoie la loutre : le lien n'est pas suivi à ce moment-là.
    for (const a of reperes) {
      a.addEventListener('click', (e) => {
        if (etat !== 'jeu' || !partie?.enJeu) return;
        e.preventDefault();
        partie.toucherRepere(a.dataset.destination);
      });
    }
    // Le menu ouvert met le jeu en pause.
    menu?.addEventListener('toggle', () => { if (etat === 'jeu') partie?.pause(menu.open); });

    // Retour sur la page dans le même onglet : la partie en cours reprend là où elle était, sans relancer ;
    // si le visiteur était revenu à l'accueil, les étapes découvertes gardent leur losange d'or, et celles dont le
    // lien a été ouvert leur coche.
    if (sauvegarde?.enJeu) {
      invitation.hidden = true;
      lancer({ reprise: true });
    } else if (sauvegarde) {
      for (const a of reperes) {
        const id = a.dataset.destination;
        if (sauvegarde.visites?.includes(id)) { a.dataset.etat = 'atteint'; a.classList.add('repere--reduit'); }
        else if (sauvegarde.quetes?.[id] === 'faite') a.dataset.etat = 'decouvert';
      }
    }
    // Page restaurée telle quelle depuis le cache du navigateur (bouton retour) : la partie est intacte, on l'accueille.
    window.addEventListener('pageshow', (e) => { if (e.persisted && etat === 'jeu' && partie?.enJeu) partie.revenir(); });

    if (document.readyState === 'complete') prechargerQuandInactif();
    else window.addEventListener('load', prechargerQuandInactif, { once: true });
  }
  promesseDonnees.catch((e) => console.warn('Destinations non lues : les liens de la page restent ceux du HTML.', e));
}
