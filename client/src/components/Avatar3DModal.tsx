import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  X,
  RotateCw,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Layers,
  Box,
} from 'lucide-react';
import { CATEGORY_LABELS, type ColorSwatch } from '../types';
import { createGarmentMaterial } from '../utils/fabricTextures';

export interface Avatar3DItem {
  slot: string;
  garment: {
    id: string;
    title: string;
    category: string;
    subcategory: string;
    colors: ColorSwatch[];
    pattern: string;
    fabric: string;
    weight?: string;
    thumbUrl: string;
  };
}

interface Avatar3DModalProps {
  title: string;
  subtitle?: string;
  items: Avatar3DItem[];
  onClose: () => void;
}

type BodyShape = 'classic' | 'slim';

function buildMannequinAndOutfit(
  items: Avatar3DItem[],
  hiddenIds: Set<string>,
  bodyShape: BodyShape,
  usePhotoTexture: boolean,
  textureLoader: THREE.TextureLoader
): THREE.Group {
  const root = new THREE.Group();

  const isSlim = bodyShape === 'slim';
  const shoulderW = isSlim ? 0.2 : 0.24;
  const chestRTop = isSlim ? 0.175 : 0.21;
  const waistR = isSlim ? 0.135 : 0.165;
  const hipR = isSlim ? 0.185 : 0.18;

  const skinMat = new THREE.MeshStandardMaterial({
    color: '#e7dfd5',
    roughness: 0.65,
    metalness: 0.04,
  });
  const jointMat = new THREE.MeshStandardMaterial({
    color: '#d6cdc2',
    roughness: 0.55,
    metalness: 0.08,
  });

  const addShadow = (mesh: THREE.Mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // --- MANICHINO BASE (altezza ~1.76 unità, piedi a y=0) ---
  // Testa & Collo
  const head = addShadow(new THREE.Mesh(new THREE.SphereGeometry(0.115, 28, 28), skinMat));
  head.scale.set(0.92, 1.12, 0.96);
  head.position.set(0, 1.63, 0);
  root.add(head);

  const neck = addShadow(new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.058, 0.11, 20), skinMat));
  neck.position.set(0, 1.48, 0);
  root.add(neck);

  // Busto (petto + vita)
  const chest = addShadow(
    new THREE.Mesh(new THREE.CylinderGeometry(chestRTop, waistR, 0.34, 28), skinMat)
  );
  chest.scale.set(1.05, 1, 0.68);
  chest.position.set(0, 1.27, 0);
  root.add(chest);

  const pelvis = addShadow(
    new THREE.Mesh(new THREE.CylinderGeometry(waistR, hipR, 0.22, 28), skinMat)
  );
  pelvis.scale.set(1.02, 1, 0.72);
  pelvis.position.set(0, 0.99, 0);
  root.add(pelvis);

  // Spalle & Braccia
  const armX = shoulderW + 0.03;
  for (const side of [-1, 1]) {
    const shoulder = addShadow(
      new THREE.Mesh(new THREE.SphereGeometry(0.058, 18, 18), jointMat)
    );
    shoulder.position.set(side * (shoulderW + 0.01), 1.4, 0);
    root.add(shoulder);

    const upperArm = addShadow(
      new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.32, 18), skinMat)
    );
    upperArm.position.set(side * (armX + 0.01), 1.23, 0);
    upperArm.rotation.z = side * 0.08;
    root.add(upperArm);

    const forearm = addShadow(
      new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.3, 18), skinMat)
    );
    forearm.position.set(side * (armX + 0.032), 0.93, 0.02);
    forearm.rotation.z = side * 0.05;
    forearm.rotation.x = -0.08;
    root.add(forearm);

    const hand = addShadow(
      new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 14), jointMat)
    );
    hand.scale.set(0.85, 1.25, 0.65);
    hand.position.set(side * (armX + 0.042), 0.76, 0.035);
    root.add(hand);
  }

  // Gambe
  const legX = isSlim ? 0.082 : 0.092;
  for (const side of [-1, 1]) {
    const thigh = addShadow(
      new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.058, 0.44, 22), skinMat)
    );
    thigh.position.set(side * legX, 0.68, 0);
    root.add(thigh);

    const shin = addShadow(
      new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.04, 0.42, 22), skinMat)
    );
    shin.position.set(side * legX, 0.27, 0);
    root.add(shin);
  }

  // --- VESTIZIONE CAPI SUI LAYER 3D ---
  const visibleItems = items.filter((i) => !hiddenIds.has(i.garment.id));

  const makeMat = (item: Avatar3DItem) =>
    createGarmentMaterial(
      {
        primaryHex: item.garment.colors[0]?.hex || '#78716c',
        secondaryHex: item.garment.colors[1]?.hex,
        pattern: item.garment.pattern,
        fabric: item.garment.fabric,
        photoUrl: item.garment.thumbUrl,
        usePhotoTexture,
      },
      textureLoader
    );

  // 1. BOTTOM: Pantaloni (trousers) o Gonna (skirt)
  const bottomItem = visibleItems.find(
    (i) =>
      i.slot === 'trousers' ||
      i.slot === 'skirt' ||
      i.slot === 'bottom' ||
      i.garment.category === 'trousers' ||
      i.garment.category === 'skirt'
  );
  if (bottomItem) {
    const mat = makeMat(bottomItem);
    const label = `${bottomItem.garment.title} ${bottomItem.garment.subcategory}`.toLowerCase();
    const isSkirt =
      bottomItem.garment.category === 'skirt' ||
      bottomItem.slot === 'skirt' ||
      /gonna|skirt/.test(label);
    const isShort = /short|bermuda|pantaloncin/.test(label);

    if (isSkirt) {
      const skirt = addShadow(
        new THREE.Mesh(
          new THREE.CylinderGeometry(waistR + 0.015, hipR + 0.11, 0.54, 32, 1, false),
          mat
        )
      );
      skirt.scale.set(1.04, 1, 0.78);
      skirt.position.set(0, 0.76, 0);
      root.add(skirt);
    } else {
      // Bacino pantaloni
      const waistBand = addShadow(
        new THREE.Mesh(
          new THREE.CylinderGeometry(waistR + 0.014, hipR + 0.016, 0.23, 28),
          mat
        )
      );
      waistBand.scale.set(1.03, 1, 0.74);
      waistBand.position.set(0, 0.96, 0);
      root.add(waistBand);

      const legLen = isShort ? 0.32 : 0.78;
      const legY = isShort ? 0.72 : 0.49;
      for (const side of [-1, 1]) {
        const pantLeg = addShadow(
          new THREE.Mesh(
            new THREE.CylinderGeometry(0.088, isShort ? 0.076 : 0.06, legLen, 24),
            mat
          )
        );
        pantLeg.position.set(side * legX, legY, 0);
        root.add(pantLeg);
      }
    }
  }

  // 2. ABITI (dress) e TUTE (jumpsuit)
  const fullBodyItem = visibleItems.find(
    (i) =>
      i.slot === 'dress' ||
      i.slot === 'jumpsuit' ||
      i.slot === 'one_piece' ||
      i.garment.category === 'dress' ||
      i.garment.category === 'jumpsuit'
  );
  if (fullBodyItem) {
    const mat = makeMat(fullBodyItem);
    const isJumpsuit =
      fullBodyItem.garment.category === 'jumpsuit' ||
      fullBodyItem.slot === 'jumpsuit';

    const bodice = addShadow(
      new THREE.Mesh(
        new THREE.CylinderGeometry(chestRTop + 0.014, waistR + 0.014, 0.38, 28),
        mat
      )
    );
    bodice.scale.set(1.06, 1, 0.71);
    bodice.position.set(0, 1.25, 0);
    root.add(bodice);

    if (isJumpsuit) {
      const waistBand = addShadow(
        new THREE.Mesh(
          new THREE.CylinderGeometry(waistR + 0.015, hipR + 0.016, 0.23, 28),
          mat
        )
      );
      waistBand.scale.set(1.03, 1, 0.74);
      waistBand.position.set(0, 0.96, 0);
      root.add(waistBand);
      for (const side of [-1, 1]) {
        const pantLeg = addShadow(
          new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.06, 0.78, 24), mat)
        );
        pantLeg.position.set(side * legX, 0.49, 0);
        root.add(pantLeg);
      }
    } else {
      const dressSkirt = addShadow(
        new THREE.Mesh(
          new THREE.CylinderGeometry(waistR + 0.016, hipR + 0.14, 0.68, 32),
          mat
        )
      );
      dressSkirt.scale.set(1.05, 1, 0.8);
      dressSkirt.position.set(0, 0.73, 0);
      root.add(dressSkirt);
    }
  }

  // 3. TOP & CAMICIE (shirt prima come base, poi eventuali maglie/maglioni sopra)
  const topItems = visibleItems
    .filter(
      (i) =>
        i.slot === 'shirt' ||
        i.slot === 'top' ||
        i.garment.category === 'shirt' ||
        i.garment.category === 'top'
    )
    .sort((a, b) =>
      a.garment.category === 'shirt' && b.garment.category !== 'shirt' ? -1 : 1
    );
  topItems.forEach((topItem, idx) => {
    const mat = makeMat(topItem);
    const layerPad = 0.015 + idx * 0.012;
    const label = `${topItem.garment.title} ${topItem.garment.subcategory}`.toLowerCase();
    const isShirt =
      topItem.garment.category === 'shirt' ||
      topItem.slot === 'shirt' ||
      /camici|shirt/.test(label);
    const isShortSleeve =
      !isShirt && /t-shirt|tshirt|maglietta|polo|canott/.test(label);

    const torso = addShadow(
      new THREE.Mesh(
        new THREE.CylinderGeometry(
          chestRTop + layerPad,
          waistR + layerPad + 0.008,
          0.42,
          28
        ),
        mat
      )
    );
    torso.scale.set(1.06, 1, 0.71);
    torso.position.set(0, 1.23, 0);
    root.add(torso);

    // Colletto camicia
    if (isShirt) {
      const collar = addShadow(
        new THREE.Mesh(
          new THREE.CylinderGeometry(0.066, 0.072, 0.06, 20),
          mat
        )
      );
      collar.position.set(0, 1.45, 0);
      root.add(collar);
    }

    // Maniche
    const sleeveLen = isShortSleeve ? 0.19 : 0.56;
    const sleeveY = isShortSleeve ? 1.3 : 1.11;
    for (const side of [-1, 1]) {
      const sleeve = addShadow(
        new THREE.Mesh(
          new THREE.CylinderGeometry(
            0.056 + layerPad * 0.6,
            isShortSleeve ? 0.05 : 0.042 + layerPad * 0.5,
            sleeveLen,
            20
          ),
          mat
        )
      );
      sleeve.position.set(
        side * (armX + (isShortSleeve ? 0.005 : 0.02)),
        sleeveY,
        isShortSleeve ? 0 : 0.01
      );
      sleeve.rotation.z = side * 0.07;
      root.add(sleeve);
    }
  });

  // 4. OUTERWEAR (Layer esterno: Blazer, Giacca, Cappotto, Trench)
  const outerItem = visibleItems.find(
    (i) => i.slot === 'outerwear' || i.garment.category === 'outerwear'
  );
  if (outerItem) {
    const mat = makeMat(outerItem);
    const label = `${outerItem.garment.title} ${outerItem.garment.subcategory}`.toLowerCase();
    const isLongCoat = /cappott|coat|trench|parka/.test(label);
    const coatH = isLongCoat ? 0.86 : 0.54;
    const coatY = isLongCoat ? 1.0 : 1.16;

    // Guscio aperto davanti (thetaLength < 2*PI per mostrare il top sotto -> layering reale!)
    const coatBody = addShadow(
      new THREE.Mesh(
        new THREE.CylinderGeometry(
          chestRTop + 0.036,
          (isLongCoat ? hipR + 0.07 : waistR + 0.045),
          coatH,
          32,
          1,
          false,
          0.34,
          Math.PI * 2 - 0.68
        ),
        mat
      )
    );
    coatBody.scale.set(1.08, 1, 0.76);
    coatBody.position.set(0, coatY, 0);
    // Ruota in modo che l'apertura sia sul fronte (+Z)
    coatBody.rotation.y = 0;
    root.add(coatBody);

    // Revers frontali sinistro e destro
    for (const side of [-1, 1]) {
      const lapel = addShadow(
        new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.018), mat)
      );
      lapel.position.set(side * 0.085, 1.32, 0.145);
      lapel.rotation.z = side * -0.22;
      lapel.rotation.y = side * 0.22;
      root.add(lapel);

      // Maniche esterne capospalla
      const outerSleeve = addShadow(
        new THREE.Mesh(
          new THREE.CylinderGeometry(0.068, 0.054, 0.56, 20),
          mat
        )
      );
      outerSleeve.position.set(side * (armX + 0.022), 1.12, 0.01);
      outerSleeve.rotation.z = side * 0.07;
      root.add(outerSleeve);
    }
  }

  // 5. SHOES (Scarpe / Sneakers / Stivaletti)
  const shoesItem = visibleItems.find(
    (i) => i.slot === 'shoes' || i.garment.category === 'shoes'
  );
  if (shoesItem) {
    const mat = makeMat(shoesItem);
    const label = `${shoesItem.garment.title} ${shoesItem.garment.subcategory}`.toLowerCase();
    const isBoot = /stival|boot|anfib/.test(label);
    const isSneaker = /sneaker|ginnastic|running/.test(label);
    const soleMat = new THREE.MeshStandardMaterial({
      color: isSneaker ? '#f5f5f4' : '#292524',
      roughness: 0.7,
    });

    for (const side of [-1, 1]) {
      const upper = addShadow(
        new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.065, 0.21), mat)
      );
      upper.position.set(side * legX, 0.055, 0.045);
      root.add(upper);

      const sole = addShadow(
        new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.026, 0.22), soleMat)
      );
      sole.position.set(side * legX, 0.014, 0.045);
      root.add(sole);

      if (isBoot) {
        const shaft = addShadow(
          new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.17, 18), mat)
        );
        shaft.position.set(side * legX, 0.15, 0);
        root.add(shaft);
      }
    }
  }

  // 6. ACCESSORIES (Cravatta, Cintura, Sciarpa, Borsa, Cappello)
  const accItems = visibleItems.filter(
    (i) => i.slot === 'accessory' || i.garment.category === 'accessory'
  );
  for (const acc of accItems) {
    const mat = makeMat(acc);
    const label = `${acc.garment.title} ${acc.garment.subcategory}`.toLowerCase();

    if (/cravatt|tie/.test(label)) {
      const knot = addShadow(
        new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.04, 4), mat)
      );
      knot.rotation.x = Math.PI;
      knot.position.set(0, 1.41, 0.145);
      root.add(knot);

      const blade = addShadow(
        new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.3, 0.012), mat)
      );
      blade.position.set(0, 1.24, 0.155);
      root.add(blade);
    } else if (/sciarp|scarf|foulard/.test(label)) {
      const wrap = addShadow(
        new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.032, 14, 28), mat)
      );
      wrap.rotation.x = Math.PI / 2;
      wrap.position.set(0, 1.44, 0);
      root.add(wrap);

      const tail = addShadow(
        new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.32, 0.025), mat)
      );
      tail.position.set(0.055, 1.27, 0.145);
      root.add(tail);
    } else if (/cintur|belt/.test(label)) {
      const belt = addShadow(
        new THREE.Mesh(
          new THREE.CylinderGeometry(waistR + 0.024, waistR + 0.024, 0.035, 28),
          mat
        )
      );
      belt.scale.set(1.04, 1, 0.75);
      belt.position.set(0, 1.05, 0);
      root.add(belt);

      const buckle = addShadow(
        new THREE.Mesh(
          new THREE.BoxGeometry(0.048, 0.044, 0.016),
          new THREE.MeshStandardMaterial({
            color: '#d4af37',
            metalness: 0.85,
            roughness: 0.25,
          })
        )
      );
      buckle.position.set(0, 1.05, waistR * 0.75 + 0.025);
      root.add(buckle);
    } else if (/cappell|hat|berrett/.test(label)) {
      const crown = addShadow(
        new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 0.1, 24), mat)
      );
      crown.position.set(0, 1.77, 0);
      root.add(crown);
      const brim = addShadow(
        new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.014, 28), mat)
      );
      brim.position.set(0, 1.72, 0);
      root.add(brim);
    } else {
      // Borsa / tracolla di default sul fianco destro
      const bag = addShadow(
        new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.075), mat)
      );
      bag.position.set(armX + 0.08, 0.72, 0.03);
      root.add(bag);
    }
  }

  return root;
}

