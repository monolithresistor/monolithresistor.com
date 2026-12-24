// Shows an image as if received with a bad antenna: snow, wobbling lines, interference and,
// every now and then, a short loss of signal. Parts of it turn into ASCII graphics, and so does
// the area around the mouse. Without WebGL the image itself stays visible.
//
// A wide image of several faces does not fit a narrow screen. There the picture changes from
// one face to the next every few seconds, as if the channel changed, with a loss of signal.

// From dark to bright
const ramp = ' .:-=+*#%@';

const vertexShader = `
attribute vec2 position;
varying vec2 point;
void main() {
  point = vec2(position.x, -position.y) * 0.5 + 0.5;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const fragmentShader = `
precision highp float;
#define GLYPHS ${ramp.length}.0
varying vec2 point;
uniform sampler2D image;
uniform sampler2D glyphs;
uniform vec2 pointer;
uniform vec2 size;
uniform vec2 crop;
uniform float focus;
uniform float cut;
uniform float time;

float random(vec2 seed) {
  vec3 p = fract(vec3(seed.xyx) * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float brightness(vec2 at) {
  // Same crop as object-fit: cover, around the face that is shown
  vec3 color = texture2D(image, (at - 0.5) * crop + vec2(focus, 0.5)).rgb;
  return (dot(color, vec3(0.3, 0.6, 0.1)) - 0.5) * 1.3 + 0.5;
}

void main() {
  float frame = floor(time * 24.0);
  float line = floor(point.y * size.y / 2.0);
  vec2 at = point;

  // A short loss of signal every few seconds
  float loss = max(cut, step(0.86, random(vec2(floor(time * 2.5), 7.0))));
  // A band of interference that moves slowly down
  float gap = abs(point.y - fract(time * 0.11) * 1.3 + 0.15);
  float band = smoothstep(0.09, 0.0, gap);

  at.x += (random(vec2(line, frame)) - 0.5) * (0.004 + 0.012 * loss + 0.05 * band);
  at.x += sin(point.y * 11.0 + time * 1.7) * 0.0025;
  at.x += band * 0.03;
  // Blocks of lines slip sideways
  float block = random(vec2(floor(point.y * 14.0), floor(frame / 3.0)));
  at.x += loss * step(0.6, block) * (block - 0.8) * 0.5;

  // Colours separate where the signal is weakest
  float split = 0.0015 + 0.012 * loss + 0.01 * band;
  vec3 color = vec3(brightness(at - vec2(split, 0.0)), brightness(at), brightness(at + vec2(split, 0.0)));

  float snow = random(floor(point * size / 2.0) + frame * 17.0);
  color = mix(color, vec3(snow), 0.24 + 0.2 * loss + 0.4 * band);
  // White streaks
  float streak = random(vec2(floor(point.x * size.x / 18.0) + frame * 3.0, line));
  color += step(0.9965 - 0.012 * loss - 0.03 * band, streak) * 0.7;

  // ASCII graphics in characters of 8 x 16 pixels
  vec2 character = vec2(8.0, 16.0);
  vec2 cell = floor(point * size / character);
  vec2 center = (cell + 0.5) * character;
  vec2 tile = floor(center / vec2(128.0, 96.0));
  float ascii = step(0.92 - 0.35 * loss, random(tile + floor(time * 0.9) * 5.0));
  ascii = max(ascii, step(length(center - pointer), 140.0));
  float shade = floor(clamp(brightness(center / size), 0.0, 0.99) * GLYPHS);
  vec2 inside = fract(point * size / character);
  float glyph = texture2D(glyphs, vec2((shade + inside.x) / GLYPHS, inside.y)).r;
  // The bright ANSI colours when the signal is lost
  vec3 ansi = 0.35 + 0.65 * step(0.5, vec3(random(tile + 1.0), random(tile + 2.0), random(tile + 3.0)));
  color = mix(color, glyph * mix(vec3(0.95), ansi, loss), ascii);

  color *= 0.86 + 0.14 * sin(point.y * size.y * 1.5708);
  color *= smoothstep(1.0, 0.88, point.y);
  gl_FragColor = vec4(color, 1.0);
}`;

const drawGlyphs = () => {
  const canvas = document.createElement('canvas');
  canvas.width = ramp.length * 8;
  canvas.height = 16;
  const context = canvas.getContext('2d')!;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = '#fff';
  context.font = '20px VT323, monospace';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  Array.from(ramp).forEach((glyph, i) => context.fillText(glyph, i * 8 + 4, 8));
  return canvas;
};

/** How long a face is shown, and how long the signal is lost around the change, in seconds */
const TURN = 6;
const CUT = 0.2;

/**
 * @param faces Where the faces are in the image, from 0 at its left edge to 1 at its right
 *   edge. They are shown in turn where less than half of the width of the image fits.
 */
export const badSignal = async (canvas: HTMLCanvasElement, image: HTMLImageElement, faces: number[] = []) => {
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false });
  if (!gl) {
    return;
  }
  try {
    await Promise.all([image.decode(), document.fonts.load('20px VT323')]);
  } catch {
    return;
  }

  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexShader],
    [gl.FRAGMENT_SHADER, fragmentShader],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    return;
  }
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  [image, drawGlyphs()].forEach((source, unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
  });

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [size, crop, time] = [uniform('size'), uniform('crop'), uniform('time')];
  const [focus, cut] = [uniform('focus'), uniform('cut')];
  // The first one shown is the face nearest the middle, which the image without WebGL shows too
  const middle = faces.reduce(
    (best, face, index) => (Math.abs(face - 0.5) < Math.abs(faces[best] - 0.5) ? index : best),
    0
  );
  gl.uniform1i(uniform('glyphs'), 1);
  const pointer = uniform('pointer');
  const movePointer = (x: number, y: number) => gl.uniform2f(pointer, x, y);
  movePointer(-999, -999);
  canvas.addEventListener('pointermove', ({ offsetX, offsetY }) => movePointer(offsetX, offsetY));
  canvas.addEventListener('pointerleave', () => movePointer(-999, -999));
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let visible = true;
  let request = 0;
  let previous = 0;

  const draw = (now: number) => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    const ratio = width / height / (image.naturalWidth / image.naturalHeight);
    gl.uniform2f(size, width, height);
    const shown = Math.min(ratio, 1);
    const seconds = (now / 1000) % 600;
    const turns = faces.length > 1 && shown < 0.5 && !still.matches;
    const face = turns ? (middle + Math.floor(seconds / TURN)) % faces.length : undefined;
    // The part of the image that is shown stays inside it
    const at = face === undefined ? 0.5 : Math.min(1 - shown / 2, Math.max(shown / 2, faces[face]));
    const since = seconds % TURN;
    gl.uniform2f(crop, shown, Math.min(1 / ratio, 1));
    gl.uniform1f(focus, at);
    gl.uniform1f(cut, turns && (since < CUT || since > TURN - CUT) ? 1 : 0);
    if (face === undefined) delete canvas.dataset.face;
    else canvas.dataset.face = String(face);
    gl.uniform1f(time, seconds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = (now: number) => {
    // 24 pictures a second is enough for a television
    if (now - previous > 40) {
      previous = now;
      draw(now);
    }
    request = requestAnimationFrame(loop);
  };
  const update = () => {
    cancelAnimationFrame(request);
    if (still.matches) {
      draw(0);
    } else if (visible) {
      request = requestAnimationFrame(loop);
    }
  };

  still.addEventListener('change', update);
  new ResizeObserver(update).observe(canvas);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }).observe(canvas);
};
