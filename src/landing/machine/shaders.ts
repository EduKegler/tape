import { BAND_SEGMENTS, COLUMNS, DISTANCE, RING_WIDTH, SLICES, SLICE_Z, STEP_S } from './geometry'

const HALF = COLUMNS / 2
const FOG_FROM = (DISTANCE + 2.1).toFixed(1)
const FOG_TO = (DISTANCE - 0.1).toFixed(1)

const BEND = `
uniform mat4 uProjection;
uniform mat4 uModel[4];
uniform vec4 uRing[4]; // curvature, centre column, light, colour
uniform float uFlow;
const float STEP_S = ${STEP_S.toFixed(6)};
const float SLICE_Z = ${SLICE_Z.toFixed(6)};
const float WIDTH = ${RING_WIDTH.toFixed(6)};
uniform float uTall; // bar height once a strip is flat, against the height on a ring
float tall(float k) { return mix(1.0, uTall, (1.0 - k) * (1.0 - k)); }
uniform vec2 uBar; // the tallest a bar may stand, and how much of it is drawn
float trim(float height) { return min(height, uBar.x) * uBar.y; }
// When one venue is lit the others lie low, so a thin book is not hidden behind its neighbours.
float stand(float light) { return mix(0.18, 1.0, smoothstep(0.16, 1.0, light)); }
vec3 bend(float s, float height, float z, float k) {
  float closed = k;
  if (k < 0.002) return vec3(s, height, z);
  float angle = s * k;
  float radius = 1.0 / k + height;
  return vec3(radius * sin(angle), radius * cos(angle) - 1.0 / k + closed, z);
}
`

const BOX = `const vec3 CORNER[30] = vec3[30](
  vec3(-1,1,-1),vec3(-1,1,1),vec3(1,1,1),vec3(-1,1,-1),vec3(1,1,1),vec3(1,1,-1),
  vec3(-1,0,1),vec3(1,0,1),vec3(1,1,1),vec3(-1,0,1),vec3(1,1,1),vec3(-1,1,1),
  vec3(1,0,-1),vec3(-1,0,-1),vec3(-1,1,-1),vec3(1,0,-1),vec3(-1,1,-1),vec3(1,1,-1),
  vec3(1,0,1),vec3(1,0,-1),vec3(1,1,-1),vec3(1,0,1),vec3(1,1,-1),vec3(1,1,1),
  vec3(-1,0,-1),vec3(-1,0,1),vec3(-1,1,1),vec3(-1,0,-1),vec3(-1,1,1),vec3(-1,1,-1));`

