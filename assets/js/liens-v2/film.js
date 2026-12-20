/* Page de liens, refonte : le film de l'étape B joué comme lecteur du jeu (étape D).
   Rôle : charger le film (les deux loutres animées et les caméras, aux formats paysage et portrait), le décor de
   l'étape C (grotte, catiche, trésors), puis jouer les tranches du film : à chaque étape, sa boucle d'attente ; entre
   deux étapes, la tranche du trajet (celle de l'aller pour avancer, celle du retour pour reculer), sans fondu.
   Le film pose les loutres, la caméra, le sillage et les anneaux dans l'eau ; la partie (quetes.js) garde le HUD,
   les quêtes, les jauges et les succès. */

import { AnimationMixer, Quaternion, Vector3, Color } from 'three';
import { pelageFinal, lecteurGltf } from './personnages.js';
import { dansLaGrotte, niveauEau } from './monde.js';

const DOSSIER = '/assets/3d/liens-v2/';
// Les tranches du film, en images (de 1 à N), découpées sur la trajectoire de l'étape B.
const BOUCLE = [[1, 225], [566, 775], [1128, 1307], [1779, 2078]];          // boucle d'attente de chaque étape, à l'aller
const BOUCLE_RETOUR = [[3190, 3414], [2741, 2950], [2328, 2507], null];     // la même, quand on y revient en reculant
const ALLER = [[226, 565], [776, 1127], [1308, 1778]];                      // de l'étape k à k + 1 (la rencontre est dans le premier)
const RETOUR = [null, [2951, 3189], [2508, 2740], [2079, 2327]];            // de l'étape k à k - 1
const IMAGE_DEPOT = 1758;            // la loutre dépose la queue d'écrevisse dans la catiche
// Au premier passage du trajet 1 → 2, le film s'arrête à l'image où la tête de la loutre arrive à l'écrevisse ; à la
// place, la loutre joue la boucle tête basse qui renifle de l'accueil (images 75 à 108, en aller-retour), posée à cet
// endroit ; l'écrevisse est retirée pendant la boucle, puis le trajet reprend à la même image.
const PAUSE_ECREVISSE = { image: 886, boucle: [75, 108], duree: 5, retrait: 2.4 };
const REFERENCE = { paysage: 1440 / 900, portrait: 375 / 667 };

