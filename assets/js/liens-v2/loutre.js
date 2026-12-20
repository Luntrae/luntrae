/* Page de liens, refonte : la loutre.
   Rôle : la loutre dans la scène (son modèle animé, posé sous un groupe que l'on déplace), ses déplacements le long
   d'un chemin du graphe, le choix de son clip selon ce qu'elle fait (allure), et le sillage.

   Orientation : le cap est un angle autour de l'axe vertical. Cap 0 : la loutre regarde vers -Z (droit devant
   depuis le départ). Son avant est donc la direction (-sin cap, 0, -cos cap).

   Hauteur : le groupe suit la hauteur de référence du chemin (le sol de la berge, ou la surface de l'eau) ; le
   modèle, dont l'origine est au sol sous le centre du corps, est posé sur ce qui le porte : le sol ou une pierre
   plate quand l'eau est peu profonde, sinon il nage, l'eau à 0,2 m au-dessus de son origine.

   Allure, quand aucune quête n'impose de clip : galop sur la berge (vitesse de lecture calée sur la vitesse, pour
   que les pattes ne glissent pas), marche pour les petits pas et les demi-tours, nage (ou nage à contre-courant en
   remontant), plongée ; à l'arrêt, toilette et regard qui balaie en alternance sur la berge, nage lente dans l'eau. */

import { Group, Mesh, Vector3, MeshBasicMaterial, PlaneGeometry, DoubleSide } from 'three';
import { hauteurAppui, niveauEau } from './monde.js';

// Mètres par seconde. À contre-courant, la nage est un peu plus lente (CONTRE_COURANT).
const VITESSES = { berge: 3.0, eau: 4.4, plongee: 3.2 };
const CONTRE_COURANT = 0.9;
const IMMERSION = 0.2;      // hauteur de l'eau au-dessus de l'origine du modèle, à la nage
const FOULEE_GALOP = 3.1;   // vitesse (m/s) à laquelle les pattes posées reculent dans le clip de galop lu à vitesse 1 (mesurée)
const VITESSE_MARCHE = 0.26;

export const avantDuCap = (cap) => new Vector3(-Math.sin(cap), 0, -Math.cos(cap));
export const capVers = (dx, dz) => Math.atan2(-dx, -dz);

/* Écart d'angle ramené entre -π et π. */
export const ecartAngle = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

/* Hauteur de l'origine du modèle en un point : posé sur le sol (ou une pierre), ou nageant. Rend aussi si la loutre
   y nage (eau plus profonde que ses pattes). */
export function appui(x, z) {
  const sol = hauteurAppui(x, z), eau = niveauEau(x, z);
  return { hauteur: Math.max(sol, eau - IMMERSION), profondeur: eau - sol };
}

/* La loutre : un groupe déplacé par le jeu, le modèle animé dedans, et son sillage. */
export function creerLoutre(personnage) {
  const racine = new Group();
  const corps = new Group();
  racine.add(corps);
  corps.add(personnage.modele);

  // Le sillage : deux traînées claires en V derrière la loutre, à la surface de l'eau.
  const mSillage = new MeshBasicMaterial({ color: '#c4ccd1', transparent: true, opacity: 0, depthWrite: false, side: DoubleSide });
  const sillage = new Group();
  for (const s of [-1, 1]) {
    const trainee = new Mesh(new PlaneGeometry(0.04, 1.1), mSillage);
    trainee.rotation.set(-Math.PI / 2, 0, s * 0.32);
    trainee.position.set(s * 0.2, 0, 0.78);
    sillage.add(trainee);
  }
  racine.add(sillage);

  racine.userData = { corps, sillage, mSillage, personnage };
  return racine;
}

