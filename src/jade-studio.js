import {
  DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType, LinearFilter, RGBAFormat, Vector3,
} from 'three';

const W = 512, H = 256;
const UP = new Vector3(0, 1, 0);

function softbox(direction, halfWidth, halfHeight, brightness, feather) {
  const n = new Vector3(...direction).normalize();
  const horizontal = new Vector3().crossVectors(UP, n).normalize();
  const vertical = new Vector3().crossVectors(n, horizontal);
  const edge = (v, half) => {
    const t = Math.min(1, Math.max(0, (half - Math.abs(v)) / feather));
    return t * t * (3 - 2 * t);
  };
  return d => {
    const depth = d.dot(n);
    return depth > 0 ? brightness * edge(d.dot(horizontal) / depth, halfWidth) *
      edge(d.dot(vertical) / depth, halfHeight) : 0;
  };
}

let pixels;
function studioPixels() {
  if (pixels) return pixels;
  const lamps = [
    softbox([-.73, .11, .68], .105, 1.11, 6.6, .027),
    softbox([-.18, .76, .66], 1.11, .127, 5.5, .045),
    softbox([.67, -.28, .68], .125, .93, 1.12, .105),
    softbox([-.51, .59, -.62], .71, .51, .75, .51),
  ];
  pixels = new Float32Array(W * H * 4);
  const direction = new Vector3();
  for (let y = 0; y < H; y++) {
    const latitude = ((y + .5) / H - .5) * Math.PI;
    for (let x = 0; x < W; x++) {
      const longitude = ((x + .5) / W - .5) * Math.PI * 2;
      direction.set(Math.cos(longitude) * Math.cos(latitude), Math.sin(latitude), Math.sin(longitude) * Math.cos(latitude));
      const brightness = lamps.reduce((sum, lamp) => sum + lamp(direction), 0);
      const room = .115 + .26 * Math.max(0, .31 + .54 * direction.y - .36 * direction.x);
      const bounce = .22 * Math.max(0, -direction.z);
      const i = (y * W + x) * 4;
      pixels[i] = room + brightness + bounce * .52;
      pixels[i + 1] = room * 1.035 + brightness * .985 + bounce;
      pixels[i + 2] = room * .99 + brightness * .95 + bounce * .68;
      pixels[i + 3] = 1;
    }
  }
  return pixels;
}

export function jadeEnvironment() {
  const texture = new DataTexture(Uint16Array.from(studioPixels(), DataUtils.toHalfFloat), W, H, RGBAFormat, HalfFloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function lightJade(material) {
  material.onBeforeCompile = program => {
    // Approximate the front softbox on a round tube without a second ghost stripe.
    program.fragmentShader = program.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 jadeNormal = normalize(normal);
      vec3 jadeView = normalize(vec3(.37, -.55, 1.0));
      float jadeKey = smoothstep(-.49, .75, dot(jadeNormal, normalize(vec3(-.74, .68, .47))));
      float jadeFace = smoothstep(.14, .94, jadeNormal.z);
      float jadeRim = pow(1.0 - clamp(dot(jadeView, jadeNormal), 0.0, 1.0), 2.3) * jadeKey;
      vec3 jadeBody = diffuseColor.rgb * vec3(.87, 1.01, .91)
          * (.25 + .65 * jadeKey + .12 * jadeFace) + jadeRim * vec3(.039, .066, .048);
      float jadeVolume = pow(max(0.0, jadeNormal.z), 4.6)
          * smoothstep(-.25, .35, jadeNormal.x - .17 * jadeNormal.y);
      jadeBody += jadeVolume * vec3(.090, .090, .087) + (1.0 - jadeFace) * vec3(.002, .014, .005);
      float jadeTilt = length(jadeNormal.xy);
      vec2 jadeSide = jadeNormal.xy / max(jadeTilt, .0001);
      float jadePanel = smoothstep(.018, .29, dot(jadeSide, vec2(-.83, .55)));
      float jadeOffset = abs(jadeTilt - mix(.085, .101, abs(jadeSide.x)));
      float jadeStrip = (1.0 - smoothstep(.030, .086, jadeOffset)) * jadePanel;
      float jadeHalo = (1.0 - smoothstep(.05, .23, jadeOffset)) * jadePanel;
      outgoingLight = mix(jadeBody, outgoingLight, .10)
          + vec3(.98, 1., .96) * (.272 * jadeStrip + .035 * jadeHalo);
      #include <opaque_fragment>
    `);
  };
}

export function jadeEnvironmentFile() {
  const data = studioPixels();
  const header = new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${H} +X ${W}\n`);
  const bytes = new Uint8Array(header.length + H * (4 + 4 * (W + W / 128)));
  const scanline = new Uint8Array(W * 4);
  bytes.set(header);
  let offset = header.length;
  for (let y = H - 1; y >= 0; y--) {
    bytes.set([2, 2, W >> 8, W & 255], offset); offset += 4;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, exponent = Math.floor(Math.log2(Math.max(data[i], data[i + 1], data[i + 2]))) + 1;
      const k = 256 / (2 ** exponent);
      for (let c = 0; c < 3; c++) scanline[c * W + x] = data[i + c] * k;
      scanline[3 * W + x] = exponent + 128;
    }
    // Literal Radiance RLE blocks keep the portable HDR file lossless apart from RGBE quantization.
    for (let i = 0; i < scanline.length; i += 128) {
      bytes[offset++] = 128;
      bytes.set(scanline.subarray(i, i + 128), offset); offset += 128;
    }
  }
  return bytes;
}
