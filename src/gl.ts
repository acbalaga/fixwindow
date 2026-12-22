/**
 * A small WebGL2 layer for the plant view: matrices, a mesh builder, one lit shader with a shadow map,
 * and soft particles. Hand-written because a general 3D library alone is larger than the whole script budget.
 */
export type Mat = Float32Array;
export type V3 = [number, number, number];
export type Axis = "x" | "y" | "z";

export function ident(): Mat {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
/** a * b, column-major: b happens first. */
export function mul(a: Mat, b: Mat): Mat {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r]! * b[c * 4 + k]!;
      o[c * 4 + r] = s;
    }
  return o;
}
export function move(x: number, y: number, z: number): Mat {
  const m = ident();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}
export function scale(x: number, y = x, z = x): Mat {
  const m = ident();
  m[0] = x;
  m[5] = y;
  m[10] = z;
  return m;
}
export function turn(axis: Axis, a: number): Mat {
  const m = ident();
  const c = Math.cos(a);
  const s = Math.sin(a);
  const [i, j] = axis === "x" ? [1, 2] : axis === "y" ? [2, 0] : [0, 1];
  m[i * 4 + i] = c;
  m[i * 4 + j] = s;
  m[j * 4 + i] = -s;
  m[j * 4 + j] = c;
  return m;
}
export function chain(...ms: Mat[]): Mat {
  return ms.reduce((a, b) => mul(a, b));
}
export function apply(m: Mat, p: V3): V3 {
  const [x, y, z] = p;
  return [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
}
export function rgb(hex: string): V3 {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Surface kinds, stored per vertex: 0..1 is matte to polished metal. */
export const FLOOR = -1;
export const GLOW = 2;

const STRIDE = 10;

/** Collects triangles. Shapes are placed by `at`, the current transform. */
export class Geo {
  readonly v: number[] = [];
  at: Mat = ident();

  private vert(p: V3, n: V3, c: V3, m: number): void {
    const a = this.at;
    const q = apply(a, p);
    const nx = a[0]! * n[0] + a[4]! * n[1] + a[8]! * n[2];
    const ny = a[1]! * n[0] + a[5]! * n[1] + a[9]! * n[2];
    const nz = a[2]! * n[0] + a[6]! * n[1] + a[10]! * n[2];
    const l = Math.hypot(nx, ny, nz) || 1;
    this.v.push(q[0], q[1], q[2], nx / l, ny / l, nz / l, c[0], c[1], c[2], m);
  }
  private quad(ps: V3[], ns: V3[], c: V3, m: number): void {
    for (const k of [0, 1, 2, 0, 2, 3]) this.vert(ps[k]!, ns[k] ?? ns[0]!, c, m);
  }

  /** Box centred on x and z, standing on y, with chamfered edges so it catches the light. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: string, shine = 0.2, bevel = 0.02): this {
    const c = rgb(col);
    const half = [w / 2, h / 2, d / 2];
    const b = Math.min(bevel, ...half.map((t) => t * 0.6));
    const o: V3 = [x, y + h / 2, z];
    // A point given by which axis sits on the full face and which are pulled in by the bevel.
    const pt = (s: number[], full: number): V3 => [0, 1, 2].map((k) => o[k]! + s[k]! * (half[k]! - (k === full ? 0 : b))) as V3;
    for (let a = 0; a < 3; a++) {
      const i = (a + 1) % 3;
      const j = (a + 2) % 3;
      for (const s of [-1, 1]) {
        const n: V3 = [0, 0, 0];
        n[a] = s;
        const ps = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, t]) => {
          const g = [0, 0, 0];
          g[a] = s;
          g[i] = u!;
          g[j] = t!;
          return pt(g, a);
        });
        this.quad(ps, [n], c, shine);
        if (b <= 0) continue;
        // Bevel strip between this face and the next axis's face.
        for (const u of [-1, 1]) {
          const e: V3 = [0, 0, 0];
          e[a] = s;
          e[i] = u;
          const g = (t: number) => {
            const q = [0, 0, 0];
            q[a] = s;
            q[i] = u;
            q[j] = t;
            return q;
          };
          this.quad([pt(g(-1), a), pt(g(1), a), pt(g(1), i), pt(g(-1), i)], [e], c, shine);
        }
      }
    }
    if (b > 0)
      for (const u of [-1, 1]) for (const t of [-1, 1]) for (const w of [-1, 1]) for (const a of [0, 1, 2]) this.vert(pt([u, t, w], a), [u, t, w], c, shine);
    return this;
  }

  /** A single upward face: cheap, for parts only ever seen from above. */
  tile(x: number, y: number, z: number, w: number, d: number, col: string, shine: number): this {
    this.quad([[x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2]], [[0, 1, 0]], rgb(col), shine);
    return this;
  }

  /** Cylinder or cone along an axis, centred at x, y, z. */
  cyl(axis: Axis, x: number, y: number, z: number, r0: number, r1: number, len: number, col: string, shine = 0.35, seg = 16, open = false): this {
    const c = rgb(col);
    const map = (p: V3): V3 => (axis === "y" ? p : axis === "x" ? [p[1], p[0], p[2]] : [p[0], p[2], p[1]]);
    const put = (p: V3): V3 => {
      const q = map(p);
      return [q[0] + x, q[1] + y, q[2] + z];
    };
    const slope = (r0 - r1) / len;
    for (let k = 0; k < seg; k++) {
      const a0 = (k / seg) * Math.PI * 2;
      const a1 = ((k + 1) / seg) * Math.PI * 2;
      const [c0, s0, c1, s1] = [Math.cos(a0), Math.sin(a0), Math.cos(a1), Math.sin(a1)];
      const n0 = map([c0, slope, s0]);
      const n1 = map([c1, slope, s1]);
      const h = len / 2;
      this.quad([put([c0 * r0, -h, s0 * r0]), put([c1 * r0, -h, s1 * r0]), put([c1 * r1, h, s1 * r1]), put([c0 * r1, h, s0 * r1])], [n0, n1, n1, n0], c, shine);
      if (open) continue;
      for (const [r, e] of [[r0, -1], [r1, 1]] as const) {
        if (r <= 0) continue;
        const n = map([0, e, 0]);
        for (const p of [[0, e * h, 0], [c0 * r, e * h, s0 * r], [c1 * r, e * h, s1 * r]] as V3[]) this.vert(put(p), n, c, shine);
      }
    }
    return this;
  }

  /** Ring around an axis, for guards, flanges and hoops. */
  torus(axis: Axis, x: number, y: number, z: number, R: number, r: number, col: string, shine = 0.4, seg = 28, sides = 6): this {
    const c = rgb(col);
    const map = (p: V3): V3 => (axis === "y" ? p : axis === "x" ? [p[1], p[0], p[2]] : [p[0], p[2], p[1]]);
    const at = (i: number, j: number): [V3, V3] => {
      const a = (i / seg) * Math.PI * 2;
      const b = (j / sides) * Math.PI * 2;
      const n = map([Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)]);
      const q = map([Math.cos(a) * (R + r * Math.cos(b)), r * Math.sin(b), Math.sin(a) * (R + r * Math.cos(b))]);
      return [[q[0] + x, q[1] + y, q[2] + z], n];
    };
    for (let i = 0; i < seg; i++)
      for (let j = 0; j < sides; j++) {
        const k = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        this.quad(k.map((e) => e[0]), k.map((e) => e[1]), c, shine);
      }
    return this;
  }

  ball(x: number, y: number, z: number, r: number, col: string, shine = 0.3, squash = 1, seg = 12): this {
    const c = rgb(col);
    const at = (i: number, j: number): [V3, V3] => {
      const a = (i / seg) * Math.PI * 2;
      const b = (j / (seg / 2) - 0.5) * Math.PI;
      const n: V3 = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)];
      return [[x + n[0] * r, y + n[1] * r * squash, z + n[2] * r], n];
    };
    for (let i = 0; i < seg; i++)
      for (let j = 0; j < seg / 2; j++) {
        const k = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
        this.quad(k.map((e) => e[0]), k.map((e) => e[1]), c, shine);
      }
    return this;
  }

  /** Toothed wheel facing z. */
  gear(x: number, y: number, z: number, r: number, teeth: number, depth: number, col: string): this {
    const keep = this.at;
    const root = r * (1 - 2.2 / teeth);
    this.cyl("z", x, y, z, root, root, depth, col, 0.75, teeth * 2);
    for (let k = 0; k < teeth; k++) {
      this.at = chain(keep, move(x, y, z), turn("z", (k / teeth) * Math.PI * 2));
      const w = (r * 2.7) / teeth;
      this.box(root + (r - root) / 2, -w / 2, 0, (r - root) * 1.5, w, depth, col, 0.75, 0.008);
    }
    this.at = keep;
    return this;
  }
}

