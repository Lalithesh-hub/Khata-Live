export interface WebGLCapability {
  supported: boolean;
  shouldFallbackTo2D: boolean;
  reason: 'ok' | 'no_webgl' | 'reduced_motion' | 'data_saver' | 'low_end' | 'forced';
  isSoftwareGl: boolean;
  isPhone: boolean;
}

export function detectWebGLCapability(): WebGLCapability {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      supported: false,
      shouldFallbackTo2D: true,
      reason: 'no_webgl',
      isSoftwareGl: false,
      isPhone: false,
    };
  }

  const isPhone = window.innerWidth < 768;

  const params = new URLSearchParams(window.location.search);
  if (params.get('fallback2d') === '1' || window.localStorage.getItem('khata_force_2d') === '1') {
    return {
      supported: false,
      shouldFallbackTo2D: true,
      reason: 'forced',
      isSoftwareGl: false,
      isPhone,
    };
  }

  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return {
      supported: false,
      shouldFallbackTo2D: true,
      reason: 'reduced_motion',
      isSoftwareGl: false,
      isPhone,
    };
  }

  const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData === true) {
    return {
      supported: false,
      shouldFallbackTo2D: true,
      reason: 'data_saver',
      isSoftwareGl: false,
      isPhone,
    };
  }

  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? 4;
  if (cores <= 2 || mem <= 2) {
    return {
      supported: false,
      shouldFallbackTo2D: true,
      reason: 'low_end',
      isSoftwareGl: false,
      isPhone,
    };
  }

  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) {
      return {
        supported: false,
        shouldFallbackTo2D: true,
        reason: 'no_webgl',
        isSoftwareGl: false,
        isPhone,
      };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);

    return {
      supported: true,
      shouldFallbackTo2D: false,
      reason: 'ok',
      isSoftwareGl,
      isPhone,
    };
  } catch {
    return {
      supported: false,
      shouldFallbackTo2D: true,
      reason: 'no_webgl',
      isSoftwareGl: false,
      isPhone,
    };
  }
}
