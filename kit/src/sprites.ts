/** 2D helpers for canvas-based games. Draw procedural pixel-art sprites and tilemaps without image files. */
export function makeSprite(rows: string[], palette: Record<string, string>, scale = 4): HTMLCanvasElement {
  const h = rows.length, w = Math.max(...rows.map(r => r.length)), c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale; const x = c.getContext('2d')!; x.imageSmoothingEnabled = false;
  rows.forEach((r, y) => [...r].forEach((ch, i) => { const col = palette[ch]; if (col) { x.fillStyle = col; x.fillRect(i * scale, y * scale, scale, scale); } })); return c;
}
export class Tilemap { constructor(public cols: number, public rows: number, public tile: number, public data: number[]) {} get(x: number, y: number): number { return x < 0 || y < 0 || x >= this.cols || y >= this.rows ? 1 : this.data[y * this.cols + x]; } solidAt(px: number, py: number): boolean { return this.get(Math.floor(px / this.tile), Math.floor(py / this.tile)) > 0; } }