export interface Mesh {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
}

export interface Draw {
  mesh: Mesh;
  m: Mat;
  /** Mix towards this colour, 4th value is how much. */
  tint?: [number, number, number, number];
  /** Brightness of GLOW surfaces, 1 is full. */
  glow?: number;
  /** World point glowing with heat and how strongly. */
  hot?: [number, number, number, number];
  noShadow?: boolean;
}

/** Camera looking down at the ground point (0, 0, 0), which lands at screen x `cx`, halfway down the screen. */
export interface Camera {
  w: number;
  h: number;
  /** Screen x of the view's centre line, off the middle when a panel covers one side. */
  cx: number;
  /** Focal length in CSS pixels. */
  f: number;
  dist: number;
  pitch: number;
}
export function viewProj(c: Camera): Mat {
  const s = Math.sin(c.pitch);
  const k = Math.cos(c.pitch);
  const near = c.dist * 0.25;
  const far = c.dist * 4;
  const view = new Float32Array([1, 0, 0, 0, 0, k, s, 0, 0, -s, k, 0, 0, 0, -c.dist, 1]);
  const p = new Float32Array(16);
  p[0] = (2 * c.f) / c.w;
  p[5] = (2 * c.f) / c.h;
  p[8] = 1 - (2 * c.cx) / c.w;
  p[10] = -(far + near) / (far - near);
  p[11] = -1;
  p[14] = (-2 * far * near) / (far - near);
  return mul(p, view);
}
/** Ground point (y = 0) under a screen point in CSS pixels. */
export function groundAt(c: Camera, px: number, py: number): { x: number; z: number; ppu: number } {
  const s = Math.sin(c.pitch);
  const k = Math.cos(c.pitch);
  const q = (c.h / 2 - py) / c.f;
  const z = (q * c.dist) / (q * k - s);
  const depth = c.dist - z * k;
  return { x: ((px - c.cx) * depth) / c.f, z, ppu: c.f / depth };
}
export function project(c: Camera, p: V3): { x: number; y: number } {
  const s = Math.sin(c.pitch);
  const k = Math.cos(c.pitch);
  const depth = c.dist - (p[1] * s + p[2] * k);
  return { x: c.cx + (c.f * p[0]) / depth, y: c.h / 2 - (c.f * (p[1] * k - p[2] * s)) / depth };
}

