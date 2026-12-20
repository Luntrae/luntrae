/* Page de liens, refonte : le monde.
   Rôle : disposer le décor en volumes simples, nommer les points remarquables et décrire le graphe des points
   de passage que suit la loutre. Aucun modèle final ici : terrain, eau, pierres, grotte, troncs et roseaux
   sont des formes géométriques, pour juger le parcours et le cadrage avant tout travail graphique.

   Repère : 1 unité = 1 mètre. Depuis le départ A, l'axe -Z part droit devant, l'axe +X vers la droite,
   l'axe +Y vers le haut. Le niveau de la rivière est à 0 près du départ ; il descend doucement vers la grotte. */

import {
  Group, Mesh, InstancedMesh, BufferAttribute, Object3D, Vector3, Vector4, Color, Matrix4,
  PlaneGeometry, BoxGeometry, CylinderGeometry, ConeGeometry, SphereGeometry, DodecahedronGeometry,
  TorusGeometry, TubeGeometry, CircleGeometry, BufferGeometry, Float32BufferAttribute,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, DoubleSide, PointLight, Sprite, SpriteMaterial, CanvasTexture,
  CatmullRomCurve3, Points, PointsMaterial, AdditiveBlending, ShaderMaterial, ShaderChunk, BackSide, IcosahedronGeometry
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
/* Une sphère soudée (sommets partagés) : l'ombrage reste doux, sans facettes. */
const lisse = (g) => { g.deleteAttribute('normal'); g.deleteAttribute('uv'); return mergeVertices(g); };

/* --- Couleurs : la charte pour la lumière et le fond, des teintes naturelles sourdes pour le décor --------- */
export const COULEURS = {
  obsidienne: '#101820',
  obsidienneProfonde: '#0b1117',
  panneau: '#16212c',
  bronze: '#8A6A4A',
  bronzeClair: '#b6905f',
  lunaire: '#E8ECEF',
  lunaireAttenue: '#c4ccd1',
  maree: '#89959E',
  mousse: '#72897D',
  herbe: '#202826',
  herbeClaire: '#2c3833',
  mousseSol: '#56774f',
  terre: '#5a4634',
  vase: '#272a28',
  roche: '#484c4c',
  rocheGrotte: '#4a4640',
  bois: '#3a2f27',
  roseau: '#4f5a45',
  feuillage: '#1b2823',
  eauTrouble: '#33536a',
  eauClaire: '#28607a',
  // Ciel du crépuscule sous la lune : du haut vers l'horizon, puis la brume qui fond les lointains.
  zenith: '#0b1117',
  cielMilieu: '#16212c',
  horizon: '#2b3134',
  brume: '#20282c',
  lune: '#e1dfd6',
  ecrevisse: '#7a4330',
  galet: '#8d9297'
};

/* --- Outils de calcul --------------------------------------------------------------------------------------- */
const limiter = (v, min, max) => Math.min(max, Math.max(min, v));
const lisser = (a, b, v) => { const t = limiter((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const melanger = (a, b, t) => a + (b - a) * t;

/* --- Le monde resserré (étape C) : le film de l'étape B a resserré la rivière d'un facteur 0,7 entre z = -2 et
   l'entrée de la grotte (z = -26,5), pour que les trajets tiennent aux vitesses validées ; tout ce qui est au-delà
   (la grotte entière, les lointains) est avancé d'un bloc, sans déformation. Le décor est construit dans son repère
   d'origine (« brut »), puis resserré : le terrain et l'eau sont déformés, les objets seulement déplacés. Les fonctions
   exportées travaillent dans le repère resserré, celui du film. --------------------------------------------------- */
const Z_HAUT = -2, Z_BAS = -26.5, K_SERRE = 0.7;
const Z_BAS_SERRE = Z_HAUT + (Z_BAS - Z_HAUT) * K_SERRE;
export const serre = (z) => z >= Z_HAUT ? z : z >= Z_BAS ? Z_HAUT + (z - Z_HAUT) * K_SERRE : Z_BAS_SERRE + (z - Z_BAS);
export const desserre = (z) => z >= Z_HAUT ? z : z >= Z_BAS_SERRE ? Z_HAUT + (z - Z_HAUT) / K_SERRE : Z_BAS + (z - Z_BAS_SERRE);

/* --- La grotte : un tunnel qui part de l'entrée G, le long d'un axe fixe, et s'enfonce dans la colline. -------- */
const ENTREE_GROTTE = { x: 4.3, z: -26.5 };
const AXE_GROTTE = new Vector3(0.451, 0, -0.892).normalize();
const DANS_LA_GROTTE = (t) => [ENTREE_GROTTE.x + AXE_GROTTE.x * t, ENTREE_GROTTE.z + AXE_GROTTE.z * t];
const DISTANCE_CATICHE = 13;   // la catiche est à 13 m de l'entrée, au bout du ruisseau souterrain
const BASE_GROTTE = -0.45;     // pied de la voûte, sous le niveau de l'eau
const RAYON_GROTTE = 2.6;
const LONGUEUR_GROTTE = 15.5;
const niveauSouterrain = (t) => -0.25 - 0.016 * Math.max(0, t);
const T_VIRAGE = 12.5, R_VIRAGE = 3.0, A_VIRAGE = 120 * Math.PI / 180;
const GAUCHE_AXE = [AXE_GROTTE.z, -AXE_GROTTE.x];
function pointAxe(t) {
  if (t <= T_VIRAGE) return DANS_LA_GROTTE(t);
  const phi = Math.min(A_VIRAGE, (t - T_VIRAGE) / R_VIRAGE), [px, pz] = DANS_LA_GROTTE(T_VIRAGE);
  const cx = px - GAUCHE_AXE[0] * R_VIRAGE, cz = pz - GAUCHE_AXE[1] * R_VIRAGE;
  return [cx + R_VIRAGE * (GAUCHE_AXE[0] * Math.cos(phi) + AXE_GROTTE.x * Math.sin(phi)), cz + R_VIRAGE * (GAUCHE_AXE[1] * Math.cos(phi) + AXE_GROTTE.z * Math.sin(phi))];
}
const AXE_VIRAGE = []; for (let t = -1; t <= T_VIRAGE + R_VIRAGE * A_VIRAGE + 0.01; t += 0.5) AXE_VIRAGE.push([...pointAxe(t), t]);
/* Le fond de la grotte du film (étape B) : le promontoire au sec, son monticule à marches, la catiche et le mur de
   pierres que l'eau traverse. Mêmes blocs que ceux du film : la loutre du film y pose les pattes. t : le long de
   l'axe de la grotte ; v : vers la gauche du ruisseau (en regardant vers le fond). */
const GAUCHE_GROTTE = new Vector3(AXE_GROTTE.z, 0, -AXE_GROTTE.x);
const DESSUS_PROMONTOIRE = niveauSouterrain(7.0) + 0.38;
const BLOCS_PROMONTOIRE = [5.9, 6.75, 7.6, 8.25].flatMap((t, i) => [1.25, 1.95].map((v, k) => [t, v, DESSUS_PROMONTOIRE - 0.32, [0.55, 0.5, 0.32], 0.7 * i + k]));
const BLOCS_MARCHES = [[3.75, 0.95, 0.06], [4.3, 1.10, 0.15], [4.85, 1.25, 0.24], [5.35, 1.35, 0.32]].map(([t, v, h], n) => [t, v, niveauSouterrain(t) + h - 0.16, [0.28, 0.26, 0.17], 1.1 * n]);
// Le mur du fond : des pierres et des dalles empilées sans ordre (tailles, épaisseurs et décalages variés), qui ferment
// la grotte jusqu'à la voûte ; l'eau passe entre elles. (le film garde ses blocs simples : la loutre n'y va pas.)
const BLOCS_MUR = [];
{
  const h = (k) => { const v = Math.sin(k * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
  const base = niveauSouterrain(LONGUEUR_GROTTE) - 0.15;
  let k = 0;
  for (let rang = 0; rang < 9; rang++) {
    let v = -2.45 + 0.2 * h(k++);
    while (v < 2.45) {
      const large = 0.25 + 0.35 * h(k++), dalle = h(k++) < 0.75;
      const haut = dalle ? 0.07 + 0.06 * h(k++) : 0.13 + 0.08 * h(k++);
      const y = base + rang * 0.24 + 0.04 * (h(k++) - 0.5) + (rang ? 0.03 : 0);
      if (Math.abs(v) < 2.6 - rang * 0.13) BLOCS_MUR.push([LONGUEUR_GROTTE - 0.42 + 0.18 * (h(k++) - 0.5), v + large * 0.5, y, [large * (0.9 + 0.3 * h(k++)), 0.22 + 0.12 * h(k++), haut], 3.1 * h(k++)]);
      v += large * (1.05 + 0.35 * h(k++));
    }
  }
}
const CATICHE_FILM = { t: 8.0, v: 2.0 };
// le bord de rocher où la loutre se couche, la queue pendante vers le ruisseau (même bloc que dans le film)
const BLOC_REBORD = [7.2, 0.62, DESSUS_PROMONTOIRE - 0.12, [0.5, 0.32, 0.12], 0.15];   // une dalle plate qui surplombe le ruisseau
const dansGrotteV = (t, v) => new Vector3(ENTREE_GROTTE.x + AXE_GROTTE.x * t + GAUCHE_GROTTE.x * v, 0, ENTREE_GROTTE.z + AXE_GROTTE.z * t + GAUCHE_GROTTE.z * v);

/* --- La rivière : elle coule depuis l'amont (derrière le départ) jusqu'à la grotte, s'y engouffre et continue en
   ruisseau souterrain. Chaque point : x, z, niveau de l'eau, demi-largeur. Suivre le courant mène vers la catiche ;
   le remonter ramène vers le départ. ------------------------------------------------------------------------- */
const RIVIERE = [
  [2.6, 20, 0.06, 3.2], [4.2, 6, 0.03, 2.7], [4.0, -3, 0.01, 2.7], [2.6, -11, -0.03, 3.0],
  [2.1, -18.2, -0.1, 2.6], [3.2, -23, -0.18, 2.3], [ENTREE_GROTTE.x, ENTREE_GROTTE.z, -0.25, 2.1],
  [...DANS_LA_GROTTE(5.5), niveauSouterrain(5.5), 1.9], [...DANS_LA_GROTTE(10), niveauSouterrain(10), 1.8],
  [...pointAxe(12.5), niveauSouterrain(12.5), 1.6], [...pointAxe(14.0), niveauSouterrain(14.0), 1.5],
  [...pointAxe(15.6), niveauSouterrain(15.6), 1.4], [...pointAxe(16.6), niveauSouterrain(16.6), 1.3]   // étape C2 : la rivière tourne au fond
];

/* Point le plus proche de la rivière : distance horizontale, niveau de l'eau et demi-largeur à cet endroit,
   et position le long du cours d'eau (en mètres depuis l'amont). */
function prochesDeLaRiviere(x, z) {
  let meilleur = { distance: Infinity, niveau: 0, demi: 2, abscisse: 0 };
  let cumul = 0;
  for (let i = 0; i < RIVIERE.length - 1; i++) {
    const [ax, az, an, ad] = RIVIERE[i];
    const [bx, bz, bn, bd] = RIVIERE[i + 1];
    const dx = bx - ax, dz = bz - az;
    const l = Math.hypot(dx, dz);
    const t = limiter(((x - ax) * dx + (z - az) * dz) / (l * l), 0, 1);
    const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
    if (d < meilleur.distance) meilleur = { distance: d, niveau: melanger(an, bn, t), demi: melanger(ad, bd, t), abscisse: cumul + l * t };
    cumul += l;
  }
  return meilleur;
}

/* --- Les points remarquables (x, z) ------------------------------------------------------------------------ */
const POINTS_BRUT = {
  A: { x: 0, z: 0 },            // départ, sur la berge gauche, au premier plan : position de l'accueil
  Q: { x: -2.5, z: -11 },       // rencontre, sur la même berge, un peu plus loin à gauche
  E: { x: 2.0, z: -18.2 },      // écrevisses, sur des pierres plates en eau peu profonde
  G: { ...ENTREE_GROTTE },      // entrée de la grotte, où la rivière s'engouffre
  C: { x: DANS_LA_GROTTE(8)[0] + AXE_GROTTE.z * 2.0, z: DANS_LA_GROTTE(8)[1] - AXE_GROTTE.x * 2.0 } // catiche du film : sur le promontoire
};

/* Sol de la grotte le long de son axe : des berges étroites au-dessus du ruisseau, puis la berge plus haute de la catiche. */
const SOL_ENTREE = -0.02;
const solTunnel = (t) => niveauSouterrain(t) + 0.22 + 0.25 * lisser(10.6, 11.6, t);

/* Distance à l'axe de la grotte, et position le long de cet axe. */
function prochesDeLaGrotte(x, z) {
  // étape C2 : l'axe est droit jusqu'à 12,5 m, puis tourne vers la droite (la rivière sort du champ derrière la roche)
  let meilleur = { distance: Infinity, t: 0 };
  for (let i = 0; i < AXE_VIRAGE.length - 1; i++) {
    const [ax, az, at] = AXE_VIRAGE[i], [bx, bz, bt] = AXE_VIRAGE[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const u = limiter(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), d = Math.hypot(x - ax - dx * u, z - az - dz * u);
    if (d < meilleur.distance) meilleur = { distance: d, t: at + (bt - at) * u };
  }
  return meilleur;
}

/* --- Hauteur du sol en tout point -------------------------------------------------------------------------- */
function hauteurSolBrut(x, z) {
  // La berge : un relief léger, qui monte doucement vers le fond et sur les côtés pour fermer la vue.
  let h = 0.35 + 0.12 * Math.sin(0.23 * x) * Math.cos(0.19 * z) + 0.08 * Math.sin(0.5 * x + 1.3) * Math.sin(0.41 * z);
  h += Math.max(0, -z - 30) * 0.05;
  h += 4 * lisser(13, 32, Math.abs(x - 2)) + 5 * lisser(-55, -85, z);
  // La colline de la grotte, au-dessus du ruisseau souterrain.
  const [cx, cz] = DANS_LA_GROTTE(7);
  h += 1.6 * lisser(9, 3.5, Math.hypot(x - cx, z - cz)); // un ressaut doux : le relief est fait par les rochers

  // Le lit de la rivière, peu profond près des écrevisses.
  const r = prochesDeLaRiviere(x, z);
  const profondeur = 1.0 - 0.72 * lisser(3, 1, Math.hypot(x - POINTS_BRUT.E.x, z - POINTS_BRUT.E.z));
  const lit = r.niveau - profondeur + 0.75 * profondeur * (r.distance / r.demi) ** 2;
  h = Math.min(h, melanger(lit, Math.max(h, r.niveau + 0.35), lisser(r.demi - 0.3, r.demi + 1.6, r.distance)));

  // Le sol de la grotte, de part et d'autre du ruisseau souterrain.
  const g = prochesDeLaGrotte(x, z);
  h = Math.min(h, melanger(solTunnel(g.t), h, lisser(2.4, 3.7, g.distance)));
  return h;
}

/* La caméra (ou un point) est-elle dans la grotte ? Sert à couper les contours et à alléger la brume à l'intérieur. */
function dansLaGrotteBrut(x, z) {
  const g = prochesDeLaGrotte(x, z);
  return lisser(0.2, 1.2, g.t) * (1 - lisser(RAYON_GROTTE - 0.4, RAYON_GROTTE + 0.6, g.distance));
}

/* Niveau de l'eau en un point. */
function niveauEauBrut(x, z) {
  return prochesDeLaRiviere(x, z).niveau;
}

/* Les pierres plates des écrevisses, en eau peu profonde : x, z, rayon. Leur dessus affleure à 5 cm au-dessus de l'eau. */
const PLATES_BRUT = [[1.3, -17.5, 0.55], [2.8, -18.6, 0.5], [1.8, -19.5, 0.45]];
const dessusPlate = (x, z) => niveauEauBrut(x, z) + 0.05;

/* Hauteur sur laquelle une patte se pose : le sol, ou le dessus d'une pierre plate. */
function hauteurAppuiBrut(x, z) {
  let h = hauteurSolBrut(x, z);
  for (const [px, pz, r] of PLATES_BRUT) if (Math.hypot(x - px, z - pz) < r * 0.92) h = Math.max(h, dessusPlate(px, pz));
  return h;
}

/* --- Dégagements : le chemin de la caméra du film (repère resserré). Rien de haut ni d'opaque n'y pousse (roseaux,
   troncs, souches, pierres, arbres), pour qu'aucun objet ne passe devant l'objectif. À définir avant construireMonde. */
let DEGAGEMENTS = [];
export function definirDegagements(points, rayon = 1.2) { DEGAGEMENTS = points.map(([x, z]) => [x, desserre(z)]); RAYON_DEGAGEMENT = rayon; }
let RAYON_DEGAGEMENT = 1.2;
const degage = (x, z, marge = 0) => DEGAGEMENTS.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < RAYON_DEGAGEMENT + marge);

/* --- Fonctions du repère resserré (celui du film), pour le reste du jeu ------------------------------------- */
export function hauteurSol(x, z) { return hauteurSolBrut(x, desserre(z)); }
export function niveauEau(x, z) { return niveauEauBrut(x, desserre(z)); }
export function hauteurAppui(x, z) { return hauteurAppuiBrut(x, desserre(z)); }
export function dansLaGrotte(x, z) { return dansLaGrotteBrut(x, desserre(z)); }
export const POINTS = Object.fromEntries(Object.entries(POINTS_BRUT).map(([k, p]) => [k, { ...p, z: serre(p.z) }]));
export const PLATES = PLATES_BRUT.map(([x, z, r]) => [x, serre(z), r]);

/* --- Le graphe des points de passage ----------------------------------------------------------------------- */
// milieu des nœuds : « berge » (la loutre marche) ou « eau » (elle nage en surface).
const NOEUDS = {
  A: { ...POINTS_BRUT.A, milieu: 'berge' },
  P1: { x: -1.4, z: -5.5, milieu: 'berge' },   // chemin de berge vers Q
  Q: { ...POINTS_BRUT.Q, milieu: 'berge' },
  W1: { x: 0.4, z: -12, milieu: 'eau' },       // la loutre entre dans l'eau
  D1: { x: 1.3, z: -13.2, milieu: 'eau' },     // début du court tronçon en plongée
  D2: { x: 1.9, z: -15.8, milieu: 'eau' },     // fin du tronçon en plongée
  E: { ...POINTS_BRUT.E, milieu: 'eau' },
  W2: { x: 3.2, z: -23, milieu: 'eau' },
  G: { ...POINTS_BRUT.G, milieu: 'eau' },           // la rivière s'engouffre dans la grotte
  T1: { x: DANS_LA_GROTTE(6)[0], z: DANS_LA_GROTTE(6)[1], milieu: 'eau' }, // ruisseau souterrain
  C: { ...POINTS_BRUT.C, milieu: 'berge' }
};

// Arêtes : [nœud, nœud, milieu du trajet]. « plongee » : la loutre passe sous l'eau, le souffle baisse.
// Seuls trois trajets servent : du départ A à l'étape 1 (Q), de 1 à 2 (grotte G) et de 2 à 3 (catiche C), dans les
// deux sens. Le retour à l'accueil se fait par un fondu.
const ARETES = [
  ['A', 'P1', 'berge'], ['P1', 'Q', 'berge'], ['Q', 'W1', 'eau'], ['W1', 'D1', 'eau'], ['D1', 'D2', 'plongee'],
  ['D2', 'E', 'eau'], ['E', 'W2', 'eau'], ['W2', 'G', 'eau'], ['G', 'T1', 'eau'], ['T1', 'C', 'eau']
];

/* Position 3D d'un nœud : hauteur de la loutre posée sur le sol, ou nageant en surface. */
function positionNoeud(id) {
  const n = NOEUDS[id];
  const y = n.milieu === 'berge' ? hauteurSolBrut(n.x, n.z) + 0.12 : niveauEauBrut(n.x, n.z) - 0.03;
  return new Vector3(n.x, y, serre(n.z));
}

export class Graphe {
  constructor() {
    this.ids = Object.keys(NOEUDS);
    this.positions = Object.fromEntries(this.ids.map((id) => [id, positionNoeud(id)]));
    this.milieux = Object.fromEntries(this.ids.map((id) => [id, NOEUDS[id].milieu]));
    this.voisins = Object.fromEntries(this.ids.map((id) => [id, []]));
    for (const [a, b, milieu] of ARETES) {
      const longueur = this.positions[a].distanceTo(this.positions[b]);
      this.voisins[a].push({ id: b, longueur, milieu });
      this.voisins[b].push({ id: a, longueur, milieu });
    }
    // Plus courtes distances entre tous les nœuds (le graphe est petit : calcul unique au montage).
    this.distances = {};
    this.suivants = {};
    for (const depart of this.ids) {
      const { distances, precedents } = this.dijkstra(depart);
      this.distances[depart] = distances;
      this.suivants[depart] = precedents;
    }
  }

  dijkstra(depart) {
    const distances = Object.fromEntries(this.ids.map((id) => [id, Infinity]));
    const precedents = {};
    const restants = new Set(this.ids);
    distances[depart] = 0;
    while (restants.size) {
      let courant = null;
      for (const id of restants) if (courant === null || distances[id] < distances[courant]) courant = id;
      restants.delete(courant);
      for (const { id, longueur } of this.voisins[courant]) {
        const d = distances[courant] + longueur;
        if (d < distances[id]) { distances[id] = d; precedents[id] = courant; }
      }
    }
    return { distances, precedents };
  }

  /* Suite de nœuds du plus court chemin, de depart à arrivee inclus. */
  itineraire(depart, arrivee) {
    const suite = [arrivee];
    const precedents = this.suivants[depart];
    while (suite[0] !== depart) suite.unshift(precedents[suite[0]]);
    return suite;
  }

  milieuArete(a, b) {
    return this.voisins[a].find((v) => v.id === b)?.milieu ?? 'eau';
  }

  /* Distance réelle depuis une position située sur l'arête (a, b) jusqu'au nœud cible, par le graphe. */
  distanceDepuis(position, arete, cible) {
    const viaA = position.distanceTo(this.positions[arete.a]) + this.distances[arete.a][cible];
    const viaB = position.distanceTo(this.positions[arete.b]) + this.distances[arete.b][cible];
    return Math.min(viaA, viaB);
  }

  /* Construit le chemin lissé qui mène de la position actuelle (sur l'arête donnée) au nœud cible.
     Le résultat est une suite d'échantillons rapprochés : position, milieu et hauteur de référence. */
  chemin(position, arete, cible) {
    const viaA = position.distanceTo(this.positions[arete.a]) + this.distances[arete.a][cible];
    const viaB = position.distanceTo(this.positions[arete.b]) + this.distances[arete.b][cible];
    const premier = viaA <= viaB ? arete.a : arete.b;
    let ids = this.itineraire(premier, cible);
    const aretes = [];
    if (position.distanceTo(this.positions[premier]) < 0.2) {
      // La loutre est déjà sur le premier nœud : on ne le répète pas.
      ids = ids.slice(1);
      if (!ids.length) return null;
      aretes.push({ a: premier, b: ids[0] });
    } else {
      // Premier tronçon : de la position actuelle au premier nœud, le long de l'arête où se trouve la loutre.
      aretes.push({ a: arete.a, b: arete.b });
    }
    for (let i = 1; i < ids.length; i++) aretes.push({ a: ids[i - 1], b: ids[i] });

    const points = [position.clone(), ...ids.map((id) => this.positions[id].clone())];
    const milieux = aretes.map(({ a, b }) => a === b ? (NOEUDS[a].milieu === 'berge' ? 'berge' : 'eau') : this.milieuArete(a, b));
    return echantillonner(points, milieux, aretes, cible);
  }
}

/* Lisse la suite de points par une courbe, puis la découpe en échantillons rapprochés. */
const ECHANTILLONS_PAR_TRONCON = 24;
function echantillonner(points, milieux, aretes, cible) {
  const courbe = points.length > 2 ? new CatmullRomCurve3(points, false, 'centripetal') : null;
  const troncons = points.length - 1;
  const echantillons = [];
  let cumul = 0;
  let precedent = null;
  for (let i = 0; i < troncons; i++) {
    for (let k = i === 0 ? 0 : 1; k <= ECHANTILLONS_PAR_TRONCON; k++) {
      const u = k / ECHANTILLONS_PAR_TRONCON;
      const p = courbe ? courbe.getPoint((i + u) / troncons) : points[0].clone().lerp(points[1], u);
      const milieu = milieux[i];
      let yRef = p.y;
      if (milieu === 'berge') yRef = Math.max(p.y, hauteurSol(p.x, p.z) + 0.12);
      // En plongée, la loutre descend sous la surface puis remonte, en arc.
      const plongee = milieu === 'plongee' ? -0.9 * Math.sin(Math.PI * u) : 0;
      const position = new Vector3(p.x, yRef + plongee, p.z);
      if (precedent) cumul += Math.hypot(position.x - precedent.x, position.z - precedent.z);
      echantillons.push({ position, yRef, milieu, profondeur: -plongee, distance: cumul, arete: aretes[i] });
      precedent = position;
    }
  }
  return { echantillons, longueur: cumul, cible };
}

/* --- Construction du décor --------------------------------------------------------------------------------- */
export function construireMonde(scene, { qualite = 'haute' } = {}) {
  const monde = new Group();
  monde.name = 'monde';
  scene.add(monde);
  const ombres = qualite === 'haute';

  /* Le terrain : une grande nappe en relief, colorée selon la hauteur (vase au bord de l'eau, herbe, roche). */
  const finesse = qualite === 'haute' ? 180 : 120;
  const terrainGeo = new PlaneGeometry(200, 200, finesse, finesse);
  terrainGeo.rotateX(-Math.PI / 2);
  terrainGeo.translate(0, 0, -40);
  const pos = terrainGeo.attributes.position;
  const teintes = [];
  const cTerre = new Color(COULEURS.terre), cMousse = new Color(COULEURS.mousseSol), cHerbeSeche = new Color('#6a6c52'), cVase = new Color(COULEURS.vase), cHerbe = new Color(COULEURS.herbe), cHerbe2 = new Color(COULEURS.herbeClaire), cRoche = new Color(COULEURS.roche);
  const c = new Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = hauteurSolBrut(x, z);
    pos.setY(i, h);
    c.copy(cHerbe).lerp(cHerbe2, 0.5 + 0.5 * Math.sin(x * 0.7) * Math.cos(z * 0.5));
    // Des zones nettes : mousse plus verte, terre brune, et des écarts de valeur entre elles.
    const taches = (a, b, c2, d) => Math.sin(x * a + c2) * Math.cos(z * b + d) + 0.45 * Math.sin(x * a * 2.3 - z * b * 1.7 + d);
    c.lerp(cMousse, 0.9 * lisser(0.25, 0.55, taches(0.95, 0.8, 0.6, -1.1)));
    c.lerp(cTerre, 0.85 * lisser(0.35, 0.6, taches(0.7, 1.05, 1.7, 0.4)));
    c.lerp(cHerbeSeche, 0.6 * lisser(0.5, 0.75, taches(1.3, 0.6, 2.9, 2.2)));
    c.lerp(cVase, lisser(0.3, 0.05, h - niveauEauBrut(x, z)));
    // étape C : dans la grotte, le fond du ruisseau est clair (sable, petits galets) et les berges sont de pierre chaude
    const dansG = dansLaGrotteBrut(x, z);
    if (dansG > 0.05) {
      const sous = h < niveauEauBrut(x, z) + 0.02;
      const fond = new Color('#8f8873').lerp(new Color('#a49c84'), 0.5 + 0.5 * Math.sin(x * 9.1) * Math.cos(z * 8.3)).lerp(new Color('#6d6656'), lisser(0.3, 0.7, Math.sin(x * 23.0 + z * 17.0) * Math.sin(x * 13.0 - z * 29.0)));
      c.lerp(sous ? fond : new Color('#6f5f4c'), dansG);
    }
    c.lerp(cRoche, lisser(2.2, 4.5, h - Math.max(0, -z - 30) * 0.05));
    teintes.push(c.r, c.g, c.b);
  }
  terrainGeo.setAttribute('color', new Float32BufferAttribute(teintes, 3));
  terrainGeo.computeVertexNormals();
  const terrain = new Mesh(terrainGeo, new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 }));
  terrain.receiveShadow = ombres;
  terrain.name = 'terrain';
  terrain.userData.deformer = true;
  monde.add(terrain);

  /* L'eau : un ruban qui suit la rivière jusque dans la grotte. Stylisée et un peu transparente (on devine le corps des
     loutres qui nagent), plus claire et plus légère près des berges ; de fines vaguelettes, d'une régularité cassée,
     descendent le courant ; la lune s'y reflète en une traînée de reflets qui scintillent. Sa couleur et sa
     transparence suivent la Santé de la rivière. */
  const dirLune = { value: new Vector3(0.4, 0.3, -1).normalize() }; // partagée avec le ciel
  // Le reflet prend une teinte bleutée (couleur spéculaire) : l'eau se distingue de la berge en couleur.
  const eauMat = new MeshPhysicalMaterial({ color: COULEURS.eauTrouble, roughness: 0.74, metalness: 0, specularColor: new Color('#6f8494'), specularIntensity: 0.7, transparent: true, opacity: 0.8 });   // étape C2 : reflet de lune adouci (plus d'eau blanche)
  // L'eau écrit sa profondeur : les contours s'arrêtent à la surface (pas de silhouette claire des corps immergés).
  const temps = { value: 0 };
  // Étape C : l'eau vivante. Le courant file vers la grotte, plus vite au centre ; les reflets de la lune
  // scintillent en bandes irrégulières qui suivent le courant ; écume le long des berges et autour des pierres ; plus
  // claire et transparente près des berges, plus profonde au centre ; sillage en V derrière la loutre qui nage et anneaux
  // qui s'élargissent ; dans la grotte, une eau plus sombre. Bruits de valeur : aucun motif ne se répète.
  const uEau = {
    temps, loutre: { value: new Vector4(0, 0, 0, 0) }, sillage: { value: 0 },
    anneaux: { value: Array.from({ length: 8 }, () => new Vector4(0, 0, -99, 0)) },
    pierres: { value: Array.from({ length: 16 }, () => new Vector3(0, 0, 0)) },
    avanceGrotte: { value: 0 }, lenteur: { value: 1 }
  };
  eauMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uEau);
    const bruit = `
      float hasard2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float bruit2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hasard2(i), hasard2(i + vec2(1.0, 0.0)), f.x), mix(hasard2(i + vec2(0.0, 1.0)), hasard2(i + vec2(1.0, 1.0)), f.x), f.y); }
      float fbm2(vec2 p) { return 0.55 * bruit2(p) + 0.3 * bruit2(p * 2.1 + 3.7) + 0.15 * bruit2(p * 4.3 - 1.3); }`;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float temps;\nattribute float avance;\nattribute float travers;\nvarying float vAvance;\nvarying float vTravers;\nvarying vec3 vMonde;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAvance = avance; vTravers = travers;
        transformed.y += 0.005 * sin(avance * 1.6 - temps * 2.2 + travers * 1.7) * cos(travers * 3.1416)
          + 0.003 * sin(avance * 2.9 + travers * 4.3 - temps * 1.5);`)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMonde = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float temps, sillage, avanceGrotte, lenteur; uniform vec4 loutre; uniform vec4 anneaux[8]; uniform vec3 pierres[16];
        varying float vAvance; varying float vTravers; varying vec3 vMonde;
        ${bruit}
        // le courant : plus vite au centre qu'au bord ; chaque filet glisse à sa vitesse
        float courant(float tr) { return lenteur * (0.55 + 0.75 * (1.0 - tr * tr)); }
        float ecumeEau = 0.0, lueurEau = 0.0;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float tr = vTravers, av = vAvance - temps * courant(tr);
        // rides qui descendent le courant, étirées dans son sens (pas de tôle ondulée : bruit et non sinus)
        vec2 q = vec2(av * 1.1, tr * 7.5);                     // étirées dans le sens du courant
        float h0 = fbm2(q), hx = fbm2(q + vec2(0.07, 0.0)), hz = fbm2(q + vec2(0.0, 0.07));
        vec2 q2 = vec2(vAvance * 3.1 - temps * courant(tr) * 3.6, tr * 11.0 + 2.0);
        float g0 = bruit2(q2), gx = bruit2(q2 + vec2(0.06, 0.0)), gz = bruit2(q2 + vec2(0.0, 0.06));
        vec3 pente = vec3((hx - h0) * 0.65 + (gx - g0) * 0.3, 0.0, (hz - h0) * 0.65 + (gz - g0) * 0.3);
        // sillage en V derrière la loutre qui nage, et anneaux qui s'élargissent
        vec2 d = vMonde.xz - loutre.xy; float vit = length(loutre.zw);
        if (sillage > 0.01 && vit > 0.05) {
          vec2 dir = loutre.zw / vit, perp = vec2(-dir.y, dir.x);
          float arriere = -dot(d, dir), cote = abs(dot(d, perp));
          float bras = exp(-pow((cote - arriere * 0.36) / (0.05 + arriere * 0.06), 2.0)) * exp(-arriere / 1.6) * step(0.0, arriere);
          float onde = sin(arriere * 22.0 - temps * 9.0) * bras;
          pente.xz += 0.35 * onde * perp * sign(dot(d, perp)) * sillage * min(1.0, vit);
          ecumeEau += 0.55 * bras * smoothstep(0.6, 0.0, arriere) * sillage * min(1.0, vit);
        }
        for (int i = 0; i < 8; i++) {
          vec4 a = anneaux[i]; float age = temps - a.z;
          if (age > 0.0 && age < 3.5) {
            float r = 0.15 + 0.55 * age, dd = length(vMonde.xz - a.xy);
            float anneau = exp(-pow((dd - r) / (0.018 + 0.015 * age), 2.0)) * exp(-age * 1.3) * a.w;
            pente.xz += 0.35 * anneau * normalize(vMonde.xz - a.xy + 1e-4);
            ecumeEau += 0.45 * anneau;
          }
        }
        // écume autour des pierres
        for (int i = 0; i < 16; i++) {
          vec3 p = pierres[i]; if (p.z <= 0.0) continue;
          float dd = length(vMonde.xz - p.xy) - p.z;
          ecumeEau += smoothstep(0.1, 0.0, dd) * smoothstep(-0.06, 0.0, dd) * (0.2 + 0.6 * bruit2(vec2(atan(vMonde.z - p.y, vMonde.x - p.x) * 4.0, dd * 14.0 - temps * 1.5)));
        }
        normal = normalize(normal + vec3(pente.x, 0.0, pente.z));
        // filets clairs qui glissent avec le courant : on voit l'eau filer
        lueurEau = smoothstep(0.66, 0.9, fbm2(vec2(av * 0.6, tr * 18.0))) * (0.4 + 0.6 * (1.0 - tr * tr));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float berge = smoothstep(0.55, 1.0, abs(vTravers));
        // plus profonde et plus sombre au centre, plus claire et plus transparente près des berges (on devine le fond)
        diffuseColor.rgb = mix(diffuseColor.rgb * 0.82, diffuseColor.rgb * 1.4 + vec3(0.02, 0.025, 0.02), berge);
        diffuseColor.a *= 1.0 - 0.5 * berge;
        // écume des berges, irrégulière
        ecumeEau += berge * smoothstep(0.62, 0.88, fbm2(vec2((vAvance - temps * courant(vTravers)) * 2.3, vTravers * 9.0))) * 0.5;
        diffuseColor.rgb += vec3(0.03, 0.035, 0.04) * lueurEau;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.70, 0.75, 0.76), clamp(ecumeEau, 0.0, 1.0) * 0.6);
        diffuseColor.a = mix(diffuseColor.a, 0.95, clamp(ecumeEau, 0.0, 1.0) * 0.6);
        // dans la grotte : plus sombre
        float grotte = smoothstep(avanceGrotte - 0.5, avanceGrotte + 2.5, vAvance);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.10, 0.30, 0.26), vec3(0.20, 0.46, 0.38), berge), grotte);
        diffuseColor.a *= mix(1.0, 0.5 + 0.25 * (1.0 - berge), grotte);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directSpecular *= mix(1.0, 0.25, smoothstep(avanceGrotte - 0.5, avanceGrotte + 2.5, vAvance));`);
  };
  const ruban = rubanRiviere(eauMat);
  ruban.name = 'eau'; ruban.userData.deformer = true;
  monde.add(ruban);

  /* Des débris (feuilles, brindilles) qui dérivent avec le courant : ils montrent le sens de l'eau. */
  const courbeRiviere = new CatmullRomCurve3(RIVIERE.map(([x, z, n]) => new Vector3(x, n, z)), false, 'centripetal');
  const longueurRiviere = courbeRiviere.getLength();
  const mDebris = [new MeshStandardMaterial({ color: '#4c5a3c', roughness: 1 }), new MeshStandardMaterial({ color: COULEURS.bois, roughness: 1 })];
  const debris = [];
  for (let i = 0; i < 0; i++) {   // étape C2 : retirés (nénuphars octogonaux, bâton noir)
    const d = new Mesh(i % 3 ? new CylinderGeometry(0.09 + (i % 4) * 0.025, 0.09, 0.015, 7) : new BoxGeometry(0.4, 0.025, 0.04), mDebris[i % 3 ? 0 : 1]);
    d.userData.u = (i * 0.137) % 1;
    d.userData.travers = Math.sin(i * 2.7) * 0.55;
    d.userData.tourne = Math.sin(i * 1.3);
    debris.push(d);
    monde.add(d);
  }
  const point = new Vector3(), tangente = new Vector3();
  const placerDebris = (dt) => {
    for (const d of debris) {
      d.userData.u = (d.userData.u + dt * 0.9 / longueurRiviere) % 1;
      courbeRiviere.getPointAt(d.userData.u, point);
      courbeRiviere.getTangentAt(d.userData.u, tangente);
      const demi = prochesDeLaRiviere(point.x, point.z).demi;
      d.position.set(point.x - tangente.z * d.userData.travers * demi, point.y + 0.03, serre(point.z + tangente.x * d.userData.travers * demi));
      d.rotation.y += dt * 0.3 * d.userData.tourne;
    }
  };
  placerDebris(0);

  let prochainAnneau = 0;
  const eau = {
    materiau: eauMat,
    /* la loutre qui nage : position (x, z), vitesse (vx, vz) et force du sillage (0 hors de l'eau) */
    loutre(x, z, vx, vz, force) { uEau.loutre.value.set(x, z, vx, vz); uEau.sillage.value = force; },
    /* un anneau qui s'élargit depuis (x, z), à partir de l'instant t0 */
    anneau(x, z, t0, force = 0.5) { uEau.anneaux.value[prochainAnneau].set(x, z, t0, force); prochainAnneau = (prochainAnneau + 1) % 8; },
    /* mouvement réduit : le courant ralentit fortement */
    ralentir(lent) { uEau.lenteur.value = lent ? 0.15 : 1; },
    clarte: 0,
    cibleClarte: 0,
    regler(clarte, immediat = false) {
      this.cibleClarte = limiter(clarte, 0, 1);
      if (immediat) this.clarte = this.cibleClarte;
      this.appliquer();
    },
    appliquer() {
      eauMat.color.set(COULEURS.eauTrouble).lerp(new Color(COULEURS.eauClaire), this.clarte);
      eauMat.opacity = melanger(0.8, 0.58, this.clarte);
    },
    animer(dt, t, mouvement) {
      if (mouvement) { temps.value = t; placerDebris(dt); }
      if (Math.abs(this.cibleClarte - this.clarte) > 0.001) {
        this.clarte += (this.cibleClarte - this.clarte) * (1 - Math.exp(-dt * 1.2));
        this.appliquer();
      }
    }
  };

  /* Matériaux partagés du décor. */
  const mRoche = new MeshStandardMaterial({ color: COULEURS.roche, roughness: 0.95, flatShading: true });
  const mBois = new MeshStandardMaterial({ color: COULEURS.bois, roughness: 1, flatShading: true });

  const poser = (objet, x, z, dy = 0) => { objet.position.set(x, hauteurSolBrut(x, z) + dy, z); return objet; };

  /* Les pierres arrondies, le long des berges et dans l'eau. */
  const pierres = [
    [7.6, -1.5, 0.7], [-3.6, -3.2, 0.5], [8.2, -9, 0.6], [-4.8, -13.5, 0.8], [-0.6, -16.5, 0.45],
    [5.6, -15, 0.6], [-0.9, -21.5, 0.7], [6.4, -20.5, 0.55], [0.4, -25.5, 0.8], [-9, -4, 1.1], [11, -5, 0.9], [-6, -22, 1.0]
  ];
  for (const [x, z, r] of pierres) {
    if (degage(x, z, r)) continue;
    const p = poser(new Mesh(new IcosahedronGeometry(r, 1), mRoche), x, z, -r * 0.35);
    p.scale.set(1, 0.6, 1.1);
    p.rotation.y = x * 1.7;
    p.castShadow = ombres;
    monde.add(p);
  }

  /* Les pierres des écrevisses, en eau peu profonde : de vraies pierres arrondies, gris chaud, à peine bombées (leur
     dessus affleure à 5 cm au-dessus de l'eau). */
  const mPierreEau = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  const formePlate = lisse(new IcosahedronGeometry(1, 3));
  { const pp = formePlate.attributes.position, t = [], c = new Color(), v = new Vector3();
    for (let i = 0; i < pp.count; i++) { v.fromBufferAttribute(pp, i); c.set('#55574f').lerp(new Color('#4d6a46'), lisser(0.55, 0.85, v.y) * lisser(-0.3, 0.5, Math.sin(v.x * 5 + 1) * Math.cos(v.z * 4))); t.push(c.r, c.g, c.b); }
    formePlate.setAttribute('color', new Float32BufferAttribute(t, 3)); }
  for (const [x, z, r] of PLATES_BRUT) {
    const p = new Mesh(formePlate, mPierreEau);
    p.scale.set(r * 1.08, r * 0.34, r * 0.96);
    p.rotation.y = x * 2.1;
    p.position.set(x, niveauEauBrut(x, z) + 0.05 - r * 0.34, z);
    p.receiveShadow = ombres;
    monde.add(p);
  }

  /* Une chouette hulotte sur une branche morte, au bord du chemin : silhouette ronde, disque facial plus clair, petits
     yeux sombres ; elle tourne lentement la tête. */
  const chouette = new Group();
  const mPlumes = new MeshStandardMaterial({ color: '#5b4a3a', roughness: 1, flatShading: true });
  const mDisque = new MeshStandardMaterial({ color: '#7a6a55', roughness: 1, flatShading: true });
  const mOeil = new MeshStandardMaterial({ color: '#141210', roughness: 0.15 });
  const corpsChouette = new Mesh(new IcosahedronGeometry(1, 1), mPlumes);
  corpsChouette.scale.set(0.15, 0.21, 0.13);
  corpsChouette.position.y = 0.2;
  const teteChouette = new Group();
  teteChouette.position.y = 0.43;
  const crane = new Mesh(new IcosahedronGeometry(1, 1), mPlumes);
  crane.scale.set(0.12, 0.105, 0.11);
  const disqueFacial = new Mesh(new SphereGeometry(1, 10, 8), mDisque);
  disqueFacial.scale.set(0.1, 0.085, 0.035);
  disqueFacial.position.set(0, -0.005, 0.085);
  teteChouette.add(crane, disqueFacial);
  for (const s of [-1, 1]) {
    const oeil = new Mesh(new SphereGeometry(0.016, 8, 6), mOeil);
    oeil.position.set(s * 0.038, 0.01, 0.112);
    teteChouette.add(oeil);
  }
  // Un arbre mort, cassé au sommet ; la chouette se tient sur l'une de ses branches, tordue, qui part du tronc.
  const boisMort = (points, r0, r1) => {
    const courbe = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    const n = points.length * 5, g = new TubeGeometry(courbe, n, 1, 7, false);
    const p = g.attributes.position, centre = new Vector3();
    for (let i = 0; i <= n; i++) {
      courbe.getPointAt(i / n, centre);
      const r = r0 + (r1 - r0) * (i / n);
      for (let j = 0; j <= 7; j++) {
        const v = i * 8 + j;
        p.setXYZ(v, centre.x + (p.getX(v) - centre.x) * r, centre.y + (p.getY(v) - centre.y) * r, centre.z + (p.getZ(v) - centre.z) * r);
      }
    }
    g.computeVertexNormals();
    return new Mesh(g, mBois);
  };
  chouette.add(
    // le tronc, un peu penché, cassé net en haut
    boisMort([[-0.75, -3.1, -0.1], [-0.7, -2, -0.05], [-0.6, -0.9, -0.14], [-0.66, 0.2, -0.1], [-0.58, 1.05, -0.18]], 0.17, 0.08),
    // la branche de la chouette : elle part du tronc, plonge un peu, se tord et remonte en brindilles
    boisMort([[-0.64, -0.28, -0.12], [-0.38, -0.08, -0.04], [-0.12, -0.04, 0.03], [0.12, -0.03, 0], [0.38, 0.06, 0.06], [0.58, 0.22, 0.02], [0.7, 0.42, 0.08]], 0.065, 0.012),
    boisMort([[0.38, 0.06, 0.06], [0.52, 0.0, 0.2], [0.7, 0.04, 0.3]], 0.02, 0.007),
    // d'autres branches mortes, plus haut et de l'autre côté
    boisMort([[-0.62, 0.45, -0.12], [-0.9, 0.7, -0.05], [-1.05, 1.0, 0.05], [-1.3, 1.1, 0.02]], 0.05, 0.01),
    boisMort([[-0.66, -1.2, -0.1], [-0.95, -1.0, -0.3], [-1.2, -1.05, -0.45]], 0.045, 0.012),
    boisMort([[-0.6, 0.75, -0.16], [-0.42, 0.95, -0.3], [-0.38, 1.2, -0.28]], 0.035, 0.01),
    corpsChouette, teteChouette
  );
  chouette.position.set(-4.6, hauteurSolBrut(-4.6, -13.6) + 2.9, -13.6);
  chouette.rotation.y = 0.9;
  monde.add(chouette);

  /* Troncs couchés et racines (cylindres et arcs). La racine près du départ sert au repos de la loutre. */
  const troncs = [[-4.5, 1.2, 0.25, 4, 0.4], [9.5, -4, 0.3, 5, -0.7], [-6.5, -16, 0.3, 5, 0.2], [8.5, -21, 0.25, 4.5, 1.2]];
  for (const [x, z, r, l, a] of troncs) {
    if (degage(x, z, l / 2)) continue;
    const t = poser(new Mesh(new CylinderGeometry(r, r * 1.1, l, 8), mBois), x, z, r * 0.7);
    t.rotation.set(0, a, Math.PI / 2);
    t.castShadow = ombres;
    monde.add(t);
  }
  /* Souches et racines près du départ : la loutre se frotte contre l'une d'elles au réveil. Des racines effilées
     sortent de la souche et plongent dans la terre, en écorce gris brun. */
  const mEcorce = new MeshStandardMaterial({ color: '#4b4339', roughness: 1, flatShading: true });
  const racineEffilee = (points, rayon) => {
    const courbe = new CatmullRomCurve3(points);
    const g = new TubeGeometry(courbe, 14, rayon, 6, false);
    const p = g.attributes.position, centre = new Vector3();
    for (let i = 0; i <= 14; i++) {
      courbe.getPointAt(i / 14, centre);
      const k = 1 - 0.8 * (i / 14);
      for (let j = 0; j <= 6; j++) {
        const v = i * 7 + j;
        p.setXYZ(v, centre.x + (p.getX(v) - centre.x) * k, centre.y + (p.getY(v) - centre.y) * k, centre.z + (p.getZ(v) - centre.z) * k);
      }
    }
    g.computeVertexNormals();
    return new Mesh(g, mEcorce);
  };
  for (const [x, z, h, a] of [[1.55, -0.55, 0.42, 0.4], [-3.1, -2.4, 0.55, 2.2]]) {
    if (degage(x, z, 0.5)) continue;
    const y = hauteurSolBrut(x, z);
    const souche = new Mesh(new CylinderGeometry(0.16, 0.24, h, 7), mEcorce);
    souche.position.set(x, y + h / 2 - 0.04, z);
    souche.castShadow = ombres;
    monde.add(souche);
    for (let k = 0; k < 4; k++) {
      const ang = a + k * 1.6 + Math.sin(k * 2.7) * 0.4, l = 0.55 + 0.25 * ((k * 0.37) % 1);
      const dx = Math.cos(ang), dz = Math.sin(ang);
      const r = racineEffilee([
        new Vector3(x + dx * 0.1, y + h * 0.45, z + dz * 0.1),
        new Vector3(x + dx * l * 0.45, y + 0.08, z + dz * l * 0.45),
        new Vector3(x + dx * l, hauteurSolBrut(x + dx * l, z + dz * l) - 0.03, z + dz * l)
      ], 0.07);
      r.castShadow = ombres;
      monde.add(r);
    }
  }

  /* Arbres en silhouettes, en instances pour rester légers : des conifères à étages et des feuillus ronds, en aplats
     de verts sourds, plus sombres et plus bleutés au loin (la brume fait le reste), comme des découpes successives. */
  const arbres = [];
  for (let i = 0; i < 96; i++) {
    const angle = i * 2.399;
    const cote = i % 2 ? 1 : -1;
    const x = 2 + cote * (7.5 + (i * 7.3) % 26);
    const z = 9 - (i * 11.3) % 74;
    if (prochesDeLaRiviere(x, z).distance < prochesDeLaRiviere(x, z).demi + 2.5) continue;
    if (prochesDeLaGrotte(x, z).distance < 4.5) continue;
    if (x > -6 && x < 9 && z > -14) continue; // vue dégagée depuis le départ
    if (degage(x, z, 1.5)) continue;
    if (z > -24 && x > -12 && x < 15) continue; // le ciel et la lune restent visibles depuis l'accueil
    arbres.push([x, z, 0.75 + 0.45 * Math.abs(Math.sin(angle)), i % 5 === 0 && Math.hypot(x, z) > 22 ? 'feuillu' : 'conifere']);
  }
  for (let i = 0; i < 30; i++) arbres.push([-46 + i * 3.3, -62 - (i % 3) * 4.5, 1.05 + 0.15 * Math.sin(i * 1.7), 'conifere']);
  for (let i = 0; i < 22; i++) arbres.push([-40 + i * 4.1, -80 - (i % 2) * 5, 1.3, 'conifere']);
  const etages = [];
  for (let k = 0; k < 3; k++) {
    const e = new ConeGeometry(1.7 - k * 0.42, 2.6 - k * 0.35, 7, 1);
    e.translate(0, 3 + k * 1.35, 0);
    etages.push(e);
  }
  const formeConifere = mergeGeometries(etages);
  const formeFeuillu = new IcosahedronGeometry(1.9, 1);
  formeFeuillu.scale(1, 0.82, 1);
  formeFeuillu.translate(0, 4.2, 0);
  const mArbre = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true });
  const teinteArbre = (x, z, i) => {
    const loin = lisser(15, 70, Math.hypot(x, z));
    return new Color('#1f2d26').lerp(new Color('#263327'), 0.5 + 0.5 * Math.sin(i * 1.7)).lerp(new Color('#1a2427'), loin);
  };
  const fictif = new Object3D();
  const cimesParType = {};   // étape D2 : les formes faites dans Blender (foret.glb) remplacent celles-ci
  for (const [type, forme] of [['conifere', formeConifere], ['feuillu', formeFeuillu]]) {
    const liste = arbres.filter((a) => a[3] === type);
    const cimes = new InstancedMesh(forme, mArbre, liste.length);
    const troncs = new InstancedMesh(new CylinderGeometry(0.12, 0.2, 3, 5), mBois, liste.length);
    liste.forEach(([x, z, e], i) => {
      const y = hauteurSolBrut(x, z);
      fictif.position.set(x, y, z); fictif.scale.setScalar(e); fictif.rotation.set(0, i * 2.3, 0); fictif.updateMatrix();
      cimes.setMatrixAt(i, fictif.matrix);
      cimes.setColorAt(i, teinteArbre(x, z, i));
      fictif.position.set(x, y + 1.5 * e, z); fictif.updateMatrix();
      troncs.setMatrixAt(i, fictif.matrix);
    });
    cimes.castShadow = ombres;
    cimesParType[type] = cimes;
    monde.add(cimes, troncs);
  }

  /* Herbes : quatre formes de touffes (éventail, brins hauts, coussin ras, brins qui ploient), de tailles, d'inclinaisons
     et de teintes variées, semées au hasard ; moins nombreuses au premier plan, pour qu'aucun motif ne se répète. */
  const brin = (largeur, hauteur, penche, rotY, ploie = 0) => {
    const b = new PlaneGeometry(largeur, hauteur, 1, ploie ? 3 : 1);
    b.translate(0, hauteur / 2, 0);
    if (ploie) { const p = b.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + ploie * (p.getY(i) / hauteur) ** 2); }
    b.rotateZ(penche);
    b.rotateY(rotY);
    return b;
  };
  const formesTouffes = [
    mergeGeometries([0, 1, 2, 3, 4].map((k) => brin(0.09, 1, (k - 2) * 0.28, k * 0.63))),               // éventail
    mergeGeometries([0, 1, 2].map((k) => brin(0.05, 1.6, (k - 1) * 0.1, k * 1.1))),                      // brins hauts
    mergeGeometries([0, 1, 2, 3, 4, 5, 6].map((k) => brin(0.1, 0.45, (k - 3) * 0.32, k * 0.9))),        // coussin ras
    mergeGeometries([0, 1, 2, 3].map((k) => brin(0.06, 1.25, (k - 1.5) * 0.15, k * 1.57, 0.35)))       // brins qui ploient
  ];
  // Normales tournées vers le ciel : les touffes prennent la lumière comme le sol qui les porte.
  for (const g of formesTouffes) { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
  const hasard = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const herbes = [[], [], [], []];
  const nombreHerbes = qualite === 'haute' ? 2200 : 1200;
  let posees = 0;
  for (let i = 0; i < nombreHerbes * 5 && posees < nombreHerbes; i++) {
    const u = hasard(i), v = hasard(i + 0.5);
    const x = -14 + u * 30, z = 4 - Math.pow(v, 1.6) * 36;
    const h = hauteurSolBrut(x, z);
    if (h - niveauEauBrut(x, z) < 0.12 || prochesDeLaGrotte(x, z).distance < 3.5) continue;
    const pres = Math.hypot(x, z);
    if (pres < 0.8 || hasard(i + 0.9) > 0.25 + 0.75 * lisser(1.5, 6, pres)) continue; // clairsemé au premier plan
    const forme = Math.floor(hasard(i + 0.33) * 4);
    herbes[forme].push([x, h, z, 0.08 + 0.17 * hasard(i + 0.25), i]);
    posees++;
  }
  const mHerbe = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, side: DoubleSide });
  // Les deux faces d'un brin gardent la normale vers le ciel (sinon la face arrière, retournée, reste noire).
  mHerbe.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
  };
  const teintesHerbe = ['#3c4a3d', '#4a5a45', '#56614a', '#5e5a44', '#44524a'];
  herbes.forEach((liste, f) => {
    const inst = new InstancedMesh(formesTouffes[f], mHerbe, liste.length);
    liste.forEach(([x, y, z, t, i], k) => {
      fictif.position.set(x, y - 0.02, z);
      fictif.scale.set(t * (1.1 + 0.6 * hasard(i + 0.6)), t * (0.8 + 0.5 * hasard(i + 0.7)), t * (1.1 + 0.6 * hasard(i + 0.8)));
      fictif.rotation.set((hasard(i + 0.15) - 0.5) * 0.35, hasard(i + 0.45) * 6.28, (hasard(i + 0.55) - 0.5) * 0.35);
      fictif.updateMatrix();
      inst.setMatrixAt(k, fictif.matrix);
      inst.setColorAt(k, new Color(teintesHerbe[Math.floor(hasard(i + 0.65) * teintesHerbe.length)]).lerp(new Color('#6b6a52'), hasard(i + 0.75) * 0.3));
    });
    monde.add(inst);
  });

  /* Roseaux : des tiges fines et souples en touffes le long des berges, certaines portant leur épi brun. */
  const tiges = [];
  for (let i = 0; i < 40; i++) {
    // Le long des deux berges de la rivière, de l'amont jusqu'à l'entrée de la grotte.
    const u = i / 40 * 0.62;
    const p = courbeRiviere.getPointAt(u), t = courbeRiviere.getTangentAt(u);
    const cote = i % 2 ? 1 : -1;
    const demi = prochesDeLaRiviere(p.x, p.z).demi;
    const x = p.x - t.z * cote * (demi + 0.1), z = p.z + t.x * cote * (demi + 0.1);
    if (Math.hypot(x - NOEUDS.W1.x, z - NOEUDS.W1.z) < 2.2) continue; // passage libre là où la loutre entre dans l'eau
    if (z > -9 && x < 6) continue; // et devant le départ, pour garder la vue dégagée
    if (Math.hypot(x - 1.1, z + 10.2) < 3.2) continue; // ni devant la caméra de la rencontre du Q
    for (let k = 0; k < 9; k++) { const tx = x + Math.sin(i + k * 2.1) * 0.5, tz = z + Math.cos(i * 3 + k) * 0.4; if (!degage(tx, tz)) tiges.push([tx, tz, 0.9 + ((i + k) % 5) * 0.22]); }
  }
  const tige = new PlaneGeometry(0.03, 1, 1, 4);
  tige.translate(0, 0.5, 0);
  const pt = tige.attributes.position;
  for (let i = 0; i < pt.count; i++) pt.setX(i, pt.getX(i) + 0.07 * pt.getY(i) * pt.getY(i)); // la tige ploie
  const mRoseauSouple = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, side: DoubleSide });
  const roseaux = new InstancedMesh(tige, mRoseauSouple, tiges.length);
  const epis = new InstancedMesh(new CylinderGeometry(0.022, 0.022, 0.14, 5), new MeshStandardMaterial({ color: '#4a3826', roughness: 1 }), tiges.length);
  let nEpis = 0;
  tiges.forEach(([x, z, h], i) => {
    const y = Math.max(hauteurSolBrut(x, z), -0.3);
    fictif.position.set(x, y, z); fictif.scale.set(1, h, 1); fictif.rotation.set(0, i * 2.2, 0); fictif.updateMatrix();
    roseaux.setMatrixAt(i, fictif.matrix);
    roseaux.setColorAt(i, new Color('#4d573e').lerp(new Color('#6a6a45'), (i * 0.618) % 1 * 0.7));
    if (i % 4 === 0) {
      fictif.position.set(x + 0.07 * h * Math.cos(i * 2.2) * 0.8, y + h * 0.86, z - 0.07 * h * Math.sin(i * 2.2) * 0.8);
      fictif.scale.setScalar(1); fictif.updateMatrix();
      epis.setMatrixAt(nEpis++, fictif.matrix);
    }
  });
  epis.count = nEpis;
  monde.add(roseaux, epis);

  /* Brume : de longues nappes pâles et basses au-dessus de la rivière et des lointains, presque immobiles. */
  const nappe = halo('rgba(70,80,84,0.55)');
  for (const [x, y, z, l] of [[3, 0.45, -16, 14], [-6, 0.9, -34, 24], [12, 1.1, -40, 22], [-14, 1.2, -22, 16], [4, 1.6, -52, 34]]) {
    const b = new Sprite(new SpriteMaterial({ map: nappe, transparent: true, depthWrite: false, opacity: 0.55 }));
    b.scale.set(l, l * 0.12, 1);
    b.position.set(x, niveauEauBrut(x, z) + y, z);
    monde.add(b);
  }

  /* La grotte : un demi-tunnel creux, fermé au fond, éclairé de l'intérieur par une lumière chaude. */
  const grotte = new Group();
  grotte.name = 'grotte';
  // Parois en roche arrondie et moussue : la voûte est bosselée doucement, ombrée sans facettes, et teintée de mousse
  // vers le bas et par taches.
  const mGrotte = new MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.82, side: DoubleSide });
  // Étape C : une voûte creusée par l'eau, en creux arrondis qui se suivent ; des parois
  // en strates (de petits ressauts horizontaux) ; une pierre chaude (beige, ocre, brun clair), plus sombre et luisante au
  // ras de l'eau ; un peu de mousse seulement près de l'entrée.
  const voute = new CylinderGeometry(RAYON_GROTTE, RAYON_GROTTE, LONGUEUR_GROTTE, 72, 64, true, 0, Math.PI);
  {
    const p = voute.attributes.position, teintes = [], cc = new Color();
    const ocre = new Color('#8b745c'), beige = new Color('#a48d72'), brun = new Color('#6b5846'), mouille = new Color('#3f352c'), mousse = new Color('#4a5e3f');
    const frac = (v) => v - Math.floor(v);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);   // y : le long de la grotte ; a : l'angle autour de l'axe
      const h = Math.max(0, x) / RAYON_GROTTE;                                     // hauteur relative (avant la rotation, x monte) : 0 au pied, 1 en haut
      const le = y + LONGUEUR_GROTTE / 2;                                          // distance depuis l'entrée
      // voûte creusée par l'eau : de grands creux arrondis, en écailles, plus marqués en haut
      const creux = 0.16 * h * (0.5 + 0.5 * Math.sin(le * 1.3 + a * 2.1)) * (0.5 + 0.5 * Math.sin(le * 0.7 - a * 3.3 + 1.0));
      // strates : de petits ressauts horizontaux sur les parois (une marche tous les 18 cm environ)
      const hauteur = RAYON_GROTTE * h, strate = frac(hauteur / 0.18 + 0.15 * Math.sin(le * 0.9));
      const ressaut = 0.07 * (1 - h * 0.7) * (strate < 0.3 ? strate / 0.3 : 1) + 0.05 * (1 - h) * Math.sin(le * 0.45 + 1.7);
      const k = 1 - creux + ressaut;
      p.setXYZ(i, x * k, y, z * k);
      const bande = strate < 0.3 ? 0.0 : 0.5 + 0.5 * Math.sin(hauteur / 0.18 * 2.4 + le * 0.3);   // le dessous de chaque strate, plus sombre
      cc.copy(brun).lerp(ocre, 0.4 + 0.6 * bande).lerp(beige, bande * 0.6).lerp(brun, 0.4 * (0.5 + 0.5 * Math.sin(le * 1.7 + a * 4.0)));
      cc.lerp(mouille, lisser(0.12, 0.0, h) * 0.8);                                 // au ras de l'eau : sombre et mouillée
      cc.lerp(mousse, lisser(3.0, 0.5, le) * lisser(0.5, 0.15, h) * 0.6);          // un peu de mousse près de l'entrée
      teintes.push(cc.r, cc.g, cc.b);
    }
    voute.setAttribute('color', new Float32BufferAttribute(teintes, 3));
    voute.computeVertexNormals();
  }
  voute.rotateZ(Math.PI / 2);
  const angleGrotte = Math.atan2(-AXE_GROTTE.z, AXE_GROTTE.x);
  voute.rotateY(angleGrotte);
  const tunnel = new Mesh(voute, mGrotte);
  tunnel.position.set(POINTS_BRUT.G.x + AXE_GROTTE.x * (LONGUEUR_GROTTE / 2 - 0.5), BASE_GROTTE, POINTS_BRUT.G.z + AXE_GROTTE.z * (LONGUEUR_GROTTE / 2 - 0.5));
  tunnel.castShadow = ombres;
  // étape C2 : la voûte vient de grotte.glb : ce tube n'est plus ajouté
  // Un seul relief : un affleurement rocheux bas, moussu, dont la grotte s'ouvre à la base, là où la rivière
  // s'engouffre. Une rangée de rochers fait la face (au-dessus de l'arche, et de part et d'autre sur le sol), d'autres
  // couvrent le dessus jusqu'au fond ; de la mousse coiffe les rochers du haut ; des racines pendent devant l'entrée.
  // Position : le long de l'axe de la grotte (le), décalage sur le côté (lc).
  const cote = new Vector3(-AXE_GROTTE.z, 0, AXE_GROTTE.x);
  const versGrotte = (le, lc) => [POINTS_BRUT.G.x + AXE_GROTTE.x * le + cote.x * lc, POINTS_BRUT.G.z + AXE_GROTTE.z * le + cote.z * lc];
  const hautArche = BASE_GROTTE + RAYON_GROTTE;
  const rochers = [];
  for (let k = 0; k <= 10; k++) {
    const lc = -6.5 + k * 1.3, r = 1.05 + 0.35 * Math.abs(Math.sin(k * 1.9));
    const [x, z] = versGrotte(-0.2 + 0.25 * Math.sin(k * 2.3), lc);
    const surArche = Math.abs(lc) < 2.3;
    const y = surArche ? hautArche + r * 0.25 : hauteurSolBrut(x, z) + r * 0.25 + 0.5 * lisser(6.5, 2.3, Math.abs(lc));
    rochers.push([x, y, z, r, k]);
  }
  for (const [le, lc, r] of [[1.6, -1.6, 1.4], [1.8, 1.4, 1.3], [3.4, 0, 1.6], [3.6, -3.2, 1.3], [3.2, 3.3, 1.2], [5.6, -1.2, 1.5],
    [5.8, 1.8, 1.4], [8, 0.2, 1.6], [10.5, -0.8, 1.5], [12.8, 0.6, 1.6], [7.4, -3.4, 1.1], [7.6, 3.5, 1.1]]) {
    const [x, z] = versGrotte(le, lc);
    rochers.push([x, Math.max(hautArche + 0.12 + 0.72 * r, hauteurSolBrut(x, z) + r * 0.2), z, r, le * 3 + lc]);   // étape C : au-dessus de la voûte, sans la traverser
  }
  // Roche arrondie, à peine bosselée, ombrée sans facettes (plus de gros polygones sombres en paroi).
  const formeRocher = new IcosahedronGeometry(1, 2);
  {
    const p = formeRocher.attributes.position, v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      v.multiplyScalar(1 + 0.06 * Math.sin(v.x * 4.1 + v.y * 2.3) + 0.04 * Math.sin(v.z * 5.3 - v.x * 1.7));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    formeRocher.computeVertexNormals();
  }
  const blocs = new InstancedMesh(formeRocher, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), rochers.length);
  const mousses = new InstancedMesh(formeRocher, new MeshStandardMaterial({ color: '#40583d', roughness: 1 }), rochers.length);
  let nMousses = 0;
  rochers.forEach(([x, y, z, r, g], i) => {
    fictif.position.set(x, y, z); fictif.scale.set(r * 1.15, r * 0.72, r); fictif.rotation.set(0, g * 0.7, 0); fictif.updateMatrix();
    blocs.setMatrixAt(i, fictif.matrix);
    blocs.setColorAt(i, new Color('#4a4d4b').lerp(new Color('#5a5850'), Math.abs(Math.sin(g * 3.1)) * 0.6));
    if (y > hautArche - 0.3 || i % 3 === 0) { // une calotte de mousse sur le dessus
      fictif.position.set(x, y + r * 0.42, z); fictif.scale.set(r * 0.95, r * 0.32, r * 0.85); fictif.updateMatrix();
      mousses.setMatrixAt(nMousses++, fictif.matrix);
    }
  });
  mousses.count = nMousses;
  blocs.castShadow = ombres;
  grotte.add(blocs, mousses);
  // Racines qui pendent devant l'entrée, depuis le haut de l'arche.
  const mRacinePendante = new MeshStandardMaterial({ color: '#4b4339', roughness: 1, flatShading: true });
  for (let k = 0; k < 7; k++) {
    const lc = -1.9 + k * 0.62 + 0.15 * Math.sin(k * 3.7), long = 0.3 + 0.38 * Math.abs(Math.sin(k * 2.1));
    const [x, z] = versGrotte(-0.75, lc);
    const courbe = new CatmullRomCurve3([new Vector3(x, hautArche + 0.2, z), new Vector3(x + 0.12 * Math.sin(k), hautArche - long * 0.45, z - 0.08), new Vector3(x - 0.08 * Math.cos(k), hautArche - long, z + 0.06)]);
    const g = new TubeGeometry(courbe, 8, 0.018, 5, false);
    const p = g.attributes.position, centre = new Vector3();
    for (let i = 0; i <= 8; i++) {
      courbe.getPointAt(i / 8, centre);
      const k = 1 - 0.75 * i / 8;
      for (let j = 0; j <= 5; j++) { const v = i * 6 + j; p.setXYZ(v, centre.x + (p.getX(v) - centre.x) * k, centre.y + (p.getY(v) - centre.y) * k, centre.z + (p.getZ(v) - centre.z) * k); }
    }
    g.computeVertexNormals();
    grotte.add(new Mesh(g, mRacinePendante));
  }
  /* L'intérieur : des rochers et de la mousse le long du ruisseau souterrain, des racines qui pendent de la voûte au-
     dessus de la catiche, et une litière de feuilles sèches sous le cairn. */
  const rochersInt = [];
  for (let k = 0; k < 18; k++) {
    const le = 1.2 + k * 0.72, lc = (k % 2 ? 1 : -1) * (1.75 + 0.35 * Math.abs(Math.sin(k * 1.7)));
    const [x, z] = versGrotte(le, lc);
    if (lc < 0 && le > 3.2 && le < 9.4) continue;   // étape C : la place du monticule et du promontoire
    rochersInt.push([x, hauteurSolBrut(x, z) - 0.05, z, 0.28 + 0.2 * Math.abs(Math.sin(k * 2.3)), k]);
  }
  const blocsInt = new InstancedMesh(formeRocher, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), rochersInt.length);
  const moussesInt = new InstancedMesh(formeRocher, new MeshStandardMaterial({ color: '#3c5038', roughness: 1 }), rochersInt.length);
  rochersInt.forEach(([x, y, z, r, g], i) => {
    fictif.position.set(x, y, z); fictif.scale.set(r * 1.2, r * 0.7, r); fictif.rotation.set(0, g, 0); fictif.updateMatrix();
    blocsInt.setMatrixAt(i, fictif.matrix);
    blocsInt.setColorAt(i, new Color('#6e5e4c').lerp(new Color('#806d57'), Math.abs(Math.sin(g * 2.9)) * 0.6));
    fictif.position.set(x, y + r * 0.45, z); fictif.scale.set(r * 0.9, r * 0.25, r * 0.8); fictif.updateMatrix();
    moussesInt.setMatrixAt(i, fictif.matrix);
  });
  moussesInt.count = Math.floor(rochersInt.length * 0.6);
  grotte.add(blocsInt, moussesInt);
  for (let k = 0; k < 9; k++) {
    const le = 11.6 + k * 0.38, lc = -1.4 + (k * 0.71) % 2.8, long = 0.35 + 0.45 * Math.abs(Math.sin(k * 1.9));
    const [x, z] = versGrotte(le, lc);
    const haut = BASE_GROTTE + Math.sqrt(Math.max(0, RAYON_GROTTE * RAYON_GROTTE - lc * lc)) - 0.05;
    const courbe = new CatmullRomCurve3([new Vector3(x, haut, z), new Vector3(x + 0.05, haut - long * 0.5, z - 0.03), new Vector3(x - 0.03, haut - long, z + 0.02)]);
    const g = new TubeGeometry(courbe, 6, 0.022, 4, false);
    grotte.add(new Mesh(g, mRacinePendante));
  }
  const [lx, lz] = versGrotte(13.2, 0.4);
  const litiere = new Mesh(new CircleGeometry(1.1, 12), new MeshStandardMaterial({ color: '#3f3a2e', roughness: 1 }));
  litiere.rotation.x = -Math.PI / 2;
  litiere.position.set(lx, hauteurSolBrut(lx, lz) + 0.012, lz);
  // (étape C : l'ancienne litière, au fond, n'a plus lieu d'être : la catiche est sur le promontoire)

  // Lueur chaude mais contenue : elle ne teinte plus la loutre ni le cairn en orange.
  const lumiereGrotte = new PointLight('#aebccb', 3.2, 8, 1.6);           // étape C : la lune, pas un projecteur
  const solCatiche = DESSUS_PROMONTOIRE;
  lumiereGrotte.position.set(POINTS_BRUT.C.x, solCatiche + 1.3, POINTS_BRUT.C.z);
  // Une lumière plus faible à mi-chemin, pour que le ruisseau souterrain se lise.
  const lumiereRuisseau = new PointLight('#9fb0bf', 2.4, 8, 1.6);
  const [rx, rz] = DANS_LA_GROTTE(6.5);
  lumiereRuisseau.position.set(rx, 1.5, rz);
  grotte.add(lumiereRuisseau);
  grotte.add(lumiereGrotte);
  // Une lueur douce à l'entrée, pour que la grotte se repère de loin.
  const lueur = new Sprite(new SpriteMaterial({ map: halo('rgba(214,172,124,0.36)'), transparent: true, depthWrite: false, fog: false }));
  lueur.scale.set(5, 4, 1);
  lueur.position.set(POINTS_BRUT.G.x + AXE_GROTTE.x * 1.5, SOL_ENTREE + 1.1, POINTS_BRUT.G.z + AXE_GROTTE.z * 1.5);
  grotte.add(lueur);
  fondDeGrotte(grotte, ombres, temps);
  monde.add(grotte);

  /* Les galets de la catiche : trois galets pour le cairn, et un petit tas. */
  const mGalet = new MeshStandardMaterial({ color: COULEURS.galet, roughness: 0.9, flatShading: true });
  const galets = [];
  const dessus = new Vector3(-AXE_GROTTE.z, 0, AXE_GROTTE.x); // vers la paroi de droite
  const pointCairn = new Vector3(POINTS_BRUT.C.x, solCatiche, POINTS_BRUT.C.z).addScaledVector(AXE_GROTTE, 0.9).addScaledVector(dessus, 0.45);
  // Position dans la catiche : le long de l'axe de la grotte, puis sur le côté.
  const dansCatiche = (le, lc) => [POINTS_BRUT.C.x + AXE_GROTTE.x * le + dessus.x * lc, POINTS_BRUT.C.z + AXE_GROTTE.z * le + dessus.z * lc];
  [[0.8, -1.2, 0.2], [1.2, 1.1, 0.17], [-0.8, -0.9, 0.14]].forEach(([le, lc, r], i) => {
    const g = new Mesh(new SphereGeometry(r, 9, 6), mGalet);
    g.scale.set(1.2, 0.55, 1);
    const [x, z] = dansCatiche(le, lc);
    g.position.set(x, solCatiche + r * 0.5, z);
    g.userData.depart = g.position.clone();
    g.userData.rayon = r;
    g.userData.rang = i;
    g.castShadow = ombres;
    galets.push(g);
    monde.add(g);
  });
  for (let i = 0; i < 7; i++) {
    const g = new Mesh(new SphereGeometry(0.1 + (i % 3) * 0.03, 7, 5), mGalet);
    g.scale.set(1.2, 0.6, 1);
    const [x, z] = dansCatiche(0.4 + Math.sin(i * 2.3) * 0.35, -1.7 + Math.cos(i * 2.3) * 0.3);
    g.position.set(x, solCatiche + 0.06 + (i > 4 ? 0.1 : 0), z);
    monde.add(g);
  }

  /* Les écrevisses d'Amérique : un corps, une queue et deux pinces, posés sur les pierres plates. */
  const mEcrevisse = new MeshStandardMaterial({ color: COULEURS.ecrevisse, roughness: 0.8, flatShading: true });
  const ecrevisses = PLATES_BRUT.map(([x, z], i) => {
    const e = new Group();
    const corps = new Mesh(new BoxGeometry(0.09, 0.06, 0.16), mEcrevisse);
    const queue = new Mesh(new BoxGeometry(0.07, 0.04, 0.12), mEcrevisse);
    queue.position.set(0, -0.005, 0.13);
    const pinceG = new Mesh(new BoxGeometry(0.05, 0.035, 0.11), mEcrevisse);
    pinceG.position.set(-0.07, 0, -0.12); pinceG.rotation.y = 0.35;
    const pinceD = pinceG.clone();
    pinceD.position.x = 0.07; pinceD.rotation.y = -0.35;
    e.add(corps, queue, pinceG, pinceD);
    e.scale.setScalar(1.6);
    e.position.set(x + 0.1, niveauEauBrut(x, z) + 0.1, z + 0.05);
    e.rotation.y = i * 2.1 + 0.4;
    monde.add(e);
    return e;
  });

  /* Le ciel : un dôme en dégradé (obsidienne profonde au zénith, panneau, horizon gris chaud), une lueur bronze discrète
     autour de la lune, et sous l'horizon la couleur de la brume qui fond les lointains. La lune reste graphique et sobre. */
  const uniformesCiel = {
    zenith: { value: new Color(COULEURS.zenith) }, milieu: { value: new Color(COULEURS.cielMilieu) },
    horizon: { value: new Color(COULEURS.horizon) }, brume: { value: new Color(COULEURS.brume) },
    lueur: { value: new Color(COULEURS.bronzeClair) }, dirLune
  };
  const ciel = new Mesh(new SphereGeometry(400, 32, 16), new ShaderMaterial({
    uniforms: uniformesCiel, side: BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir;
      void main() { vec4 p = modelMatrix * vec4(position, 1.0); vDir = p.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * p; }`,
    fragmentShader: `uniform vec3 zenith, milieu, horizon, brume, lueur, dirLune; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = mix(horizon, milieu, smoothstep(0.0, 0.2, d.y));
        c = mix(c, zenith, smoothstep(0.2, 0.8, d.y));
        float g = max(dot(d, dirLune), 0.0);
        c += lueur * (0.16 * pow(g, 60.0) + 0.05 * pow(g, 10.0));
        c = mix(brume, c, smoothstep(-0.06, 0.02, d.y));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`
  }));
  ciel.renderOrder = -1;
  scene.add(ciel);
  const lune = new Group();
  lune.name = 'lune';
  const disque = new Mesh(new CircleGeometry(5, 48), new MeshBasicMaterial({ color: COULEURS.lune, fog: false, depthWrite: false }));
  const halolune = new Sprite(new SpriteMaterial({ map: halo('rgba(182,144,95,0.3)'), transparent: true, depthWrite: false, fog: false }));
  halolune.scale.set(46, 46, 1);
  lune.userData.orienter = (direction) => uniformesCiel.dirLune.value.copy(direction).normalize();
  disque.renderOrder = 0;
  lune.add(halolune, disque);
  scene.add(lune);

  /* Les lucioles : de petites lueurs qui dansent au-dessus des berges et jusqu'à l'entrée de la grotte. */
  const nombreLucioles = 42;
  const basesLucioles = [];
  for (let i = 0; i < nombreLucioles; i++) {
    const p = courbeRiviere.getPointAt(0.12 + (i / nombreLucioles) * 0.62);
    const cote = i % 2 ? 1 : -1;
    basesLucioles.push(new Vector3(p.x + cote * (2.5 + (i % 5) * 0.9), Math.max(hauteurSolBrut(p.x, p.z), p.y) + 0.6 + (i % 4) * 0.35, p.z + Math.sin(i * 1.7) * 1.5));
  }
  for (const b of basesLucioles) b.z = serre(b.z);
  const lucioles = new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(basesLucioles.flatMap((b) => [b.x, b.y, b.z]), 3)),
    new PointsMaterial({ color: '#d9bf7f', size: 0.16, map: halo('rgba(255,255,255,1)'), transparent: true, opacity: 0.85, depthWrite: false, blending: AdditiveBlending }));
  monde.add(lucioles);
  const animerLucioles = (t) => {
    const p = lucioles.geometry.attributes.position;
    basesLucioles.forEach((b, i) => p.setXYZ(i, b.x + 0.5 * Math.sin(t * 0.37 + i), b.y + 0.25 * Math.sin(t * 0.61 + i * 2.1), b.z + 0.5 * Math.cos(t * 0.29 + i * 1.3)));
    p.needsUpdate = true;
  };
  const eauAnimer = eau.animer.bind(eau);
  eau.animer = (dt, t, mouvement) => { eauAnimer(dt, t, mouvement); if (mouvement) { animerLucioles(t); teteChouette.rotation.y = 0.7 * Math.sin(t * 0.23) * Math.min(1, Math.abs(Math.sin(t * 0.11)) * 3); } };

  /* Cibles invisibles qu'on peut toucher dans la scène 3D pour envoyer la loutre vers un waypoint. */
  const cibles = [];
  const cible = (destination, x, y, z, l, h, p) => {
    const m = new Mesh(new BoxGeometry(l, h, p), new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }));
    m.position.set(x, y, z);
    m.userData.destination = destination;
    monde.add(m);
    cibles.push(m);
  };
  cible('q', POINTS_BRUT.Q.x - 0.6, hauteurSolBrut(POINTS_BRUT.Q.x, POINTS_BRUT.Q.z) + 0.8, POINTS_BRUT.Q.z - 0.6, 3.5, 2, 3.5);
  cible('site', POINTS_BRUT.G.x, SOL_ENTREE + 1.4, POINTS_BRUT.G.z, 4, 3, 4);
  cible('projets', POINTS_BRUT.C.x, solCatiche + 1.2, POINTS_BRUT.C.z, 3, 2.4, 3);

  /* Points d'ancrage des waypoints : ils flottent au-dessus de leur destination. */
  const ancres = {
    q: new Vector3(POINTS_BRUT.Q.x, hauteurSolBrut(POINTS_BRUT.Q.x, POINTS_BRUT.Q.z) + 1.5, POINTS_BRUT.Q.z),
    site: new Vector3(POINTS_BRUT.G.x, SOL_ENTREE + 2.6, POINTS_BRUT.G.z),
    projets: new Vector3(POINTS_BRUT.C.x, solCatiche + 1.6, POINTS_BRUT.C.z)
  };

  // Le monde resserré : terrain et eau déformés, objets déplacés (voir serre).
  resserrer(monde);
  for (const g of galets) g.userData.depart = g.position.clone();
  // la catiche (étape C), déjà dans le repère resserré
  const catiche = null;   // étape C2 : la catiche vient de catiche.glb
  // pose les décors faits dans Blender (grotte.glb, catiche.glb), déjà dans le repère resserré
  /* Étape D2 : la forêt faite dans Blender par le bruit. Ses deux formes (conifère, feuillu) prennent la place des
     anciennes dans les mêmes instances : les arbres gardent leurs places, leurs tailles et leurs teintes. */
  const placerForet = (scene) => {
    for (const [type, cimes] of Object.entries(cimesParType)) {
      let forme = null;
      scene.traverse((o) => { if (o.isMesh && o.name === type) forme = formeAPlat(o); });
      if (forme) { cimes.geometry.dispose(); cimes.geometry = forme; }
    }
  };
  const placerDecor = (scene) => {
    scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = ombres; if (o.material) o.material.side = DoubleSide;
      if (o.material?.name === 'bouchon') o.material = new MeshBasicMaterial({ color: '#050506', side: DoubleSide });   // le fond du virage : la lumière s'y perd
      if (o.material?.name === 'pan_de_roche') o.material.color?.multiplyScalar(0.3);   // le pan de roche du virage se fond dans le noir
      if (o.material?.name === 'branches') o.material = new MeshStandardMaterial({ color: '#2b2018', roughness: 1, side: DoubleSide });   // le bois brun foncé (pas d'éclat sous la lune)
      if (o.material?.name === 'ombre_catiche') o.material = new MeshBasicMaterial({ color: '#020202', side: DoubleSide });   // l'entrée de la catiche : noire et profonde
    });
    monde.add(scene);
  };
  pointCairn.z = serre(pointCairn.z);
  for (const a of Object.values(ancres)) a.z = serre(a.z);
  // l'eau connaît ses pierres (écume autour) et l'entrée de la grotte (plus sombre au-delà), dans le repère resserré
  const enEau = PLATES_BRUT.map(([x, z, r]) => [x, serre(z), r * 0.95]);
  for (const [x, z, r] of pierres) { const rv = prochesDeLaRiviere(x, z); if (rv.distance < rv.demi + r * 0.6) enEau.push([x, serre(z), r * 0.8]); }
  enEau.slice(0, 16).forEach(([x, z, r], i) => uEau.pierres.value[i].set(x, z, r));
  { let meilleur = Infinity; for (let i = 0; i <= 400; i++) { const p = courbeRiviere.getPointAt(i / 400); const d = Math.hypot(p.x - ENTREE_GROTTE.x, p.z - ENTREE_GROTTE.z); if (d < meilleur) { meilleur = d; uEau.avanceGrotte.value = i / 400 * longueurRiviere; } } }
  return {
    groupe: monde, eau, lune, galets, pointCairn, ecrevisses, cibles, ancres, catiche, placerTresors, placerDecor, placerForet,
    lumiereGrotte, axeGrotte: AXE_GROTTE.clone(), solCatiche,
    graphe: new Graphe()
  };
}

/* --- Le fond de la grotte (étape C) --------------------------------------------------------------------------
   Roche arrondie et moussue : chaque bloc du film (un ellipsoïde) garde sa forme et sa
   place, la mousse coiffe le dessus. Le mur du fond est fait de pierres empilées ; l'eau du ruisseau le traverse par
   des filets et de petites cascades entre les blocs, avec de l'écume au pied : la rivière continue au-delà. Un puits
   de lune tombe d'une ouverture de la voûte, entouré de racines qui pendent. */
function fondDeGrotte(grotte, ombres, temps) {
  // forme de bloc partagée : un ellipsoïde doucement bosselé, la mousse sur le dessus (couleurs par sommet)
  const forme = lisse(new IcosahedronGeometry(1, 3));
  {
    const p = forme.attributes.position, v = new Vector3(), teintes = [];
    const roche = new Color('#6f5f4d'), roche2 = new Color('#86735c'), mousse = new Color('#435a3c'), mousse2 = new Color('#56774f'), c = new Color();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = v.clone().normalize();
      v.multiplyScalar(1 + 0.04 * Math.sin(v.x * 5.1 + v.y * 2.7) + 0.03 * Math.sin(v.z * 6.3 - v.x * 2.1));
      p.setXYZ(i, v.x, v.y, v.z);
      c.copy(roche).lerp(roche2, 0.5 + 0.5 * Math.sin(v.x * 3.3 + v.z * 2.1));
      const plaques = Math.sin(v.x * 4.3 + 1.1) * Math.cos(v.z * 3.7 - 0.4) + 0.5 * Math.sin(v.x * 9.1 - v.z * 7.3);
      const dessus = lisser(0.45, 0.8, n.y) * lisser(0.05, 0.45, plaques);
      c.lerp(mousse, dessus * 0.9).lerp(mousse2, dessus * (0.25 + 0.25 * Math.sin(v.z * 4.1 - v.x * 3)));
      teintes.push(c.r, c.g, c.b);
    }
    forme.setAttribute('color', new Float32BufferAttribute(teintes, 3));
    forme.computeVertexNormals();
  }
  const mBloc = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  // la roche mouillée du mur : plus sombre et plus lisse
  const mMouille = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, color: '#ffffff' });
  const bloc = ([t, v, y, [sx, sy, sz], rot], m) => {
    const b = new Mesh(forme, m), p = dansGrotteV(t, v);
    b.scale.set(sx, sz, sy); b.rotation.y = rot; b.position.set(p.x, y, p.z);
    b.castShadow = b.receiveShadow = ombres;
    grotte.add(b);
    return b;
  };
  for (const b of BLOCS_PROMONTOIRE) bloc(b, mBloc);
  for (const b of BLOCS_MARCHES) bloc(b, mBloc);
  bloc(BLOC_REBORD, mBloc);
  // le pied du promontoire : de gros blocs plus bas, qui font l'amas (leur dessus reste sous celui du promontoire)
  for (const [t, v, s] of [[6.2, 2.75, 0.6], [7.4, 2.85, 0.65], [8.6, 2.6, 0.55], [8.9, 1.5, 0.5], [6.2, 0.85, 0.38], [8.3, 0.9, 0.38], [5.6, 2.3, 0.45]]) {   // rien sous la dalle
    bloc([t, v, DESSUS_PROMONTOIRE - 0.18 - s * 0.62, [s * 1.15, s, s * 0.62], t * 2.1], mBloc);
  }
  // le mur de pierres du fond
  // les pierres du mur : grises et mouillées (plus sombres en bas, où l'eau ruisselle), quelques plaques de mousse humide
  const formeMur = forme.clone();
  { const p = formeMur.attributes.position, t = [], c = new Color(), v = new Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = v.clone().normalize();
      c.set('#8a7862').lerp(new Color('#a08b70'), 0.5 + 0.5 * Math.sin(v.x * 3.7 + v.z * 2.9)).lerp(new Color('#4a3d31'), lisser(0.1, -0.6, n.y) * 0.75);
      c.lerp(new Color('#4f6a45'), lisser(0.4, 0.8, n.y) * lisser(0.3, 0.7, Math.sin(v.x * 5.3 + 2) * Math.cos(v.z * 4.1)) * 0.5);
      t.push(c.r, c.g, c.b); }
    formeMur.setAttribute('color', new Float32BufferAttribute(t, 3)); }
  // étape C2 : plus de mur de pierres au fond (la rivière tourne et sort du champ)
  // une lumière froide et douce sur le mur (le reflet du puits de lune), pour qu'on voie l'eau le traverser
  // étape C2 : plus de lumière devant un mur : au fond du virage, la lumière se perd
  // derrière le mur : l'eau continue dans l'ombre (une nappe sombre qui s'éloigne, à peine éclairée)
  const fondEau = niveauSouterrain(LONGUEUR_GROTTE);
  const nuit = new Mesh(new PlaneGeometry(8, 5), new MeshBasicMaterial({ color: '#0c1216', fog: false }));
  { const p = dansGrotteV(LONGUEUR_GROTTE + 0.3, 0); nuit.position.set(p.x, fondEau + 1.6, p.z); nuit.rotation.y = Math.atan2(AXE_GROTTE.x, AXE_GROTTE.z) + Math.PI; }


  // l'eau qui traverse le mur : des filets entre les blocs et de petites cascades, qui coulent sans fin
  const mFilet = new ShaderMaterial({
    uniforms: { temps, couleur: { value: new Color('#9fb7c4') } }, transparent: true, depthWrite: false, side: DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float temps; uniform vec3 couleur; varying vec2 vUv;
      void main() {
        float bord = smoothstep(0.0, 0.3, vUv.x) * smoothstep(1.0, 0.7, vUv.x);
        float fil = 0.5 + 0.5 * sin(vUv.x * 31.0 + 2.0 * sin(vUv.y * 2.0 + vUv.x * 5.0));
        float coule = 0.6 + 0.4 * sin((vUv.y * 2.3 + temps * 1.4) * 6.2832 + vUv.x * 9.0);
        float stries = mix(fil, fil * coule, 0.6);
        float a = bord * (0.35 + 0.4 * stries) * smoothstep(1.0, 0.85, vUv.y);
        gl_FragColor = vec4(couleur * (0.9 + 0.4 * stries), a * 0.9);
        #include <colorspace_fragment>
      }`
  });
  const filets = [];
  for (let i = 0; i < 0; i++) {
    const v = -1.95 + i * 0.55 + 0.12 * Math.sin(i * 2.3), haut = 0.3 + 0.7 * Math.abs(Math.sin(i * 1.7)), large = 0.12 + 0.14 * Math.abs(Math.sin(i * 3.1));
    const g = new PlaneGeometry(large, haut, 1, 6); g.translate(0, haut / 2, 0);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) { const y = pos.getY(k); pos.setZ(k, 0.06 * (1 - y / haut) ** 2); }   // la cascade s'écarte un peu du mur en tombant
    const f = new Mesh(g, mFilet), p = dansGrotteV(LONGUEUR_GROTTE - 0.72, v);
    f.position.set(p.x, fondEau - 0.02, p.z); f.rotation.y = Math.atan2(AXE_GROTTE.x, AXE_GROTTE.z) + Math.PI;
    f.renderOrder = 2; grotte.add(f); filets.push(f);
  }
  // l'écume au pied du mur : une bande claire qui frémit
  const mEcume = new ShaderMaterial({
    uniforms: { temps }, transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float temps; varying vec2 vUv;
      void main() {
        float n = sin(vUv.x * 41.0 + temps * 2.3) * sin(vUv.x * 17.0 - temps * 1.1 + vUv.y * 9.0) * sin(vUv.y * 13.0 + temps * 1.7);
        float a = smoothstep(1.0, 0.2, vUv.y) * smoothstep(0.0, 0.15, vUv.y) * (0.45 + 0.35 * n) * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        gl_FragColor = vec4(vec3(0.8, 0.85, 0.86), a * 0.95);
        #include <colorspace_fragment>
      }`
  });
  // l'eau qui déborde par-dessus les pierres du bas : trois nappes courbes
  for (const [v, l] of []) {
    const g = new PlaneGeometry(l, 0.45, 1, 8); g.translate(0, 0.225, 0);
    const pos = g.attributes.position; for (let k = 0; k < pos.count; k++) { const y = pos.getY(k); pos.setZ(k, 0.16 * (1 - y / 0.45) ** 2 - 0.02); }
    const n = new Mesh(g, mFilet), p = dansGrotteV(LONGUEUR_GROTTE - 0.8, v);
    n.position.set(p.x, fondEau - 0.03, p.z); n.rotation.y = Math.atan2(AXE_GROTTE.x, AXE_GROTTE.z) + Math.PI; n.renderOrder = 2; grotte.add(n);
  }
  const ecume = new Mesh(new PlaneGeometry(5.2, 1.1), mEcume);
  { const p = dansGrotteV(LONGUEUR_GROTTE - 1.05, 0); ecume.rotation.x = -Math.PI / 2; ecume.rotation.z = Math.atan2(AXE_GROTTE.x, AXE_GROTTE.z); ecume.position.set(p.x, fondEau + 0.025, p.z); }
  ecume.visible = false;

  // le puits de lune : une fente étroite en hauteur, le long de la voûte, d'où tombe une nappe de
  // lumière froide jusqu'à l'eau et au bord du promontoire ; la pierre chaude prend cette lumière de lune
  const t0 = 7.6, t1 = 10.6, vFente = 0.35, hautVoute = BASE_GROTTE + RAYON_GROTTE - 0.1;
  const pA = dansGrotteV(t0, vFente), pB = dansGrotteV(t1, vFente), pM = pA.clone().lerp(pB, 0.5), longFente = t1 - t0, cap = Math.atan2(AXE_GROTTE.x, AXE_GROTTE.z);
  const fente = new Mesh(new PlaneGeometry(0.22, longFente, 1, 8), new MeshBasicMaterial({ color: '#c3cfd6', fog: false, side: DoubleSide }));
  { const pf = fente.geometry.attributes.position; for (let k = 0; k < pf.count; k++) pf.setX(k, pf.getX(k) * (0.6 + 0.5 * Math.abs(Math.sin(pf.getY(k) * 2.3)))); }
  // étape C2 : la fente est creusée dans la roche de grotte.glb ; seuls la nappe de lumière et la tache de lune restent ici
  const mNappe = new ShaderMaterial({
    uniforms: { temps }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float temps; varying vec2 vUv;
      void main() {
        float voile = 0.7 + 0.3 * sin(vUv.x * 21.0 + temps * 0.25) * sin(vUv.y * 5.0 - temps * 0.15);
        float bords = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float a = (0.07 + 0.12 * vUv.y) * voile * bords * smoothstep(0.0, 0.2, vUv.y);
        gl_FragColor = vec4(vec3(0.66, 0.74, 0.82) * a, 1.0);
      }`
  });
  const hNappe = hautVoute - niveauSouterrain(9);
  const nappe = new Mesh(new PlaneGeometry(longFente, hNappe, 8, 4), mNappe);
  { const pn = nappe.geometry.attributes.position; for (let k = 0; k < pn.count; k++) { const y = pn.getY(k) / hNappe + 0.5; pn.setZ(k, (1 - y) * 0.45); } }   // la nappe s'évase en descendant
  nappe.rotation.y = cap + Math.PI / 2; nappe.position.set(pM.x, niveauSouterrain(9) + hNappe / 2, pM.z); nappe.renderOrder = 3; grotte.add(nappe);
  const tache = new Mesh(new PlaneGeometry(longFente * 1.05, 0.9), new MeshBasicMaterial({ map: halo('rgba(170,190,205,0.5)'), transparent: true, depthWrite: false, blending: AdditiveBlending }));
  tache.rotation.set(-Math.PI / 2, 0, -cap + Math.PI / 2); tache.position.set(pM.x, niveauSouterrain(9) + 0.03, pM.z); tache.renderOrder = 3; grotte.add(tache);
  for (let k = 0; k < 3; k++) {
    const pl = pA.clone().lerp(pB, (k + 0.5) / 3), l = new PointLight('#b4c4d2', 2.6, 5.5, 1.5);
    l.position.set(pl.x, hautVoute - 0.5, pl.z); grotte.add(l);
  }
  // racines et herbes qui pendent au bord de la fente
  const mRacine = new MeshStandardMaterial({ color: '#4b4339', roughness: 1, flatShading: true });
  const mPendante = new MeshStandardMaterial({ color: '#3f5237', roughness: 1, side: DoubleSide });
  for (let k = 0; k < 14; k++) {
    const u = k / 13, cote = k % 2 ? 0.12 : -0.12, pp = pA.clone().lerp(pB, u).addScaledVector(GAUCHE_GROTTE, cote), long = 0.2 + 0.45 * Math.abs(Math.sin(k * 1.9));
    const courbe = new CatmullRomCurve3([new Vector3(pp.x, hautVoute + 0.05, pp.z), new Vector3(pp.x + 0.04 * Math.cos(k), hautVoute - long * 0.5, pp.z + 0.03 * Math.sin(k)), new Vector3(pp.x - 0.02, hautVoute - long, pp.z + 0.02)]);
    grotte.add(new Mesh(new TubeGeometry(courbe, 6, k % 3 ? 0.01 : 0.018, 4, false), k % 2 ? mRacine : mPendante));
  }
  // les concrétions : des stalactites qui pendent de la voûte, en grappes, et quelques
  // draperies ; pierre claire et chaude ; aucune sur le passage de la caméra du film
  const cone = new ConeGeometry(1, 1, 7, 1); cone.rotateX(Math.PI); cone.translate(0, -0.5, 0);   // la base à l'origine (contre la voûte), la pointe en bas
  const hasardC = (n) => { const v = Math.sin(n * 91.7 + 13.3) * 43758.5453; return v - Math.floor(v); };
  const concretions = [];
  for (let k = 0; k < 420; k++) {
    const t = 0.8 + 14.2 * hasardC(k), ang = (hasardC(k + 0.31) - 0.5) * 2.2;            // angle depuis le sommet de la voûte
    const v = Math.sin(ang) * RAYON_GROTTE * 0.92, y = BASE_GROTTE + Math.cos(ang) * RAYON_GROTTE * 0.86;
    const p = dansGrotteV(t, -v);
    if (degage(p.x, p.z, 0.2)) continue;
    const grappe = 0.5 + 0.5 * Math.sin(t * 1.9 + v * 2.3);                              // plus nombreuses par endroits
    if (hasardC(k + 0.77) > 0.35 + 0.6 * grappe) continue;
    const long = (0.12 + 0.7 * hasardC(k + 0.5) ** 2) * (0.5 + 0.8 * Math.cos(ang)), large = 0.015 + 0.04 * hasardC(k + 0.9) + long * 0.07;
    concretions.push([p.x, y + 0.05, p.z, large, long, hasardC(k + 0.13) < 0.12 ? 3.5 : 1]);
  }
  const mConcretion = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.55 });
  const stal = new InstancedMesh(cone, mConcretion, concretions.length), fictifC = new Object3D();
  concretions.forEach(([x, y, z, l, h, plat], i) => {
    fictifC.position.set(x, y, z); fictifC.scale.set(l * plat, h, l); fictifC.rotation.set(0, hasardC(i + 4.4) * 6.28, 0); fictifC.updateMatrix();
    stal.setMatrixAt(i, fictifC.matrix); stal.setColorAt(i, new Color('#b6a387').lerp(new Color('#d2c3a6'), hasardC(i + 2.2)));
  });
  // étape C2 : les concrétions viennent de grotte.glb
  return { filets, ecume };
}