/* Les déplacements : suivre un chemin échantillonné, à la vitesse de son milieu, avec un cap amorti. */
export class Deplacement {
  constructor(objet, graphe, depart) {
    this.objet = objet;
    this.personnage = objet.userData.personnage;
    this.graphe = graphe;
    this.position = graphe.positions[depart].clone();
    this.yRef = this.position.y;
    this.cap = 0;
    this.capCible = 0;
    this.arete = { a: depart, b: depart };
    this.noeud = depart;            // nœud où la loutre se trouve à l'arrêt, sinon null
    this.chemin = null;
    this.parcouru = 0;
    this.index = 0;
    this.milieu = 'berge';
    this.profondeur = 0;            // profondeur de plongée sous la surface
    this.manuel = false;            // vrai pendant une séquence de quête : la quête place la loutre elle-même
    this.contreCourant = false;     // vrai quand le trajet remonte le courant (retour vers une étape précédente)
    this.clipImpose = null;         // clip imposé par une quête (sinon l'allure choisit)
    this.temps = 0;
    this.vitesse = 0;               // vitesse horizontale mesurée (m/s)
    this.precedente = this.position.clone();
    this.nage = false;
    this.hauteurModele = null;
    this.repos = { clip: 'repos_toilette', reste: 6 };
    this.appliquer(0);
  }

  /* Place la loutre sur un nœud, à l'arrêt, avec un cap donné. */
  placer(id, cap = 0) {
    this.position.copy(this.graphe.positions[id]);
    this.yRef = this.position.y;
    this.cap = this.capCible = cap;
    this.arete = { a: id, b: id };
    this.noeud = id;
    this.chemin = null;
    this.milieu = this.graphe.milieux[id];
    this.profondeur = 0;
    this.manuel = false;
    this.clipImpose = null;
    this.precedente.copy(this.position);
    this.vitesse = 0;
    this.hauteurModele = null;
    this.repos = { clip: 'repos_toilette', reste: 6 };
    this.appliquer(0);
  }

  /* Lance la loutre vers un nœud du graphe. Rend faux si elle y est déjà. */
  allerVers(cible) {
    const chemin = this.graphe.chemin(this.position, this.arete, cible);
    if (!chemin) return false;
    this.chemin = chemin;
    this.parcouru = 0;
    this.index = 0;
    this.noeud = null;
    return true;
  }

  arreter() { this.chemin = null; }

  get enRoute() { return !!this.chemin; }
  get cible() { return this.chemin?.cible ?? null; }
  get restant() { return this.chemin ? Math.max(0, this.chemin.longueur - this.parcouru) : 0; }

  /* Distance réelle restante jusqu'à un nœud : le long du chemin s'il est la cible, sinon par le graphe. */
  distanceVers(id) {
    if (this.noeud === id) return 0;
    if (this.chemin && this.chemin.cible === id) return this.restant;
    return this.graphe.distanceDepuis(this.position, this.arete, id);
  }

  /* Avance d'un pas de temps. Rend « arrivee » quand le chemin est fini. */
  avancer(dt) {
    this.temps += dt;
    let evenement = null;
    if (this.chemin && !this.manuel) {
      const e = this.chemin.echantillons;
      const milieu = e[this.index].milieu;
      this.parcouru += VITESSES[milieu] * (this.contreCourant && milieu !== 'berge' ? CONTRE_COURANT : 1) * dt;
      while (this.index < e.length - 2 && e[this.index + 1].distance <= this.parcouru) this.index++;
      if (this.parcouru >= this.chemin.longueur) {
        const fin = e[e.length - 1];
        this.position.copy(fin.position);
        this.yRef = fin.yRef;
        this.noeud = this.chemin.cible;
        this.arete = { a: this.noeud, b: this.noeud };
        this.milieu = this.graphe.milieux[this.noeud]; // à l'arrêt, le milieu est celui du nœud (berge ou eau)
        this.profondeur = 0;
        this.chemin = null;
        evenement = 'arrivee';
      } else {
        const a = e[this.index], b = e[this.index + 1];
        const t = (this.parcouru - a.distance) / Math.max(1e-6, b.distance - a.distance);
        this.position.copy(a.position).lerp(b.position, t);
        this.yRef = a.yRef + (b.yRef - a.yRef) * t;
        this.milieu = a.milieu;
        this.profondeur = a.profondeur + (b.profondeur - a.profondeur) * t;
        this.arete = a.arete;
        const dx = b.position.x - a.position.x, dz = b.position.z - a.position.z;
        if (dx * dx + dz * dz > 1e-8) this.capCible = capVers(dx, dz);
      }
    }
    // Cap amorti : la loutre tourne en douceur.
    this.cap += ecartAngle(this.cap, this.capCible) * (1 - Math.exp(-dt * 7));
    this.appliquer(dt);
    return evenement;
  }

