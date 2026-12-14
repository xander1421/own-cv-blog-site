// Single shared WebGL2 micro-tile scratch renderer for the entire page.
// Eliminates redundant WebGL2 contexts (3 -> 1) and full-viewport framebuffers:
// every 3D object (Dyson Sphere, Relativistic Black Hole, 6 Sculta Planets, CTA Black Hole)
// renders into a tight viewport slice of ONE small scratch canvas and blits to its tight tile.

export interface SharedGlEngine {
  readonly gl: WebGL2RenderingContext;
  readonly canvas: HTMLCanvasElement;
  readonly vao: WebGLVertexArrayObject | null;
  readonly scratchW: number;
  readonly scratchH: number;
  compileProgram: (vertSrc: string, fragSrc: string, label: string) => WebGLProgram | null;
  beginTile: (w: number, h: number, clearAlpha?: number) => { offsetY: number };
  blitTo: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  shrinkIfUnused: () => void;
}

let singleton: SharedGlEngine | null = null;
let initAttempted = false;

export function getSharedGl(): SharedGlEngine | null {
  if (initAttempted) return singleton;
  initAttempted = true;

  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;

  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    powerPreference: 'low-power',
    preserveDrawingBuffer: false,
  });
  if (!gl) return null;

  const vao = gl.createVertexArray();
  let scratchW = 1;
  let scratchH = 1;

  const ensureScratch = (w: number, h: number) => {
    const needW = Math.max(scratchW, w);
    const needH = Math.max(scratchH, h);
    if (needW !== scratchW || needH !== scratchH) {
      scratchW = needW;
      scratchH = needH;
      canvas.width = scratchW;
      canvas.height = scratchH;
    }
  };

  const compileShader = (type: number, src: string, label: string): WebGLShader | null => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error(`[${label}] Shader compile error:`, gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const compileProgram = (vertSrc: string, fragSrc: string, label: string): WebGLProgram | null => {
    const vs = compileShader(gl.VERTEX_SHADER, vertSrc, label);
    const fs = compileShader(gl.FRAGMENT_SHADER, fragSrc, label);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error(`[${label}] Program link error:`, gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  };

  const tileInfo = { offsetY: 0 };

  const beginTile = (w: number, h: number, clearAlpha = 0) => {
    ensureScratch(w, h);
    // Render into the top-left [0..w] x [0..h] region in Canvas2D coordinates (WebGL y=scratchH-h)
    const offsetY = scratchH - h;
    gl.enable(gl.SCISSOR_TEST);
    gl.viewport(0, offsetY, w, h);
    gl.scissor(0, offsetY, w, h);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, clearAlpha);
    gl.clear(gl.COLOR_BUFFER_BIT);
    tileInfo.offsetY = offsetY;
    return tileInfo;
  };

  const blitTo = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(canvas, 0, 0, w, h, 0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  };

  const shrinkIfUnused = () => {
    if (scratchW > 1 || scratchH > 1) {
      scratchW = 1;
      scratchH = 1;
      canvas.width = 1;
      canvas.height = 1;
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, 1, 1);
    }
  };

  singleton = {
    gl,
    canvas,
    vao,
    get scratchW() {
      return scratchW;
    },
    get scratchH() {
      return scratchH;
    },
    compileProgram,
    beginTile,
    blitTo,
    shrinkIfUnused,
  };

  // Expose real offscreen scratch buffer size for memory telemetry
  (window as Window & { __sharedGlScratch?: () => { w: number; h: number } }).__sharedGlScratch = () => ({
    w: scratchW,
    h: scratchH,
  });

  return singleton;
}
