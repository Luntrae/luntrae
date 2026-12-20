/* Page de liens, refonte : l'interface de jeu, affichée par-dessus la scène.
   Rôle : jauges, repères de destination (waypoints), journal des quêtes, fiche ennemi, boîte de dialogue,
   bouton d'ouverture, Trouvailles, notifications et voile de transition.
   Tous ses textes sont en HTML, jamais dans les images, et viennent du fichier des destinations.

   Les repères sont les liens de l'accueil eux-mêmes (balises <a> de la page) : pendant le jeu, ce module les
   déplace à la position projetée de leur destination ; hors du jeu, ils reprennent leur place sur l'image. */

import { jouerAlerte } from './son.js';

const DUREE_JAUGE_VISIBLE = 2600;   // millisecondes pendant lesquelles une jauge reste pleinement affichée
const DUREE_NOTIFICATION = 3200;
const MARGES = { gauche: 52, droite: 52, haut: 96, bas: 120 }; // bords où s'accrochent les repères hors de l'écran
const NOTIFICATIONS_VISIBLES = 2;   // au plus, à la fois ; les suivantes attendent leur tour
const HAUTEUR_NOTIFICATION = 32;    // pixels, voir .notification dans la page
const ECART_NOTIFICATIONS = 6;
const ACCROCHE_REPERE = 20;         // le point d'un repère est à 20 px du haut de son élément
const HAUTEUR_REPERE = 60;          // hauteur d'un repère (losange, titre, distance), pour le placer sous la zone du haut

/* Petites icônes provisoires, au trait. */
const ICONES = {
  souffle: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="6" cy="10" r="3.2"/><circle cx="11.2" cy="5.2" r="2"/><circle cx="12" cy="11.5" r="1.2"/></svg>',
  faim: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 8c2.5-3.2 6.5-3.2 9 0-2.5 3.2-6.5 3.2-9 0Z"/><path d="M11 8l3-2.4v4.8Z"/></svg>',
  sante: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 6c1.6-1.4 3.2-1.4 4.8 0s3.2 1.4 4.8 0 3.2-1.4 3.4 0"/><path d="M1.5 10.5c1.6-1.4 3.2-1.4 4.8 0s3.2 1.4 4.8 0 3.2-1.4 3.4 0"/></svg>',
  haut: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15.5 12 8.5l7 7"/></svg>',
  bas: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8.5 12 15.5l7-7"/></svg>',
  sac: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h14l-1.2 10.5a1.5 1.5 0 0 1-1.5 1.3H7.7a1.5 1.5 0 0 1-1.5-1.3Z"/><path d="M8.5 9V7a3.5 3.5 0 0 1 7 0v2"/><circle cx="12" cy="14" r="2"/></svg>',
  galets: '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="18" rx="6" ry="2.6"/><ellipse cx="12" cy="12.6" rx="4.6" ry="2.2"/><ellipse cx="12" cy="7.8" rx="3.2" ry="1.8"/></svg>',
  queue: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h7l-1 3h-5Z"/><path d="M7 9h5l-1 3H8Z"/><path d="M8 12h3l1 6-3 1.5L6 18Z"/></svg>'
};

const creer = (balise, classe, texte) => {
  const e = document.createElement(balise);
  if (classe) e.className = classe;
  if (texte !== undefined) e.textContent = texte;
  return e;
};

/* Mots du dialogue affichés tels quels mais lus autrement par les lecteurs d'écran (jeu de mots). */
const LECTURES = { 'Sal(o)utre': 'Salut' };
function ligneDialogue(texte) {
  const p = creer('p', 'dialogue__ligne');
  let reste = texte;
  for (const [affiche, lu] of Object.entries(LECTURES)) {
    const k = reste.indexOf(affiche);
    if (k < 0) continue;
    const vu = creer('span', '', affiche); vu.setAttribute('aria-hidden', 'true');
    p.append(reste.slice(0, k), vu, creer('span', 'sr-only', lu));
    reste = reste.slice(k + affiche.length);
  }
  p.append(reste);
  // à l'affichage, la ponctuation double reste avec le mot qui la précède (pas de « ? » seul en début de ligne)
  for (const n of p.childNodes) if (n.nodeType === 3) n.textContent = n.textContent.replace(/ ([?!:;])/g, '\u00a0$1');
  return p;
}

