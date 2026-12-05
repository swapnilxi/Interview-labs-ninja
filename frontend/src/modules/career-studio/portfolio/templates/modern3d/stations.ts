import * as THREE from 'three';
import { createProjectSlabTexture, createSkillSpriteTexture } from './textures';

export interface ThreeDProjectItem {
  title: string;
  subtitle?: string;
  bullets?: string[];
  image_url?: string;
  live_url?: string;
  repo_url?: string;
  gradient: [string, string];
}

export const STATION_Z = {
  hero: 0,
  about: -18,
  skills: -36,
  projects: -56,
  experience: -76,
  contact: -96,
} as const;

export type Disposable = { dispose: () => void };

export interface StationBundle {
  group: THREE.Group;
  update: (speed: number) => void;
  interactiveMeshes?: THREE.Mesh[];
}

export function buildHeroStation(
  accentHex: string,
  track: <T extends Disposable>(d: T) => T
): StationBundle {
  const group = new THREE.Group();
  group.position.set(2.2, 0.1, STATION_Z.hero);

  const heroGeo = track(new THREE.IcosahedronGeometry(1.55, 1));
  const heroMat = track(
    new THREE.MeshStandardMaterial({
      color: accentHex,
      metalness: 0.85,
      roughness: 0.2,
      flatShading: true,
    })
  );
  const heroMesh = new THREE.Mesh(heroGeo, heroMat);

  const wireGeo = track(new THREE.IcosahedronGeometry(1.66, 1));
  const wireMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      wireframe: true,
      transparent: true,
      opacity: 0.25,
    })
  );
  heroMesh.add(new THREE.Mesh(wireGeo, wireMat));

  const ringGeo = track(new THREE.TorusGeometry(2.3, 0.025, 16, 80));
  const ringMat = track(
    new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.45 })
  );
  const heroRing = new THREE.Mesh(ringGeo, ringMat);
  heroRing.rotation.x = Math.PI * 0.35;

  group.add(heroMesh, heroRing);
  return {
    group,
    update: (speed) => {
      heroMesh.rotation.y += 0.004 * speed;
      heroMesh.rotation.x += 0.0015 * speed;
      heroRing.rotation.z -= 0.003 * speed;
    },
  };
}

export function buildAboutStation(
  accentHex: string,
  track: <T extends Disposable>(d: T) => T
): StationBundle {
  const group = new THREE.Group();
  group.position.set(-2.3, 0.2, STATION_Z.about);

  const geo = track(new THREE.OctahedronGeometry(1.4, 0));
  const mat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      metalness: 0.2,
      roughness: 0.12,
      transmission: 0.65,
      transparent: true,
      opacity: 0.85,
    })
  );
  const mesh = new THREE.Mesh(geo, mat);

  const wireGeo = track(new THREE.OctahedronGeometry(1.65, 1));
  const wireMat = track(
    new THREE.MeshBasicMaterial({
      color: accentHex,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
    })
  );
  group.add(mesh, new THREE.Mesh(wireGeo, wireMat));

  return {
    group,
    update: (speed) => {
      mesh.rotation.y -= 0.004 * speed;
    },
  };
}

export function buildSkillsConstellation(
  skills: readonly string[],
  accentHex: string,
  track: <T extends Disposable>(d: T) => T
): StationBundle {
  const group = new THREE.Group();
  group.position.set(1.8, 0, STATION_Z.skills);

  const nodes: THREE.Mesh[] = [];
  const shown = skills.slice(0, 18);
  const nodeGeo = track(new THREE.SphereGeometry(0.14, 16, 16));
  const nodeMat = track(
    new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.55,
    })
  );

  const linePositions: number[] = [];
  const phi = Math.PI * (3 - Math.sqrt(5));
  const radius = 2.6;
  const pts: THREE.Vector3[] = [];

  shown.forEach((label, i) => {
    const y = shown.length > 1 ? 1 - (i / (shown.length - 1)) * 2 : 0;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = phi * i;
    const p = new THREE.Vector3(Math.cos(theta) * r * radius, y * radius * 0.85, Math.sin(theta) * r * radius);
    pts.push(p);

    const node = new THREE.Mesh(nodeGeo, nodeMat);
    node.position.copy(p);
    node.userData = { skill: label };
    group.add(node);
    nodes.push(node);

    const tex = track(createSkillSpriteTexture(label, accentHex));
    const spMat = track(new THREE.SpriteMaterial({ map: tex, transparent: true }));
    const sprite = new THREE.Sprite(spMat);
    sprite.position.copy(p).add(new THREE.Vector3(0, 0.34, 0));
    sprite.scale.set(1.55, 0.39, 1);
    group.add(sprite);

    if (i > 0) {
      linePositions.push(pts[i - 1].x, pts[i - 1].y, pts[i - 1].z, p.x, p.y, p.z);
    }
  });

  if (linePositions.length > 0) {
    const lineGeo = track(new THREE.BufferGeometry());
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
    const lineMat = track(
      new THREE.LineBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.28 })
    );
    group.add(new THREE.LineSegments(lineGeo, lineMat));
  }

  return {
    group,
    interactiveMeshes: nodes,
    update: (speed) => {
      group.rotation.y += 0.0025 * speed;
    },
  };
}

