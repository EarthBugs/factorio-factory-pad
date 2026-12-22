// Loaded only by a client that explicitly selects streaming. Browser-native
// fragmented MP4 works on a LAN HTTP origin where WebCodecs may be unavailable.
export function canPlayAvc() {
  try {
    return !!(
      globalThis.MediaSource?.isTypeSupported?.('video/mp4; codecs="avc1.4d402a"') &&
      HTMLVideoElement.prototype.requestVideoFrameCallback
    );
  } catch {
    return false;
  }
}

export class AvcPlayback {
  constructor({ codec, fps }, present, fallback) {
    this.queue = [];
    this.first = null;
    this.latest = 0;
    this.buffer = null;
    this.closed = false;
    this.rate = fps;
    this.show = present;
    this.fallback = fallback;
    this.media = new MediaSource();
    this.video = document.createElement("video");
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.onerror = () => this.fail("video " + this.video.error?.code);
    this.media.onsourceopen = () => {
      if (this.closed || this.buffer) return;
      try {
        this.buffer = this.media.addSourceBuffer('video/mp4; codecs="' + codec + '"');
        this.buffer.onerror = () => this.fail("append");
        this.buffer.onupdateend = () => this.advance();
        this.advance();
      } catch (error) {
        this.fail(error.name);
      }
    };
    this.url = URL.createObjectURL(this.media);
    this.video.src = this.url;
    this.callback = this.video.requestVideoFrameCallback((time, meta) => this.paint(meta));
    this.video.play().catch((error) => this.fail(error.name));
    this.watch();
  }

  watch() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.fail("stalled"), 1400);
  }

  push(data, seq) {
    if (this.closed) return;
    if (this.first === null) this.first = seq;
    this.latest = seq;
    if (this.queue.length >= 18) return this.fail("backlog");
    this.queue.push(data);
    this.advance();
  }

  advance() {
    const b = this.buffer;
    if (this.closed || !b || b.updating) return;
    try {
      if (b.buffered.length) {
        const start = b.buffered.start(0);
        const end = b.buffered.end(b.buffered.length - 1);
        const delay = end - this.video.currentTime;
        if (delay > 0.23 && !this.video.seeking) this.video.currentTime = end - 2 / this.rate;
        if (this.latest % 5 === 0) {
          const speed = Math.max(1, Math.min(1.35, 1 + 5 * (delay - 1.4 / this.rate)));
          if (Math.abs(this.video.playbackRate - speed) > 0.02) this.video.playbackRate = speed;
        }
        if (this.video.currentTime - start > 6) {
          b.remove(0, this.video.currentTime - 3);
          return;
        }
      }
      if (this.queue.length) b.appendBuffer(this.queue.shift());
    } catch (error) {
      this.fail(error.name);
    }
  }

  paint(meta) {
    if (this.closed) return;
    try {
      const seq = Math.min(this.latest, this.first + Math.round(meta.mediaTime * this.rate));
      this.show(this.video, seq);
      this.watch();
      this.callback = this.video.requestVideoFrameCallback((time, frame) => this.paint(frame));
    } catch (error) {
      this.fail(error.name);
    }
  }

  fail(reason) {
    if (this.closed) return;
    console.warn("FactoryPad H.264 → JPEG", reason);
    this.close();
    this.fallback();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.queue.length = 0;
    clearTimeout(this.timer);
    this.media.onsourceopen = this.video.onerror = null;
    if (this.buffer) this.buffer.onupdateend = this.buffer.onerror = null;
    this.video.cancelVideoFrameCallback(this.callback);
    this.video.pause();
    this.video.removeAttribute("src");
    this.video.load();
    URL.revokeObjectURL(this.url);
  }
}