export const BAR_VERTEX = `#version 300 es
precision highp float;
precision highp sampler2D;
${BEND}
uniform sampler2D uRows;
uniform float uHead;
uniform int uStep; // one drawn slice stands for this many
uniform float uPick; // 1 draws each bar in a colour that says which one it is
uniform vec4 uFade[4]; // live rows, height of older rows
uniform vec2 uHover; // ring, column
uniform vec4 uWave[8]; // ring, s, age, strength
out vec3 vColor;
out float vFog;
${BOX}
const vec3 NORMAL[5] = vec3[5](vec3(0,1,0),vec3(0,0,1),vec3(0,0,-1),vec3(1,0,0),vec3(-1,0,0));
const vec3 TINT[2] = vec3[2](vec3(0.925,0.922,0.91),vec3(0.592,0.988,0.894));
void main() {
  int column = gl_InstanceID % ${COLUMNS};
  int rest = gl_InstanceID / ${COLUMNS};
  int drawn = 1 + ${SLICES} / uStep;
  int slice = rest % drawn;
  slice = slice == 0 ? 0 : (slice - 1) * uStep + 1;
  int ring = rest / drawn;
  vec4 look = uRing[ring];
  float k = look.x;
  float first = floor(look.y) - ${HALF}.0;
  float bucket = first + float(column);
  int texel = int(mod(bucket, ${COLUMNS}.0));
  int row = slice == 0 ? ${SLICES} : int(mod(uHead - float(slice), ${SLICES}.0));
  float height = texelFetch(uRows, ivec2(texel, ring * ${SLICES + 1} + row), 0).r;
  float age = slice == 0 ? 0.0 : float(slice) - 1.0 + uFlow;
  float s = (bucket + 0.5 - look.y) * STEP_S;
  float end = smoothstep(0.0, 0.16, 3.03 - abs(s));
  height *= end * mix(uFade[ring].y, 1.0, step(age, uFade[ring].x));
  height *= smoothstep(0.0, 1.0, float(${SLICES}) - age);
  float lift = 0.0;
  for (int index = 0; index < 8; index++) {
    vec4 wave = uWave[index];
    if (int(wave.x) != ring) continue;
    float away = abs(s - wave.y) - (wave.z - age * 0.012) * 2.6;
    lift += wave.w * exp(-away * away * 26.0) * exp(-wave.z * 1.9);
  }
  float raw = height;
  height = trim(height * height * 0.62 + height * 0.06 + lift * (0.25 + height) * end) * tall(k) * stand(look.z);
  if (raw < 0.004) { gl_Position = vec4(2.0); return; }
  vec3 corner = CORNER[gl_VertexID];
  vec3 normal = NORMAL[gl_VertexID / 6];
  float deep = slice == 0 ? 1.0 : float(uStep);
  float z = WIDTH * 0.5 - age * SLICE_Z - SLICE_Z * 0.5 * deep;
  bool hovered = uHover.x == float(ring) && uHover.y == bucket;
  float halfWidth = STEP_S * (hovered ? 0.95 : 0.4);
  vec3 position = bend(s + corner.x * halfWidth, corner.y * height, z + corner.z * SLICE_Z * 0.42 * deep, k);
  float angle = s * k;
  vec3 turned = vec3(normal.x * cos(angle) + normal.y * sin(angle), normal.y * cos(angle) - normal.x * sin(angle), normal.z);
  vec4 world = uModel[ring] * vec4(position, 1.0);
  vec3 facing = normalize(mat3(uModel[ring]) * turned);
  float key = max(0.0, dot(facing, normalize(vec3(-0.35, 0.8, 0.55))));
  float rim = max(0.0, dot(facing, normalize(vec3(0.8, 0.1, 0.35))));
  float fresh = exp(-age * 0.085);
  float up = corner.y;
  float light = mix(0.05, 1.0, up * up) * (0.26 + 0.74 * key + 0.34 * rim);
  light *= mix(0.24, 1.0, fresh) * mix(0.5, 1.3, smoothstep(0.15, 0.9, raw));
  vec3 tint = mix(TINT[0], TINT[1], look.w);
  vColor = tint * light * look.z;
  if (hovered) vColor = mix(vColor, mix(tint, vec3(1.0), 0.45) * (0.5 + 0.75 * up) * mix(0.55, 1.0, fresh), 0.92);
  if (slice == 0) vColor += tint * 0.12 * up * look.z;
  vFog = smoothstep(-${FOG_FROM}, -${FOG_TO}, world.z);
  if (uPick > 0.5) {
    vColor = vec3(float(ring + 1), float(column), float(slice)) / 255.0;
    vFog = 1.0;
  }
  gl_Position = uProjection * world;
}`

/** The band each book stands on, with its front edge lit, so a thin book still reads as a ring. */
export const BAND_VERTEX = `#version 300 es
precision highp float;
${BEND}
uniform float uPick;
out vec3 vColor;
out float vFog;
const vec2 CORNER[6] = vec2[6](vec2(0,0),vec2(1,0),vec2(1,1),vec2(0,0),vec2(1,1),vec2(0,1));
void main() {
  int segment = gl_InstanceID % ${BAND_SEGMENTS};
  int ring = gl_InstanceID / ${BAND_SEGMENTS};
  vec4 look = uRing[ring];
  vec2 corner = CORNER[gl_VertexID % 6];
  bool isEdge = gl_VertexID >= 6;
  float s = ((float(segment) + corner.x) / ${BAND_SEGMENTS}.0 - 0.5) * STEP_S * ${COLUMNS}.0;
  float z = isEdge ? WIDTH * 0.5 : WIDTH * (corner.y - 0.5);
  float high = isEdge ? corner.y * 0.018 - 0.012 : -0.004;
  vec4 world = uModel[ring] * vec4(bend(s, high, z, look.x), 1.0);
  vec3 tint = look.w > 0.5 ? vec3(0.592, 0.988, 0.894) : vec3(0.925, 0.922, 0.91);
  float end = smoothstep(3.03, 2.7, abs(s));
  vColor = tint * (isEdge ? 0.5 : 0.045 + 0.05 * corner.y) * mix(0.35, 1.0, end) * look.z * (1.0 + 7.0 * max(0.0, look.z - 1.0) * (isEdge ? 0.3 : 1.0)) * (1.0 - uPick);
  vFog = smoothstep(-${FOG_FROM}, -${FOG_TO}, world.z);
  gl_Position = uProjection * world;
}`

