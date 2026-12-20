/* Page de liens, refonte : les quêtes et l'enchaînement de la partie.
   Rôle : une machine à états simple, avec la navigation par le courant. Chaque mouvement est déclenché par le
   visiteur, jamais par le jeu : après le lancement, la loutre attend au départ A (étape 0). La rivière coule du départ vers la grotte. On ne saute pas d'étape : « Suivre le courant » (flèche vers le
   haut) avance d'une étape (0 vers 1, 1 vers 2, 2 vers 3), « Remonter le courant » (flèche vers le bas) recule d'une
   étape (3 vers 2, 2 vers 1, 1 vers 0). Toucher le waypoint d'une étape voisine y emmène la loutre ; toucher celui de
   l'étape où elle se trouve ouvre son lien ; toucher un waypoint atténué (étape plus lointaine) ne fait rien. Au clavier : flèches haut et bas, Z, W et S, Entrée pour ouvrir le lien de l'étape, Échap pour le menu. Les quêtes se déclenchent à l'arrivée (Q, grotte G,
   catiche C) ou au passage (écrevisses E, entre l'étape 1 et l'étape 2). Pas d'enchaînement automatique : le
   visiteur avance à son rythme, ou pas du tout ; à l'arrêt, la loutre vit sur place.

   Le monde garde son état pendant toute la visite : une écrevisse mangée ne revient pas, les jauges, le cairn et les
   waypoints atteints restent, même après un retour à l'accueil et un nouveau lancement. La partie est sauvegardée
   pour l'onglet (stockage de session, sans cookie) : après l'ouverture d'un lien puis un retour sur la page, elle
   reprend là où elle était. La sauvegarde s'efface à la fermeture de l'onglet.

   États de la partie : « attente » (la loutre est à l'arrêt sur une étape), « route » (elle se déplace), « quete »
   (une séquence se joue), « retour » (fondu vers l'accueil). La pause (menu ouvert, onglet masqué) arrête la boucle.
   États d'une quête : « a_faire », « faite ». */

import { Vector3 } from 'three';
import { Scene3D, CAP_ACCUEIL } from './scene.js';
import { Hud } from './hud.js';
import { niveauEau } from './monde.js';
import { capVers, avantDuCap, appui, ecartAngle } from './loutre.js';
import { chargerFilm } from './film.js';

const COUP_DE_POUCE = 6;      // secondes sans action à une étape avant le halo sur la flèche vers le haut
const DUREE_FONDU = 500;      // millisecondes, fondus de lancement et de retour
const NOEUDS = { q: 'Q', site: 'G', projets: 'C' };
const ETAPES = [null, 'q', 'site', 'projets']; // étape 0 : le départ A ; les écrevisses sont entre 1 et 2
const NOEUD_ETAPE = ['A', 'Q', 'G', 'C'];
const DEPART = { souffle: 100, faim: 30, sante: 40 };
const APRES_ECREVISSES = { faim: 90, sante: 80 };

const CLE_PARTIE = 'luntrae-liens-v2-partie';   // stockage de session : la partie en cours, pour cet onglet
const CLE_SUCCES = 'luntrae-liens-v2-succes';   // stockage local : les succès débloqués sur cet appareil

const attendreReel = (ms) => new Promise((r) => setTimeout(r, ms));
const adoucir = (t) => t * t * (3 - 2 * t);

