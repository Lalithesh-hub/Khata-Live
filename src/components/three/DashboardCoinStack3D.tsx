import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { detectWebGLCapability } from '../../lib/webglGuard.ts';

interface DashboardCoinStack3DProps {
  totalSalesPaise: number;
  altText: string;
}

export default function DashboardCoinStack3D({
  totalSalesPaise,
  altText,
}: DashboardCoinStack3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const targetCoinsRef = useRef(1);
  const [fallback2D, setFallback2D] = useState(false);

  // Map ₹0 -> 1 base coin, up to 14 coins smoothly
  const salesRupees = Math.max(0, totalSalesPaise / 100);
  const targetCount = Math.min(14, Math.max(1, Math.round(1 + Math.log10(salesRupees + 1) * 3)));
  targetCoinsRef.current = targetCount;

  useEffect(() => {
    const cap = detectWebGLCapability();
    if (cap.shouldFallbackTo2D || !mountRef.current) {
      setFallback2D(true);
      return;
    }

    const container = mountRef.current;
    let frameId = 0;
    let disposed = false;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      34,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      30,
    );
    camera.position.set(1.9, 1.75, 2.5);
    camera.lookAt(0, 0.35, 0);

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

    scene.add(new THREE.HemisphereLight(0xfef3c7, 0x1e293b, 0.8));
    const key = new THREE.DirectionalLight(0xfffbeb, 1.5);
    key.position.set(2, 4, 3);
    scene.add(key);

    const group = new THREE.Group();
    const trayMat = new THREE.MeshStandardMaterial({
      color: 0x0f766e,
      roughness: 0.4,
      metalness: 0.35,
    });
    const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.82, 0.08, 32), trayMat);
    tray.position.y = -0.04;
    group.add(tray);

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.24,
      metalness: 0.9,
    });
    const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.06, 28);
    const coins: THREE.Mesh[] = [];
    for (let i = 0; i < 14; i++) {
      const coin = new THREE.Mesh(coinGeo, goldMat);
      coin.position.set(
        ((i % 3) - 1) * 0.015,
        0.04 + i * 0.072,
        (((i + 1) % 3) - 1) * 0.015,
      );
      coin.scale.setScalar(i === 0 ? 1 : 0);
      group.add(coin);
      coins.push(coin);
    }

    scene.add(group);
    const clock = new THREE.Clock();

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

    let lastMs = 0;
    const minInterval = cap.isPhone ? 1000 / 30 : 0;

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
      const activeCount = targetCoinsRef.current;

      group.rotation.y += dt * 0.35;
      coins.forEach((coin, idx) => {
        const targetScale = idx < activeCount ? 1 : 0;
        const next = THREE.MathUtils.damp(coin.scale.x, targetScale, 8, dt);
        coin.scale.setScalar(next);
        coin.visible = next > 0.02;
      });

      renderer.render(scene, camera);
      if (cap.isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setFallback2D(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      envTex.dispose();
      coinGeo.dispose();
      goldMat.dispose();
      tray.geometry.dispose();
      trayMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallback2D) {
    return (
      <div
        data-testid="coinstack-2d-fallback"
        role="img"
        aria-label={altText}
        className="flex h-28 w-28 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
      >
        <svg viewBox="0 0 80 80" className="h-20 w-20" aria-hidden="true">
          <ellipse cx="40" cy="66" rx="26" ry="7" fill="#0F766E" />
          {Array.from({ length: Math.min(6, targetCount) }).map((_, i) => (
            <g key={i} transform={`translate(0, ${-i * 7})`}>
              <ellipse cx="40" cy="58" rx="18" ry="6" fill="#D97706" />
              <ellipse cx="40" cy="55" rx="18" ry="6" fill="#F59E0B" />
            </g>
          ))}
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid="coinstack-3d"
      role="img"
      aria-label={altText}
      className="h-28 w-28 shrink-0 overflow-hidden rounded-xl"
    />
  );
}
