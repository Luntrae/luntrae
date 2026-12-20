/* Page de liens, refonte : les personnages modélisés.
   Rôle : lire les deux fichiers 3D (la loutre et son sac avec ses clips ; les petits éléments : écrevisse, truite,
   galets du cairn), préparer leurs matériaux (couleurs peintes du pelage, liseré de lumière sur le contour), créer
   l'autre loutre (le PNJ) à partir de la loutre, et jouer les clips avec des fondus enchaînés courts.

   Repère des modèles : 1 unité = 1 mètre, origine au sol sous le centre du corps, la loutre regarde vers -Z
   (comme le cap 0 de loutre.js). */

import {
  AnimationMixer, LoopOnce, LoopRepeat, Vector3, Mesh, SkinnedMesh, MeshBasicMaterial, BackSide, Color, SphereGeometry,
  Box3, BufferGeometry, Float32BufferAttribute, LineSegments, LineBasicMaterial, Shape, ExtrudeGeometry, MeshStandardMaterial,
  DoubleSide, Raycaster
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as clonerAvecSquelette } from 'three/addons/utils/SkeletonUtils.js';

export const FICHIERS = { loutre: '/assets/3d/liens-v2/loutre.glb', petits: '/assets/3d/liens-v2/petits.glb' };

/* Liseré : une lueur bronze clair quand la surface est vue de biais, pour garder la silhouette lisible à contre-jour.
   Discret sur le pelage, à peine marqué sur le galet du logo (il doit rester gris chaud). */
const LISERE = { Pelage: 0.15, Galet: 0.1 };
const TEINTE_PELAGE = '#9c6a4b';   // brun châtaigne de la loutre d'Europe
const LARGEUR_QUEUE = 0.7;
// Le sac : la besace en roseaux tressés, plus claire, pour se lire comme un sac et non comme une selle sombre.
const ECLAIRCIR = { Rabat: 1.7, Roseaux: 1.25, Galet: 1.5 };
// Le sac descendu entre les omoplates (il coiffait la nuque) : décalage dans le repère de l'os dos_avant.
const DECALAGE_SAC = [0, -0.015, -0.06];

/* Les Trouvailles, dans la poche d'arêtes du sac : chacune a son matériau, donc son propre maillage. */
const TROUVAILLES = { galets: 'GaletBrut', queue: 'QueueEcrevisse' };

/* Les fichiers 3D sont compressés à l'avance (meshopt, quantification) : le lecteur a son décodeur, hébergé avec le site. */
export function lecteurGltf() { return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); }

/* Lit les deux fichiers déjà téléchargés (tableaux d'octets). */
export async function lireModeles({ loutre, petits }) {
  const lecteur = lecteurGltf();
  const [l, p] = await Promise.all([lecteur.parseAsync(loutre, ''), lecteur.parseAsync(petits, '')]);
  return { loutre: l, petits: p };
}