const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 c;
uniform mat4 uVP, uM, uL;
out vec3 vW, vN; out vec4 vC, vS; out float vZ;
void main() {
  vec4 w = uM * vec4(p, 1.);
  vW = w.xyz; vN = mat3(uM) * n; vC = c;
  vS = uL * vec4(w.xyz + normalize(vN) * .03, 1.);
  gl_Position = uVP * w; vZ = gl_Position.w;
}`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vW, vN; in vec4 vC, vS; in float vZ;
uniform vec3 uSun, uEye, uFog; uniform vec4 uTint, uHot; uniform float uGlow, uShade; uniform vec2 uFar;
uniform sampler2DShadow uMap;
out vec4 o;
float hash(vec2 q) { return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 q) {
  vec2 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
void main() {
  vec3 a = pow(vC.rgb, vec3(2.2));
  vec3 N = normalize(vN), V = normalize(uEye - vW);
  if (dot(N, V) < 0.) N = -N;
  float shine = clamp(vC.a, 0., 1.);
  vec3 col;
  if (vC.a > 1.5) {
    col = mix(a, pow(uTint.rgb, vec3(2.2)), uTint.a) * (.12 + 2.6 * uGlow);
  } else {
    if (vC.a < -.5) {
      // Poured concrete: stains, grain and saw-cut joints.
      a *= .82 + .3 * noise(vW.xz * .7) + .1 * noise(vW.xz * 9.);
      vec2 g = abs(fract(vW.xz / 2.4) - .5) * 2.4;
      a *= mix(.62, 1., smoothstep(.0, .035, min(g.x, g.y)));
      shine = .12;
    } else a *= .94 + .1 * noise(vW.xy * 6. + vW.zz * 5.);
    a = mix(a, pow(uTint.rgb, vec3(2.2)), uTint.a);
    float lit = 1.;
    if (uShade > .5) {
      vec3 s = vS.xyz * .5 + .5;
      if (all(greaterThan(s, vec3(.0))) && all(lessThan(s, vec3(1.)))) {
        lit = 0.; float t = 1. / 1024.;
        lit += texture(uMap, vec3(s.xy + vec2(-.6, -.6) * t, s.z)); lit += texture(uMap, vec3(s.xy + vec2(.6, -.6) * t, s.z));
        lit += texture(uMap, vec3(s.xy + vec2(-.6, .6) * t, s.z)); lit += texture(uMap, vec3(s.xy + vec2(.6, .6) * t, s.z));
        lit *= .25;
      }
    }
    float nl = max(dot(N, uSun), 0.) * lit;
    vec3 amb = mix(vec3(.07, .068, .07), vec3(.17, .22, .31), N.y * .5 + .5);
    col = a * (nl * vec3(2.05, 1.72, 1.32) + amb);
    vec3 H = normalize(uSun + V);
    float sp = pow(max(dot(N, H), 0.), mix(12., 90., shine)) * shine * (nl > 0. ? lit : 0.);
    float fr = pow(1. - max(dot(N, V), 0.), 4.) * shine;
    col += vec3(1., .93, .82) * sp * 1.3 + vec3(.22, .28, .38) * fr;
  }
  if (uHot.w > 0.) {
    vec3 d = vW - uHot.xyz;
    float h = exp(-dot(d, d) * 14.) * uHot.w;
    col = mix(col, vec3(.02), h * .35) + vec3(2.2, .55, .08) * h;
  }
  col = mix(col, uFog, smoothstep(uFar.x, uFar.y, vZ) * .92);
  col = clamp(col * (2.51 * col + .03) / (col * (2.43 * col + .59) + .14), 0., 1.);
  o = vec4(pow(col, vec3(1. / 2.2)), 1.);
}`;
const SVS = `#version 300 es
layout(location=0) in vec3 p; uniform mat4 uL, uM; void main() { gl_Position = uL * uM * vec4(p, 1.); }`;
const SFS = `#version 300 es
precision mediump float; void main() {}`;
const PVS = `#version 300 es
layout(location=0) in vec4 p; layout(location=1) in vec4 c;
uniform mat4 uVP; uniform float uPx; out vec4 vC;
void main() { gl_Position = uVP * vec4(p.xyz, 1.); gl_PointSize = max(1.5, p.w * uPx / gl_Position.w); vC = c; }`;
const PFS = `#version 300 es
precision mediump float; in vec4 vC; out vec4 o;
void main() { float r = length(gl_PointCoord - .5) * 2.; o = vC * smoothstep(1., .15, r); }`;

