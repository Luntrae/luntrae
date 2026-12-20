/* Page de liens, refonte : la scène 3D.
   Rôle : le rendu, les lumières, la caméra et sa façon de suivre la loutre. Le décor vient de monde.js,
   la loutre et ses déplacements de loutre.js.

   Cadrage : l'accueil est une image fixe rendue depuis cette scène, en deux formats de référence
   (portrait et paysage). L'image est affichée « en couverture » de la zone de jeu (elle la remplit, quitte à être
   rognée en haut et en bas). La caméra suit exactement la même règle : son champ de vision est calculé pour que
   le canevas, posé par-dessus l'image, la recouvre au pixel près, sans saut de cadrage. */

import {
  Scene, Color, Fog, PerspectiveCamera, WebGLRenderer, Vector3, Vector2, Raycaster, Group,
  HemisphereLight, DirectionalLight, MathUtils, Mesh, PlaneGeometry, ShaderMaterial,
  WebGLRenderTarget, DepthTexture, UnsignedIntType, HalfFloatType, OrthographicCamera, RingGeometry, MeshBasicMaterial, DoubleSide
} from 'three';
import { construireMonde, COULEURS, POINTS, PLATES, niveauEau, hauteurSol, dansLaGrotte } from './monde.js';
import { creerLoutre, Deplacement, avantDuCap, capVers, appui } from './loutre.js';
import { creerPersonnages } from './personnages.js';

/* L'autre loutre (le PNJ) attend dans la rivière, au bord de l'étape du Q : la rencontre s'y joue. */
export const ATTENTE_PNJ = { x: 1.25, z: -11.35 };
const ECHELLE_ECREVISSE = 1.6;   // un peu grandes (corps d'environ 14 cm), pour rester lisibles à la caméra

/* --- Formats de référence de l'image d'accueil ------------------------------------------------------------ */
// rapport : largeur / hauteur. champ : champ de vision vertical, en degrés, au rapport de référence.
// Les rapports sont choisis étroits : la plupart des écrans sont plus larges et l'image n'y est rognée qu'en hauteur.
export const FORMATS = {
  portrait: { rapport: 0.5, champ: 80.7, largeur: 720, hauteur: 1440 },
  paysage: { rapport: 1.6, champ: 44, largeur: 1600, hauteur: 1000 }
};

export const formatPour = (rapport) => (rapport <= 1 ? 'portrait' : 'paysage'); // comme les requêtes de la page

/* Champ de vision vertical pour une zone de rapport donné, selon la règle « en couverture ». */
export function champPour(rapport) {
  const f = FORMATS[formatPour(rapport)];
  if (rapport <= f.rapport) return f.champ; // zone plus étroite : l'image est rognée sur les côtés
  const demi = Math.atan(Math.tan(MathUtils.degToRad(f.champ / 2)) * f.rapport / rapport);
  return MathUtils.radToDeg(2 * demi);
}

/* --- Caméra : à la troisième personne, derrière et au-dessus de la loutre ---------------------------------- */
const RECUL = 3;          // mètres derrière la loutre
const HAUTEUR = 1.6;      // mètres au-dessus de son sol
const VISEE = 4;          // le regard est porté à 4 m devant elle
const HAUTEUR_VISEE = 0;

/* Pose idéale de la caméra pour une loutre donnée. base : la hauteur de son sol (ou de la surface de l'eau).
   baisse : de combien de mètres le regard s'abaisse ; la loutre remonte alors à l'écran (pendant un dialogue,
   pour qu'elle reste visible au-dessus de la boîte de dialogue et des boutons du bas). */
function poseIdeale(position, base, cap, sortie = { camera: new Vector3(), visee: new Vector3() }, baisse = 0) {
  const avant = avantDuCap(cap);
  sortie.camera.set(position.x - avant.x * RECUL, base + HAUTEUR, position.z - avant.z * RECUL);
  sortie.visee.set(position.x + avant.x * VISEE, base + HAUTEUR_VISEE - baisse, position.z + avant.z * VISEE);
  return sortie;
}

/* Pose de l'accueil (la loutre au départ A, à l'arrêt) : plus basse et plus rasante que le suivi, en trois-quarts
   arrière droit, pour qu'on voie la tête, les épaules, les pattes et le sac. En paysage, le regard monte un peu pour
   que le ciel et la lune entrent dans l'image. La caméra rejoint le suivi en douceur quand la loutre part. */
