import { Skia } from '@shopify/react-native-skia';

/** Shared noise helpers, pasted into every effect. */
const NOISE = `
uniform float seed;
float hash(float2 p) { return fract(sin(dot(p, float2(127.1, 311.7)) + seed * 91.7) * 43758.5453); }
float noise(float2 p) {
  float2 i = floor(p); float2 f = fract(p);
  float2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + float2(1.0, 0.0)), u.x), mix(hash(i + float2(0.0, 1.0)), hash(i + float2(1.0, 1.0)), u.x), u.y);
}
float fbm(float2 p) {
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + float2(17.1, 9.2); a *= 0.5; }
  return v;
}
`;

function make(src: string) {
  const fx = Skia.RuntimeEffect.Make(src);
  if (!fx) throw new Error('shader failed to compile');
  return fx;
}

/**
 * Ebru marbling. Drops of the photo's four pigments float on size, spread into
 * stones, then a stylus (gel-git) and a comb drag through them. `form` runs the
 * whole bath from empty (0) to finished paper (1), so it can be watched forming.
 * The tine strokes are undone in reverse to find which stone a pixel came from.
 */
export const MARBLE = make(`
${NOISE}
uniform float2 size;
uniform float4 c0; uniform float4 c1; uniform float4 c2; uniform float4 c3;
uniform float4 ground;
uniform float form;
uniform float scale;

float2 tines(float2 p, float spacing, float amp, float lambda, float vertical) {
  // Alternating strokes: each tine pushes the bath one way, the next the other way.
  float a = vertical > 0.5 ? p.x : p.y;
  float k = floor(a / spacing + 0.5);
  float d = abs(a - k * spacing);
  float dir = mod(k, 2.0) < 0.5 ? 1.0 : -1.0;
  float push = dir * amp * lambda / (d + lambda);
  if (vertical > 0.5) { p.y -= push; } else { p.x -= push; }
  return p;
}

half4 main(float2 xy) {
  float2 p = xy / scale;
  float fDrop = smoothstep(0.0, 0.28, form);
  float fGel = smoothstep(0.22, 0.62, form);
  float fComb = smoothstep(0.55, 0.95, form);

  // Undo the comb, then the gel-git, newest first.
  p = tines(p, 0.18, fComb * 0.22, 0.05, 1.0);
  p = tines(p, 0.9, fGel * 0.9, 0.22, 0.0);
  p += (fbm(p * 1.7) - 0.5) * 0.18 * fGel;

  float2 s = p * 2.4;
  float2 cell = floor(s); float2 f = fract(s);
  float d1 = 8.0; float d2 = 8.0; float id = 0.0; float born = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      float2 g = float2(float(i), float(j));
      float2 o = float2(hash(cell + g), hash(cell + g + 19.19));
      o = 0.5 + 0.4 * sin(6.2831 * o);
      float2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = hash(cell + g + 3.7); born = hash(cell + g + 8.1); }
      else if (d < d2) { d2 = d; }
    }
  }
  // Drops land one by one and spread until they meet their neighbours.
  float reach = fDrop * 1.6 - born * 0.6;
  float present = smoothstep(reach, reach - 0.08, sqrt(d1));
  float vein = smoothstep(0.0, 0.07, sqrt(d2) - sqrt(d1));

  float4 c = id < 0.38 ? c0 : id < 0.63 ? c1 : id < 0.84 ? c2 : c3;
  float mottle = 0.9 + 0.2 * fbm(xy * 0.03);
  float4 col = mix(ground, c * mottle, present * mix(0.35, 1.0, vein));
  // Size and paper: a little tooth and a darker rim where pigment pooled.
  col.rgb *= 0.94 + 0.08 * noise(xy * 0.7);
  col.rgb *= 1.0 - 0.18 * (1.0 - vein) * present;
  col.a = 1.0;
  return half4(col);
}
`);

