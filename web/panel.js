// Panning a machine window moves the image on the device. It must never move
// the world behind the panel. Anchors are fractions of the visible stage.
export class PanelView {
  constructor() {
    this.reset();
  }
  reset(full = false) {
    this.full = full;
    this.cx = 0.5;
    this.cy = full ? 0.5 : 0.46;
    this.zoom = 1;
    this.base = null;
  }
  layout(w, h, imageWidth, imageHeight, game) {
    this.w = w;
    this.h = h;
    const k = imageWidth / game.w;
    const density = game.density || 1;
    this.fit = Math.min(w / imageWidth, h / imageHeight);
    const nativeWidth = (game.gui === 3 ? 440 : 735) * k * density;
    const nativeHeight = (game.gui === 3 ? 380 : 385) * k * density;
    // A landscape phone starts with the whole machine panel in view. On a
    // narrow screen favour legible slots, then allow sliding to either side.
    this.focus = Math.max(this.fit, Math.min(Math.max(w, h * 0.9) / nativeWidth, h / nativeHeight));
    const reference = this.full ? this.fit : this.focus;
    this.maximum = Math.max(this.fit, 4 / k);
    this.factor = Math.max(this.fit, Math.min(this.maximum, reference * this.zoom));
    this.zoom = this.factor / reference;
    this.width = imageWidth * this.factor;
    this.height = imageHeight * this.factor;
    const constrain = (v, extent, view) => {
      if (extent <= view) return 0.5;
      const edge = view / (2 * extent);
      return Math.min(1 - edge, Math.max(edge, v));
    };
    this.cx = constrain(this.cx, this.width, w);
    this.cy = constrain(this.cy, this.height, h);
    return {
      width: this.width,
      height: this.height,
      left: w * 0.5 + (0.5 - this.cx) * this.width,
      top: h * 0.5 + (0.5 - this.cy) * this.height,
    };
  }
  move(view) {
    if (!this.width || !this.height) return;
    if (!this.base || this.base.id !== view.gesture) {
      this.base = {
        id: view.gesture,
        zoom: this.zoom,
        x: this.cx + ((view.ax - 0.5) * this.w) / this.width,
        y: this.cy + ((view.ay - 0.5) * this.h) / this.height,
      };
    }
    const previous = this.zoom;
    this.zoom = this.base.zoom * view.scale;
    const ratio = Math.min(
      this.maximum / this.factor,
      Math.max(this.fit / this.factor, this.zoom / previous)
    );
    this.cx = this.base.x - ((view.x - 0.5) * this.w) / (this.width * ratio);
    this.cy = this.base.y - ((view.y - 0.5) * this.h) / (this.height * ratio);
  }
}