  /* Pose le modèle : position, cap, hauteur sur ce qui le porte, clip selon l'allure, sillage. */
  appliquer(dt = 0) {
    const t = this.temps;
    const { corps, sillage, mSillage } = this.objet.userData;
    this.objet.position.copy(this.position);
    this.objet.rotation.y = this.cap;

    // Vitesse horizontale mesurée, lissée.
    if (dt > 0) {
      const v = Math.hypot(this.position.x - this.precedente.x, this.position.z - this.precedente.z) / dt;
      this.vitesse += (Math.min(v, 6) - this.vitesse) * (1 - Math.exp(-dt * 14));
    }
    this.precedente.copy(this.position);

    // Hauteur du modèle : posé, ou nageant ; en plongée, sous la surface. Hystérésis pour ne pas hésiter au bord.
    const a = appui(this.position.x, this.position.z);
    this.nage = this.nage ? a.profondeur > 0.1 : a.profondeur > 0.15;
    const cible = a.hauteur - this.profondeur - this.position.y;
    this.hauteurModele = this.hauteurModele === null || dt === 0 ? cible : this.hauteurModele + (cible - this.hauteurModele) * (1 - Math.exp(-dt * 12));
    corps.position.y = this.hauteurModele;

    this.choisirClip(dt);

    // Le sillage : net en nageant, plus discret à l'arrêt (le courant passe encore), absent en plongée et sur la berge.
    const enRoute = this.vitesse > 0.2;
    const surface = this.nage && this.profondeur < 0.2;
    sillage.position.y = a.hauteur + IMMERSION - this.position.y + 0.02;
    mSillage.opacity = surface ? (enRoute ? 0.22 : 0.1) * (0.85 + 0.15 * Math.sin(t * 3)) : 0;
    sillage.visible = surface;
    sillage.scale.z = enRoute ? 1 : 0.6;
  }

  /* Le clip de l'allure du moment, avec fondu enchaîné. Une quête peut imposer le sien (clipImpose). */
  choisirClip(dt) {
    const p = this.personnage;
    if (!p) return;
    if (this.clipImpose) return;
    const v = this.vitesse;
    const tourne = Math.abs(ecartAngle(this.cap, this.capCible)) > 0.3;
    if (this.profondeur > 0.08) {
      p.jouer('plongee_sur_place', { fondu: 0.2, boucle: false, vitesse: 2.4 });
    } else if (this.nage) {
      if (v > 0.15) {
        if (this.contreCourant && this.chemin) p.jouer('contre_courant', { fondu: 0.3, vitesse: Math.max(0.6, v / 4) });
        else p.jouer('nage', { fondu: 0.3, vitesse: Math.max(0.5, v / 3.6) });
      } else p.jouer('nage', { fondu: 0.5, vitesse: 0.35 });
    } else if (v > 0.9) {
      // Galop : les pieds reculent à 3 m/s dans le repère de la loutre quand le clip est lu à vitesse 1.
      p.jouer('galop', { fondu: 0.18, vitesse: v / FOULEE_GALOP });
    } else if (v > 0.06 || tourne) {
      p.jouer('marche', { fondu: 0.25, vitesse: Math.min(2.2, Math.max(0.8, v / VITESSE_MARCHE)) });
    } else {
      // Au repos sur la berge : toilette, puis regard qui balaie, en alternance.
      this.repos.reste -= dt;
      if (this.repos.reste <= 0) {
        this.repos = this.repos.clip === 'repos_toilette' ? { clip: 'regard', reste: 8 } : { clip: 'repos_toilette', reste: 6 };
      }
      p.jouer(this.repos.clip, { fondu: 0.6 });
    }
  }
}