/** Book cloth with a rounded back, lit from the upper left, scuffed at head and tail. */
export const CLOTH = make(`
${NOISE}
uniform float2 size;
uniform float4 base;
uniform float lamp;

half4 main(float2 p) {
  float u = clamp(p.x / size.x, 0.0, 1.0);
  float v = clamp(p.y / size.y, 0.0, 1.0);
  // Linen weave: warp and weft threads crossing every 2.2px, with slubs.
  float tx = sin(p.x * 2.85) * 0.5 + 0.5;
  float ty = sin(p.y * 2.85) * 0.5 + 0.5;
  float over = step(0.5, fract((floor(p.x / 2.2) + floor(p.y / 2.2)) * 0.5));
  float weave = mix(tx, ty, over);
  float slub = noise(float2(p.x * 0.6, p.y * 0.04)) * 0.5 + noise(float2(p.x * 0.05, p.y * 0.7)) * 0.5;
  float3 c = base.rgb * (0.84 + 0.16 * weave) * (0.92 + 0.14 * slub);
  // Rounded back.
  float round = pow(sin(3.14159 * u), 0.55);
  c *= 0.5 + 0.62 * round;
  c += float3(1.0, 0.93, 0.8) * 0.16 * exp(-pow((u - 0.32) / 0.09, 2.0)) * lamp;
  // Lamp from above, fading down the spine.
  c *= mix(1.08, 0.72, v) * (0.55 + 0.45 * lamp);
  // Wear: the head and tail are rubbed pale where fingers pull the book out.
  float wear = (smoothstep(0.06, 0.0, v) + smoothstep(0.95, 1.0, v)) * fbm(p * 0.35);
  c = mix(c, float3(0.82, 0.76, 0.66), clamp(wear * 0.9, 0.0, 0.6));
  return half4(half3(c), 1.0);
}
`);

/** Hot-foil gold: crumpled leaf with a glint that travels as the phone tilts. */
export const FOIL = make(`
${NOISE}
uniform float2 size;
uniform float glint;
uniform float4 dark; uniform float4 mid; uniform float4 light;

half4 main(float2 p) {
  float u = (p.x * 0.8 + p.y * 0.6) / (size.x * 0.8 + size.y * 0.6);
  float crumple = fbm(p * 0.45);
  float3 c = mix(dark.rgb, mid.rgb, smoothstep(0.2, 0.75, crumple));
  float band = exp(-pow((u - glint) / 0.12, 2.0));
  c = mix(c, light.rgb, band * (0.6 + 0.4 * crumple));
  return half4(half3(c), 1.0);
}
`);

/** Walnut shelf board. */
export const WOOD = make(`
${NOISE}
uniform float2 size;
uniform float4 dark; uniform float4 mid; uniform float4 light;

half4 main(float2 p) {
  float w = p.y * 0.09 + fbm(float2(p.x * 0.0035, p.y * 0.05)) * 3.2;
  float ring = smoothstep(0.0, 0.5, abs(fract(w) - 0.5));
  float fleck = noise(float2(p.x * 0.5, p.y * 3.0));
  float3 c = mix(dark.rgb, mid.rgb, ring);
  c = mix(c, light.rgb, smoothstep(0.82, 1.0, fleck) * 0.25);
  return half4(half3(c), 1.0);
}
`);

/** Laid paper: fine laid lines, chain lines every few centimetres, foxing. */
export const LAID = make(`
${NOISE}
uniform float2 size;
uniform float4 paper;
uniform float age;

half4 main(float2 p) {
  float laid = sin(p.y * 4.2) * 0.5 + 0.5;
  float chain = smoothstep(1.2, 0.0, abs(mod(p.x, 26.0) - 13.0) - 11.8);
  float3 c = paper.rgb * (0.985 + 0.015 * laid) * (1.0 - 0.025 * chain);
  c *= 0.95 + 0.07 * fbm(p * 0.012);
  float fox = smoothstep(0.78, 0.9, fbm(p * 0.05 + 3.0)) * age;
  c = mix(c, float3(0.62, 0.45, 0.28), fox * 0.35);
  float edge = min(min(p.x, size.x - p.x), min(p.y, size.y - p.y));
  c *= mix(0.86, 1.0, smoothstep(0.0, 18.0, edge));
  return half4(half3(c), 1.0);
}
`);

/** Mask of round print-head dots, for dot-matrix lab tickets. */
export const DOTS = make(`
uniform float pitch;
half4 main(float2 p) {
  float2 c = fract(p / pitch) - 0.5;
  float a = 1.0 - smoothstep(0.3, 0.48, length(c));
  return half4(a);
}
`);

/** Hex to the 0..1 float4 the effects take. */
export function vec4(hex: string, alpha = 1): [number, number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255, alpha];
}
