// A 2D canvas made of plain pixels, for tests of code that cuts pictures up at runtime: just
// drawImage (unscaled), getImageData, createImageData and putImageData, with real results.
class PixelContext {
  constructor(canvas) {
    this.canvas = canvas;
  }

  drawImage(source, sx, sy, w, h, dx, dy) {
    const from = source.pixels ? { w: source.width, px: source.pixels() } : source;
    const to = this.canvas.pixels();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = from.px[(sy + y) * from.w + sx + x];
        if (c) to[(dy + y) * this.canvas.width + dx + x] = c;
      }
  }

  createImageData(width, height) {
    return { width, height, data: new Uint8ClampedArray(width * height * 4) };
  }

  getImageData(x, y, width, height) {
    const out = this.createImageData(width, height);
    const to = new Uint32Array(out.data.buffer);
    const from = this.canvas.pixels();
    for (let row = 0; row < height; row++)
      for (let col = 0; col < width; col++)
        to[row * width + col] = from[(y + row) * this.canvas.width + x + col];
    return out;
  }

  putImageData(image, x, y) {
    const from = new Uint32Array(image.data.buffer);
    const to = this.canvas.pixels();
    for (let row = 0; row < image.height; row++)
      to.set(
        from.subarray(row * image.width, (row + 1) * image.width),
        (y + row) * this.canvas.width + x,
      );
  }
}

export class PixelCanvas {
  constructor(width = 1, height = 1) {
    this.width = width;
    this.height = height;
  }

  pixels() {
    if (this._px?.length !== this.width * this.height)
      this._px = new Uint32Array(this.width * this.height);
    return this._px;
  }

  getContext() {
    return (this._ctx ||= new PixelContext(this));
  }
}

/** A `document` that only makes pixel canvases. Returns those it made. */
export function installPixelDocument(vi) {
  const made = [];
  vi.stubGlobal('document', {
    createElement: () => {
      const canvas = new PixelCanvas();
      made.push(canvas);
      return canvas;
    },
  });
  return made;
}