const SHADOW = 1024;

export class Gfx {
  readonly gl: WebGL2RenderingContext;
  private lit: WebGLProgram;
  private dark: WebGLProgram;
  private dots: WebGLProgram;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private depthTex: WebGLTexture;
  private fbo: WebGLFramebuffer;
  private pVao: WebGLVertexArrayObject;
  private pBuf: WebGLBuffer;
  shadows = true;

  /** Null when the browser has no WebGL2; the game then falls back to its flat view. */
  static create(canvas: HTMLCanvasElement): Gfx | null {
    const want: WebGLContextAttributes = { antialias: true, alpha: false, powerPreference: "low-power" };
    // Ask for a real GPU first. If only software drawing is on offer, take it and say so.
    // Some browsers hand out a software context without the flag, so check the renderer's name too.
    const fast = canvas.getContext("webgl2", { ...want, failIfMajorPerformanceCaveat: true });
    const gl = fast ?? canvas.getContext("webgl2", want);
    if (!gl) return null;
    try {
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
      return new Gfx(gl, !fast || /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name));
    } catch {
      return null;
    }
  }

  private constructor(
    gl: WebGL2RenderingContext,
    readonly software: boolean,
  ) {
    this.gl = gl;
    this.lit = this.program(VS, FS);
    this.dark = this.program(SVS, SFS);
    this.dots = this.program(PVS, PFS);
    this.depthTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depthTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.pVao = gl.createVertexArray()!;
    this.pBuf = gl.createBuffer()!;
    gl.bindVertexArray(this.pVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pBuf);
    for (const k of [0, 1]) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 32, k * 16);
    }
  }

  private program(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error("Shader failed to link");
    return p;
  }
  private loc(p: WebGLProgram, name: string): WebGLUniformLocation | null {
    const key = `${p === this.lit ? "l" : p === this.dark ? "d" : "p"}${name}`;
    return (this.u[key] ??= this.gl.getUniformLocation(p, name));
  }

  mesh(g: Geo): Mesh {
    const gl = this.gl;
    const vao = gl.createVertexArray()!;
    const buf = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.v), gl.STATIC_DRAW);
    for (const [k, size, off] of [[0, 3, 0], [1, 3, 12], [2, 4, 24]] as const) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribPointer(k, size, gl.FLOAT, false, STRIDE * 4, off);
    }
    gl.bindVertexArray(null);
    return { vao, buf, n: g.v.length / STRIDE };
  }
  free(m: Mesh): void {
    this.gl.deleteVertexArray(m.vao);
    this.gl.deleteBuffer(m.buf);
  }

  /** Draws one frame. `focus` is the ground point and radius the shadow map covers. Particles are x, y, z, size, r, g, b, a (premultiplied). */
  render(cam: Camera, draws: Draw[], particles: number[], sun: V3, focus: { z: number; r: number }, fog: V3): void {
    const gl = this.gl;
    const vp = viewProj(cam);
    const light = this.lightMatrix(sun, focus);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    if (this.shadows) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.viewport(0, 0, SHADOW, SHADOW);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2, 4);
      gl.useProgram(this.dark);
      gl.uniformMatrix4fv(this.loc(this.dark, "uL"), false, light);
      for (const d of draws) {
        if (d.noShadow) continue;
        gl.uniformMatrix4fv(this.loc(this.dark, "uM"), false, d.m);
        gl.bindVertexArray(d.mesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, d.mesh.n);
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearColor(0.08, 0.095, 0.115, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const p = this.lit;
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
    gl.uniform1i(this.loc(p, "uMap"), 0);
    gl.uniformMatrix4fv(this.loc(p, "uVP"), false, vp);
    gl.uniformMatrix4fv(this.loc(p, "uL"), false, light);
    gl.uniform3fv(this.loc(p, "uSun"), sun);
    gl.uniform3f(this.loc(p, "uEye"), 0, cam.dist * Math.sin(cam.pitch), cam.dist * Math.cos(cam.pitch));
    gl.uniform3fv(this.loc(p, "uFog"), fog);
    gl.uniform2f(this.loc(p, "uFar"), cam.dist * 1.12, cam.dist * 1.95);
    gl.uniform1f(this.loc(p, "uShade"), this.shadows ? 1 : 0);
    for (const d of draws) {
      gl.uniformMatrix4fv(this.loc(p, "uM"), false, d.m);
      gl.uniform4fv(this.loc(p, "uTint"), d.tint ?? [0, 0, 0, 0]);
      gl.uniform4fv(this.loc(p, "uHot"), d.hot ?? [0, 0, 0, 0]);
      gl.uniform1f(this.loc(p, "uGlow"), d.glow ?? 1);
      gl.bindVertexArray(d.mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, d.mesh.n);
    }
    if (particles.length) {
      gl.useProgram(this.dots);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniformMatrix4fv(this.loc(this.dots, "uVP"), false, vp);
      gl.uniform1f(this.loc(this.dots, "uPx"), cam.f * (gl.drawingBufferHeight / cam.h));
      gl.bindVertexArray(this.pVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(particles), gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.POINTS, 0, particles.length / 8);
      gl.depthMask(true);
    }
    gl.bindVertexArray(null);
  }

  private lightMatrix(sun: V3, focus: { z: number; r: number }): Mat {
    // Orthographic view from the sun, centred on the machines.
    const f = sun;
    const rl = Math.hypot(f[2], f[0]);
    const right: V3 = [f[2] / rl, 0, -f[0] / rl];
    const up: V3 = [f[1] * right[2] - f[2] * right[1], f[2] * right[0] - f[0] * right[2], f[0] * right[1] - f[1] * right[0]];
    const c: V3 = [0, 0, focus.z];
    const dot = (a: V3) => a[0] * c[0] + a[1] * c[1] + a[2] * c[2];
    const s = 1 / focus.r;
    const d = 1 / (focus.r * 2.5);
    return new Float32Array([
      right[0] * s, up[0] * s, -f[0] * d, 0,
      right[1] * s, up[1] * s, -f[1] * d, 0,
      right[2] * s, up[2] * s, -f[2] * d, 0,
      -dot(right) * s, -dot(up) * s, dot(f) * d, 1,
    ]);
  }
}