const ACCUEIL = {
  portrait: { recul: 2.45, cote: 0.55, hauteur: 0.98, visee: 7, coteVisee: 0.25, hauteurVisee: 0.2 },
  paysage: { recul: 2.9, cote: 0.85, hauteur: 1.0, visee: 7, coteVisee: -0.9, hauteurVisee: 0.75 }
};
/* Au départ, la loutre est un peu tournée vers le chemin du Q (vers la gauche) : la caméra, restée dans l'axe de la
   rivière, la voit de trois-quarts arrière. */
export const CAP_ACCUEIL = 0.42;
function poseAccueil(position, base, cap, format, sortie = { camera: new Vector3(), visee: new Vector3() }) {
  const a = ACCUEIL[format], avant = avantDuCap(cap), droite = new Vector3(-avant.z, 0, avant.x);
  sortie.camera.set(position.x - avant.x * a.recul + droite.x * a.cote, base + a.hauteur, position.z - avant.z * a.recul + droite.z * a.cote);
  sortie.visee.set(position.x + avant.x * a.visee + droite.x * a.coteVisee, base + a.hauteurVisee, position.z + avant.z * a.visee + droite.z * a.coteVisee);
  return sortie;
}

export class Scene3D {
  /* options : modeles (les deux fichiers 3D lus, voir personnages.js), mobile (qualité réduite), densite (densité de
     pixels imposée), preserver (garder l'image pour la copier), taille ({ largeur, hauteur } fixe, pour fabriquer
     l'image d'accueil), contours (traits fins encrés bronze sur les silhouettes ; faux en économie de données et sur
     les appareils lents). */
  constructor(conteneur, { modeles, mobile = false, densite = null, preserver = false, taille = null, contours = true } = {}) {
    this.conteneur = conteneur;
    this.taille = taille;
    this.mobile = mobile;

    this.rendu = new WebGLRenderer({ antialias: true, powerPreference: mobile ? 'low-power' : 'default', preserveDrawingBuffer: preserver });
    // Densité de pixels plafonnée : 2 sur ordinateur, 1,5 sur mobile.
    this.rendu.setPixelRatio(densite ?? Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
    this.rendu.shadowMap.enabled = !mobile;
    this.rendu.domElement.setAttribute('aria-hidden', 'true');

    this.scene = new Scene();
    this.scene.background = new Color(COULEURS.obsidienne);
    // La brume fond les lointains dans la couleur de l'horizon : des plans successifs, comme des découpes.
    this.scene.fog = new Fog(COULEURS.brume, 12, 85);

    this.camera = new PerspectiveCamera(60, 1, 0.1, 600);

    /* Lumières : une clarté d'ambiance froide, et la lumière dorée et douce de la lune. */
    // La lumière de la lune, pâle et peu saturée : le bronze reste aux lueurs, aux liserés et aux contours.
    this.scene.add(new HemisphereLight('#565e5e', '#1b1f1c', 1.7));
    this.lumiereLune = new DirectionalLight('#d9cfbb', 2.4);
    if (!mobile) {
      this.lumiereLune.castShadow = true;
      this.lumiereLune.shadow.mapSize.set(1024, 1024);
      const o = this.lumiereLune.shadow.camera;
      o.left = o.bottom = -7; o.right = o.top = 7; o.near = 1; o.far = 80;
      this.lumiereLune.shadow.bias = -0.0005;
    }
    this.scene.add(this.lumiereLune, this.lumiereLune.target);
    // Une lumière d'appoint douce, venue de derrière la caméra : on voit la loutre de dos, face à la lune.
    // Elle est tiède et faible, pour ne pas griser le pelage ni bleuir le galet du logo.
    const appoint = new DirectionalLight('#a39684', 0.5);
    appoint.position.set(-12, 18, 30);
    this.scene.add(appoint);

    /* Le décor, la loutre et l'autre loutre (le PNJ, personnage non joueur), les écrevisses, la truite, le cairn. */
    this.monde = construireMonde(this.scene, { qualite: mobile ? 'basse' : 'haute' });
    this.personnages = creerPersonnages(modeles, { ombres: !mobile, contours });
    this.loutre = creerLoutre(this.personnages.loutre);
    this.scene.add(this.loutre);
    this.deplacement = new Deplacement(this.loutre, this.monde.graphe, 'A');
    this.deplacement.placer('A', CAP_ACCUEIL);
    this.pnj = new Group();
    this.pnj.add(this.personnages.pnj.modele);
    this.pnj.userData.personnage = this.personnages.pnj;
    this.scene.add(this.pnj);
    this.placerPnj();
    this.installerPetits();
    this.animes = [this.personnages.loutre, this.personnages.pnj, this.personnages.truite, ...this.monde.ecrevisses.map((e) => e.userData.personnage)];
    this.animer(0);

    this.poseCamera = { camera: new Vector3(), visee: new Vector3() };
    this.viseeActuelle = new Vector3();
    this.cible = { camera: new Vector3(), visee: new Vector3() };
    this.raycaster = new Raycaster();
    this.baisseVisee = 0;        // réglée par les quêtes pendant un dialogue
    this.baisseAppliquee = 0;
    this.plan = null;            // plan fixe d'une quête ({ camera, visee }), sinon la caméra suit la loutre
    this.planApplique = null;
    this.temps = 0;

    /* Vignettage doux, rendu dans la scène (donc aussi dans l'image d'accueil) : le premier plan s'assombrit vers le bas
       de l'écran, les coins un peu, de façon irrégulière (une ondulation lente du bord), jamais jusqu'au noir. */
    this.vignette = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, fog: false,
      uniforms: { teinte: { value: new Color(COULEURS.obsidienneProfonde) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform vec3 teinte; varying vec2 vUv;
        void main() {
          vec2 c = vUv - 0.5;
          float bas = smoothstep(0.42, 0.0, vUv.y + 0.035 * sin(vUv.x * 7.0 + 1.3) + 0.02 * sin(vUv.x * 17.0));
          float coins = smoothstep(0.42, 0.78, length(c * vec2(1.15, 0.95)));
          gl_FragColor = vec4(teinte, clamp(0.38 * bas + 0.32 * coins, 0.0, 0.5));
          #include <colorspace_fragment>
        }`
    }));
    this.vignette.frustumCulled = false;
    this.avecContours = contours;
    this.vignette.renderOrder = 1000;
    this.scene.add(this.vignette);

    conteneur.appendChild(this.rendu.domElement);
    this.redimensionner();
    this.cadrerAccueil();
  }

  /* L'autre loutre attend dans l'eau, au bord de l'étape du Q, tournée vers la berge d'où arrive la loutre. Elle nage
     sur place. */
  placerPnj() {
    const { x, z } = ATTENTE_PNJ;
    const q = this.monde.graphe.positions.Q;
    this.pnj.position.set(x, appui(x, z).hauteur, z);
    this.pnj.rotation.set(0, capVers(q.x - x, q.z - z), 0);
    this.pnj.userData.repos = this.pnj.position.clone();
    this.pnj.userData.cap = this.pnj.rotation.y;
    this.personnages.pnj.jouer('nage', { fondu: 0, vitesse: 0.35, depart: 0.5 });
  }

  /* Les écrevisses sur leurs pierres plates, la truite (cachée entre deux sauts), le cairn et les galets de la catiche,
     à la place des formes provisoires du monde. */
  installerPetits() {
    const m = this.monde, p = this.personnages;
    m.ecrevisses = m.ecrevisses.map((ancienne, i) => {
      ancienne.removeFromParent();
      const perso = p.ecrevisse();
      const e = new Group();
      perso.modele.scale.setScalar(ECHELLE_ECREVISSE);
      e.add(perso.modele);
      const [x, z] = PLATES[i];
      e.position.set(x + 0.05, niveauEau(x, z) + 0.05, z + 0.05);
      e.rotation.y = i * 2.1 + 0.4;
      e.userData.personnage = perso;
      e.userData.depart = e.position.clone();
      // Repère discret : un remous, un cercle clair qui s'élargit lentement sur l'eau autour de la pierre.
      const remous = new Mesh(new RingGeometry(0.92, 1, 40), new MeshBasicMaterial({ color: COULEURS.lunaireAttenue, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }));
      remous.rotation.x = -Math.PI / 2;
      remous.position.set(x, niveauEau(x, z) + 0.015, z);
      m.groupe.add(remous);
      e.userData.remous = remous;
      e.userData.cap = e.rotation.y;
      perso.jouer('ecrevisse_marche', { fondu: 0, vitesse: 0.5, depart: i * 0.37 });
      m.groupe.add(e);
      return e;
    });
    p.truite.modele.visible = false;
    this.scene.add(p.truite.modele);
    for (const g of m.galets) g.removeFromParent();
    m.groupe.add(p.cairn, p.galetPorte, p.galetRoule);
  }

  /* Fait avancer tous les clips d'un pas de temps. */
  animer(dt) {
    for (const p of this.animes) p.mettreAJour(dt);
    for (const p of [this.personnages.loutre, this.personnages.pnj]) {
      const o = p.modele.getWorldPosition(this.tampon ??= new Vector3());
      p.immerger(niveauEau(o.x, o.z));
    }
  }

  get largeur() { return this.taille?.largeur ?? this.conteneur.clientWidth; }
  get hauteur() { return this.taille?.hauteur ?? this.conteneur.clientHeight; }

  /* Adapte le rendu et le champ de vision à la taille de la zone. */
  redimensionner() {
    const l = this.largeur, h = this.hauteur;
    if (!l || !h) return;
    this.rendu.setSize(l, h, !this.taille);
    if (!this.taille) { this.rendu.domElement.style.width = '100%'; this.rendu.domElement.style.height = '100%'; }
    this.camera.aspect = l / h;
    this.camera.fov = champPour(l / h);
    this.camera.updateProjectionMatrix();
    this.placerLune(formatPour(l / h));
    if (this.avecContours) this.preparerContours();
  }

  /* La lune, en haut à droite de l'image de référence : on la place dans la direction de ce point de l'image. */
  placerLune(format) {
    const f = FORMATS[format];
    const ref = new PerspectiveCamera(f.champ, f.rapport, 0.1, 600);
    const pose = poseAccueil(this.monde.graphe.positions.A, this.monde.graphe.positions.A.y - 0.04, 0, format);
    ref.position.copy(pose.camera);
    ref.lookAt(pose.visee);
    ref.updateMatrixWorld();
    const ecran = format === 'portrait' ? [0.56, 0.56] : [0.8, 0.86];
    const direction = new Vector3(ecran[0], ecran[1], 0.5).unproject(ref).sub(ref.position).normalize();
    this.scene.getObjectByName('lune').position.copy(ref.position).addScaledVector(direction, 300);
    this.scene.getObjectByName('lune').lookAt(ref.position);
    this.lumiereLune.position.copy(direction).multiplyScalar(40);
    this.scene.getObjectByName('lune').userData.orienter?.(direction);
  }

  /* Hauteur de référence sous la loutre : son sol sur la berge, la surface quand elle nage ou plonge. */
  baseLoutre() { return this.deplacement.yRef - 0.04; }

  /* Pose la caméra exactement dans le cadrage de l'accueil (loutre au départ A). */
  cadrerAccueil() {
    this.plan = this.planApplique = null;
    poseAccueil(this.deplacement.position, this.baseLoutre(), 0, formatPour(this.largeur / this.hauteur), this.poseCamera);
    this.camera.position.copy(this.poseCamera.camera);
    this.viseeActuelle.copy(this.poseCamera.visee);
    this.camera.lookAt(this.viseeActuelle);
    this.suivreOmbre();
  }

  /* Suivi lissé : la caméra rejoint sa pose idéale en douceur, les virages sont amortis. Pendant une quête, elle
     rejoint de même le plan de la quête, puis revient au suivi.
     Avec coupes (mouvement réduit), elle reste fixe et ne saute à la pose idéale que quand la loutre s'éloigne, ou
     d'un plan à l'autre. */
  suivre(dt, { coupes = false } = {}) {
    if (this.plan) { this.cible.camera.copy(this.plan.camera); this.cible.visee.copy(this.plan.visee); }
    else if (this.deplacement.noeud === 'A' && !this.deplacement.enRoute) poseAccueil(this.deplacement.position, this.baseLoutre(), 0, formatPour(this.largeur / this.hauteur), this.cible);
    else poseIdeale(this.deplacement.position, this.baseLoutre(), this.deplacement.cap, this.cible, this.baisseVisee);
    if (coupes) {
      const changement = this.baisseAppliquee !== this.baisseVisee || this.planApplique !== this.plan;
      this.baisseAppliquee = this.baisseVisee;
      this.planApplique = this.plan;
      const loin = changement || this.camera.position.distanceTo(this.cible.camera) > 7;
      const projete = this.deplacement.position.clone().project(this.camera);
      const horsCadre = Math.abs(projete.x) > 0.8 || Math.abs(projete.y) > 0.85 || projete.z > 1;
      if (loin || horsCadre) { this.camera.position.copy(this.cible.camera); this.viseeActuelle.copy(this.cible.visee); }
    } else {
      // Vers un plan de quête, la caméra va un peu plus vite (le plan doit être en place pour le moment qu'il montre) ;
      // en le quittant, elle revient au suivi plus posément.
      if (this.planPrecedent && !this.plan) this.sortiePlan = 1.4;
      this.planPrecedent = this.plan;
      this.sortiePlan = Math.max(0, (this.sortiePlan || 0) - dt);
      const vif = this.plan ? 1.7 : this.sortiePlan > 0 ? 0.65 : 1;
      // En mouvement seulement, la loutre reste dans le cadre : la cible de la visée la rattrape si elle en sort.
      // (À l'arrêt, plus aucune correction après le lissage : la caméra se pose et ne bouge plus.)
      if (this.deplacement.enRoute || this.sortiePlan > 0) {
        const o = this.deplacement.position, p = this.tamponCadre ??= new Vector3();
        p.copy(o).setY(this.baseLoutre() + 0.25).project(this.camera);
        if (Math.abs(p.x) > 0.6 || Math.abs(p.y) > 0.6 || p.z > 1) this.cible.visee.lerp(p.copy(o).setY(this.baseLoutre() + 0.2), 0.5);
      }
      this.camera.position.lerp(this.cible.camera, 1 - Math.exp(-dt * 2.6 * vif));
      this.viseeActuelle.lerp(this.cible.visee, 1 - Math.exp(-dt * 3.2 * vif));
    }
    // Jamais au ras de l'eau ni dans le sol, même en passant d'un plan de quête au suivi ; jamais collée à la loutre.
    // Cause du tremblement à l'arrêt (relevée le 19 décembre) : une correction de la visée appliquée après le lissage
    // se battait avec lui à chaque image (37 mm d'aller-retour pendant le dialogue du Q). Elle agit maintenant sur la
    // cible, avant le lissage, et seulement en mouvement.
    const c = this.camera.position, dedans = dansLaGrotte(c.x, c.z);
    if (!coupes) {
      const o = this.deplacement.position, dx = c.x - o.x, dz = c.z - o.z, dh = Math.hypot(dx, dz), mini = 1.25;
      if (dh < mini && dh > 1e-3) { const k = 1 + (mini / dh - 1) * Math.min(1, dt * 8); c.x = o.x + dx * k; c.z = o.z + dz * k; }
    }
    let plancher = hauteurSol(c.x, c.z) + 0.3;
    if (dedans < 0.3) plancher = Math.max(plancher, niveauEau(c.x, c.z) + 0.35);
    if (c.y < plancher) c.y = coupes ? plancher : c.y + (plancher - c.y) * Math.min(1, dt * 10);
    this.camera.lookAt(this.viseeActuelle);
    this.suivreOmbre();
    // Dans la grotte : pas de contours sur la roche, et une brume beaucoup plus légère (le ruisseau reste lisible).
    if (this.contours) this.contours.passe.uniforms.forceGlobale.value = 1 - dedans;
    this.scene.fog.near = 12 + 18 * dedans;
    this.scene.fog.far = 85 + 140 * dedans;
  }

  /* La zone d'ombre portée suit la loutre (sur ordinateur seulement). */
  suivreOmbre() {
    const p = this.deplacement.position;
    const d = this.lumiereLune.position.clone().normalize().multiplyScalar(40);
    this.lumiereLune.target.position.copy(p);
    this.lumiereLune.position.copy(p).add(d);
  }

  rendre() {
    if (!this.contours) { this.rendu.render(this.scene, this.camera); return; }
    this.rendu.setRenderTarget(this.contours.cible);
    this.rendu.render(this.scene, this.camera);
    this.rendu.setRenderTarget(null);
    this.rendu.render(this.contours.ecran, this.contours.camera);
  }

  /* Contours : la scène est rendue dans une texture, puis un passage plein écran trace un trait fin, encré bronze, là
     où la profondeur se rompt (silhouettes, crêtes des berges, rochers, arbres), du côté de l'objet le plus proche :
     jamais dans le ciel ni autour de la lune. Le trait s'efface avec la distance. Ni hachures ni aplats. */
  preparerContours() {
    const l = Math.max(1, this.rendu.domElement.width), h = Math.max(1, this.rendu.domElement.height);
    if (this.contours) { this.contours.cible.setSize(l, h); this.contours.cible.depthTexture.image.width = l; this.contours.cible.depthTexture.image.height = h; this.contours.passe.uniforms.texel.value.set(1 / l, 1 / h); return; }
    const cible = new WebGLRenderTarget(l, h, { type: HalfFloatType, samples: this.mobile ? 0 : 4 });
    cible.depthTexture = new DepthTexture(l, h, UnsignedIntType);
    const passe = new ShaderMaterial({
      uniforms: {
        image: { value: cible.texture }, profondeur: { value: cible.depthTexture }, texel: { value: new Vector2(1 / l, 1 / h) },
        proche: { value: this.camera.near }, loin: { value: this.camera.far }, encre: { value: new Color(COULEURS.bronze) }, forceGlobale: { value: 1 }
      },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D image, profondeur; uniform vec2 texel; uniform float proche, loin, forceGlobale; uniform vec3 encre;
        varying vec2 vUv;
        float distance_(vec2 uv) { float z = texture2D(profondeur, uv).x; return proche * loin / (loin - z * (loin - proche)); }
        void main() {
          vec4 c = texture2D(image, vUv);
          float d = distance_(vUv);
          float rupture = 0.0;
          if (d < 120.0) {
            for (int i = 0; i < 4; i++) {
              vec2 o = (i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0)) * texel;
              float v = distance_(vUv + o);
              // Seulement du côté proche d'une rupture nette : le trait est sur l'objet, pas dans ce qui est derrière.
              // L'objet doit avoir au moins trois pixels d'épaisseur : les brins d'herbe et les roseaux ne sont pas encrés.
              float w = distance_(vUv - 2.0 * o);
              rupture = max(rupture, smoothstep(0.1, 0.22, (v - d) / d) * (1.0 - smoothstep(0.03, 0.08, abs(w - d) / d)));
            }
          }
          float force = rupture * 0.65 * forceGlobale * (1.0 - smoothstep(8.0, 32.0, d));
          gl_FragColor = vec4(mix(c.rgb, encre, force), 1.0);
          #include <colorspace_fragment>
        }`
    });
    const ecran = new Scene();
    ecran.add(new Mesh(new PlaneGeometry(2, 2), passe));
    this.contours = { cible, passe, ecran, camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }

  /* Compile les matériaux de la scène avant la première image, sans figer la page quand le navigateur sait compiler
     en parallèle (sinon, la compilation se fait au premier rendu, comme avant). */
  async precompiler() {
    try { await this.rendu.compileAsync(this.scene, this.camera); } catch { /* compilation au premier rendu */ }
  }

  /* Position à l'écran (en pixels de la zone) d'un point 3D. derriere : le point est dans le dos de la caméra. */
  projeter(point) {
    const v = point.clone().applyMatrix4(this.camera.matrixWorldInverse);
    const derriere = v.z > 0;
    const ndc = point.clone().project(this.camera);
    if (derriere) { ndc.x = -ndc.x; ndc.y = -ndc.y; }
    return { x: (ndc.x + 1) / 2 * this.largeur, y: (1 - ndc.y) / 2 * this.hauteur, derriere };
  }

  /* Ce que le visiteur touche dans la scène : une destination, ou rien. */
  toucher(x, y) {
    const ndc = new Vector2(x / this.largeur * 2 - 1, -(y / this.hauteur) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const objets = [...this.monde.cibles, this.pnj];
    const touche = this.raycaster.intersectObjects(objets, true)[0];
    if (!touche) return null;
    let o = touche.object;
    while (o && !o.userData.destination && o !== this.pnj) o = o.parent;
    return o === this.pnj ? 'q' : o?.userData.destination ?? null;
  }

  /* Positions de l'accueil, en pourcentage de l'image, pour les waypoints HTML et l'invitation sur la loutre. */
  positionsAccueil() {
    const pourcent = (p) => {
      const e = this.projeter(p);
      return { x: Math.round(e.x / this.largeur * 1000) / 10, y: Math.round(e.y / this.hauteur * 1000) / 10 };
    };
    // L'invitation : juste sous la loutre en portrait (un point au sol, un peu en deçà d'elle), à sa droite en paysage
    // (à hauteur de son dos).
    const loutre = this.deplacement.position.clone();
    if (formatPour(this.largeur / this.hauteur) === 'portrait') loutre.y -= 0.03; else loutre.y += 0.25;
    return {
      q: pourcent(this.monde.ancres.q),
      site: pourcent(this.monde.ancres.site),
      projets: pourcent(this.monde.ancres.projets),
      loutre: pourcent(loutre)
    };
  }

  detruire() {
    this.rendu.setAnimationLoop(null);
    this.rendu.dispose();
    this.rendu.domElement.remove();
  }
}

export { POINTS };