/* --- La catiche et les trésors (étape C), dans le repère resserré ----------------------------------------------
   Sur le promontoire, une entrée ronde et sombre s'ouvre entre deux gros blocs moussus, coiffée d'un enchevêtrement
   de branches, de racines et de terre, avec un peu de végétation (tas de branches et rochers
   moussus). Pas de tuyau ni d'élément artificiel. Les trésors sont posés en arc devant l'entrée, à l'intérieur du cercle
   que la loutre parcourt en les reniflant (film : 42 cm autour du point des trésors). */
const dansGrotteS = (t, v) => { const p = dansGrotteV(t, v); p.z = serre(p.z); return p; };
const TRESORS_FILM = { t: 6.9, v: 1.35 }, CAIRN_FILM = { t: 7.7, v: 1.2 };
function construireCatiche(ombres) {
  const g = new Group(); g.name = 'catiche';
  const y0 = DESSUS_PROMONTOIRE, hasard = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const forme = lisse(new IcosahedronGeometry(1, 3));
  {
    const p = forme.attributes.position, v = new Vector3(), t = [], c = new Color();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); const n = v.clone().normalize();
      v.multiplyScalar(1 + 0.05 * Math.sin(v.x * 4.7 + v.y * 2.1) + 0.03 * Math.sin(v.z * 7.1));
      p.setXYZ(i, v.x, v.y, v.z);
      c.set('#6c5c4a').lerp(new Color('#7f6c56'), 0.5 + 0.5 * Math.sin(v.x * 3.1 + v.z * 2.3));
      c.lerp(new Color('#46623f'), lisser(0.2, 0.55, n.y + 0.2 * Math.sin(v.x * 6 + v.z * 5)) * 0.95);
      t.push(c.r, c.g, c.b);
    }
    forme.setAttribute('color', new Float32BufferAttribute(t, 3)); forme.computeVertexNormals();
  }
  const mBloc = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const sortie = AXE_GROTTE.clone().multiplyScalar(-0.85).addScaledVector(GAUCHE_GROTTE, -0.55).normalize();   // l'entrée regarde vers l'entrée de la grotte (et le ruisseau)
  const bloc = (t, v, dy, sx, sy, sz, rot) => { const b = new Mesh(forme, mBloc), p = dansGrotteS(t, v); b.position.set(p.x, y0 + dy, p.z); b.scale.set(sx, sy, sz); b.rotation.y = rot; b.castShadow = b.receiveShadow = ombres; g.add(b); return b; };
  // l'entrée regarde vers l'entrée de la grotte : les trésors sont devant elle ; un bloc de chaque côté, un au dos
  bloc(7.9, 2.48, 0.22, 0.46, 0.42, 0.42, 0.3);                       // bloc moussu de gauche
  bloc(8.38, 1.68, 0.2, 0.44, 0.4, 0.46, 1.9);                        // bloc moussu de droite
  bloc(8.45, 2.45, 0.12, 0.55, 0.32, 0.4, 0.9);                       // le dos, contre lequel s'appuie la terre
  // la terre qui coiffe l'entrée, entre les deux blocs
  const mTerre = new MeshStandardMaterial({ color: '#4a3b2d', roughness: 1 });
  { const p = dansGrotteS(8.15, 2.1); const t = new Mesh(new SphereGeometry(1, 20, 14), mTerre); t.position.set(p.x, y0 + 0.42, p.z); t.scale.set(0.5, 0.26, 0.42); t.rotation.y = Math.atan2(sortie.x, sortie.z); t.castShadow = ombres; g.add(t); }
  // l'entrée : une ouverture ronde et sombre (une cavité, pas un trou noir plat : un fond qui recule dans l'ombre)
  const pE = dansGrotteS(7.85, 1.95);
  const mNoir = new MeshStandardMaterial({ color: '#120f0c', roughness: 1, side: BackSide });
  const creux = new Mesh(new SphereGeometry(0.2, 18, 12), mNoir); creux.position.set(pE.x, y0 + 0.17, pE.z); creux.scale.set(1, 0.9, 1.4); g.add(creux);
  const bord = new Mesh(new TorusGeometry(0.19, 0.045, 8, 22), mTerre); bord.position.set(pE.x + sortie.x * 0.1, y0 + 0.17, pE.z + sortie.z * 0.1); bord.lookAt(bord.position.clone().add(sortie)); g.add(bord);
  const ombre = new Mesh(new CircleGeometry(0.17, 20), new MeshBasicMaterial({ color: '#0d0b09' })); ombre.position.set(pE.x + sortie.x * 0.09, y0 + 0.17, pE.z + sortie.z * 0.09); ombre.lookAt(ombre.position.clone().add(sortie)); g.add(ombre);
  // l'enchevêtrement de branches sur la terre et les blocs, et quelques racines qui retombent devant l'entrée
  const mBranche = new MeshStandardMaterial({ color: '#4d4237', roughness: 1, flatShading: true });
  const mBranche2 = new MeshStandardMaterial({ color: '#5e5346', roughness: 1, flatShading: true });
  const centre = dansGrotteS(8.15, 2.1);
  for (let k = 0; k < 60; k++) {
    const a = hasard(k) * Math.PI * 2, l = 0.35 + 0.55 * hasard(k + 0.3), h = 0.38 + 0.28 * hasard(k + 0.6);
    const cx = centre.x + Math.cos(a) * 0.42 * hasard(k + 0.9), cz = centre.z + Math.sin(a) * 0.42 * hasard(k + 0.1);
    const b = new Vector3(Math.cos(a + 1.2), 0.25 * (hasard(k + 0.4) - 0.5), Math.sin(a + 1.2)).normalize();
    const p0 = new Vector3(cx, y0 + h, cz).addScaledVector(b, -l / 2), p1 = new Vector3(cx, y0 + h + 0.05 * (hasard(k + 0.7) - 0.5), cz).addScaledVector(b, l / 2);
    const mid = p0.clone().lerp(p1, 0.5); mid.y += 0.04;
    const tige = new Mesh(new TubeGeometry(new CatmullRomCurve3([p0, mid, p1]), 5, 0.008 + 0.012 * hasard(k + 0.2), 4, false), k % 3 ? mBranche : mBranche2);
    tige.castShadow = ombres; g.add(tige);
  }
  for (let k = 0; k < 7; k++) {
    const v = -0.18 + k * 0.06, x0 = pE.x + sortie.x * 0.12 + GAUCHE_GROTTE.x * 0 + AXE_GROTTE.x * v, z0 = pE.z + sortie.z * 0.12 + AXE_GROTTE.z * v, long = 0.12 + 0.18 * hasard(k + 3.3);
    const c = new CatmullRomCurve3([new Vector3(x0, y0 + 0.4, z0), new Vector3(x0 + sortie.x * 0.04, y0 + 0.4 - long * 0.5, z0 + sortie.z * 0.04), new Vector3(x0 + sortie.x * 0.03, y0 + 0.4 - long, z0 + sortie.z * 0.03)]);
    g.add(new Mesh(new TubeGeometry(c, 6, 0.006, 4, false), mBranche));
  }
  // un peu de végétation : des brins d'herbe et de petites fougères sur la terre
  const mFeuille = new MeshStandardMaterial({ color: '#4b6342', roughness: 1, side: DoubleSide });
  for (let k = 0; k < 14; k++) {
    const a = hasard(k + 7) * Math.PI * 2, rr = 0.15 + 0.3 * hasard(k + 8);
    const f = new Mesh(new PlaneGeometry(0.04, 0.16 + 0.1 * hasard(k + 9)), mFeuille);
    f.position.set(centre.x + Math.cos(a) * rr, y0 + 0.55 + 0.05 * hasard(k + 4) - rr * 0.35, centre.z + Math.sin(a) * rr);
    f.rotation.set((hasard(k + 5) - 0.5) * 0.8, a, (hasard(k + 6) - 0.5) * 0.8); g.add(f);
  }
  return g;
}
/* Pose les trésors (fichier tresors.glb) : en arc devant l'entrée, abîmés, de travers ; le cairn à sa place du film. */
/* Une forme lue dans un fichier 3D compressé (quantifié) : ses sommets reviennent en nombres flottants, et la place de
   son objet (qui porte la mise à l'échelle de la quantification) est appliquée à la forme elle-même. */