export class Hud {
  constructor(zone, textes, { reperes, plan }) {
    this.zone = zone;
    this.textes = textes;
    this.plan = plan;
    this.reperes = Object.fromEntries(reperes.map((a) => [a.dataset.destination, a]));
    this.minuteries = {};

    const racine = creer('div', 'hud');
    racine.id = 'hud';
    racine.hidden = true;

    /* Les jauges, en haut à gauche. */
    this.jauges = {};
    const jauges = creer('div', 'jauges');
    jauges.setAttribute('role', 'group');
    jauges.setAttribute('aria-label', 'Jauges');
    for (const nom of ['souffle', 'faim', 'sante']) {
      const j = creer('div', 'jauge');
      j.dataset.jauge = nom;
      j.innerHTML = ICONES[nom];
      j.append(creer('span', 'jauge__nom', textes.jauges[nom]));
      const barre = creer('span', 'jauge__barre');
      barre.setAttribute('role', 'meter');
      barre.setAttribute('aria-label', textes.jauges[nom]);
      barre.setAttribute('aria-valuemin', '0');
      barre.setAttribute('aria-valuemax', '100');
      const remplissage = creer('span', 'jauge__remplissage');
      barre.append(remplissage);
      j.append(barre);
      jauges.append(j);
      this.elementJauges = jauges;
      this.jauges[nom] = { element: j, barre, remplissage, valeur: null };
    }

    /* Le journal des Quêtes de berge, en haut à droite, replié. */
    const journal = creer('div', 'journal');
    this.boutonJournal = creer('button', 'journal__bouton bouton-hud', textes.journal);
    this.boutonJournal.type = 'button';
    this.boutonJournal.setAttribute('aria-expanded', 'false');
    this.boutonJournal.setAttribute('aria-controls', 'journal-liste');
    // Le panneau du journal a deux onglets : les Quêtes de berge et les Succès.
    this.panneauJournal = creer('div', 'journal__liste');
    this.panneauJournal.id = 'journal-liste';
    this.panneauJournal.hidden = true;
    const onglets = creer('div', 'journal__onglets');
    onglets.setAttribute('role', 'tablist');
    this.listeJournal = creer('ol', 'journal__quetes');
    this.listeSucces = creer('div', 'journal__succes');
    this.ongletsJournal = [[textes.journal, this.listeJournal], [textes.succes_onglet || textes.succes, this.listeSucces]].map(([nom, panneau], i) => {
      const o = creer('button', 'journal__onglet', nom);
      o.type = 'button'; o.id = `journal-onglet-${i}`; o.setAttribute('role', 'tab');
      panneau.id = `journal-panneau-${i}`; panneau.setAttribute('role', 'tabpanel'); panneau.setAttribute('aria-labelledby', o.id);
      o.setAttribute('aria-controls', panneau.id);
      o.addEventListener('click', () => this.choisirOnglet(i));
      // flèches gauche et droite : d'un onglet à l'autre, au clavier
      o.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault(); e.stopPropagation(); this.choisirOnglet(1 - i, true);
      });
      onglets.append(o);
      return { o, panneau };
    });
    this.panneauJournal.append(onglets, this.listeJournal, this.listeSucces);
    this.choisirOnglet(0);
    this.lignesJournal = {};
    journal.append(this.boutonJournal, this.panneauJournal);
    this.boutonJournal.addEventListener('click', () => this.basculer(this.boutonJournal, this.panneauJournal));

    /* La fiche ennemi : une étiquette d'interface accrochée près de l'écrevisse. */
    this.fiche = creer('div', 'etiquette-ennemi');
    this.fiche.hidden = true;
    this.fiche.append(creer('span', 'etiquette-ennemi__nom', textes.fiche_nom), creer('span', 'etiquette-ennemi__mention', textes.fiche_mention));

    /* Le titre d'un lieu (LUNTRAE.fr à l'entrée de la grotte). */
    this.titreLieu = creer('p', 'titre-lieu');
    this.titreLieu.hidden = true;

    /* En bas : la boîte de dialogue, puis la rangée Passer, bouton d'ouverture, sac. Les flèches du courant sont
       empilées à droite, au-dessus du sac, dans la zone du pouce. */
    const bas = creer('div', 'hud__bas');
    this.dialogue = creer('section', 'dialogue');
    this.dialogue.setAttribute('aria-label', 'Dialogue');
    this.dialogue.setAttribute('aria-live', 'polite');
    this.dialogue.hidden = true;
    // Flèche vers le haut : « Suivre le courant » (avancer). Flèche vers le bas : « Remonter le courant » (reculer).
    // Le libellé est porté par aria-label et par une infobulle au survol de la souris.
    const fleches = creer('div', 'fleches');
    const fleche = (sens, libelle) => {
      const b = creer('button', `fleche fleche--${sens}`);
      b.type = 'button';
      b.hidden = true;
      b.setAttribute('aria-label', libelle);
      b.innerHTML = ICONES[sens];
      const bulle = creer('span', 'fleche__bulle', libelle);
      bulle.setAttribute('aria-hidden', 'true');
      b.append(bulle);
      fleches.append(b);
      return b;
    };
    this.boutonAvancer = fleche('haut', textes.suivre_courant);
    this.boutonReculer = fleche('bas', textes.remonter_courant);
    const rangee = creer('div', 'hud__rangee');
    this.boutonPasser = creer('button', 'passer bouton-hud', textes.passer);
    this.boutonPasser.type = 'button';
    this.action = creer('a', 'action');
    this.action.hidden = true;
    const sac = creer('div', 'sac');
    this.boutonSac = creer('button', 'sac__bouton bouton-hud');
    this.boutonSac.type = 'button';
    this.boutonSac.innerHTML = ICONES.sac;
    this.boutonSac.append(creer('span', 'sac__nom', textes.trouvailles));
    this.boutonSac.setAttribute('aria-expanded', 'false');
    this.boutonSac.setAttribute('aria-controls', 'trouvailles');
    this.cases = creer('ul', 'sac__cases');
    this.cases.id = 'trouvailles';
    this.cases.hidden = true;
    this.cases.setAttribute('aria-label', textes.trouvailles);
    sac.append(this.cases, this.boutonSac);
    this.boutonSac.addEventListener('click', () => this.basculer(this.boutonSac, this.cases));
    rangee.append(this.boutonPasser, this.action, sac);
    bas.append(this.dialogue, rangee);

    /* Les notifications, annoncées poliment aux lecteurs d'écran. */
    this.notifications = creer('div', 'notifications');
    this.notifications.setAttribute('role', 'status');
    this.notifications.setAttribute('aria-live', 'polite');

    /* L'écran « Comment jouer » : deux ou trois lignes adaptées à l'appareil, et un bouton pour le fermer. */
    const cj = textes.comment_jouer;
    this.panneauAide = creer('section', 'comment-jouer');
    this.panneauAide.hidden = true;
    this.panneauAide.setAttribute('role', 'dialog');
    this.panneauAide.setAttribute('aria-labelledby', 'comment-jouer-titre');
    const titreAide = creer('h2', 'comment-jouer__titre', cj.titre);
    titreAide.id = 'comment-jouer-titre';
    this.aideAppareil = creer('p', 'comment-jouer__appareil');
    this.boutonFermerAide = creer('button', 'comment-jouer__fermer bouton-hud', cj.fermer);
    this.boutonFermerAide.type = 'button';
    this.panneauAide.append(titreAide, creer('p', 'comment-jouer__texte', cj.texte), this.aideAppareil, this.boutonFermerAide);
    this.boutonFermerAide.addEventListener('click', () => this.fermerAide());

    racine.append(jauges, journal, this.fiche, this.titreLieu, bas, fleches, this.notifications, this.panneauAide);
    this.racine = racine;
    zone.append(racine);

    /* Le voile, pour les fondus de retour à l'accueil. */
    this.voile = creer('div', 'voile');
    this.voile.setAttribute('aria-hidden', 'true');
    zone.append(this.voile);
  }

  /* Remplit le journal et les Trouvailles pour une nouvelle partie. */
  preparer(quetes) {
    this.listeJournal.replaceChildren();
    for (const { id, libelle } of quetes) {
      const li = creer('li', 'journal__ligne', libelle);
      li.dataset.quete = id;
      this.listeJournal.append(li);
      this.lignesJournal[id] = li;
    }
    this.cases.replaceChildren();
    this.casesLibres = [];
    for (let i = 0; i < 4; i++) {
      const li = creer('li', 'sac__case sac__case--vide');
      li.append(creer('span', 'sac__libelle', this.textes.case_vide));
      this.cases.append(li);
      this.casesLibres.push(li);
    }
    for (const a of Object.values(this.reperes)) { a.dataset.etat = 'repos'; a.classList.remove('repere--reduit'); }
    this.masquerAction();
    this.masquerDialogue();
    this.afficherFiche(false);
    this.titreLieu.hidden = true;
    this.notifications.replaceChildren();
    this.fileNotifications = [];
    this.fermerPanneaux();
  }

  montrer(oui) { this.racine.hidden = !oui; }

  basculer(bouton, panneau) {
    const ouvrir = bouton.getAttribute('aria-expanded') !== 'true';
    bouton.setAttribute('aria-expanded', String(ouvrir));
    panneau.hidden = !ouvrir;
  }

  /* Onglet du journal : 0, les Quêtes de berge ; 1, les Succès. */
  choisirOnglet(n, focus = false) {
    this.ongletsJournal.forEach(({ o, panneau }, i) => {
      o.setAttribute('aria-selected', String(i === n));
      o.tabIndex = i === n ? 0 : -1;
      panneau.hidden = i !== n;
    });
    if (focus) this.ongletsJournal[n].o.focus();
  }

  /* L'onglet Succès : tous les succès, grisés avec leur titre tant qu'ils ne sont pas débloqués, en clair avec leur
     phrase et le losange bronze ensuite ; un succès caché n'a ni titre ni phrase avant son déblocage.
     liste : [{ nom, texte : « Titre. Phrase. », cache }] ; debloques : les noms débloqués sur cet appareil. */
  majSucces(liste, debloques) {
    const faits = liste.filter((x) => debloques.includes(x.nom)).length;
    const compteur = creer('p', 'journal__compteur', `${faits}/${liste.length}`);
    compteur.setAttribute('aria-label', `${faits} succès débloqués sur ${liste.length}`);
    const ul = creer('ul', 'journal__liste-succes');
    for (const { nom, texte, cache } of liste) {
      const fait = debloques.includes(nom);
      const k = texte.indexOf('. ');
      const titre = k < 0 ? texte : texte.slice(0, k), phrase = k < 0 ? '' : texte.slice(k + 2);
      const li = creer('li', `succes${fait ? ' succes--fait' : ''}`);
      const marque = creer('span', 'succes__losange'); marque.setAttribute('aria-hidden', 'true');
      const corps = creer('span', 'succes__corps');
      corps.append(creer('span', 'succes__titre', fait || !cache ? titre : this.textes.succes_cache));
      if (fait && phrase) corps.append(creer('span', 'succes__phrase', phrase));
      if (!fait) corps.append(creer('span', 'sr-only', ` (${this.textes.succes_a_debloquer})`));
      li.append(marque, corps);
      ul.append(li);
    }
    this.listeSucces.replaceChildren(compteur, ul);
  }

  fermerPanneaux() {
    for (const [b, p] of [[this.boutonJournal, this.panneauJournal], [this.boutonSac, this.cases]]) {
      b.setAttribute('aria-expanded', 'false'); p.hidden = true;
    }
  }

  /* --- Jauges : pleinement affichées quand elles changent, puis estompées --------------------------------- */
  regler(nom, valeur, { discret = false } = {}) {
    const j = this.jauges[nom];
    const v = Math.round(valeur);
    if (j.valeur === v) return;
    j.valeur = v;
    j.remplissage.style.transform = `scaleX(${v / 100})`;
    j.barre.setAttribute('aria-valuenow', String(v));
    if (discret) return;
    j.element.classList.add('jauge--visible');
    clearTimeout(this.minuteries[nom]);
    this.minuteries[nom] = setTimeout(() => j.element.classList.remove('jauge--visible'), DUREE_JAUGE_VISIBLE);
  }

  /* --- Repères ------------------------------------------------------------------------------------------ */
  /* États passagers (repos, actif, en approche, atténué) ; « découvert » et « atteint » restent. */
  etat(id, etat) {
    const a = this.reperes[id];
    if (a.dataset.etat === 'atteint' || a.dataset.etat === 'decouvert') return;
    a.dataset.etat = etat;
  }

  /* Une berge atteinte pour la première fois : losange rempli d'or, sans coche, et « Nouvelle berge découverte ».
     discret : sans notification (reprise d'une partie sauvegardée). */
  decouvrir(id, { discret = false } = {}) {
    const a = this.reperes[id];
    if (a.dataset.etat === 'atteint' || a.dataset.etat === 'decouvert') return;
    a.dataset.etat = 'decouvert';
    if (!discret) this.notifier(this.textes.berge_decouverte);
  }

  /* La quête accomplie, quand le lien de l'étape est ouvert : coche blanche, puis le marqueur se réduit.
     discret : sans délai (reprise). */
  atteindre(id, { discret = false } = {}) {
    const a = this.reperes[id];
    if (a.dataset.etat === 'atteint') return;
    a.dataset.etat = 'atteint';
    if (discret) { a.classList.add('repere--reduit'); this.largeurs = {}; return; }
    setTimeout(() => { a.classList.add('repere--reduit'); this.largeurs = {}; }, 1600);
  }

  /* Progression du journal : une quête est accomplie quand le lien de son étape a été ouvert ; sur trois. */
  majProgression(visites) {
    this.boutonJournal.textContent = `${this.textes.journal} ${visites.length}/3`;
    for (const [id, li] of Object.entries(this.lignesJournal)) {
      const visite = visites.includes(id);
      li.classList.toggle('journal__ligne--accomplie', visite);
      li.classList.toggle('journal__ligne--visitee', visite);
      li.querySelector('.journal__mention')?.remove();
      if (visite) li.append(creer('span', 'journal__mention', ` · ${this.textes.lien_ouvert}`));
    }
  }

  /* Décalage entre la zone de jeu et le plan de l'image (le plan peut déborder de la zone, en couverture). */
  mesurer() {
    const z = this.zone.getBoundingClientRect();
    const p = this.plan.getBoundingClientRect();
    this.decalage = { x: p.left - z.left, y: p.top - z.top };
    this.taille = { l: z.width, h: z.height };
    // La zone du haut, réservée : jauges, journal, menu, puis la place de deux notifications juste dessous.
    // Aucun repère ne doit passer dessous.
    const bas = (e) => (e && e.offsetParent !== null ? e.getBoundingClientRect().bottom - z.top : 0);
    const dessous = Math.max(bas(this.elementJauges), bas(this.boutonJournal), bas(document.querySelector('.menu > summary')));
    this.notifications.style.top = `${Math.round(dessous + 8)}px`;
    this.largeurs = {};   // tailles des repères et de la fiche, mesurées à nouveau
    this.tailleFiche = null;
    this.bandeHaut = dessous + 8 + NOTIFICATIONS_VISIBLES * HAUTEUR_NOTIFICATION + (NOTIFICATIONS_VISIBLES - 1) * ECART_NOTIFICATIONS + 6;
  }

  /* Place chaque repère à sa position projetée. Hors de l'écran, il reste accroché au bord, avec une flèche. */
  placerReperes(positions, distances, loutres = []) {
    this.derniersReperes = [positions, distances, loutres];
    if (!this.taille) this.mesurer();
    const { l, h } = this.taille;
    const boites = [];
    for (const [id, a] of Object.entries(this.reperes)) {
      const p = positions[id];
      let x = p.x, y = p.y;
      const g = MARGES.gauche, d = l - MARGES.droite, hh = Math.max(MARGES.haut, (this.bandeHaut ?? 0) + ACCROCHE_REPERE), b = h - MARGES.bas;
      const dehors = p.derriere || x < g || x > d || y < hh || y > b;
      if (dehors) {
        // On ramène le point sur le bord, le long de la droite qui part du centre de l'écran.
        const cx = l / 2, cy = h / 2;
        let dx = x - cx, dy = y - cy;
        if (p.derriere && dy < 0) dy = Math.abs(dy) + 1; // un point dans le dos est indiqué vers le bas
        const k = Math.min(Math.abs((dx > 0 ? d - cx : g - cx) / (dx || 1e-6)), Math.abs((dy > 0 ? b - cy : hh - cy) / (dy || 1e-6)));
        x = cx + dx * k; y = cy + dy * k;
        a.style.setProperty('--angle', `${Math.atan2(dy, dx)}rad`);
        a.dataset.bord = '';
      } else {
        delete a.dataset.bord;
      }
      a.style.setProperty('--jx', `${(x - this.decalage.x).toFixed(1)}px`);
      a.style.setProperty('--jy', `${(y - this.decalage.y).toFixed(1)}px`);
      const texte = `${Math.round(distances[id])} m`;
      const dist = a.querySelector('.repere__distance');
      if (dist.textContent !== texte) dist.textContent = texte;
      this.largeurs ??= {};
      this.largeurs[id] ??= { l: a.offsetWidth, h: a.offsetHeight };
      boites.push({ a, x, y, ...this.largeurs[id] });
    }
    // Deux repères trop proches : l'étiquette du plus haut passe au-dessus de son losange ; si elle entrait alors dans
    // la zone réservée du haut, les deux repères s'écartent plutôt de côté.
    for (const e of boites) e.a.classList.remove('repere--haut-jeu');
    boites.sort((u, v) => u.y - v.y);
    for (let i = 0; i < boites.length; i++) {
      for (let j = i + 1; j < boites.length; j++) {
        const [p, q] = [boites[i], boites[j]];
        if (Math.abs(p.x - q.x) >= 100 || Math.abs(p.y - q.y) >= 56) continue;
        if (p.y + ACCROCHE_REPERE - HAUTEUR_REPERE >= (this.bandeHaut ?? 0)) { p.a.classList.add('repere--haut-jeu'); continue; }
        const ecart = (100 - Math.abs(p.x - q.x)) / 2, sens = p.x <= q.x ? -1 : 1;
        p.x = Math.min(l - MARGES.droite, Math.max(MARGES.gauche, p.x + sens * ecart));
        q.x = Math.min(l - MARGES.droite, Math.max(MARGES.gauche, q.x - sens * ecart));
      }
    }
    // Jamais sur une loutre, ni sous l'étiquette de l'écrevisse (sa place à l'image précédente) : un repère qui les
    // chevauche passe au-dessus de son losange s'il y a la place, sinon il s'écarte sur le côté le plus proche.
    const fiche = !this.fiche.hidden && this.boiteFiche;
    const obstacles = [...loutres.filter(Boolean), ...(fiche ? [fiche] : [])].map((o) => ({ g: o.g - 6, d: o.d + 6, h: o.h - 6, b: o.b + 6 }));
    const chevauche = (g, d, hb, bb) => obstacles.find((o) => g < o.d && d > o.g && hb < o.b && bb > o.h);
    // Une place de remplacement ne doit couvrir ni la fiche de l'écrevisse, ni un autre repère.
    const libre = (e, x, hb) => {
      const g = x - e.l / 2, d = x + e.l / 2, bb = hb + e.h, f = this.boiteFiche;
      if (chevauche(g, d, hb, bb)) return false;
      if (f && g < f.d && d > f.g && hb < f.b && bb > f.h) return false;
      return !boites.some((q) => q !== e && g < q.x + q.l / 2 && d > q.x - q.l / 2 && Math.abs(hb + ACCROCHE_REPERE - q.y) < q.h);
    };
    // (positions déjà ramenées dans la largeur de l'écran, comme elles seront affichées)
    for (const b of boites) b.x = Math.min(l - b.l / 2 - 4, Math.max(b.l / 2 + 4, b.x));
    for (const e of boites) {
      if (e.a.dataset.bord !== undefined) {
        // Accroché au bord : il glisse le long du bord, sous l'obstacle ou au-dessus.
        // (libellé sous le losange, ou au-dessus quand deux repères sont proches)
        const dessusDuLosange = e.a.classList.contains('repere--haut-jeu');
        const haut = e.y + (dessusDuLosange ? ACCROCHE_REPERE - e.h : -ACCROCHE_REPERE);
        const o = chevauche(e.x - e.l / 2, e.x + e.l / 2, haut, haut + e.h);
        if (!o) continue;
        // Places possibles : juste sous ou juste au-dessus de chaque obstacle ; la plus proche qui est libre.
        const min = Math.max(MARGES.haut, (this.bandeHaut ?? 0) + ACCROCHE_REPERE), max = h - MARGES.bas;
        // (au ras de chaque obstacle, ou d'un autre repère pour s'empiler le long du bord ; libellé sous le losange
        // ou au-dessus, selon ce qui trouve une place)
        const autres = boites.filter((q) => q !== e).map((q) => ({ h: q.y - ACCROCHE_REPERE - 4, b: q.y - ACCROCHE_REPERE + q.h + 4 }));
        const places = [-ACCROCHE_REPERE, ACCROCHE_REPERE - e.h].flatMap((decal) => [...obstacles, ...autres]
          .flatMap((q) => [q.b + 2 - decal, q.h - 2 - e.h - decal])
          .filter((y) => y >= min && y <= max && libre(e, e.x, y + decal))
          .map((y) => ({ y, dessus: decal !== -ACCROCHE_REPERE })))
          .sort((u, v) => Math.abs(u.y - e.y) - Math.abs(v.y - e.y));
        if (places.length) { e.y = places[0].y; e.a.classList.toggle('repere--haut-jeu', places[0].dessus); }
        e.a.style.setProperty('--jy', `${(e.y - this.decalage.y).toFixed(1)}px`);
        continue;
      }
      const enHaut = e.a.classList.contains('repere--haut-jeu');
      const haut = enHaut ? e.y + ACCROCHE_REPERE - e.h : e.y - ACCROCHE_REPERE;
      const o = chevauche(e.x - e.l / 2, e.x + e.l / 2, haut, haut + e.h);
      if (!o) continue;
      const hautRetourne = e.y + ACCROCHE_REPERE - e.h;
      if (!enHaut && hautRetourne >= (this.bandeHaut ?? 0) + 4 && libre(e, e.x, hautRetourne)) {
        e.a.classList.add('repere--haut-jeu');
        continue;
      }
      // Sinon, sur le côté : juste à gauche ou à droite d'un obstacle, la place libre la plus proche.
      const places = obstacles.flatMap((q) => [q.g - e.l / 2 - 1, q.d + e.l / 2 + 1])
        .filter((x) => x >= e.l / 2 + 4 && x <= l - e.l / 2 - 4 && libre(e, x, haut))
        .sort((u, v) => Math.abs(u - e.x) - Math.abs(v - e.x));
      if (places.length) e.x = places[0];
    }
    // Aucun libellé coupé au bord de l'écran : chaque repère reste entier dans la largeur de la zone.
    for (const b of boites) {
      b.x = Math.min(l - b.l / 2 - 4, Math.max(b.l / 2 + 4, b.x));
      b.a.style.setProperty('--jx', `${(b.x - this.decalage.x).toFixed(1)}px`);
    }
    // Pour le contrôle automatique (zone_haut.mjs) seulement : la silhouette des loutres à l'écran.
    if (document.documentElement.dataset.controle) this.zone.dataset.loutres = JSON.stringify(loutres.filter(Boolean).map((o) => [o.g, o.h, o.d, o.b].map(Math.round)));
    // Boîtes des repères, dans le repère de la zone, pour que la fiche ennemi les évite.
    this.boitesReperes = boites.map((b) => {
      const haut = b.a.classList.contains('repere--haut-jeu') ? b.y + ACCROCHE_REPERE - b.h : b.y - ACCROCHE_REPERE;
      return { g: b.x - b.l / 2, d: b.x + b.l / 2, h: haut, b: haut + b.h };
    });
  }

  /* --- Fiche ennemi, titre de lieu, dialogue, bouton d'ouverture -------------------------------------------- */
  /* La fiche ennemi, accrochée près de l'écrevisse : au-dessus de préférence, sinon à l'une des places voisines
     (dessous, de côté, en biais), là où elle ne chevauche aucun repère ; à défaut, là où elle en couvre le moins.
     Toujours entière à l'écran et sous la zone réservée du haut. */
  afficherFiche(oui, position) {
    this.fiche.hidden = !oui;
    if (!oui || !position) { this.placeFiche = this.boiteFiche = null; return; }
    if (!this.taille) this.mesurer();
    this.tailleFiche ??= { l: this.fiche.offsetWidth, h: this.fiche.offsetHeight };
    const { l: fl, h: fh } = this.tailleFiche, { l, h } = this.taille, px = position.x, py = position.y;
    const haut = (this.bandeHaut ?? 0) + 4, bas = h - MARGES.bas;
    const caser = ([x, y]) => [Math.min(l - fl - 4, Math.max(4, x)), Math.min(bas - fh, Math.max(haut, y))];
    const places = {
      dessus: caser([px - fl / 2, py - 18 - fh]), dessous: caser([px - fl / 2, py + 18]),
      droite: caser([px + 24, py - fh / 2]), gauche: caser([px - 24 - fl, py - fh / 2]),
      dessus_droite: caser([px + 12, py - 18 - fh]), dessus_gauche: caser([px - 12 - fl, py - 18 - fh]),
      dessous_droite: caser([px + 12, py + 18]), dessous_gauche: caser([px - 12 - fl, py + 18]),
      haut: caser([px - fl / 2, py - 60 - fh])
    };
    const recouvre = ([x, y]) => (this.boitesReperes || []).reduce((t, r) =>
      t + Math.max(0, Math.min(x + fl, r.d) - Math.max(x, r.g)) * Math.max(0, Math.min(y + fh, r.b) - Math.max(y, r.h)), 0);
    // La place précédente est gardée tant qu'elle reste libre : la fiche ne saute pas d'un côté à l'autre.
    const noms = Object.keys(places);
    let choix = this.placeFiche && !recouvre(places[this.placeFiche]) ? this.placeFiche : noms.find((k) => !recouvre(places[k]));
    if (!choix) choix = noms.reduce((m, k) => (recouvre(places[k]) < recouvre(places[m]) ? k : m), noms[0]);
    this.placeFiche = choix;
    const [x, y] = places[this.placeFiche];
    this.boiteFiche = { g: x, d: x + fl, h: y, b: y + fh };
    // Aucune place libre : les repères s'écartent de la fiche tout de suite, sans attendre l'image suivante.
    if (recouvre([x, y]) && this.derniersReperes) this.placerReperes(...this.derniersReperes);
    this.fiche.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }

  afficherTitre(texte) {
    this.titreLieu.textContent = texte;
    this.titreLieu.hidden = false;
  }

  masquerTitre() { this.titreLieu.hidden = true; }

  afficherDialogue(lignes) {
    this.dialogue.replaceChildren(...lignes.map((l) => ligneDialogue(l)));
    this.dialogue.hidden = !lignes.length;
    this.majHauteurDialogue();
  }

  masquerDialogue() { this.dialogue.hidden = true; this.majHauteurDialogue(); }

  /* Sur téléphone, la boîte de dialogue prend toute la largeur : les flèches du courant montent au-dessus d'elle. */
  majHauteurDialogue() {
    this.racine.style.setProperty('--hauteur-dialogue', this.dialogue.hidden ? '0px' : `${this.dialogue.offsetHeight + 10}px`);
  }

  afficherAction(libelle, adresse) {
    this.action.textContent = libelle;
    this.action.href = adresse;
    this.action.hidden = false;
  }

  masquerAction() { this.action.hidden = true; this.action.removeAttribute('href'); }

  /* Flèches du courant : seules celles qui ont un sens à l'étape en cours sont affichées. */
  afficherCourant({ avancer, reculer }) {
    this.boutonAvancer.hidden = !avancer;
    this.boutonReculer.hidden = !reculer;
    if (!avancer) this.coupDePouce(false);
  }

  /* Coup de pouce : un léger halo sur la flèche vers le haut, sans clignoter. */
  coupDePouce(oui) { this.boutonAvancer.classList.toggle('fleche--halo', oui); }

  /* --- Trouvailles ---------------------------------------------------------------------------------------- */
  ajouterTrouvaille(cle, { discret = false } = {}) {
    const li = this.casesLibres.shift();
    if (!li) return;
    li.className = 'sac__case';
    li.innerHTML = ICONES[cle] || '';
    li.append(creer('span', 'sac__libelle', this.textes.objets[cle]));
    if (discret) return;
    this.boutonSac.classList.add('sac__bouton--nouveau');
    setTimeout(() => this.boutonSac.classList.remove('sac__bouton--nouveau'), 2400);
  }

  /* --- Comment jouer : rend une promesse tenue à la fermeture du panneau --------------------------------------- */
  ouvrirAide(tactile) {
    this.aideAppareil.textContent = tactile ? this.textes.comment_jouer.tactile : this.textes.comment_jouer.clavier;
    this.panneauAide.hidden = false;
    this.boutonFermerAide.focus({ preventScroll: true });
    return new Promise((r) => { this.surFermetureAide = r; });
  }

  get aideOuverte() { return !this.panneauAide.hidden; }

  fermerAide() {
    if (this.panneauAide.hidden) return;
    this.panneauAide.hidden = true;
    const r = this.surFermetureAide;
    this.surFermetureAide = null;
    r?.();
  }

  /* --- Notifications -------------------------------------------------------------------------------------- */
  /* Au plus deux à la fois, dans leur zone réservée sous le journal ; les suivantes attendent leur tour. */
  notifier(texte, classe = '') {
    jouerAlerte();
    this.fileNotifications ??= [];
    if (this.notifications.children.length >= NOTIFICATIONS_VISIBLES) { this.fileNotifications.push([texte, classe]); return; }
    const n = creer('p', `notification ${classe}`.trim(), texte);
    this.notifications.append(n);
    setTimeout(() => n.classList.add('notification--sortie'), DUREE_NOTIFICATION);
    setTimeout(() => {
      n.remove();
      const suivante = this.fileNotifications.shift();
      if (suivante) this.notifier(...suivante);
    }, DUREE_NOTIFICATION + 600);
  }

  /* --- Voile de transition ------------------------------------------------------------------------------- */
  voiler(oui) { this.voile.classList.toggle('voile--plein', oui); }

  detruire() {
    Object.values(this.minuteries).forEach(clearTimeout);
    this.racine.remove();
    this.voile.remove();
  }
}