export function buildProjectsGallery(
  projects: readonly ThreeDProjectItem[],
  track: <T extends Disposable>(d: T) => T
): StationBundle {
  const group = new THREE.Group();
  group.position.set(0, -0.1, STATION_Z.projects);

  const slabs: THREE.Mesh[] = [];
  const shown = projects.slice(0, 6);
  const slabGeo = track(new THREE.BoxGeometry(2.15, 2.65, 0.14));
  const sideMat = track(
    new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.3 })
  );

  shown.forEach((p, i) => {
    const spread = shown.length - 1;
    const t = spread > 0 ? i / spread - 0.5 : 0;
    const angle = t * Math.PI * 0.58;
    const arcR = 4.6;
    const tex = track(createProjectSlabTexture(p.title, p.subtitle || '', p.gradient, i, p.image_url));
    const frontMat = track(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, metalness: 0.1 }));
    const slab = new THREE.Mesh(slabGeo, [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat]);
    slab.position.set(
      Math.sin(angle) * arcR,
      i % 2 === 0 ? 0.25 : -0.2,
      -Math.cos(angle) * arcR + arcR - 1.2
    );
    slab.rotation.y = -angle * 0.85;
    slab.userData = { projectIndex: i, baseY: slab.position.y };
    group.add(slab);
    slabs.push(slab);
  });

  return {
    group,
    interactiveMeshes: slabs,
    update: () => {},
  };
}

export function buildExperienceSpline(
  experienceCount: number,
  accentHex: string,
  track: <T extends Disposable>(d: T) => T
): StationBundle {
  const group = new THREE.Group();
  group.position.set(-1.6, 0, STATION_Z.experience);

  const count = Math.max(2, Math.min(experienceCount, 8));
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    pts.push(new THREE.Vector3(Math.sin(i * 1.1) * 1.1, (i - (count - 1) / 2) * 0.85, -i * 1.4));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const tubeGeo = track(new THREE.TubeGeometry(curve, 48, 0.045, 12, false));
  const tubeMat = track(
    new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.45 })
  );
  group.add(new THREE.Mesh(tubeGeo, tubeMat));

  const mGeo = track(new THREE.SphereGeometry(0.18, 20, 20));
  const mMat = track(
    new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x06b6d4, emissiveIntensity: 0.6 })
  );
  pts.forEach((pt) => {
    const m = new THREE.Mesh(mGeo, mMat);
    m.position.copy(pt);
    group.add(m);
  });

  return { group, update: () => {} };
}

export function buildContactPortal(
  accentHex: string,
  track: <T extends Disposable>(d: T) => T
): StationBundle {
  const group = new THREE.Group();
  group.position.set(0, 0, STATION_Z.contact);

  const g1 = track(new THREE.TorusGeometry(2.2, 0.06, 20, 100));
  const m1 = track(
    new THREE.MeshStandardMaterial({ color: accentHex, emissive: accentHex, emissiveIntensity: 0.6 })
  );
  const portal1 = new THREE.Mesh(g1, m1);

  const g2 = track(new THREE.TorusGeometry(1.65, 0.04, 16, 80));
  const m2 = track(
    new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x06b6d4, emissiveIntensity: 0.5 })
  );
  const portal2 = new THREE.Mesh(g2, m2);
  group.add(portal1, portal2);

  return {
    group,
    update: (speed) => {
      portal1.rotation.z += 0.004 * speed;
      portal2.rotation.x += 0.003 * speed;
      portal2.rotation.z -= 0.003 * speed;
    },
  };
}
