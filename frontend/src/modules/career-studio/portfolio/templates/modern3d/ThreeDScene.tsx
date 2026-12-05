'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ThreeDSceneStyle } from '../../../shared/types';
import {
  buildAboutStation,
  buildContactPortal,
  buildExperienceSpline,
  buildHeroStation,
  buildProjectsGallery,
  buildSkillsConstellation,
  STATION_Z,
  type Disposable,
  type ThreeDProjectItem,
} from './stations';

export type { ThreeDProjectItem };
export type StationId = keyof typeof STATION_Z;

export interface ThreeDSceneProps {
  accentHex: string;
  sceneStyle?: ThreeDSceneStyle;
  stationIds: readonly StationId[];
  skills: string[];
  projects: ThreeDProjectItem[];
  experienceCount: number;
  scrollProgress: number;
  orbitMode: boolean;
  onSelectProject?: (index: number) => void;
  onSelectSkill?: (skill: string | null) => void;
  onWebGLUnavailable?: () => void;
}

export default function ThreeDScene({
  accentHex,
  sceneStyle = 'nebula',
  stationIds,
  skills,
  projects,
  experienceCount,
  scrollProgress,
  orbitMode,
  onSelectProject,
  onSelectSkill,
  onWebGLUnavailable,
}: ThreeDSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef(scrollProgress);
  const orbitRef = useRef(orbitMode);
  const selectProjectRef = useRef(onSelectProject);
  const selectSkillRef = useRef(onSelectSkill);

  scrollRef.current = scrollProgress;
  orbitRef.current = orbitMode;
  selectProjectRef.current = onSelectProject;
  selectSkillRef.current = onSelectSkill;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      onWebGLUnavailable?.();
      return;
    }

    const width = Math.max(host.clientWidth, 300);
    const height = Math.max(host.clientHeight, 300);
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const fogColor = sceneStyle === 'studio' ? 0x0b0f19 : sceneStyle === 'cybergrid' ? 0x030712 : 0x050816;
    scene.fog = new THREE.FogExp2(fogColor, sceneStyle === 'studio' ? 0.015 : 0.022);

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 220);
    camera.position.set(0, 0.4, 7.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 3;
    controls.maxDistance = 18;
    controls.enabled = orbitRef.current;

    const disposables: Disposable[] = [];
    const track = <T extends Disposable>(item: T): T => {
      disposables.push(item);
      return item;
    };

    scene.add(new THREE.AmbientLight(0xffffff, 0.65));
    const keyLight = new THREE.PointLight(accentHex, 3.2, 45);
    keyLight.position.set(5, 4, 6);
    scene.add(keyLight);
    const rimLight = new THREE.PointLight(0x06b6d4, 2.4, 45);
    rimLight.position.set(-5, -3, 2);
    scene.add(rimLight);

    // Environment backdrop
    const starCount = 1200;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (Math.random() - 0.5) * 44;
      starPos[i * 3 + 1] = (Math.random() - 0.5) * 28;
      starPos[i * 3 + 2] = 12 - Math.random() * 130;
    }
    const starGeo = track(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = track(
      new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.075, transparent: true, opacity: 0.65 })
    );
    const stars = new THREE.Points(starGeo, starMat);
    if (sceneStyle !== 'studio') scene.add(stars);

    if (sceneStyle === 'cybergrid') {
      const grid = track(new THREE.GridHelper(160, 80, new THREE.Color(accentHex), 0x1e293b));
      grid.position.set(0, -3.2, -45);
      const gridMat = grid.material as THREE.Material;
      gridMat.transparent = true;
      gridMat.opacity = 0.4;
      scene.add(grid);
    } else if (sceneStyle === 'studio') {
      const floorGeo = track(new THREE.PlaneGeometry(140, 160));
      const floorMat = track(
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85, metalness: 0.15 })
      );
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(0, -3.4, -45);
      scene.add(floor);
    }

    // Modular 3D stations
    const heroStation = buildHeroStation(accentHex, track);
    const aboutStation = buildAboutStation(accentHex, track);
    const skillsStation = buildSkillsConstellation(skills, accentHex, track);
    const projectsStation = buildProjectsGallery(projects, track);
    const expStation = buildExperienceSpline(experienceCount, accentHex, track);
    const contactStation = buildContactPortal(accentHex, track);
    const stationById = {
      hero: heroStation,
      about: aboutStation,
      skills: skillsStation,
      projects: projectsStation,
      experience: expStation,
      contact: contactStation,
    };
    const stations = stationIds.map((id) => stationById[id]);
    stations.forEach((s) => scene.add(s.group));

    const projectSlabs = projectsStation.interactiveMeshes ?? [];
    const skillNodes = skillsStation.interactiveMeshes ?? [];

    const cameraStops: Record<StationId, THREE.Vector3> = {
      hero: new THREE.Vector3(0, 0.3, STATION_Z.hero + 7.2),
      about: new THREE.Vector3(-0.4, 0.2, STATION_Z.about + 6.5),
      skills: new THREE.Vector3(0.4, 0.1, STATION_Z.skills + 7.0),
      projects: new THREE.Vector3(0, 0.1, STATION_Z.projects + 7.2),
      experience: new THREE.Vector3(-0.3, 0.2, STATION_Z.experience + 6.2),
      contact: new THREE.Vector3(0, 0, STATION_Z.contact + 7.0),
    };
    const lookStops: Record<StationId, THREE.Vector3> = {
      hero: new THREE.Vector3(0.6, 0, STATION_Z.hero),
      about: new THREE.Vector3(-0.8, 0, STATION_Z.about),
      skills: new THREE.Vector3(0.7, 0, STATION_Z.skills),
      projects: new THREE.Vector3(0, -0.1, STATION_Z.projects - 1.0),
      experience: new THREE.Vector3(-0.6, 0, STATION_Z.experience - 1.5),
      contact: new THREE.Vector3(0, 0, STATION_Z.contact),
    };
    const camPath = new THREE.CatmullRomCurve3(stationIds.map((id) => cameraStops[id]));
    const lookPath = new THREE.CatmullRomCurve3(stationIds.map((id) => lookStops[id]));

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(99, 99);
    let pointerNormX = 0;
    let pointerNormY = 0;
    let hoveredSlab: THREE.Mesh | null = null;

    const onPointerMove = (e: PointerEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
      pointerNormX = pointer.x;
      pointerNormY = pointer.y;
    };

    const onClick = (e: MouseEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const ndc = new THREE.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -((e.clientY - r.top) / r.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(projectSlabs, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData?.projectIndex;
        if (typeof idx === 'number') selectProjectRef.current?.(idx);
        return;
      }
      const skillHits = raycaster.intersectObjects(skillNodes, false);
      if (skillHits.length > 0) {
        const sk = skillHits[0].object.userData?.skill;
        if (typeof sk === 'string') selectSkillRef.current?.(sk);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('click', onClick);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      onWebGLUnavailable?.();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const ro = new ResizeObserver(() => {
      const w = Math.max(host.clientWidth, 1);
      const h = Math.max(host.clientHeight, 1);
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    });
    ro.observe(host);

    let smoothT = scrollRef.current;
    const targetCamPos = new THREE.Vector3();
    const targetLookPos = new THREE.Vector3();
    let wasOrbit = orbitRef.current;
    let raf = 0;

    const animate = () => {
      if (document.hidden) {
        raf = requestAnimationFrame(animate);
        return;
      }

      const speed = reduceMotion ? 0 : 1;
      stations.forEach((s) => s.update(speed));
      stars.rotation.z += 0.0003 * speed;

      if (orbitRef.current !== wasOrbit) {
        wasOrbit = orbitRef.current;
        controls.enabled = orbitRef.current;
        if (orbitRef.current) {
          lookPath.getPointAt(Math.min(1, Math.max(0, smoothT)), targetLookPos);
          controls.target.copy(targetLookPos);
          controls.update();
        }
      }

      if (orbitRef.current) {
        controls.update();
      } else {
        const clamped = Math.min(1, Math.max(0, scrollRef.current));
        smoothT += (clamped - smoothT) * (reduceMotion ? 1 : 0.08);
        camPath.getPointAt(smoothT, targetCamPos);
        lookPath.getPointAt(smoothT, targetLookPos);
        targetCamPos.x += pointerNormX * 0.55;
        targetCamPos.y += pointerNormY * 0.35;
        camera.position.copy(targetCamPos);
        camera.lookAt(targetLookPos);
      }

      keyLight.position.set(camera.position.x + 5, camera.position.y + 4, camera.position.z - 2);
      rimLight.position.set(camera.position.x - 5, camera.position.y - 3, camera.position.z - 5);

      raycaster.setFromCamera(pointer, camera);
      const slabHits = raycaster.intersectObjects(projectSlabs, false);
      const hitSlab = slabHits.length > 0 ? (slabHits[0].object as THREE.Mesh) : null;
      if (hitSlab !== hoveredSlab) {
        hoveredSlab = hitSlab;
        renderer.domElement.style.cursor = hoveredSlab ? 'pointer' : orbitRef.current ? 'grab' : 'default';
      }
      for (const slab of projectSlabs) {
        const baseY = (slab.userData.baseY as number) || 0;
        const targetY = slab === hoveredSlab ? baseY + 0.28 : baseY;
        slab.position.y += (targetY - slab.position.y) * 0.12;
      }

      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('click', onClick);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    };
  }, [accentHex, sceneStyle, stationIds, skills, projects, experienceCount, onWebGLUnavailable]);

  return <div ref={hostRef} className="w-full h-full" />;
}