function formeAPlat(o) {
  const g = o.geometry.clone();
  for (const [nom, a] of Object.entries(g.attributes)) {
    if (!a.normalized && a.array instanceof Float32Array) continue;
    const f = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
    g.setAttribute(nom, new BufferAttribute(f, a.itemSize));
  }
  o.updateMatrix();
  g.applyMatrix4(o.matrix);
  return g;
}

function placerTresors(scene, groupe) {
  const y0 = DESSUS_PROMONTOIRE;
  const places = {
    chapeau_paille: [0.0, 0.06, 0.4, 0.85], peluche_chat: [0.2, -0.1, 2.0, 0.8], main_squelette: [-0.18, 0.18, -0.8, 1],
    baguette: [0.17, 0.2, 1.2, 1], carte: [-0.2, -0.1, 0.3, 1], cristal: [0.06, -0.25, 0.9, 1], anneau: [-0.06, -0.2, 0.2, 1],
    touche_L: [-0.27, 0.02, 0.3, 1], touche_N: [-0.24, 0.08, -0.5, 1], touche_F: [-0.3, 0.09, 0.9, 1], touche_P: [-0.22, -0.02, 1.7, 1], touche_C: [-0.31, -0.03, -1.1, 1],
    figurine_faon: [0.28, 0.06, 2.6, 1]
  };
  scene.updateMatrixWorld(true);
  for (const objet of [...scene.children]) {
    // chaque objet garde sa propre place (celle de la quantification du fichier) dans un groupe qu'on place
    const o = new Group(); o.name = objet.name; o.add(objet);
    if (o.name === 'cairn') { const p = dansGrotteS(CAIRN_FILM.t, CAIRN_FILM.v); o.position.set(p.x, y0, p.z); groupe.add(o); continue; }
    const pl = places[o.name]; if (!pl) continue;
    const p = dansGrotteS(TRESORS_FILM.t + pl[0], TRESORS_FILM.v + pl[1]);
    o.position.set(p.x, y0, p.z); o.rotation.set(0, pl[2], 0); o.scale.setScalar(pl[3]);
    o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    groupe.add(o);
  }
  // la queue d'écrevisse que la loutre dépose à son arrivée (même place que dans le film) : cinq anneaux qui
  // s'amincissent et l'éventail du bout ; cachée tant qu'elle n'est pas déposée
  const queue = new Group(); queue.name = 'queue_ecrevisse';
  const mQ = new MeshStandardMaterial({ color: '#7a3f2a', roughness: 0.7 });
  for (let k = 0; k < 5; k++) { const a = new Mesh(new SphereGeometry(1, 10, 6), mQ); a.scale.set(0.017 - k * 0.002, 0.011 - k * 0.001, 0.014); a.position.set(0, 0.008, k * 0.022); queue.add(a); }
  const eventail = new Mesh(new ConeGeometry(0.02, 0.03, 6, 1), mQ); eventail.scale.set(1, 0.3, 1); eventail.rotation.x = Math.PI / 2; eventail.position.set(0, 0.006, 0.122); queue.add(eventail);
  const p = dansGrotteS(TRESORS_FILM.t, TRESORS_FILM.v); queue.position.set(p.x - 0.12, y0, p.z + 0.18); queue.rotation.y = 0.8; queue.visible = false;
  groupe.add(queue);
  return { queue };
}