export const TRADE_VERTEX = `#version 300 es
precision highp float;
${BEND}
layout(location = 0) in vec4 aTrade; // ring, column, age in slices, dollars as height
layout(location = 1) in vec2 aSide; // buy 1 or sell 0, seconds since the trade
out vec3 vColor;
out float vFog;
${BOX}
void main() {
  int ring = int(aTrade.x);
  vec4 look = uRing[ring];
  float s = (aTrade.y + 0.5 - look.y) * STEP_S;
  float age = aTrade.z;
  float seconds = aSide.y;
  float spring = 1.0 + 0.55 * exp(-seconds * 5.0) * cos(seconds * 15.0);
  float grow = min(1.0, seconds * 14.0);
  float height = trim((0.26 + aTrade.w * aTrade.w * 0.44) * spring * grow) * tall(look.x) * stand(look.z) * smoothstep(0.0, 3.0, float(${SLICES}) - age);
  vec3 corner = CORNER[gl_VertexID];
  float z = WIDTH * 0.5 - age * SLICE_Z - SLICE_Z * 0.5 + 0.004;
  vec3 position = bend(s + corner.x * STEP_S * 0.95, corner.y * height, z + corner.z * SLICE_Z * 1.1, look.x);
  vec4 world = uModel[ring] * vec4(position, 1.0);
  vec3 color = aSide.x > 0.5 ? vec3(0.18, 0.80, 0.55) : vec3(1.0, 0.33, 0.40);
  float face = gl_VertexID < 6 ? 1.0 : 0.72;
  vColor = color * face * mix(0.35, 1.0, corner.y) * (0.72 + 0.6 * exp(-seconds * 0.6)) * min(1.0, look.z);
  vFog = 1.0;
  gl_Position = uProjection * world;
}`

export const SPARK_VERTEX = `#version 300 es
precision highp float;
${BEND}
uniform float uPixel;
layout(location = 0) in vec4 aFrom; // ring, column, seconds, height at birth
layout(location = 1) in vec4 aSeed; // spread along price, along time, speed, side
out vec4 vSpark;
void main() {
  int ring = int(aFrom.x);
  vec4 look = uRing[ring];
  float seconds = aFrom.z;
  float life = 1.0 - seconds / 1.5;
  if (life <= 0.0) { gl_Position = vec4(2.0); return; }
  float s = (aFrom.y + 0.5 - look.y) * STEP_S;
  float travel = 1.0 - exp(-seconds * 2.4);
  vec3 position = bend(s + aSeed.x * travel, (aFrom.w + aSeed.z * travel) * uBar.y, WIDTH * 0.5 + aSeed.y * travel, look.x);
  vec4 world = uModel[ring] * vec4(position, 1.0);
  gl_Position = uProjection * world;
  gl_PointSize = uPixel * (1.2 + 2.2 * life) * ${DISTANCE.toFixed(1)} / -world.z;
  vSpark = vec4(aSeed.w > 0.5 ? vec3(0.24, 0.92, 0.64) : vec3(1.0, 0.40, 0.46), life * life * min(1.0, look.z));
}`

export const SOLID_FRAGMENT = `#version 300 es
precision highp float;
in vec3 vColor;
in float vFog;
out vec4 outColor;
void main() { outColor = vec4(vColor * vFog, 1.0); }`
export const SPARK_FRAGMENT = `#version 300 es
precision mediump float;
in vec4 vSpark;
out vec4 outColor;
void main() {
  float edge = smoothstep(0.5, 0.3, length(gl_PointCoord - 0.5));
  outColor = vec4(vSpark.rgb * vSpark.a * edge, vSpark.a * edge);
}`
