// Draws an image as on an EGA display: large pixels in 16 colours, mixed with a dot pattern

const palette = [
  [0, 0, 0],
  [0, 0, 170],
  [0, 170, 0],
  [0, 170, 170],
  [170, 0, 0],
  [170, 0, 170],
  [170, 85, 0],
  [170, 170, 170],
  [85, 85, 85],
  [85, 85, 255],
  [85, 255, 85],
  [85, 255, 255],
  [255, 85, 85],
  [255, 85, 255],
  [255, 255, 85],
  [255, 255, 255],
];
const pattern = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];
const pixel = 3;

const nearest = (r: number, g: number, b: number) => {
  let best = palette[0];
  let shortest = Infinity;
  for (const color of palette) {
    const distance = (r - color[0]) ** 2 + (g - color[1]) ** 2 + (b - color[2]) ** 2;
    if (distance < shortest) {
      shortest = distance;
      best = color;
    }
  }
  return best;
};

export const drawEga = (canvas: HTMLCanvasElement, image: HTMLImageElement) => {
  const width = Math.ceil(image.clientWidth / pixel);
  const height = Math.ceil(image.clientHeight / pixel);
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;

  // Same crop as object-fit: cover
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const [w, h] = [image.naturalWidth * scale, image.naturalHeight * scale];
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);

  const pixels = context.getImageData(0, 0, width, height);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4) % width;
    const y = Math.floor(i / 4 / width);
    const dot = ((pattern[y % 4][x % 4] + 0.5) / 16 - 0.5) * 110;
    // Stronger colours and more light bring out more of the palette
    const grey = (data[i] + data[i + 1] + data[i + 2]) / 3;
    const adjust = (value: number) => (grey + (value - grey) * 1.6) * 1.25 + 8 + dot;
    data.set(nearest(adjust(data[i]), adjust(data[i + 1]), adjust(data[i + 2])), i);
  }
  context.putImageData(pixels, 0, 0);
};