export const Avatar3DModal: React.FC<Avatar3DModalProps> = ({
  title,
  subtitle,
  items,
  onClose,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const autoRotateRef = useRef(true);

  const [autoRotate, setAutoRotate] = useState(true);
  const [bodyShape, setBodyShape] = useState<BodyShape>('classic');
  const [usePhotoTexture, setUsePhotoTexture] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 520;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f5f3ef');

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 50);
    camera.position.set(0.35, 1.32, 2.75);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Luci da studio sartoriale
    const hemi = new THREE.HemisphereLight('#fffdf9', '#d6cfc4', 0.95);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#fff7eb', 1.35);
    keyLight.position.set(2.4, 4.2, 2.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#dbeafe', 0.6);
    rimLight.position.set(-2.5, 2.4, -2.2);
    scene.add(rimLight);

    // Pedana circolare showroom
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.68, 0.06, 48),
      new THREE.MeshStandardMaterial({
        color: '#e7e2da',
        roughness: 0.7,
        metalness: 0.05,
      })
    );
    pedestal.position.y = -0.03;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    const textureLoader = new THREE.TextureLoader();
    const avatarGroup = buildMannequinAndOutfit(
      items,
      hiddenIds,
      bodyShape,
      usePhotoTexture,
      textureLoader
    );
    scene.add(avatarGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.95, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.4;
    controls.maxDistance = 4.6;
    controls.maxPolarAngle = Math.PI * 0.54;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 1.6;
    controls.update();
    controlsRef.current = controls;

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      renderer.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material?.dispose();
          }
        }
      });
    };
  }, [items, hiddenIds, bodyShape, usePhotoTexture]);

  const setView = (x: number, y: number, z: number) => {
    setAutoRotate(false);
    if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(x, y, z);
      controlsRef.current.target.set(0, 0.95, 0);
      controlsRef.current.update();
    }
  };

  const toggleLayer = (id: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-[65] bg-stone-950/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-5xl h-[92vh] sm:h-[86vh] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-stone-900 text-amber-300 flex items-center justify-center shrink-0">
              <Box className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-stone-900 truncate">
                Avatar 3D 360° — {title}
              </h2>
              {subtitle && (
                <p className="text-[11px] text-stone-500 truncate">{subtitle}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-stone-100 text-stone-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo: Viewport 3D + Pannello Layering */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* Canvas Three.js (touch-none su mobile per rotazione 360° fluida senza scroll pagina) */}
          <div className="lg:col-span-8 relative bg-[#f5f3ef] h-[46vh] sm:h-[52vh] lg:h-full">
            <div ref={mountRef} className="w-full h-full touch-none cursor-grab active:cursor-grabbing" />

            {/* Barra viste rapide in sovraimpressione */}
            <div className="absolute bottom-3 inset-x-3 flex flex-wrap items-center justify-center gap-1.5 pointer-events-none">
              <div className="pointer-events-auto inline-flex flex-wrap items-center gap-1 bg-white/90 backdrop-blur-md border border-stone-200 rounded-2xl p-1 shadow-md">
                <button
                  type="button"
                  onClick={() => setView(0, 1.25, 2.7)}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  Fronte
                </button>
                <button
                  type="button"
                  onClick={() => setView(2.6, 1.25, 0)}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  Lato
                </button>
                <button
                  type="button"
                  onClick={() => setView(0, 1.25, -2.7)}
                  className="px-2.5 py-1 rounded-xl text-[11px] font-medium text-stone-700 hover:bg-stone-100 cursor-pointer"
                >
                  Retro
                </button>
                <span className="w-px h-4 bg-stone-200 mx-0.5" />
                <button
                  type="button"
                  onClick={() => setAutoRotate((v) => !v)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                    autoRotate
                      ? 'bg-stone-900 text-white'
                      : 'text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  <RotateCw className="w-3 h-3" />
                  360°
                </button>
              </div>
            </div>

            <div className="absolute top-3 left-3 text-[11px] bg-white/85 backdrop-blur-xs border border-stone-200 text-stone-600 px-2.5 py-1 rounded-full">
              Trascina per ruotare • Pizzica/rotella per zoom
            </div>
          </div>

          {/* Pannello Controlli Proporzioni, Texture e Layer */}
          <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-stone-200 p-4 overflow-y-auto space-y-4 bg-white">
            {/* Silhouette */}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
                Proporzioni Manichino
              </p>
              <div className="grid grid-cols-2 gap-1.5 bg-stone-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setBodyShape('classic')}
                  className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    bodyShape === 'classic'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-500'
                  }`}
                >
                  Classica
                </button>
                <button
                  type="button"
                  onClick={() => setBodyShape('slim')}
                  className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                    bodyShape === 'slim'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-500'
                  }`}
                >
                  Slim
                </button>
              </div>
            </div>

            {/* Modalità Texture */}
            <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={usePhotoTexture}
                onChange={(e) => setUsePhotoTexture(e.target.checked)}
                className="accent-stone-900"
              />
              <ImageIcon className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="text-stone-700">
                Proietta foto reale sui tessuti
              </span>
            </label>

            {/* Layer capi attivabili/disattivabili */}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 mb-2 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-amber-600" />
                Layer dell&apos;Outfit ({items.length})
              </p>
              <div className="space-y-2">
                {items.map(({ slot, garment }) => {
                  const hidden = hiddenIds.has(garment.id);
                  return (
                    <div
                      key={garment.id}
                      className={`flex items-center gap-2.5 p-2 rounded-xl border transition ${
                        hidden
                          ? 'bg-stone-50 border-stone-200 opacity-55'
                          : 'bg-white border-stone-200'
                      }`}
                    >
                      <img
                        src={garment.thumbUrl}
                        alt={garment.title}
                        className="w-10 h-12 rounded-lg object-cover bg-stone-100 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-stone-900 truncate">
                          {garment.title}
                        </p>
                        <p className="text-[10px] text-stone-500 truncate">
                          {CATEGORY_LABELS[slot as keyof typeof CATEGORY_LABELS] || slot}
                          {garment.fabric ? ` • ${garment.fabric}` : ''}
                          {garment.pattern && garment.pattern !== 'solido'
                            ? ` • ${garment.pattern}`
                            : ''}
                        </p>
                        <div className="flex items-center gap-1 mt-1">
                          {garment.colors.slice(0, 3).map((c, idx) => (
                            <span
                              key={`${c.hex}-${idx}`}
                              title={c.name}
                              style={{ backgroundColor: c.hex }}
                              className="w-3 h-3 rounded-full border border-stone-300"
                            />
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleLayer(garment.id)}
                        title={hidden ? 'Mostra layer' : 'Nascondi layer'}
                        className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-600 cursor-pointer"
                      >
                        {hidden ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
