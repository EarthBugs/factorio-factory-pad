// Browser-only network pacing and measurements for the two packaged hosts.
// Keep real time and the game clock intact. Never change Windows network settings.
export async function paceConnection(page, { down, up, pps, rtt, cold }) {
  await page.addInitScript(
    ({ down, up, pps, rtt, cold }) => {
      window.shaped = cold;
      const now = () => performance.now();
      const encode = new TextEncoder();
      const size = (s) => (typeof s === "string" ? encode.encode(s).byteLength : s.size || s.byteLength);
      const traffic = (window.traffic = {
        tx: 0,
        rx: 0,
        pt: 0,
        pr: 0,
        video: 0,
        items: 0,
        maps: 0,
        bytes: 0,
        largest: 0,
        icons: 0,
      });
      window.lag = [];
      window.queueTrace = [];
      window.belts = [];
      let start = 0,
        inspection = 0;
      addEventListener(
        "pointerup",
        () => {
          start = now();
        },
        true
      );
      function pacer(speed, tx) {
        let end = 0,
          slot = 0;
        const queue = [];
        function flush() {
          const t = now() + 0.8;
          while (queue.length && queue[0].time <= t) queue.shift().fn();
          if (queue.length) setTimeout(flush, Math.max(1, queue[0].time - now()));
        }
        return (data, fn) => {
          const t = now(),
            n = size(data),
            packets = Math.ceil((n + 10) / 1200);
          traffic[tx ? "tx" : "rx"] += n;
          traffic[tx ? "pt" : "pr"] += packets;
          // Four packets may burst, but sustained traffic is constrained. Pace
          // after initial catalogue setup so steady state and taps are comparable.
          if (window.shaped && pps > 0) slot = Math.max(t - 4000 / pps, slot) + (packets * 1000) / pps;
          end = Math.max(t, end) + (1000 * n) / speed;
          queue.push({ time: Math.max(slot, end) + rtt / 2, fn });
          if (!tx && window.shaped && typeof data === "string") {
            const obj = JSON.parse(data);
            window.queueTrace.push([
              Math.round(t),
              obj?.data?.belts ? "belts" : obj.type,
              packets,
              Math.round(Math.max(0, slot - t)),
            ]);
          }
          if (queue.length === 1) setTimeout(flush, Math.max(0, queue[0].time - t));
        };
      }
      window.WebSocket = class extends WebSocket {
        constructor(...args) {
          super(...args);
          const inbound = pacer(down, false),
            outbound = pacer(up, true);
          this.send = (msg) => {
            const data = JSON.parse(msg);
            if (data.action === "inspect") inspection = data.frame;
            if (data.type === "atlas" && data.mode === "belts") traffic.items++;
            if (data.type === "atlas" && data.mode !== "belts") traffic.maps++;
            outbound(msg, () => {
              if (this.readyState === 1) super.send(msg);
            });
          };
          Object.defineProperty(this, "onmessage", {
            set: (handler) => {
              this.addEventListener("message", (e) =>
                inbound(e.data, () => {
                  if (typeof e.data !== "string") {
                    traffic.video++;
                    return;
                  }
                  const data = JSON.parse(e.data);
                  if (data.type === "icons") traffic.icons++;
                  if (data.type === "atlas" && data.data?.belts) {
                    const n = size(e.data);
                    traffic.bytes += n;
                    traffic.largest = Math.max(traffic.largest, n);
                    window.belts.push([now(), data.data.count, n, data.data.tick]);
                  }
                  handler.call(this, e);
                  if (data.type === "station" && data.request === inspection && data.data?.token) {
                    const elapsed = now() - start,
                      at = start;
                    inspection = 0;
                    requestAnimationFrame(() => {
                      if (document.querySelector("#station [data-kind]"))
                        window.lag.push([elapsed, now() - at, data.data.id]);
                    });
                  }
                })
              );
            },
          });
        }
      };
    },
    { down, up, pps, rtt, cold }
  );
}