/* Resserre un groupe construit dans le repère brut : les nappes (terrain, eau) sont déformées sommet par sommet, les
   objets et les instances sont seulement déplacés (leur forme ne change pas). */
function resserrer(groupe) {
  for (const o of groupe.children) {
    if (o.isGroup && o.name === 'grotte') { resserrer(o); continue; }
    if (o.userData.deformer) {
      const p = o.geometry.attributes.position, z0 = o.position.z;
      for (let i = 0; i < p.count; i++) p.setZ(i, serre(p.getZ(i) + z0) - z0);
      p.needsUpdate = true; o.geometry.computeVertexNormals(); o.geometry.computeBoundingSphere(); o.geometry.computeBoundingBox();
      continue;
    }
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, MATRICE); MATRICE.elements[14] = serre(MATRICE.elements[14]); o.setMatrixAt(i, MATRICE);
      }
      o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere?.();
      continue;
    }
    o.position.z = serre(o.position.z);
  }
}
const MATRICE = new Matrix4();

/* Ruban d'eau qui suit la rivière jusque dans la grotte, à son propre niveau (il descend doucement vers la grotte).
   avance : la distance le long du courant, pour faire descendre les vaguelettes ; travers : de -1 à 1 d'une rive à l'autre. */
function rubanRiviere(materiau) {
  const courbe = new CatmullRomCurve3(RIVIERE.map(([x, z, n]) => new Vector3(x, n - 0.01, z)), false, 'centripetal');   // étape C2 : à niveau (le dos et la tête de la loutre en sortent)
  const largeurs = new CatmullRomCurve3(RIVIERE.map(([, , , d], i) => new Vector3(i, d, 0)), false, 'centripetal');
  const n = 120, travers = 6;
  const sommets = [], avances = [], traverses = [], indices = [];
  const longueur = courbe.getLength();
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const p = courbe.getPointAt(u);
    const t = courbe.getTangentAt(u);
    const demi = largeurs.getPoint(courbe.getUtoTmapping(u) ).y + 0.6;
    for (let k = 0; k <= travers; k++) {
      const s = -1 + 2 * k / travers;
      sommets.push(p.x - t.z * s * demi, p.y, p.z + t.x * s * demi);
      avances.push(u * longueur);
      traverses.push(s);
      if (i < n && k < travers) {
        const a = i * (travers + 1) + k, b = a + travers + 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(sommets, 3));
  geo.setAttribute('avance', new Float32BufferAttribute(avances, 1));
  geo.setAttribute('travers', new Float32BufferAttribute(traverses, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  if (geo.attributes.normal.getY(0) < 0) { // faces tournées vers le haut
    for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
    geo.setIndex(indices);
    geo.computeVertexNormals();
  }
  const ruban = new Mesh(geo, materiau);
  ruban.renderOrder = 1;
  return ruban;
}


/* Texture de halo : un dégradé radial, dessiné une fois dans un petit canevas. */
function halo(couleur) {
  const toile = document.createElement('canvas');
  toile.width = toile.height = 128;
  const ctx = toile.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, couleur);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new CanvasTexture(toile);
}
