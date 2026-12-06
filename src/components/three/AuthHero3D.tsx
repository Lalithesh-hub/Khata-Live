import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { detectWebGLCapability } from '../../lib/webglGuard.ts';

interface AuthHero3DProps {
  altText: string;
  dark: boolean;
}

function createRuledPageTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FDFBF4';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(42, 0);
  ctx.lineTo(42, 256);
  ctx.stroke();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1;
  for (let y = 28; y < 256; y += 20) {
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.lineTo(240, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCoinFaceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#EAB308';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#A16207';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#78350F';
  ctx.font = 'bold 124px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('₹', 128, 136);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export default function AuthHero3D({ altText, dark }: AuthHero3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [fallback2D, setFallback2D] = useState(false);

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
      36,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      50,
    );
    camera.position.set(0.4, 1.8, 4.6);
    camera.lookAt(0, 0.1, 0);

    const renderer = new THREE.WebGLRenderer({
      antialias: !cap.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(cap.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !cap.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x334155, 0.7);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.6);
    keyLight.position.set(3.5, 5, 4);
    keyLight.castShadow = !cap.isSoftwareGl;
    keyLight.shadow.mapSize.set(512, 512);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x99f6e4, 0.7);
    rimLight.position.set(-4, 2, -3);
    scene.add(rimLight);

    // Composite Ledger Book Group
    const heroGroup = new THREE.Group();
    const bookGroup = new THREE.Group();

    const coverMat = new THREE.MeshStandardMaterial({
      color: 0x881337,
      roughness: 0.72,
      metalness: 0.08,
    });
    const spineMat = new THREE.MeshStandardMaterial({
      color: 0x4c0519,
      roughness: 0.6,
      metalness: 0.12,
    });
    const pageTex = createRuledPageTexture();
    const pageMat = new THREE.MeshStandardMaterial({
      map: pageTex,
      roughness: 0.85,
      metalness: 0.0,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.25,
      metalness: 0.88,
    });
    const ribbonMat = new THREE.MeshStandardMaterial({
      color: 0x0f766e,
      roughness: 0.65,
      metalness: 0.05,
    });

    const backCover = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 2.05), coverMat);
    backCover.position.y = -0.14;
    backCover.castShadow = true;
    bookGroup.add(backCover);

    const pages = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.22, 1.95), pageMat);
    pages.position.set(0.03, 0, 0);
    pages.castShadow = true;
    bookGroup.add(pages);

    const frontCover = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 2.05), coverMat);
    frontCover.position.y = 0.14;
    frontCover.castShadow = true;
    bookGroup.add(frontCover);

    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 2.06, 16), spineMat);
    spine.rotation.x = Math.PI / 2;
    spine.position.set(-0.74, 0, 0);
    bookGroup.add(spine);

    const clasp1 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.26), brassMat);
    clasp1.position.set(0.7, 0.14, 0.88);
    bookGroup.add(clasp1);

    const clasp2 = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.26), brassMat);
    clasp2.position.set(0.7, 0.14, -0.88);
    bookGroup.add(clasp2);

    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, 0.55), ribbonMat);
    ribbon.position.set(0.25, -0.1, 1.12);
    ribbon.rotation.x = 0.2;
    bookGroup.add(ribbon);

    bookGroup.rotation.set(0.28, -0.35, 0.08);
    bookGroup.position.set(-0.22, 0.18, 0);
    heroGroup.add(bookGroup);

    // Composite Rupee Coin Group
    const coinTex = createCoinFaceTexture();
    const coinEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.25,
      metalness: 0.92,
    });
    const coinFaceMat = new THREE.MeshStandardMaterial({
      map: coinTex,
      roughness: 0.22,
      metalness: 0.85,
    });
    const coinGroup = new THREE.Group();
    const coinRim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.07, 32),
      [coinEdgeMat, coinFaceMat, coinFaceMat],
    );
    coinRim.rotation.x = Math.PI / 2;
    coinRim.castShadow = true;
    coinGroup.add(coinRim);
    coinGroup.position.set(0.92, 0.28, 0.45);
    heroGroup.add(coinGroup);

    // Contact shadow plane
    const shadowMat = new THREE.MeshBasicMaterial({
      color: dark ? 0x020617 : 0x0f172a,
      transparent: true,
      opacity: dark ? 0.35 : 0.12,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(new THREE.CircleGeometry(1.75, 32), shadowMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.68;
    heroGroup.add(shadowPlane);

    scene.add(heroGroup);

    const clock = new THREE.Clock();
    let lastFrameMs = 0;
    const minIntervalMs = cap.isPhone ? 1000 / 30 : 0;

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
      if (minIntervalMs > 0 && now - lastFrameMs < minIntervalMs) {
        frameId = requestAnimationFrame(tick);
        return;
      }
      lastFrameMs = now;
      const dt = Math.min(clock.getDelta(), 0.1);
      const t = clock.getElapsedTime();

      bookGroup.rotation.y = -0.35 + Math.sin(t * 0.45) * 0.25;
      bookGroup.position.y = 0.18 + Math.sin(t * 0.9) * 0.04;
      coinGroup.rotation.y += dt * 0.9;
      coinGroup.position.y = 0.28 + Math.cos(t * 1.1) * 0.05;

      renderer.render(scene, camera);
      if (cap.isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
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
      pageTex.dispose();
      coinTex.dispose();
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
  }, [dark]);

  if (fallback2D) {
    return (
      <div
        data-testid="auth-hero-2d-fallback"
        role="img"
        aria-label={altText}
        className="flex h-48 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-100/70 dark:border-slate-800 dark:bg-slate-900/70"
      >
        <svg viewBox="0 0 240 150" className="h-36 w-56" aria-hidden="true">
          <rect x="44" y="20" width="112" height="106" rx="10" fill="#881337" />
          <rect x="44" y="20" width="18" height="106" rx="4" fill="#4C0519" />
          <rect x="66" y="28" width="82" height="90" rx="4" fill="#FDFBF4" />
          <line x1="78" y1="48" x2="136" y2="48" stroke="#CBD5E1" strokeWidth="3" />
          <line x1="78" y1="64" x2="130" y2="64" stroke="#CBD5E1" strokeWidth="3" />
          <line x1="78" y1="80" x2="122" y2="80" stroke="#CBD5E1" strokeWidth="3" />
          <circle cx="176" cy="86" r="32" fill="#F59E0B" stroke="#FDE68A" strokeWidth="4" />
          <text
            x="176"
            y="96"
            textAnchor="middle"
            fill="#78350F"
            fontSize="30"
            fontWeight="bold"
            fontFamily="serif"
          >
            ₹
          </text>
        </svg>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      data-testid="auth-hero-3d"
      role="img"
      aria-label={altText}
      className="h-48 w-full overflow-hidden rounded-xl"
    />
  );
}