/* destinations : la destination active de chaque waypoint (libellé, adresse, bouton, quête, dialogue). */
/* sauvegarde : la partie sauvegardée pour cet onglet, ou null. */
export function creerPartie({ zone, conteneurScene, plan, modeles, film: donneesFilm, contours = true, reperes, menu, textes, destinations, sauvegarde, mobile, mouvementReduit, surRetour, surErreur }) {

  const s3d = new Scene3D(conteneurScene, { mobile, modeles, contours });
  const hud = new Hud(zone, textes, { reperes, plan });
  const { deplacement, monde, pnj, personnages } = s3d;
  const L = personnages.loutre, P = personnages.pnj;
  let film = null;   // étape D : le film de l'étape B joue les trajets et les boucles d'attente (film.js)

  const partie = {
    etat: 'attente',
    etape: 0,            // étape où se trouve la loutre (0 : le départ A)
    vers: null,          // étape visée pendant un trajet
    horloge: 0,
    derniereAction: 0,   // horloge de jeu à la dernière action du visiteur ou à la dernière arrivée
    quetes: {},
    jauges: { ...DEPART },
    jeton: 0,            // change à chaque interruption : une séquence en cours s'arrête si son jeton est périmé
    boucleActive: false,
    pause: false
  };

  /* --- Horloge de jeu : attentes et animations qui s'arrêtent avec la pause ---------------------------- */
  let attentes = [];
  let animations = [];
  const attendre = (secondes) => new Promise((r) => attentes.push({ t: partie.horloge + secondes, r, jeton: partie.jeton }));
  const animer = (duree, fn) => new Promise((r) => animations.push({ debut: partie.horloge, duree, fn, r, jeton: partie.jeton }));
  const reduit = () => mouvementReduit.matches;

  /* --- État du monde, posé une seule fois pour toute la visite ----------------------------------------- */
  partie.quetes = { q: 'a_faire', ecrevisses: 'a_faire', site: 'a_faire', projets: 'a_faire' };
  partie.trouvailles = [];
  partie.visites = [];     // étapes dont le lien a été ouvert : leur quête est accomplie
  partie.aAnnoncer = [];   // quêtes accomplies pas encore annoncées (l'annonce se fait au retour sur la page)
  partie.succesAAnnoncer = false;

  /* Remet le monde dans l'état sauvegardé, sans rejouer les quêtes. */
  function restaurerMonde(s) {
    Object.assign(partie.quetes, s.quetes);
    Object.assign(partie.jauges, s.jauges, { souffle: 100 });
    partie.visites = [...(s.visites || [])];
    partie.aAnnoncer = [...(s.aAnnoncer || [])];
    partie.succesAAnnoncer = !!s.succesAAnnoncer;
    monde.eau.regler((partie.jauges.sante - DEPART.sante) / (APRES_ECREVISSES.sante - DEPART.sante), true);
    if (partie.quetes.ecrevisses === 'faite') monde.ecrevisses.slice(0, 2).forEach((e) => { e.visible = false; });
    if (partie.quetes.projets === 'faite') poserCairn(true);
    // Étapes découvertes (losange d'or), et quêtes accomplies par leur lien ouvert (coche blanche).
    for (const id of ETAPES.slice(1)) if (partie.quetes[id] === 'faite') hud.decouvrir(id, { discret: true });
    for (const id of partie.visites) hud.atteindre(id, { discret: true });
    for (const cle of s.trouvailles || []) ajouterTrouvaille(cle, { discret: true });
  }

  /* Sauvegarde de la partie pour cet onglet. Elle s'efface à la fermeture de l'onglet. */
  function sauver() {
    try {
      sessionStorage.setItem(CLE_PARTIE, JSON.stringify({
        version: 1,
        enJeu: zone.classList.contains('en-jeu') && partie.etat !== 'retour',
        etape: partie.etape,
        cap: deplacement.cap,
        quetes: partie.quetes,
        jauges: { faim: Math.round(partie.jauges.faim), sante: Math.round(partie.jauges.sante) },
        trouvailles: partie.trouvailles,
        visites: partie.visites,
        aAnnoncer: partie.aAnnoncer,
        succesAAnnoncer: partie.succesAAnnoncer
      }));
    } catch { /* stockage indisponible : la partie ne sera pas reprise */ }
  }

  /* Une Trouvaille gagnée : elle entre dans le sac de l'interface et apparaît dans la poche d'arêtes du sac. */
  function ajouterTrouvaille(cle, { discret = false } = {}) {
    if (partie.trouvailles.includes(cle)) return;
    partie.trouvailles.push(cle);
    hud.ajouterTrouvaille(cle, { discret });
    if (L.trouvailles[cle]) L.trouvailles[cle].visible = true;
  }

  /* Un lien ouvert depuis une étape : sa quête est accomplie (journal 1/3, 2/3, 3/3). Le visiteur quitte la page :
     « Quête de berge accomplie » s'affiche à son retour. Les trois liens ouverts débloquent un succès, annoncé de
     même au retour, une seule fois. */
  hud.action.addEventListener('click', () => {
    const id = ETAPES[partie.etape];
    if (id && !partie.visites.includes(id)) {
      partie.visites.push(id);
      partie.aAnnoncer.push(id);
      hud.majProgression(partie.visites);
      hud.atteindre(id);
      if (partie.visites.length === 3 && debloquerSucces('toutes-berges')) partie.succesAAnnoncer = true;
    }
    sauver();
  });

  /* Les quêtes accomplies et le succès qui attendent leur annonce (retour sur la page, ou sur l'onglet). */
  function annoncer() {
    if (!partie.aAnnoncer.length && !partie.succesAAnnoncer) return;
    for (let i = 0; i < partie.aAnnoncer.length; i++) hud.notifier(textes.quete_accomplie);
    if (partie.succesAAnnoncer) hud.notifier(`${textes.succes} : ${textes.succes_toutes_berges}`, 'notification--succes');
    partie.aAnnoncer = [];
    partie.succesAAnnoncer = false;
    sauver();
  }

  /* La loutre revient au départ A, à l'arrêt (au lancement et au retour à l'accueil). */
  function placerAuDepart() {
    partie.jeton++;
    attentes = []; animations = [];
    partie.etat = 'attente';
    partie.interruptible = false;
    partie.etape = 0;
    partie.vers = null;
    partie.ficheSur = null;
    deplacement.placer('A', CAP_ACCUEIL);
    s3d.plan = null;
    reposerPnj(true);
    // Une quête interrompue par « Passer » se rejouera : ses écrevisses et ses galets reprennent leur place.
    if (partie.quetes.ecrevisses !== 'faite') reposerEcrevisses();
    poserCairn(partie.quetes.projets === 'faite');
    personnages.truite.modele.visible = false;
    if (film) { film.placer(0); film.appliquer(0, partie.horloge); }   // les distances des repères redeviennent celles du départ
  }

  /* Les écrevisses sur leurs pierres, entières (la queue de la seconde revient à sa place si la quête a été coupée). */
  function reposerEcrevisses() {
    for (const e of monde.ecrevisses) {
      const queue = e.userData.personnage.queue;
      if (queue.parent !== queue.userData.parentOrigine && queue.userData.parentOrigine) {
        queue.userData.parentOrigine.add(queue);
        queue.position.copy(queue.userData.positionOrigine);
        queue.quaternion.copy(queue.userData.rotationOrigine);
      }
      queue.visible = true;
      e.visible = true;
      e.userData.prise = false;
      e.userData.inerte = false;
      if (e.userData.personnage.actuel) e.userData.personnage.actuel.paused = false;
      e.scale.setScalar(1);
      e.position.copy(e.userData.depart);
      e.rotation.y = e.userData.cap;
    }
  }

  /* Les écrevisses : marche lente sur leur pierre ; à l'approche de la loutre, elles se tournent vers elle et
     lèvent les pinces. */
  function animerEcrevisses(dt, h) {
    monde.ecrevisses.forEach((e, i) => {
      // Le remous qui signale l'écrevisse de loin : il s'élargit et s'efface, puis recommence (fixe en mouvement réduit).
      const r = e.userData.remous;
      if (r) {
        r.visible = e.visible && !e.userData.inerte && !e.userData.prise;
        const u = reduit() ? 0.45 : (h * 0.32 + i * 0.37) % 1;
        r.scale.setScalar(0.55 + 0.75 * u);
        r.material.opacity = 0.32 * Math.sin(Math.PI * u);
      }
      if (!e.visible || e.userData.inerte) return;
      const perso = e.userData.personnage;
      const dx = deplacement.position.x - e.position.x, dz = deplacement.position.z - e.position.z;
      const proche = e.userData.prise || Math.hypot(dx, dz) < 3.2;
      const cap = proche ? capVers(dx, dz) : e.userData.cap + 0.5 * Math.sin(h * 0.25 + i * 2);
      e.rotation.y += ecartAngle(e.rotation.y, cap) * (1 - Math.exp(-dt * (proche ? 4 : 1.5)));
      if (proche) perso.jouer('ecrevisse_pinces', { fondu: 0.35 });
      else perso.jouer('ecrevisse_marche', { fondu: 0.5, vitesse: 0.5 });
    });
  }

  /* La truite saute de temps en temps, au loin, dans la rivière devant la caméra (pas en mouvement réduit). */
  const SAUTS_TRUITE = [[3.9, -4.5], [4.6, 1.5], [1.6, -8.5], [2.4, -14.6], [3.6, -21.2], [2.9, -25]];
  let prochainSaut = 6;
  function animerTruite(h) {
    const t = personnages.truite;
    if (t.modele.visible && t.temps >= t.duree('truite_saut') - 0.02) t.modele.visible = false;
    if (reduit() || h < prochainSaut || t.modele.visible) return;
    prochainSaut = h + 8 + Math.random() * 7;
    const cam = s3d.camera.position;
    const possibles = SAUTS_TRUITE.filter(([x, z]) => {
      const d = Math.hypot(x - cam.x, z - cam.z);
      const p = new Vector3(x, niveauEau(x, z), z).project(s3d.camera);
      return d > 5 && d < 17 && Math.abs(p.x) < 0.75 && Math.abs(p.y) < 0.75 && p.z < 1;
    });
    if (!possibles.length) return;
    const [x, z] = possibles[Math.floor(Math.random() * possibles.length)];
    t.modele.position.set(x, niveauEau(x, z), z);
    t.modele.rotation.y = Math.random() * Math.PI * 2;
    t.modele.visible = true;
    t.jouer('truite_saut', { fondu: 0, boucle: false, relancer: true });
  }

  /* L'autre loutre attend dans l'eau, à sa place, et nage sur place. immediat : sans la ramener en douceur. */
  function reposerPnj(immediat = false) {
    partie.pnjLibre = true;
    if (immediat) { pnj.position.copy(pnj.userData.repos); pnj.rotation.y = pnj.userData.cap; }
    P.jouer('nage', { fondu: immediat ? 0 : 0.6, vitesse: 0.35 });
  }

  /* --- Navigation par le courant ------------------------------------------------------------------------ */
  /* Va à l'étape voisine n (une seule étape d'écart). */
  function allerAEtape(n) {
    if (partie.etat !== 'attente' || partie.pause) return;
    if (n < 0 || n > 3 || Math.abs(n - partie.etape) !== 1) return;
    if (partie.interruptible) interrompre();
    partie.derniereAction = partie.horloge;
    masquerDialogue();
    hud.masquerAction();
    hud.afficherCourant({ avancer: false, reculer: false });
    s3d.plan = null; // la caméra revient au suivi
    partie.vers = n;
    deplacement.contreCourant = n < partie.etape; // revenir, c'est remonter le courant
    majEtats();
    hud.masquerTitre();
    if (film?.partir(partie.etape, n)) partie.etat = 'route';
  }
  const avancer = () => allerAEtape(partie.etape + 1);  // suivre le courant
  const reculer = () => allerAEtape(partie.etape - 1);  // remonter le courant

  /* La fin d'une séquence encore en cours (le nez à nez, le galet qui roule) s'arrête quand le visiteur repart. */
  function interrompre() {
    partie.jeton++;
    partie.interruptible = false;
    deplacement.manuel = false;
    deplacement.clipImpose = null;
    reposerPnj();
  }

  /* Un waypoint touché pendant le jeu (doigt, souris, ou Entrée au clavier sur le waypoint) : celui d'une étape
     voisine y emmène la loutre, celui de l'étape où elle se trouve ouvre son lien, les autres ne font rien. */
  function toucherRepere(id) {
    if (partie.etat !== 'attente') return;
    const n = ETAPES.indexOf(id);
    if (n === partie.etape) { if (!hud.action.hidden) hud.action.click(); }
    else if (Math.abs(n - partie.etape) === 1) allerAEtape(n);
  }

  /* États des waypoints. À l'arrêt, les deux étapes voisines sont actives ; en route, l'étape visée est active (en
     approche sous 5 m). Les autres sont atténuées. Un waypoint atteint garde son état. */
  function majEtats(distances = {}) {
    ETAPES.forEach((id, n) => {
      if (!id) return;
      if (partie.vers !== null) hud.etat(id, n === partie.vers ? (distances[id] < 5 ? 'approche' : 'actif') : 'attenue');
      else hud.etat(id, Math.abs(n - partie.etape) === 1 ? 'actif' : 'attenue');
    });
  }

  /* Flèches du courant : seulement celles qui ont un sens à l'étape en cours, et jamais pendant un trajet. */
  function majCourant() {
    const libre = partie.etat === 'attente';
    hud.afficherCourant({ avancer: libre && partie.etape < 3, reculer: libre && partie.etape > 0 });
  }

  /* Étape D : arrivée au bout d'une tranche du film. La quête du lieu se fait sans chorégraphie de jeu : le film
     l'a déjà montrée ; la partie tient les comptes (quête accomplie, dialogue, bouton, Trouvailles). */
  function arriveeFilm() {
    partie.etape = partie.vers ?? partie.etape;
    partie.vers = null;
    const id = ETAPES[partie.etape];
    if (id) {
      const d = destinations[id];
      const nouvelle = partie.quetes[id] !== 'faite';
      if (id === 'site' && nouvelle) { hud.afficherTitre(textes.titre_site); attendre(2.2).then(() => hud.masquerTitre()); }
      if (id === 'projets' && nouvelle) ajouterTrouvaille('galets');
      partie.quetes[id] = 'faite';
      finirQuete(id, d);
      if (id === 'q') afficherDialogue(d.dialogue || []);
    }
    liberer();
  }
  /* Étape D : les écrevisses, pendant le trajet du Q à la grotte. */
  function ficheEcrevisse() {
    if (partie.quetes.ecrevisses === 'faite') return;
    partie.ficheSur = monde.ecrevisses[0];
  }
  function ecrevisseRetiree() {
    if (partie.quetes.ecrevisses === 'faite') { partie.ficheSur = null; return; }
    partie.quetes.ecrevisses = 'faite';
    // l'écrevisse disparaît dans des ronds dans l'eau, pas d'un coup ; la fiche reste encore un instant
    for (const e of monde.ecrevisses) {
      const p = e.getWorldPosition(new Vector3()), s0 = e.scale.x;
      monde.eau.anneau(p.x, p.z, partie.horloge, 0.6);
      attendre(0.4).then(() => monde.eau.anneau(p.x, p.z, partie.horloge, 0.4));
      animer(1.2, (t) => e.scale.setScalar(s0 * (1 - adoucir(t)))).then(() => { e.visible = false; e.scale.setScalar(s0); });
    }
    attendre(2.2).then(() => { partie.ficheSur = null; });
    varierJauges({ faim: APRES_ECREVISSES.faim, sante: APRES_ECREVISSES.sante });
    ajouterTrouvaille('queue');
    hud.notifier(textes.espece_retiree);
    succes('gardienne', textes.succes_gardienne);
  }
  /* Un succès de plus, gardé sur l'appareil : sa notification, avec sa courte phrase. */
  function succes(nom, texte, delai = 0) {
    if (!texte || !debloquerSucces(nom)) return;
    setTimeout(() => hud.notifier(`${textes.succes} : ${texte}`, 'notification--succes'), delai);
  }

  /* Pendant la fin d'une séquence, le visiteur a de nouveau la main : flèches, waypoints, bouton d'ouverture. S'il
     repart, la fin de la séquence s'arrête (interrompre). */
  function liberer() {
    partie.etat = 'attente';
    partie.interruptible = true;
    partie.derniereAction = partie.horloge;
    majEtats(); majCourant(); sauver();
  }

  /* Le dialogue, et le regard de la caméra qui s'abaisse pour garder la loutre au-dessus de lui (sauf dans un plan de
     quête, cadré pour lui). */
  function afficherDialogue(lignes) { hud.afficherDialogue(lignes); s3d.baisseVisee = lignes.length ? 1.8 : 0; }
  function masquerDialogue() { hud.masquerDialogue(); s3d.baisseVisee = 0; }

  /* --- Outils de placement ------------------------------------------------------------------------------- */
  /* Repère de la loutre pour un cap : avant, droite. Un point (x, z) du modèle (x à droite, -z devant) dans le monde. */
  const droiteDuCap = (cap) => new Vector3(Math.cos(cap), 0, -Math.sin(cap));
  function versMonde(origine, cap, x, y, z) {
    return origine.clone().addScaledVector(droiteDuCap(cap), x).addScaledVector(avantDuCap(cap), -z).setY(origine.y + y);
  }

  /* --- Projets : le cairn de la catiche (galets du jeu), monté ou non selon la quête ; positions mesurées dans le
     repère de la loutre (x à droite, -z devant). */
  const GALETS = {
    porte: [0.144, -0.33],          // le galet à ramasser, sous la gueule (0,6 à 1 s du clip)
    sommet: [-0.286, 0.183, -0.221],// la gueule au-dessus du cairn (2,2 à 2,5 s) : le galet posé au sommet
    roule: [0, -0.215],             // le galet qui roule, devant les pattes avant
    prise: 0.8, pose: 2.25, rouleDebut: 2.9, rouleFin: 5.7
  };

  /* Cap de la loutre à la catiche, et origine de son modèle. */
  function posteCatiche() {
    const c = monde.graphe.positions.C;
    const cap = capVers(monde.pointCairn.x - c.x, monde.pointCairn.z - c.z);
    return { cap, origine: new Vector3(c.x, appui(c.x, c.z).hauteur, c.z) };
  }

  /* Le cairn et les deux galets de jeu à leur place ; fait : le cairn est monté (galet du sommet posé). */
  function poserCairn(fait) {
    const { cap, origine } = posteCatiche();
    const { cairn, galetPorte, galetRoule } = personnages;
    const sommet = cairn.getObjectByName('galet_4');
    const [sx, sy, sz] = GALETS.sommet;
    const haut = versMonde(origine, cap, sx, 0, sz);
    cairn.position.set(haut.x - sommet.position.x, monde.solCatiche, haut.z - sommet.position.z);
    cairn.position.y = appui(haut.x, haut.z).hauteur;
    sommet.visible = fait;
    // Le galet à porter, couché à droite de la loutre (absent une fois posé sur le cairn).
    galetPorte.removeFromParent();
    monde.groupe.add(galetPorte);
    galetPorte.position.copy(versMonde(origine, cap, GALETS.porte[0], 0.014, GALETS.porte[1]));
    galetPorte.rotation.set(0, cap, 0);
    galetPorte.visible = !fait;
    galetRoule.position.copy(versMonde(origine, cap, GALETS.roule[0], 0.018, GALETS.roule[1]));
    galetRoule.rotation.set(0, cap, 0);
    return { cap, origine, haut: haut.setY(origine.y + sy) };
  }

  function finirQuete(id, d) {
    hud.decouvrir(id);
    hud.afficherAction(d.bouton, d.adresse);
  }

  /* Les jauges glissent vers leur nouvelle valeur ; l'eau suit la Santé de la rivière. */
  function varierJauges(cibles) {
    const depart = { ...partie.jauges };
    animer(0.9, (t) => {
      for (const [nom, v] of Object.entries(cibles)) {
        partie.jauges[nom] = depart[nom] + (v - depart[nom]) * adoucir(t);
        hud.regler(nom, partie.jauges[nom]);
      }
    });
    if (cibles.sante !== undefined) monde.eau.regler((cibles.sante - DEPART.sante) / (APRES_ECREVISSES.sante - DEPART.sante));
  }

  /* --- La boucle de jeu ------------------------------------------------------------------------------- */
  let precedent = 0;
  function image(maintenant) {
    try {
      const dt = Math.min(0.05, precedent ? (maintenant - precedent) / 1000 : 0.016);
      precedent = maintenant;
      partie.horloge += dt;
      const h = partie.horloge;

      // Attentes et animations de l'horloge de jeu.
      attentes = attentes.filter((a) => { if (a.jeton !== partie.jeton) return false; if (h >= a.t) { a.r(); return false; } return true; });
      animations = animations.filter((a) => {
        if (a.jeton !== partie.jeton) return false;
        const t = Math.min(1, (h - a.debut) / a.duree);
        a.fn(t);
        if (t >= 1) { a.r(); return false; }
        return true;
      });

      if (film) {
        // Étape D : le film avance ; au bout d'un trajet, l'arrivée à l'étape.
        const evt = film.avancer(dt, reduit());
        if (evt === 'ecrevisse') ficheEcrevisse();
        if (evt === 'retiree' || evt === 'arrivee+retiree') ecrevisseRetiree();
        if (evt?.startsWith('arrivee') && partie.etat === 'route') arriveeFilm();
        else if (partie.etat === 'route') majEtats(distancesActuelles);
      }

      // Souffle : il baisse en plongée et remonte à la surface. La première plongée débloque un succès.
      const profondeur = film ? film.profondeur : 0;
      if (profondeur > 0.25) succes('premier-plongeon', textes.succes_premier_plongeon);
      const souffle = profondeur > 0.25 ? partie.jauges.souffle - 24 * dt : partie.jauges.souffle + 30 * dt;
      partie.jauges.souffle = Math.max(0, Math.min(100, souffle));
      hud.regler('souffle', partie.jauges.souffle, { discret: partie.jauges.souffle >= 99.5 && profondeur <= 0.25 });

      // Les clips de tous les personnages ; les écrevisses, la truite et le PNJ vivent leur vie.
      s3d.animer(dt);
      animerEcrevisses(dt, h);
      animerTruite(h);
      if (partie.pnjLibre) { // le PNJ revient doucement à sa place d'attente
        const k = 1 - Math.exp(-dt * 1.5);
        pnj.position.lerp(pnj.userData.repos, k);
        pnj.rotation.y += ecartAngle(pnj.rotation.y, pnj.userData.cap) * k;
      }

      // Coup de pouce : après 6 s sans action à une étape (départ compris), la flèche vers le haut prend un léger halo.
      hud.coupDePouce(partie.etat === 'attente' && partie.etape < 3 && h - partie.derniereAction >= COUP_DE_POUCE);

      monde.eau.animer(dt, h, !reduit());
      if (film) film.appliquer(dt, h);
      s3d.rendre();
      majInterface();
    } catch (e) {
      surErreur(e);
    }
  }

  /* Silhouette à l'écran d'une loutre, queue comprise : une petite boîte autour de chaque os de son squelette animé
     (au rayon du corps), pour que les libellés des repères ne la chevauchent jamais. */
  const pointOs = new Vector3(), versCamera = new Vector3();
  function boitesEcran(personnage) {
    const m = personnage.modele;
    if (!m.visible || !m.parent) return [];
    personnage.os ??= (() => { let os = []; m.traverse((o) => { if (o.isSkinnedMesh && o.material.name === 'Pelage' && !os.length) os = o.skeleton.bones; }); return os; })();
    const focale = s3d.hauteur / 2 / Math.tan((s3d.camera.fov * Math.PI) / 360);
    const boites = [];
    for (const os of personnage.os) {
      os.getWorldPosition(pointOs);
      const profondeur = versCamera.copy(pointOs).applyMatrix4(s3d.camera.matrixWorldInverse).z;
      if (profondeur > -0.05) continue;
      const p = s3d.projeter(pointOs), r = (0.09 * focale) / -profondeur;
      boites.push({ g: p.x - r, d: p.x + r, h: p.y - r, b: p.y + r });
    }
    return boites;
  }

  /* Repères : position projetée, distance réelle restante, état « en approche » sous 5 m. */
  let distancesActuelles = {};
  function majInterface() {
    const positions = {}, distances = {};
    for (const [id, noeud] of Object.entries(NOEUDS)) {
      positions[id] = s3d.projeter(monde.ancres[id]);
      distances[id] = film ? film.position.distanceTo(monde.ancres[id]) : deplacement.distanceVers(noeud);
    }
    distancesActuelles = distances;
    hud.placerReperes(positions, distances, [...boitesEcran(L), ...boitesEcran(P)]);
    if (partie.ficheSur) {
      const p = s3d.projeter(partie.ficheSur.getWorldPosition(new Vector3()));
      hud.afficherFiche(true, p);
    } else if (!hud.fiche.hidden) hud.afficherFiche(false);
  }

  /* --- Boucle, pause et visibilité ---------------------------------------------------------------------- */
  function demarrerBoucle() {
    if (partie.boucleActive) return;
    partie.boucleActive = true;
    precedent = 0;
    s3d.rendu.setAnimationLoop(image);
  }
  function arreterBoucle() {
    partie.boucleActive = false;
    s3d.rendu.setAnimationLoop(null);
  }
  function suspendre(oui) {
    partie.pause = oui;
    if (oui) arreterBoucle();
    else if (zone.classList.contains('en-jeu') && !document.hidden) demarrerBoucle();
  }
  const surVisibilite = () => {
    if (!zone.classList.contains('en-jeu')) return;
    suspendre(document.hidden || partie.pauseMenu);
    if (!document.hidden) annoncer(); // lien ouvert dans un autre onglet, puis retour sur celui-ci
  };
  document.addEventListener('visibilitychange', surVisibilite);
  const surTaille = () => { s3d.redimensionner(); hud.mesurer(); if (!partie.boucleActive && zone.classList.contains('en-jeu')) s3d.rendre(); };
  const observateur = new ResizeObserver(surTaille);
  observateur.observe(zone);

  /* Toucher dans la scène 3D : un objet de destination envoie la loutre vers lui. */
  conteneurScene.addEventListener('click', (e) => {
    if (!zone.classList.contains('en-jeu')) return;
    const r = conteneurScene.getBoundingClientRect();
    const id = s3d.toucher(e.clientX - r.left, e.clientY - r.top);
    if (id) toucherRepere(id);
  });
  hud.boutonPasser.addEventListener('click', () => retour());
  hud.boutonAvancer.addEventListener('click', () => avancer());
  hud.boutonReculer.addEventListener('click', () => reculer());

  /* Clavier, pendant le jeu : flèche haut, Z ou W pour avancer ; flèche bas ou S pour reculer ; Entrée ouvre le lien
     de l'étape ; Échap ouvre ou ferme le menu pause. Ces touches ne font pas défiler la page. */
  const surTouche = (e) => {
    if (!zone.classList.contains('en-jeu') || e.ctrlKey || e.metaKey || e.altKey) return;
    const touche = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (hud.aideOuverte) { // « Comment jouer » ouvert : Échap ou Entrée le ferment
      if (touche === 'Escape' || touche === 'Enter') { e.preventDefault(); hud.fermerAide(); }
      if (touche === 'ArrowUp' || touche === 'ArrowDown') e.preventDefault();
      return;
    }
    if (touche === 'Escape') { e.preventDefault(); menu.open = !menu.open; if (!menu.open) menu.querySelector('summary').focus(); return; }
    if (menu.open) return;
    const surCommande = e.target.closest?.('button, a, summary');
    if (touche === 'ArrowUp' || touche === 'z' || touche === 'w') { e.preventDefault(); avancer(); }
    else if (touche === 'ArrowDown' || touche === 's') { e.preventDefault(); reculer(); }
    else if (touche === 'Enter' && !surCommande && !hud.action.hidden) { e.preventDefault(); hud.action.click(); }
  };
  document.addEventListener('keydown', surTouche);

  /* --- Lancement et retour -------------------------------------------------------------------------------- */
  /* reprise : la partie sauvegardée à reprendre (retour sur la page dans le même onglet), ou null. */
  async function lancer({ reprise = null } = {}) {
    zone.scrollTop = 0;
    // La zone de jeu revient en haut de l'écran si le visiteur avait fait défiler la page.
    if (Math.abs(zone.getBoundingClientRect().top) > 1) zone.scrollIntoView({ block: 'start', behavior: 'instant' });
    if (!film) {
      film = await chargerFilm(s3d, donneesFilm);
      // les repères au-dessus des étapes du film
      ETAPES.forEach((id, n) => { if (id) monde.ancres[id].copy(film.places[n]); });
    }
    film.ecrevisseFaite = partie.quetes.ecrevisses === 'faite';   // l'arrêt devant l'écrevisse : au premier passage seulement
    placerAuDepart();
    if (reprise?.etape > 0) {
      partie.etape = reprise.etape;
      deplacement.placer(NOEUD_ETAPE[reprise.etape], reprise.cap || 0);
      film.placer(reprise.etape);
    }
    partie.horloge = 0;
    partie.derniereAction = 0;
    s3d.redimensionner();
    s3d.cadrerAccueil();
    await s3d.precompiler();
    s3d.rendre();
    hud.mesurer();
    majInterface();
    hud.montrer(true);
    zone.classList.add('en-jeu');
    // les repères quittent la liste de l'accueil pour le décor : leurs tailles se mesurent de nouveau, dans le jeu
    hud.largeurs = {};
    majInterface();
    demarrerBoucle();
    if (reprise) {
      // Reprise : ni « Comment jouer » ni lancement à refaire ; l'étape se présente telle qu'elle était.
      accueillirRetour();
      presenterEtape();
      sauver();
      return;
    }
    premiereVisite();
    // Noctambule (succès caché) : jouer entre 21 h et 6 h, à l'heure du visiteur
    const heure = new Date().getHours();
    if (heure >= 21 || heure < 6) succes('noctambule', textes.succes_noctambule, 4000);
    // Au premier lancement sur cet appareil, l'écran « Comment jouer » s'affiche avant le départ.
    if (!aideVue()) { await afficherAide(); marquerAideVue(); }
    // La loutre attend au départ : le premier « Suivre le courant » l'emmènera à l'étape 1.
    partie.derniereAction = partie.horloge;
    if (zone.classList.contains('en-jeu') && partie.etat === 'attente') presenterEtape();
    sauver();
  }

  /* L'étape où se trouve la loutre, présentée sans rejouer sa quête : bouton d'ouverture, dialogue, flèches.
     Au départ A (étape 0), seules les flèches et les waypoints. */
  function presenterEtape() {
    const id = ETAPES[partie.etape];
    if (id) {
      const d = destinations[id];
      hud.afficherAction(d.bouton, d.adresse);
      if (id === 'q') afficherDialogue(d.dialogue || []);
    }
    majEtats();
    majCourant();
  }

  /* Au retour sur la page : « Te revoilà ! », puis la quête accomplie par le lien ouvert (et le succès, s'il vient
     de se débloquer). */
  function accueillirRetour() {
    hud.notifier(textes.revoila);
    annoncer();
    sauver();
  }

  /* --- Comment jouer ----------------------------------------------------------------------------------------- */
  const CLE_AIDE = 'luntrae-liens-v2-comment-jouer';
  const aideVue = () => { try { return localStorage.getItem(CLE_AIDE) === 'vu'; } catch { return false; } };
  const marquerAideVue = () => { try { localStorage.setItem(CLE_AIDE, 'vu'); } catch { /* stockage indisponible : l'écran s'affichera de nouveau */ } };
  // Le texte s'adapte au type de pointeur (pas à la taille de l'écran) : flèches à l'écran au doigt, clavier sinon.
  const afficherAide = () => hud.ouvrirAide(window.matchMedia('(pointer: coarse)').matches);

  async function retour() {
    if (partie.etat === 'retour') return;
    partie.etat = 'retour';
    partie.jeton++;
    hud.voiler(true);
    await attendreReel(DUREE_FONDU);
    arreterBoucle();
    placerAuDepart();
    partie.etat = 'retour';
    s3d.cadrerAccueil();
    majInterface(); // les distances des waypoints redeviennent celles du départ
    hud.montrer(false);
    hud.masquerAction();
    masquerDialogue();
    hud.afficherFiche(false);
    hud.fermerPanneaux();
    hud.fermerAide();
    hud.afficherCourant({ avancer: false, reculer: false });
    for (const a of reperes) { delete a.dataset.bord; a.classList.remove('repere--haut-jeu'); hud.etat(a.dataset.destination, 'repos'); }
    zone.classList.remove('en-jeu');
    hud.voiler(false);
    partie.etat = 'attente';
    sauver();
    surRetour();
  }

  /* Succès, gardés sur l'appareil, sans cookie. Rend vrai si le succès vient d'être débloqué. */
  function lireSucces() {
    try { return JSON.parse(localStorage.getItem(CLE_SUCCES) || '[]'); } catch { return []; }
  }
  function debloquerSucces(nom) {
    const succes = lireSucces();
    if (succes.includes(nom)) return false;
    try { localStorage.setItem(CLE_SUCCES, JSON.stringify([...succes, nom])); } catch { /* stockage indisponible : le succès pourra s'afficher de nouveau */ }
    hud.majSucces(LISTE_SUCCES, [...succes, nom]);
    return true;
  }
  // Tous les succès, dans l'ordre de l'onglet Succès du journal
  const LISTE_SUCCES = [
    { nom: 'premiere-visite', texte: textes.succes_premiere_visite },
    { nom: 'premier-plongeon', texte: textes.succes_premier_plongeon },
    { nom: 'gardienne', texte: textes.succes_gardienne },
    { nom: 'toutes-berges', texte: textes.succes_toutes_berges },
    { nom: 'noctambule', texte: textes.succes_noctambule, cache: true }
  ];

  function premiereVisite() {
    if (debloquerSucces('premiere-visite')) setTimeout(() => hud.notifier(`${textes.succes} : ${textes.succes_premiere_visite}`, 'notification--succes'), 1200);
  }

  // La sauvegarde est aussi faite quand la page est quittée (lien, onglet fermé, retour arrière).
  window.addEventListener('pagehide', sauver);

  // L'état du monde, une fois toutes les fonctions et constantes de la partie en place.
  monde.eau.regler(0, true);
  hud.preparer(ETAPES.slice(1).map((id) => ({ id, libelle: destinations[id].quete })));
  if (sauvegarde) restaurerMonde(sauvegarde);
  for (const nom of Object.keys(DEPART)) hud.regler(nom, partie.jauges[nom], { discret: true });
  hud.majProgression(partie.visites);
  hud.majSucces(LISTE_SUCCES, lireSucces());

  return {
    lancer,
    retour,
    commentJouer: () => afficherAide(),
    revenir: () => accueillirRetour(),   // page restaurée depuis le cache du navigateur
    toucherRepere,
    pause(oui) { partie.pauseMenu = oui; suspendre(oui || document.hidden); },
    get enJeu() { return zone.classList.contains('en-jeu'); },
    detruire() {
      arreterBoucle();
      observateur.disconnect();
      document.removeEventListener('visibilitychange', surVisibilite);
      document.removeEventListener('keydown', surTouche);
      window.removeEventListener('pagehide', sauver);
      hud.detruire();
      s3d.detruire();
      zone.classList.remove('en-jeu');
    }
  };
}

function ecart(a, b) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }
