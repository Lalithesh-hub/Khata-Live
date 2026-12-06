import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { ItemDTO } from '../../shared/types.ts';
import { detectWebGLCapability } from '../../lib/webglGuard.ts';

interface StockShelf3DProps {
  items: ItemDTO[];
  mode: 'stock' | 'restock';
  orderQtyMap?: Record<string, number>;
  locale: 'en' | 'ta';
  altText: string;
  onSelectItem?: (itemId: string) => void;
}

const STATUS_HEX = {
  ok: 0x16a34a,
  low: 0xd97706,
  out: 0xdc2626,
};

export default function StockShelf3D({
  items,
  mode,
  orderQtyMap = {},
  locale,
  altText,
  onSelectItem,
}: StockShelf3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallback2D, setFallback2D] = useState(false);
  const [hoveredName, setHoveredName] = useState<string | null>(null);
  const onSelectRef = useRef(onSelectItem);
  onSelectRef.current = onSelectItem;

  const visibleItems = items.slice(0, 12);

  useEffect(() => {
    const cap = detectWebGLCapability();
    if (cap.shouldFallbackTo2D || !mountRef.current || visibleItems.length === 0) {
      if (cap.shouldFallbackTo2D) setFallback2D(true);
      return;
    }

    const container = mountRef.current;
    let frameId = 0;
    let disposed = false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      40,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      60,
    );
    camera.position.set(0, 3.2, 6.4);

    const renderer = new THREE.WebGLRenderer({
      antialias: !cap.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setPixelRatio(cap.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(0xf1f5f9, 0x1e293b, 0.75));
    const key = new THREE.DirectionalLight(0xfff7ed, 1.4);
    key.position.set(4, 6, 5);
    scene.add(key);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !cap.isSoftwareGl;
    controls.enablePan = false;
    controls.minDistance = 4;
    controls.maxDistance = 10;
    controls.maxPolarAngle = Math.PI / 2.1;
    controls.target.set(0, 0.8, 0);
    controls.update();

    // Shelf structure (2 tiers, up to 6 columns per tier)
    const shelfGroup = new THREE.Group();
    const plankMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.65,
      metalness: 0.25,
    });
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.5,
      metalness: 0.5,
    });

    const cols = Math.min(6, Math.max(3, visibleItems.length));
    const shelfWidth = cols * 0.92 + 0.5;
    const rows = visibleItems.length > 6 ? 2 : 1;

    for (let r = 0; r < rows; r++) {
      const y = r * 1.55;
      const plank = new THREE.Mesh(
        new THREE.BoxGeometry(shelfWidth, 0.08, 1.2),
        plankMat,
      );
      plank.position.set(0, y, 0);
      shelfGroup.add(plank);
    }

    const postHeight = rows * 1.55 + 0.2;
    for (const px of [-shelfWidth / 2 + 0.08, shelfWidth / 2 - 0.08]) {
      for (const pz of [-0.52, 0.52]) {
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, postHeight, 0.08),
          postMat,
        );
        post.position.set(px, postHeight / 2 - 0.04, pz);
        shelfGroup.add(post);
      }
    }

    const clickables: THREE.Mesh[] = [];
    const lowGlowMeshes: THREE.Mesh[] = [];
    const incomingBoxes: { mesh: THREE.Mesh; targetY: number }[] = [];

    visibleItems.forEach((item, index) => {
      const row = Math.floor(index / 6);
      const col = index % 6;
      const rowCount = row === 0 ? Math.min(6, visibleItems.length) : visibleItems.length - 6;
      const x = (col - (rowCount - 1) / 2) * 0.9;
      const shelfTopY = row * 1.55 + 0.04;

      const boxHeight = Math.max(0.18, Math.min(1.15, 0.18 + item.stock * 0.045));
      const boxGeo = new THREE.BoxGeometry(0.64, boxHeight, 0.64);
      const boxMat = new THREE.MeshStandardMaterial({
        color: STATUS_HEX[item.status],
        roughness: 0.45,
        metalness: 0.12,
        emissive: mode === 'restock' && item.status !== 'ok' ? STATUS_HEX[item.status] : 0x000000,
        emissiveIntensity: mode === 'restock' && item.status !== 'ok' ? 0.35 : 0,
      });

      const boxMesh = new THREE.Mesh(boxGeo, boxMat);
      boxMesh.position.set(x, shelfTopY + boxHeight / 2, 0);
      const expirySuffix =
        item.expiryStatus === 'expired'
          ? locale === 'ta'
            ? ' · காலாவதியானது'
            : ' · Expired'
          : item.expiryStatus === 'expiring_soon'
            ? locale === 'ta'
              ? ' · விரைவில் காலாவதியாகும்'
              : ' · Expiring Soon'
            : '';
      boxMesh.userData = {
        itemId: item.id,
        label: `${locale === 'ta' ? item.nameTa : item.nameEn} (${item.stock} ${item.unit})${expirySuffix}`,
      };
      shelfGroup.add(boxMesh);
      clickables.push(boxMesh);

      if (mode === 'restock' && item.status !== 'ok') {
        lowGlowMeshes.push(boxMesh);
      }

      if (item.expiryStatus === 'expiring_soon' || item.expiryStatus === 'expired') {
        const capColor = item.expiryStatus === 'expired' ? 0xdc2626 : 0xd97706;
        const capGeo = new THREE.BoxGeometry(0.68, 0.08, 0.68);
        const capMat = new THREE.MeshStandardMaterial({
          color: capColor,
          emissive: capColor,
          emissiveIntensity: 0.45,
          roughness: 0.35,
          metalness: 0.15,
        });
        const capMesh = new THREE.Mesh(capGeo, capMat);
        capMesh.position.set(x, shelfTopY + boxHeight + 0.045, 0);
        capMesh.userData = boxMesh.userData;
        shelfGroup.add(capMesh);
        clickables.push(capMesh);
        lowGlowMeshes.push(capMesh);
      }

      const orderQty = orderQtyMap[item.id] || 0;
      if (mode === 'restock' && orderQty > 0) {
        const incHeight = Math.max(0.16, Math.min(0.6, orderQty * 0.04));
        const incGeo = new THREE.BoxGeometry(0.54, incHeight, 0.54);
        const incMat = new THREE.MeshStandardMaterial({
          color: 0x10b981,
          transparent: true,
          opacity: 0.78,
          roughness: 0.3,
          metalness: 0.1,
        });
        const incMesh = new THREE.Mesh(incGeo, incMat);
        const targetY = shelfTopY + boxHeight + incHeight / 2 + 0.03;
        incMesh.position.set(x, targetY + 0.9, 0);
        shelfGroup.add(incMesh);
        incomingBoxes.push({ mesh: incMesh, targetY });
      }
    });

    scene.add(shelfGroup);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let lastMove = 0;

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = Date.now();
      if (now - lastMove < 60) return;
      lastMove = now;
      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      if (hits.length > 0) {
        renderer.domElement.style.cursor = 'pointer';
        setHoveredName(String(hits[0].object.userData.label || ''));
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredName(null);
      }
    };

    const onClick = (e: MouseEvent) => {
      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickables, false);
      if (hits.length > 0 && onSelectRef.current) {
        onSelectRef.current(String(hits[0].object.userData.itemId));
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('click', onClick);

    const clock = new THREE.Clock();
    let lastMs = 0;
    const minInterval = cap.isPhone ? 1000 / 30 : 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      if (document.hidden) {
        frameId = requestAnimationFrame(tick);
        return;
      }
      const now = performance.now();
      if (minInterval > 0 && now - lastMs < minInterval) {
        frameId = requestAnimationFrame(tick);
        return;
      }
      lastMs = now;
      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      for (const m of lowGlowMeshes) {
        const mat = m.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 0.25 + (Math.sin(elapsed * 3) + 1) * 0.28;
      }
      for (const inc of incomingBoxes) {
        inc.mesh.position.y = THREE.MathUtils.damp(inc.mesh.position.y, inc.targetY, 7, dt);
      }

      controls.update();
      renderer.render(scene, camera);
      if (cap.isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    const onResize = () => {
      if (!mountRef.current) return;
      const w = mountRef.current.clientWidth;
      const h = Math.max(1, mountRef.current.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallback2D(true);
    };

    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    window.addEventListener('resize', onResize);
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('click', onClick);
      controls.dispose();
      envTex.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material.dispose();
          }
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [items, mode, orderQtyMap, locale]);

  if (fallback2D) {
    return (
      <div
        data-testid="shelf-2d-fallback"
        role="region"
        aria-label={altText}
        className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60"
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-6">
          {visibleItems.map((item) => {
            const label = locale === 'ta' ? item.nameTa : item.nameEn;
            const orderQty = orderQtyMap[item.id] || 0;
            const barClass =
              item.status === 'ok'
                ? 'bg-emerald-600'
                : item.status === 'low'
                  ? 'bg-amber-600'
                  : 'bg-red-600';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectItem?.(item.id)}
                className="flex min-h-[44px] flex-col justify-between rounded-lg border border-slate-200 bg-white p-2.5 text-left transition-colors hover:border-teal-600 dark:border-slate-700 dark:bg-slate-950"
              >
                <div className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                  {label}
                </div>
                {(item.expiryStatus === 'expiring_soon' || item.expiryStatus === 'expired') && (
                  <div
                    className={`mt-1 text-[10px] font-semibold ${
                      item.expiryStatus === 'expired'
                        ? 'text-red-700 dark:text-red-400'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {item.expiryStatus === 'expired'
                      ? locale === 'ta'
                        ? 'காலாவதியானது'
                        : 'Expired'
                      : locale === 'ta'
                        ? 'விரைவில் காலாவதியாகும்'
                        : 'Expiring Soon'}
                  </div>
                )}
                <div className="mt-2 flex items-end gap-1.5">
                  <div
                    className={`w-4 rounded-sm ${barClass}`}
                    style={{ height: `${Math.max(10, Math.min(44, 10 + item.stock * 2))}px` }}
                  />
                  {mode === 'restock' && orderQty > 0 && (
                    <div
                      className="w-4 rounded-sm bg-emerald-400/80"
                      style={{ height: `${Math.max(8, Math.min(28, 8 + orderQty * 2))}px` }}
                    />
                  )}
                  <span className="font-mono-num text-xs text-slate-600 dark:text-slate-300">
                    {item.stock} {item.unit}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      <div
        ref={mountRef}
        data-testid="shelf-3d"
        role="img"
        aria-label={altText}
        className="h-64 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100/60 dark:border-slate-800 dark:bg-slate-900/50"
      />
      {hoveredName && (
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-md bg-slate-900/90 px-2.5 py-1 text-xs font-medium text-white">
          {hoveredName}
        </div>
      )}
    </div>
  );
}