/* donnees : le film déjà téléchargé ({ octets, cams }) par le préchargement de la page. */
export async function chargerFilm(s3d, { octets, cams }) {
  const charger = (f) => lecteurGltf().loadAsync(DOSSIER + f);
  const [film, evenements, tresors, grotte, catiche, foret] = await Promise.all([
    lecteurGltf().parseAsync(octets, DOSSIER),
    fetch(DOSSIER + 'evenements.json').then((r) => r.json()),
    charger('tresors.glb'), charger('grotte.glb'), charger('catiche.glb'), charger('foret.glb')
  ]);
  const { monde, scene } = s3d;
  monde.placerDecor(grotte.scene);
  monde.placerDecor(catiche.scene);
  monde.placerForet(foret.scene);
  const poses = monde.placerTresors(tresors.scene, monde.groupe);
  for (const o of [s3d.personnages.cairn, s3d.personnages.galetPorte, s3d.personnages.galetRoule]) if (o) o.visible = false;
  for (const e of monde.ecrevisses) if (e.userData.remous) e.userData.remous.visible = false;

  scene.add(film.scene);
  film.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  const mixer = new AnimationMixer(film.scene);
  for (const clip of film.animations) mixer.clipAction(clip).play();   // la loutre, l'amie et leurs os jouent ensemble
  const FPS = cams.fps || 30;
  const os = film.scene.getObjectByName('Squelette');
  const pelage = pelageFinal(film.scene.getObjectByName('loutre_racine') || film.scene);
  const racineAmie = film.scene.getObjectByName('pnj_racine');
  const pelageAmie = racineAmie ? pelageFinal(racineAmie, { amie: true }) : null;
  const racine = film.scene.getObjectByName('loutre_racine');
  const point = (nom) => { const b = os?.getObjectByName(nom) || os; const p = new Vector3(); b.updateWorldMatrix(true, false); b.getWorldPosition(p); return p; };
  const poser = (f) => { mixer.setTime(Math.max(0, f - 1) / FPS); film.scene.updateMatrixWorld(true); };

  // la place de chaque étape (au-dessus de la loutre au début de sa boucle), pour les repères
  const places = BOUCLE.map(([deb]) => { poser(deb); const p = point('bassin'); p.y += 0.7; return p; });

  const lecteur = {
    places, etape: 0, tranche: null, retourne: false, f: 1, profondeur: 0, mouille: 0, deposee: false,
    ecrevisseFaite: false, pause: null,
    position: new Vector3(),
    /* Le trajet de l'étape de à l'étape vers (voisines). */
    partir(de, vers) {
      const t = vers > de ? ALLER[de] : RETOUR[de];
      if (!t) return false;
      this.tranche = { de: t, vers, retour: vers < de, precedente: t[0] };
      this.f = t[0];
      return true;
    },
    /* Place la loutre à une étape, sur sa boucle d'attente (lancement, reprise). */
    placer(n) { this.etape = n; this.tranche = null; this.retourne = false; this.f = BOUCLE[n][0]; },
    boucle() { return (this.retourne && BOUCLE_RETOUR[this.etape]) || BOUCLE[this.etape]; },
    /* Avance le film de dt secondes. Rend 'arrivee' à la fin d'un trajet ; au premier passage du trajet 1 → 2,
       'ecrevisse' quand le film s'arrête devant l'écrevisse, puis 'retiree' pendant la boucle qui renifle.
       reduit : animations réduites, le trajet est coupé (la loutre arrive aussitôt, sans arrêt) et la boucle
       d'attente reste sur sa première image. */
    avancer(dt, reduit) {
      const avant = this.f;
      if (this.pause) {
        const p = this.pause; p.t += dt;
        if (!p.retiree && p.t >= PAUSE_ECREVISSE.retrait) { p.retiree = true; return 'retiree'; }
        if (p.t >= PAUSE_ECREVISSE.duree) { this.pause = null; this.ecrevisseFaite = true; }
        return null;
      }
      if (this.tranche) {
        this.f = reduit ? this.tranche.de[1] : this.f + dt * FPS;
        let evt = null;
        if (this.tranche.de === ALLER[1] && !this.ecrevisseFaite && avant < PAUSE_ECREVISSE.image && this.f >= PAUSE_ECREVISSE.image) {
          if (reduit) { evt = 'retiree'; this.ecrevisseFaite = true; }
          else { this.passer(avant, PAUSE_ECREVISSE.image); this.f = PAUSE_ECREVISSE.image; this.pause = { t: 0, retiree: false, D: null }; return 'ecrevisse'; }
        }
        this.passer(avant, this.f);
        if (this.f >= this.tranche.de[1]) {
          this.etape = this.tranche.vers; this.retourne = this.tranche.retour; this.tranche = null;
          this.f = this.boucle()[0];
          return evt === 'retiree' ? 'arrivee+retiree' : 'arrivee';
        }
        return evt;
      }
      if (reduit) return null;
      const b = this.boucle();
      this.f += dt * FPS;
      if (this.f >= b[1]) this.f = b[0] + (this.f - b[1]);
      return null;
    },
    /* La boucle qui renifle, en aller-retour, déplacée à l'endroit où le film s'est arrêté (la caméra reste celle
       de cette image). D : passage de la racine de la loutre au début de la boucle à sa racine à l'arrêt. */
    poserPause() {
      const p = this.pause, [a, z] = PAUSE_ECREVISSE.boucle, n = z - a;
      if (!p.D) {
        poser(PAUSE_ECREVISSE.image); const mT = racine.matrix.clone();
        poser(a); p.D = mT.multiply(racine.matrix.clone().invert());
      }
      const ph = (p.t * FPS) % (2 * n);
      poser(a + (ph < n ? ph : 2 * n - ph));
      racine.matrix.premultiply(p.D).decompose(racine.position, racine.quaternion, racine.scale);
      film.scene.updateMatrixWorld(true);
    },
    // les anneaux dans l'eau du film, au moment où le film les passe
    passer(de, a) { this._anneaux = evenements.filter((e) => e.image > de && e.image <= a); },
    /* Pose les loutres, la caméra, l'eau et l'éclairage pour l'image en cours. */
    appliquer(dt, horloge) {
      const f = this.f;
      for (const o of [s3d.loutre, s3d.pnj]) o.visible = false;   // les anciens personnages du jeu ne servent pas
      let p0, p1;
      if (this.pause) { this.poserPause(); p0 = p1 = point('tete'); }
      else { poser(f - 1); p0 = point('tete'); poser(f); p1 = point('tete'); }
      const b = point('bassin'); this.position.copy(b);
      const surface = niveauEau(p1.x, p1.z), aFleur = Math.max(0, 1 - Math.abs(p1.y - surface - 0.03) / 0.12);
      monde.eau.loutre(p1.x, p1.z, (p1.x - p0.x) * FPS, (p1.z - p0.z) * FPS, aFleur);
      for (const e of this._anneaux || []) monde.eau.anneau(e.x, e.z, horloge, e.type === 'anneau' ? e.force * 1.6 : 0.5);
      this._anneaux = null;
      // mouillée dans l'eau, elle sèche en 25 s une fois sortie
      const dansEau = b.y < niveauEau(b.x, b.z) + 0.06;
      this.profondeur = Math.max(0, niveauEau(p1.x, p1.z) - p1.y);
      this.mouille = dansEau ? 1 : Math.max(0, this.mouille - dt / 25);
      const lune = s3d.lumiereLune.position.clone().sub(s3d.lumiereLune.target.position);
      pelage.regler(this.mouille, lune);
      if (pelageAmie) pelageAmie.regler(0.85, lune);   // l'amie vit dans l'eau
      this.deposee ||= f >= IMAGE_DEPOT && f < BOUCLE_RETOUR[0][0];
      poses.queue.visible = this.deposee;
      if (racineAmie) racineAmie.visible = !cams.amie_visible || cams.amie_visible[Math.round(f) - 1] === 1;
      // la caméra du film, au format le plus proche de l'écran, au même champ horizontal que ce format
      const rapport = s3d.camera.aspect, format = rapport < 1 ? 'portrait' : 'paysage', liste = cams.cameras[format];
      const i0 = Math.max(0, Math.min(cams.N - 1, Math.floor(f) - 1)), u = f - Math.floor(f);
      const A = liste[i0], B = liste[Math.min(cams.N - 1, i0 + 1)];
      s3d.camera.position.set(A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u);
      s3d.camera.quaternion.copy(new Quaternion(A[3], A[4], A[5], A[6]).slerp(new Quaternion(B[3], B[4], B[5], B[6]), u));
      const ref = REFERENCE[format], champ = A[7] * Math.PI / 180;
      s3d.camera.fov = Math.abs(rapport - ref) < 0.01 ? A[7] : 2 * Math.atan(Math.tan(champ / 2) * ref / rapport) * 180 / Math.PI;
      s3d.camera.updateProjectionMatrix(); s3d.camera.updateMatrixWorld();
      // dans la grotte, les contours s'effacent et la profondeur se perd dans le noir
      const dedans = dansLaGrotte(s3d.camera.position.x, s3d.camera.position.z);
      if (s3d.contours) s3d.contours.passe.uniforms.forceGlobale.value = 1 - dedans;
      scene.fog.color.set('#20282c').lerp(NOIR_GROTTE, dedans); scene.fog.near = 12 - 8 * dedans; scene.fog.far = 85 - 69 * dedans;
      // l'ombre portée suit la loutre du film
      const d = lune.normalize().multiplyScalar(40);
      s3d.lumiereLune.target.position.copy(b); s3d.lumiereLune.position.copy(b).add(d);
    }
  };
  lecteur.placer(0);
  return lecteur;
}
const NOIR_GROTTE = new Color('#06080a');