/* Télécharge puis lit les deux fichiers (pages d'outils). */
export async function chargerModeles() {
  const octets = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url} : ${r.status}`); return r.arrayBuffer(); };
  const [loutre, petits] = await Promise.all([octets(FICHIERS.loutre), octets(FICHIERS.petits)]);
  return lireModeles({ loutre, petits });
}

/* Liseré lunaire au bord de la silhouette ; et sous l'eau, le pelage s'assombrit vers la couleur de l'eau profonde
   (sans quoi, éclairé de près, le corps immergé ressortait pâle à travers la surface). La surface de l'eau sous le
   personnage est mise à jour à chaque image (immerger, plus bas). */
function patcher(m, force) {
  if (m.name === 'Pelage') m.userData.surfaceEau = { value: -1000 };
  const eau = m.userData.surfaceEau;
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float lisere = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
      totalEmissiveRadiance += vec3(1.0, 0.78, 0.5) * lisere * ${force.toFixed(2)};`);
    if (!eau) return;
    shader.uniforms.surfaceEau = eau;
    shader.vertexShader = 'varying float vHauteurMonde;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vHauteurMonde = (modelMatrix * vec4(transformed, 1.0)).y;`);
    shader.fragmentShader = 'uniform float surfaceEau;\nvarying float vHauteurMonde;\n' + shader.fragmentShader.replace('#include <opaque_fragment>', `
      float immersion = smoothstep(surfaceEau + 0.01, surfaceEau - 0.07, vHauteurMonde);
      outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.22, 0.3, 0.34), immersion);
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `lisere-${force}-${eau ? 'eau' : ''}`;
}

/* Matériaux de la loutre : seules les couleurs du pelage sont peintes ; liseré sur le pelage et le galet. */
function preparerLoutre(racine, ombres) {
  const faits = new Set();
  racine.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = ombres;
    o.frustumCulled = false; // le corps se déplace avec ses clips : sa boîte de repos ne suffit pas
    const m = o.material;
    if (faits.has(m)) return;
    faits.add(m);
    m.vertexColors = m.name === 'Pelage';
    m.emissive?.setRGB(0, 0, 0);
    // Reflet velouté du pelage, très discret (0,12) : le fichier le lit à pleine force, et à contre-jour de la lune
    // il blanchissait la loutre.
    if (m.name === 'Pelage' && m.sheen !== undefined) m.sheen = 0;
    // Pelage mat : il garde son brun châtaigne sous la lune, dans l'eau comme dans la grotte (le reflet spéculaire
    // et le reflet velouté le blanchissaient). Seuls la gorge et le ventre, peints plus clairs, ressortent.
    if (m.name === 'Pelage') { m.roughness = 0.95; if (m.specularIntensity !== undefined) m.specularIntensity = 0.25; }
    // Sous la lune de la scène, le pelage peint paraissait beige : une teinte multipliée, chaude et plus sombre, lui
    // rend son brun (le PNJ, peint plus clair, le reste par rapport à la loutre).
    if (m.name === 'Pelage') m.color.set(TEINTE_PELAGE);
    if (ECLAIRCIR[m.name]) m.color.multiplyScalar(ECLAIRCIR[m.name]);
    // Le galet du logo reste net vu de biais.
    if (m.name === 'Galet' && m.map) { m.map.anisotropy = 8; m.map.needsUpdate = true; }
    const force = LISERE[m.name];
    if (force) {
      patcher(m, force);
    }
    m.needsUpdate = true;
  });
}

/* Trait de silhouette, encré bronze, d'épaisseur à peu près constante à l'écran : une copie de chaque maillage,
   gonflée le long de ses normales et vue par l'intérieur (seul le bord dépasse). Pour la loutre, le PNJ et le sac. */
const ENCRE = '#8A6A4A';
const EPAISSEUR_TRAIT = 0.0015;   // fraction de la distance à la caméra (environ un pixel)
const materiauTrait = (anime) => {
  const m = new MeshBasicMaterial({ color: new Color(ENCRE), side: BackSide });
  // Le trait s'arrête à la surface de l'eau : sous l'eau, il dessinait une silhouette claire à travers la surface.
  m.userData.surfaceEau = { value: -1000 };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.surfaceEau = m.userData.surfaceEau;
    shader.vertexShader = 'varying float vHauteurMonde;\n' + shader.vertexShader.replace('#include <project_vertex>', `
      vec3 dirTrait = normalize(${anime ? 'objectNormal' : 'normal'});
      float eloignement = length((modelViewMatrix * vec4(transformed, 1.0)).xyz);
      transformed += dirTrait * ${EPAISSEUR_TRAIT.toFixed(5)} * eloignement;
      #include <project_vertex>
      vHauteurMonde = (modelMatrix * vec4(transformed, 1.0)).y;`);
    shader.fragmentShader = 'uniform float surfaceEau;\nvarying float vHauteurMonde;\n' + shader.fragmentShader.replace('void main() {', 'void main() {\n  if (vHauteurMonde < surfaceEau) discard;');
  };
  m.customProgramCacheKey = () => 'trait-' + anime;
  return m;
};
export function ajouterTraits(modele) {
  const traitAnime = materiauTrait(true), traitFixe = materiauTrait(false);
  const sources = [];
  // Le pelage et les grandes pièces du sac suffisent à dessiner la silhouette (chaque copie est une image de plus).
  modele.traverse((o) => { if (o.isMesh && !o.userData.trait && ['Pelage', 'Rabat', 'Roseaux'].includes(o.material.name)) sources.push(o); });
  for (const o of sources) {
    const t = o.isSkinnedMesh ? new SkinnedMesh(o.geometry, traitAnime) : new Mesh(o.geometry, traitFixe);
    if (o.isSkinnedMesh) t.bind(o.skeleton, o.bindMatrix);
    t.userData.trait = true;
    t.frustumCulled = false;
    o.add(t); // enfant du maillage : il le suit, et reste caché avec lui (Trouvailles pas encore gagnées)
  }
}

/* Yeux et oreilles de la loutre d'Europe (retouche du 14 décembre). Le remaillage du corps avait enfoui les yeux dans
   la tête et laissé les oreilles en boules sombres. Les yeux, petits, sombres et brillants, sont ramenés à fleur du
   pelage, haut et vers l'avant, avec un point de reflet ; les oreilles, réduites, arrondies, de la couleur du pelage,
   presque cachées dans la fourrure. Positions dans le modèle au repos (regard vers -Z), mesurées sur la tête. */
const YEUX = { centre: [0.061, 0.329, -0.306], echelle: 0.8 };   // sous la ligne du crâne : l'œil opposé ne dépasse jamais
const OREILLES = { centre: [0.05, 0.334, -0.236], echelle: 0.45, teinte: '#5a3d2b' };
function retoucherTete(modele) {
  modele.updateMatrixWorld(true);
  const v = new Vector3(), yeux = [];
  modele.traverse((o) => {
    if (!o.isSkinnedMesh || !['Yeux', 'Oreille'].includes(o.material.name)) return;
    const r = o.material.name === 'Yeux' ? YEUX : OREILLES;
    const pos = o.geometry.attributes.position, inverse = o.matrixWorld.clone().invert();
    for (const signe of [-1, 1]) {
      const indices = [], centre = new Vector3();
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); if (Math.sign(v.x) === signe) { indices.push(i); centre.add(v); } }
      centre.divideScalar(indices.length);
      const cible = new Vector3(signe * r.centre[0], r.centre[1], r.centre[2]);
      for (const i of indices) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).sub(centre).multiplyScalar(r.echelle).add(cible).applyMatrix4(inverse); pos.setXYZ(i, v.x, v.y, v.z); }
      if (o.material.name === 'Yeux') yeux.push(cible);
    }
    pos.needsUpdate = true;
    o.geometry.computeBoundingSphere();
    if (o.material.name === 'Oreille') o.material.color.set(r.teinte);
  });
  return yeux;
}

/* Point de reflet : un éclat lunaire minuscule sur chaque œil, porté par l'os de la tête. */
function poserEclats(modele, yeux) {
  modele.updateMatrixWorld(true);
  const tete = modele.getObjectByName('tete'), eclat = new MeshBasicMaterial({ color: '#e8ecef' });
  for (const c of yeux) {
    const p = tete.worldToLocal(c.clone().add(new Vector3(Math.sign(c.x) * 0.003, 0.0045, -0.0078)));
    const e = new Mesh(new SphereGeometry(0.0024, 8, 6), eclat);
    e.position.copy(p);
    tete.add(e);
  }
}

/* Anatomie de la tête (retouche du 14 décembre) : vue de près, la loutre se lisait comme un tapir. Sur le modèle au
   repos (regard vers -Z, sol en y = 0), la tête est élargie et aplatie sur le dessus, le museau raccourci et rendu plus
   carré, le cou épaissi jusqu'à la largeur de la tête ; la pondération des os ne change pas. */
const lisse = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function deformerTete(p) {
  const tete = lisse(-0.19, -0.26, p.z);                                  // 0 derrière la tête, 1 dans la tête
  const cou = lisse(-0.04, -0.13, p.z) * (1 - lisse(-0.19, -0.25, p.z));  // le cou, entre les épaules et la tête
  const museau = lisse(-0.29, -0.34, p.z);                                // l'avant du museau
  p.x *= 1 + 0.16 * tete + 0.2 * cou + 0.12 * museau;
  const yc = 0.3;
  p.y = yc + (p.y - yc) * (1 - 0.14 * tete + 0.14 * cou);
  if (p.z < -0.3) p.z = -0.3 + (p.z + 0.3) * (1 - 0.32 * museau);         // museau plus court
  p.y += 0.012 * museau;                                                   // et relevé : le profil reste plat du front à la truffe
  return p;
}
const YEUX_FINAL = [0.066, 0.328, -0.338];
function retoucherAnatomie(modele, centresYeux) {
  modele.updateMatrixWorld(true);
  const v = new Vector3();
  modele.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const pos = o.geometry.attributes.position, inverse = o.matrixWorld.clone().invert();
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); deformerTete(v).applyMatrix4(inverse); pos.setXYZ(i, v.x, v.y, v.z); }
    // La truffe : plate et large, plus une sphère.
    if (o.material.name === 'Truffe') {
      const c = new Vector3();
      for (let i = 0; i < pos.count; i++) c.add(v.fromBufferAttribute(pos, i));
      c.divideScalar(pos.count);
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).sub(c); pos.setXYZ(i, c.x + v.x * 0.92, c.y + v.y * 0.72, c.z + v.z * 0.66); }
    }
    pos.needsUpdate = true;
    // Les normales du fichier sont en entiers compacts : on les recalcule en nombres flottants.
    o.geometry.deleteAttribute('normal');
    o.geometry.computeVertexNormals();
    o.geometry.computeBoundingSphere();
    if (o.material.name === 'Vibrisses') o.visible = false; // remplacées par des vibrisses fines (plus bas)
  });
  // Les yeux, sur le haut et l'avant de la tête, bien dans la silhouette vue de face (posés sur le relief mesuré
  // après la déformation, à fleur du pelage) : de face comme de trois-quarts, rien ne dépasse du contour.
  modele.traverse((o) => {
    if (!o.isSkinnedMesh || o.material.name !== 'Yeux') return;
    const pos = o.geometry.attributes.position;
    for (const s of [-1, 1]) {
      const c = new Vector3(), w = new Vector3(); let n = 0;
      for (let i = 0; i < pos.count; i++) { w.fromBufferAttribute(pos, i); if (Math.sign(w.x) === s) { c.add(w); n++; } }
      c.divideScalar(n);
      const d = new Vector3(s * YEUX_FINAL[0], YEUX_FINAL[1], YEUX_FINAL[2]).sub(c);
      for (let i = 0; i < pos.count; i++) { w.fromBufferAttribute(pos, i); if (Math.sign(w.x) === s) pos.setXYZ(i, w.x + d.x, w.y + d.y, w.z + d.z); }
    }
    pos.needsUpdate = true;
    o.geometry.computeBoundingSphere();
  });
  for (const c of centresYeux) c.set(Math.sign(c.x) * YEUX_FINAL[0], YEUX_FINAL[1], YEUX_FINAL[2]);
  // Vibrisses fines et souples, sombres à la base et claires au bout, en éventail de chaque côté du museau.
  let truffe = null;
  modele.traverse((o) => { if (o.isSkinnedMesh && o.material.name === 'Truffe') truffe = o; });
  const ct = new Box3().setFromBufferAttribute(truffe.geometry.attributes.position).getCenter(new Vector3()).applyMatrix4(truffe.matrixWorld);
  const tete = modele.getObjectByName('tete'), points = [], couleurs = [];
  const base = new Color('#241c17'), bout = new Color('#9f988b'), c = new Color();
  for (const s of [-1, 1]) for (let k = 0; k < 11; k++) {
    const rang = k % 4, long = 0.06 + 0.035 * ((k * 0.37) % 1);
    const depart = new Vector3(s * (0.05 + 0.004 * rang), ct.y - 0.006 - 0.005 * rang + 0.003 * (k % 3), ct.z + 0.014 + 0.004 * (k % 3));
    const ecart = -0.2 + 0.06 * k, chute = 0.012 + 0.008 * (k % 3);
    let precedent = depart.clone();
    for (let i = 1; i <= 6; i++) {
      const u = i / 6;
      const q = depart.clone().add(new Vector3(s * long * u, ecart * long * u * 0.5 - chute * u * u, long * u * 0.35));
      points.push(...tete.worldToLocal(precedent.clone()).toArray(), ...tete.worldToLocal(q.clone()).toArray());
      couleurs.push(...c.copy(base).lerp(bout, (i - 1) / 6).toArray(), ...c.copy(base).lerp(bout, u).toArray());
      precedent = q;
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(points, 3));
  g.setAttribute('color', new Float32BufferAttribute(couleurs, 3));
  const vibrisses = new LineSegments(g, new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.6 }));
  vibrisses.frustumCulled = false;
  tete.add(vibrisses);
}

/* Visage : yeux sur l'avant de la tête, rapprochés, juste au-dessus du
   museau, plus grands, noirs et brillants ; truffe petite et sombre en triangle arrondi, pointe en bas, deux narines
   suggérées ; museau large et court aux coussinets à vibrisses gonflés ; oreilles petites et rondes sur les côtés en
   haut du crâne ; gorge et bas des joues crème. Modèle au repos, après retoucherAnatomie. */
const YEUX_VISAGE = { x: 0.031, y: 0.339, taille: 0.0115 };   // rayon d'un œil ; posé à fleur de l'avant de la tête
const OREILLES_VISAGE = { y: 0.334, z: -0.252, taille: [0.005, 0.011, 0.01] };   // posées à fleur du côté du crâne
const TRUFFE = { y: 0.322, largeur: 0.03, hauteur: 0.021 };
const CREME = '#d9c8a6';
function retoucherVisage(modele) {
  modele.updateMatrixWorld(true);
  const v = new Vector3();
  // Coussinets à vibrisses : de part et d'autre, sous la truffe, le museau se gonfle un peu vers l'extérieur et l'avant.
  const coussinet = (p) => {
    const dx = (Math.abs(p.x) - 0.03) / 0.022, dy = (p.y - 0.303) / 0.018, dz = (p.z + 0.35) / 0.02;
    const w = Math.exp(-(dx * dx + dy * dy + dz * dz));
    p.x += Math.sign(p.x) * 0.013 * w;
    p.z -= 0.006 * w;
    p.y -= 0.002 * w;
  };
  // Le front descend en ligne presque droite jusqu'à la truffe (profil) : le haut du museau est rempli.
  const front = (p) => {
    const t = lisse(-0.30, -0.36, p.z) * lisse(0.31, 0.335, p.y) * (1 - lisse(0.03, 0.06, Math.abs(p.x)));
    p.y += 0.006 * t;
  };
  let pelage = null;
  modele.traverse((o) => { if (o.isSkinnedMesh && o.material.name === 'Pelage' && !pelage) pelage = o; });
  {
    const pos = pelage.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); coussinet(v); front(v); pos.setXYZ(i, v.x, v.y, v.z); }
    pos.needsUpdate = true;
    pelage.geometry.computeVertexNormals();
  }
  // Surface de la tête (pelage et bout du museau), par un rayon tiré de l'avant ou du côté.
  let bout = null;
  modele.traverse((o) => { if (o.isSkinnedMesh && o.material.name === 'Truffe') bout = o; });
  const sonde = [pelage, bout].map((o) => new Mesh(o.geometry, new MeshBasicMaterial({ side: DoubleSide })));
  const rayon = new Raycaster();
  const toucher = (origine, direction) => { rayon.set(origine, direction); const t = rayon.intersectObjects(sonde, false)[0]; return t ? t.point : null; };
  const avant = (x, y) => toucher(new Vector3(x, y, -1), new Vector3(0, 0, 1)).z;
  const cote = (y, z) => toucher(new Vector3(1, y, z), new Vector3(-1, 0, 0)).x;
  const centreOeil = [YEUX_VISAGE.x, YEUX_VISAGE.y, avant(YEUX_VISAGE.x, YEUX_VISAGE.y) + 0.45 * YEUX_VISAGE.taille];
  const centreOreille = [cote(OREILLES_VISAGE.y, OREILLES_VISAGE.z) + 0.3 * OREILLES_VISAGE.taille[0], OREILLES_VISAGE.y, OREILLES_VISAGE.z];
  const boiteBout = new Box3().setFromBufferAttribute(bout.geometry.attributes.position);
  const centreTruffe = [0, boiteBout.getCenter(new Vector3()).y + 0.002, avant(0, boiteBout.getCenter(new Vector3()).y + 0.002) + 0.001];
  modele.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const pos = o.geometry.attributes.position;
    // La boule de la truffe du fichier devient le bout du museau, couleur du pelage (elle bouche l'avant de la
    // tête) ; la vraie truffe, en triangle arrondi, se pose dessus (plus bas).
    if (o.material.name === 'Truffe') { o.material.color.set('#4a2f20'); o.material.roughness = 0.9; }
    // Yeux et oreilles : chaque côté reposé et remis à sa taille autour d'un centre.
    if (o.material.name === 'Yeux' || o.material.name === 'Oreille') {
      const yeux = o.material.name === 'Yeux', r = yeux ? YEUX_VISAGE : OREILLES_VISAGE, centre = yeux ? centreOeil : centreOreille;
      for (const s of [-1, 1]) {
        const idx = [], b = new Box3();
        for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); if (Math.sign(v.x) === s) { idx.push(i); b.expandByPoint(v); } }
        const c = b.getCenter(new Vector3()), t = b.getSize(new Vector3());
        const k = yeux ? [2 * r.taille / t.x, 2 * r.taille / t.y, 1.5 * r.taille / t.z] : [2 * r.taille[0] / t.x, 2 * r.taille[1] / t.y, 2 * r.taille[2] / t.z];
        for (const i of idx) {
          v.fromBufferAttribute(pos, i).sub(c);
          pos.setXYZ(i, s * centre[0] + v.x * k[0], centre[1] + v.y * k[1], centre[2] + v.z * k[2]);
        }
      }
      pos.needsUpdate = true;
      o.geometry.computeVertexNormals();
      o.geometry.computeBoundingSphere();
      if (yeux) { o.material.color.set('#060606'); o.material.roughness = 0.08; o.material.metalness = 0; }
      else o.material.color.set('#4a3223');
    }
    // Gorge et bas des joues crème : la teinte châtaigne ne fonce plus que le brun, les parties peintes claires
    // tirent vers le crème (pour la loutre et pour le PNJ, peint plus clair).
    if (o.material.name === 'Pelage') {
      const teinte = o.material.color.clone(), creme = new Color(CREME);
      for (const nom of ['color', 'color_1']) {
        const a = o.geometry.attributes[nom];
        if (!a) continue;
        const sortie = new Float32Array(a.count * 3), c = new Color();
        for (let i = 0; i < a.count; i++) {
          c.setRGB(a.getX(i), a.getY(i), a.getZ(i));
          const L = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
          // crème franc sur la gorge et le bas des joues, à peine plus clair sur le ventre
          const z = v.fromBufferAttribute(o.geometry.attributes.position, i).z;
          const clair = lisse(0.35, 0.6, L) * (0.3 + 0.7 * lisse(-0.08, -0.16, z));
          c.multiply(teinte).lerp(creme, clair);
          sortie.set([c.r, c.g, c.b], i * 3);
        }
        o.geometry.setAttribute(nom, new Float32BufferAttribute(sortie, 3));
      }
      o.material.color.set('#ffffff');
    }
  });
  // La truffe : un triangle arrondi, pointe en bas, un peu bombé, sombre ; deux narines suggérées.
  const tete = modele.getObjectByName('tete');
  const forme = new Shape();
  const l = TRUFFE.largeur / 2, h = TRUFFE.hauteur;
  forme.moveTo(-l, 0);
  forme.quadraticCurveTo(0, 0.12 * h, l, 0);
  forme.quadraticCurveTo(l * 1.05, -0.35 * h, 0.18 * l, -0.92 * h);
  forme.quadraticCurveTo(0, -1.02 * h, -0.18 * l, -0.92 * h);
  forme.quadraticCurveTo(-l * 1.05, -0.35 * h, -l, 0);
  const g = new ExtrudeGeometry(forme, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, h * 0.5, -0.006);
  const truffe = new Mesh(g, new MeshStandardMaterial({ color: '#070505', roughness: 0.85 }));
  truffe.rotation.set(0, Math.PI, 0);   // face vers l'avant (-Z)
  truffe.rotateX(-0.35);                 // un peu tournée vers le haut
  truffe.position.set(...centreTruffe);
  modele.add(truffe);
  modele.updateMatrixWorld(true);
  const narine = new MeshBasicMaterial({ color: '#050404' });
  for (const s of [-1, 1]) {
    const n = new Mesh(new SphereGeometry(1, 8, 6), narine);
    n.scale.set(0.0042, 0.0026, 0.0015);
    n.position.set(s * 0.0062, 0.0035, 0.0045);
    n.rotation.z = s * 0.5;
    truffe.add(n);
  }
  tete.attach(truffe);    // portée par la tête, à sa place
  modele.userData.visage = { centreOeil, centreOreille, centreTruffe };
  return [-1, 1].map((s) => new Vector3(s * centreOeil[0], centreOeil[1], centreOeil[2]));
}

/* Un personnage animé : son modèle, son mélangeur de clips, et le clip en cours avec fondu enchaîné. */
export class Personnage {
  constructor(modele, clips) {
    this.modele = modele;
    this.melangeur = new AnimationMixer(modele);
    this.clips = Object.fromEntries(clips.map((c) => [c.name, c]));
    this.actions = {};
    this.actuel = null;
    this.nom = null;
  }

  /* Hauteur de la surface de l'eau sous le personnage (le pelage s'y assombrit en dessous). */
  immerger(niveau) {
    this.surfacesEau ??= [];
    if (!this.surfacesEau.length) this.modele.traverse((o) => { const u = o.isMesh && o.material.userData.surfaceEau; if (u && !this.surfacesEau.includes(u)) this.surfacesEau.push(u); });
    for (const u of this.surfacesEau) u.value = niveau;
  }

  action(nom) {
    if (!this.actions[nom]) {
      const clip = this.clips[nom];
      if (!clip) throw new Error(`clip absent : ${nom}`);
      this.actions[nom] = this.melangeur.clipAction(clip);
    }
    return this.actions[nom];
  }

  /* Joue un clip. fondu : durée du fondu enchaîné (s) ; vitesse : vitesse de lecture ; boucle : vrai pour répéter ;
     depart : temps de départ dans le clip (s). Rejouer le clip en cours ne fait que régler sa vitesse. */
  jouer(nom, { fondu = 0.25, vitesse = 1, boucle = true, depart = 0, relancer = false } = {}) {
    const a = this.action(nom);
    a.timeScale = vitesse;
    if (this.nom === nom && !relancer) return a;
    a.reset();
    a.setLoop(boucle ? LoopRepeat : LoopOnce, Infinity);
    a.clampWhenFinished = !boucle;
    a.time = depart;
    a.enabled = true;
    a.setEffectiveWeight(1);
    a.play();
    if (this.actuel && this.actuel !== a) {
      if (fondu > 0) this.actuel.crossFadeTo(a, fondu, false);
      else this.actuel.stop();
    }
    this.actuel = a;
    this.nom = nom;
    return a;
  }

  /* Durée d'un clip, en secondes. */
  duree(nom) { return this.clips[nom]?.duration ?? 0; }

  /* Temps écoulé dans le clip en cours. */
  get temps() { return this.actuel?.time ?? 0; }

  mettreAJour(dt) { this.melangeur.update(dt); }
}

/* Copie d'un clip sans certaines pistes (par exemple la translation de la racine, quand le jeu déplace lui-même
   le personnage). */
function sansPistes(clip, nom, pistes) {
  const c = clip.clone();
  c.name = nom;
  c.tracks = c.tracks.filter((t) => !pistes.includes(t.name));
  return c;
}

/* Crée tous les personnages et petits éléments à partir des deux fichiers lus. */
export function creerPersonnages({ loutre: gL, petits: gP }, { ombres = false, contours = true } = {}) {
  const clipsLoutre = [...gL.animations];
  const plongee = clipsLoutre.find((c) => c.name === 'plongee');
  // En plongée, c'est le jeu qui fait descendre la loutre sous la surface : la descente du clip est retirée.
  if (plongee) clipsLoutre.push(sansPistes(plongee, 'plongee_sur_place', ['racine.position']));

  /* La loutre et son sac. */
  const modeleLoutre = gL.scene;
  preparerLoutre(modeleLoutre, ombres);
  // Avant le clonage : le PNJ en hérite.
  const yeux = retoucherTete(modeleLoutre);
  retoucherAnatomie(modeleLoutre, yeux);
  poserEclats(modeleLoutre, retoucherVisage(modeleLoutre));
  const loutre = new Personnage(modeleLoutre, clipsLoutre);
  loutre.trouvailles = {};
  modeleLoutre.traverse((o) => {
    for (const [cle, materiau] of Object.entries(TROUVAILLES)) if (o.isMesh && o.material.name === materiau) { o.visible = false; loutre.trouvailles[cle] = o; }
  });
  modeleLoutre.getObjectByName('Sac')?.position.add(new Vector3(...DECALAGE_SAC));
  loutre.tete = modeleLoutre.getObjectByName('tete');
  loutre.mains = [modeleLoutre.getObjectByName('main_d'), modeleLoutre.getObjectByName('main_g')];

  /* Le PNJ : la même loutre, sans sac, un peu plus petite, avec ses couleurs plus claires (second jeu de couleurs
     peint sur le même maillage). Il joue les mêmes clips (mêmes noms d'os). */
  const modelePnj = clonerAvecSquelette(modeleLoutre);
  const sac = modelePnj.getObjectByName('Sac');
  sac?.parent.remove(sac);
  modelePnj.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.color_1) return;
    o.geometry = o.geometry.clone();
    o.geometry.setAttribute('color', o.geometry.attributes.color_1);
    if (o.material.name === 'Pelage') {
      o.material = o.material.clone();
      patcher(o.material, LISERE.Pelage);
    }
  });
  modelePnj.scale.setScalar(0.92);
  // Queue de loutre d'Europe : épaisse à la base, effilée peu à peu. Le modèle l'a un peu large vue de haut (en
  // cuillère) : sa largeur est réduite à partir de la base (os sans clé d'échelle dans les clips, le réglage tient).
  for (const m of [modeleLoutre, modelePnj]) m.getObjectByName('queue_1').scale.x = LARGEUR_QUEUE;
  const pnj = new Personnage(modelePnj, clipsLoutre);
  if (contours) { ajouterTraits(modeleLoutre); ajouterTraits(modelePnj); }

  /* Les petits éléments. */
  const scenePetits = gP.scene;
  const modeleEcrevisse = scenePetits.getObjectByName('Ecrevisse_1');
  const clipsEcrevisse = gP.animations.filter((c) => c.name.startsWith('ecrevisse'));
  const ecrevisse = () => {
    const m = clonerAvecSquelette(modeleEcrevisse);
    m.traverse((o) => { if (o.isMesh) o.castShadow = ombres; });
    const p = new Personnage(m, clipsEcrevisse);
    // La queue est détachable (elle part dans les Trouvailles) : on garde sa place pour pouvoir l'y remettre.
    p.queue = m.getObjectByName('Ecrevisse_1_queue') || m.getObjectByName('queue');
    p.queue.userData = { parentOrigine: p.queue.parent, positionOrigine: p.queue.position.clone(), rotationOrigine: p.queue.quaternion.clone() };
    return p;
  };
  const modeleTruite = scenePetits.getObjectByName('Truite_armature');
  modeleTruite.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    o.material.vertexColors = o.material.name === 'Truite_robe';
  });
  const truite = new Personnage(modeleTruite, gP.animations.filter((c) => c.name === 'truite_saut'));
  const cairn = scenePetits.getObjectByName('Cairn');
  const galetPorte = scenePetits.getObjectByName('galet_porte');
  const galetRoule = scenePetits.getObjectByName('galet_roule');
  for (const o of [cairn, galetPorte, galetRoule]) o.traverse((x) => { if (x.isMesh) { x.castShadow = ombres; x.receiveShadow = ombres; } });

  return { loutre, pnj, ecrevisse, truite, cairn, galetPorte, galetRoule };
}

/* Position dans le monde d'un os ou d'un objet. */
export const positionMonde = (objet, sortie = new Vector3()) => objet.getWorldPosition(sortie);

/* --- Étape C : le pelage final -----------------------------------------------------------------------------------
   Brun châtaigne et gorge crème (couleurs du modèle validé, par sommet), un liseré de lune froid sur le bord tourné
   vers la lune, et l'aspect mouillé quand la loutre sort de l'eau : plus sombre et plus lisse, avec un reflet de lune.
   pelageFinal(racine, { amie }) habille les pelages sous racine (l'amie prend ses propres couleurs, plus claires) et rend
   { regler(mouille, directionLune) } : mouille de 0 (sec) à 1 (tout juste sortie de l'eau), directionLune dans le monde. */
export function pelageFinal(racine, { amie = false } = {}) {
  const u = { mouille: { value: 0 }, lune: { value: new Vector3(0.4, 0.5, -1).normalize() }, couleurLisere: { value: new Color('#cdd8e0') } };
  racine.traverse((o) => {
    if (!o.isMesh || !o.material || o.material.name !== 'Pelage') return;
    if (amie && o.geometry.getAttribute('color_1')) { o.geometry = o.geometry.clone(); o.geometry.setAttribute('color', o.geometry.getAttribute('color_1')); }
    const m = o.material.clone(); m.vertexColors = true; m.roughness = 0.85; m.metalness = 0;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float mouille; uniform vec3 lune, couleurLisere;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          diffuseColor.rgb *= mix(1.0, 0.58, mouille);              // mouillé : plus sombre`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.3, mouille);     // et plus lisse`)
        .replace('#include <opaque_fragment>', `
          // le liseré de lune : un bord clair et froid, seulement du côté tourné vers la lune
          vec3 lv = normalize((viewMatrix * vec4(lune, 0.0)).xyz);
          float bord = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);   // vViewPosition va de la surface vers la caméra
          float face = smoothstep(-0.2, 0.6, dot(normal, lv));
          outgoingLight += couleurLisere * bord * face * (0.22 + 0.25 * mouille);
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'pelage-final' + (amie ? '-amie' : '');
    o.material = m;
  });
  return { regler(mouille, directionLune) { u.mouille.value = mouille; if (directionLune) u.lune.value.copy(directionLune).normalize(); } };
}
