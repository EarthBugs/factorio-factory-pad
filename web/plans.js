import { art } from "./atlas.js";
import { language } from "./locale.js";
import { problem } from "./station.js";

const tr = (zh, en) => (language === "zh" ? zh : en);
const $ = (id) => document.getElementById(id);
function element(type, cls, text) {
  const node = document.createElement(type);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}

// A directory token represents the exact inventory and each enclosing book.
// Navigation and save requests never accept client-provided inventory paths.
export class Plans {
  constructor(api, modal, notice, review) {
    this.api = api;
    this.modal = modal;
    this.notice = notice;
    this.review = review;
    this.run = 0;
    $("bookUp").onclick = () => this.request("up");
    $("planPrev").onclick = () => this.request("list", { page: this.folder.page - 1 });
    $("planNext").onclick = () => this.request("list", { page: this.folder.page + 1 });
    $("bookAdd").onclick = () => {
      this.edit(true);
      $("bookName").focus();
    };
    $("bookCancel").onclick = () => this.edit(false);
    $("bookForm").onsubmit = (e) => {
      e.preventDefault();
      this.request("newBook", { id: $("bookName").value.trim() });
    };
    $("planSave").onsubmit = (e) => {
      e.preventDefault();
      if (!this.destination || !this.folder || this.busy) return;
      this.request("store", { id: $("planName").value.trim() });
    };
  }
  edit(open) {
    $("bookForm").hidden = !open;
    $("bookName").value = "";
    $("bookAdd").hidden = open;
    $("planSave").hidden = open || !this.destination;
  }
  close() {
    this.run++;
    this.folder = null;
    this.busy = false;
    this.destination = null;
  }
  open(token, source) {
    this.close();
    this.destination = token ? { token, source } : null;
    $("plans").querySelector("h2").textContent = token
      ? tr("存为蓝图", "Save blueprint")
      : tr("背包蓝图", "Backpack");
    $("planName").value = "";
    $("planPath").querySelector("strong").textContent = tr("背包", "Backpack");
    $("bookUp").hidden = $("planPages").hidden = true;
    this.edit(false);
    $("planList").textContent = tr("读取中…", "Loading…");
    this.modal("plans");
    this.request("root");
  }
  async request(mode, fields = {}) {
    if (this.busy) return;
    const run = this.run,
      folder = this.folder,
      dest = this.destination;
    this.busy = true;
    this.lock(true);
    try {
      let result;
      if (mode === "store") {
        if (dest.token !== this.review.data?.token || this.review.mode !== "copy") throw Error("changed");
        result = await this.api.ask("store", {
          gui: dest.token,
          mode: dest.source,
          gesture: folder.token,
          ...fields,
        });
      } else {
        result = await this.api.ask("plans", { gui: folder?.token, mode, ...fields });
      }
      if (run !== this.run) return;
      if (result.used || result.stored) {
        if (result.stored || this.review.item !== "blueprint" || this.review.rev === this.beforeUse) {
          this.review.reset();
          this.review.item = null;
          this.review.map.invalidate();
        }
        this.modal("");
        if (result.stored)
          this.notice(
            tr("已保存到", "Saved in ") +
              (folder.depth ? folder.folder || tr("蓝图簿", "Book") : tr("背包", "backpack"))
          );
        return;
      }
      this.folder = result;
      this.edit(false);
      this.render();
    } catch (err) {
      if (run !== this.run) return;
      const msg =
        {
          backpack: tr("当前角色没有可用背包", "No available character inventory"),
          full: tr("背包或蓝图簿已满", "Backpack or book is full"),
          "empty-plan": tr("这张蓝图还是空的", "This blueprint is empty"),
          changed: tr("选区或物品已变化，请重新选择", "The selection or inventory changed. Select again."),
        }[err.message] || problem(err.message);
      if (!folder || err.message === "changed") {
        this.folder = null;
        this.edit(false);
        const retry = element("button", "", tr("重新读取背包", "Refresh backpack"));
        retry.onclick = () => this.request("root");
        $("planList").replaceChildren(element("p", "", msg), retry);
        $("planPages").hidden = true;
      } else this.notice(msg);
    } finally {
      if (run === this.run) {
        this.busy = false;
        this.lock(false);
      }
    }
  }
  lock(busy) {
    for (const id of ["planPath", "planList", "planPages", "bookForm", "planSave"]) {
      $(id).inert = busy || (!this.folder && id !== "planList");
    }
    $("plans").setAttribute("aria-busy", String(busy));
  }
  render() {
    const f = this.folder;
    const list = $("planList");
    $("bookUp").hidden = !f.depth;
    const label = f.depth ? f.folder || tr("蓝图簿 ", "Book ") + f.slot : tr("背包", "Backpack");
    $("planPath").querySelector("strong").textContent = f.depth > 1 ? "… / " + label : label;
    $("planPages").hidden = f.page === 0 && f.last;
    $("planPrev").disabled = f.page === 0;
    $("planNext").disabled = f.last;
    $("planPages").querySelector("span").textContent = f.page + 1 + " / " + Math.ceil(f.total / 24);
    list.replaceChildren();
    const rows = Object.values(f.rows || {});
    for (const row of rows) {
      const { book, slot, usable } = row;
      const line = element("div", "planRow");
      line.dataset.slot = slot;
      const name = row.label || (book ? tr("蓝图簿 ", "Book ") : tr("蓝图 ", "Blueprint ")) + slot;
      const body = element("div", "planText");
      body.append(element("strong", "", name));
      const count = book
        ? tr(row.count + " 个槽位", row.count + " slots") + (row.active ? " · " + row.active : "")
        : !usable
          ? tr("空白蓝图", "Blank blueprint")
          : row.tiles
            ? tr(row.tiles + " 块地砖", row.tiles + " tiles")
            : tr(row.count + " 个物体", row.count + " objects");
      body.append(element("small", "", count));
      const icons = element("div", "planIcons");
      for (const icon of Object.values(row.icons || {})) icons.append(art(icon.id, icon.kind));
      const canOpen = book || (!this.destination && usable);
      const item = element(canOpen ? "button" : "div", "planItem");
      item.append(art(book ? "blueprint-book" : "blueprint", "item"), body);
      if (icons.childElementCount) item.append(icons);
      if (book) item.append(element("b", "", "›"));
      const use = () => {
        this.beforeUse = this.review.rev;
        this.request("use", { button: slot });
      };
      if (canOpen) item.onclick = book ? () => this.request("open", { button: slot }) : use;
      line.append(item);
      if (!this.destination && usable) {
        const go = element("button", "planUse", book ? tr("用当前页", "Use page") : tr("使用", "Use"));
        go.onclick = use;
        line.append(go);
      }
      list.append(line);
    }
    if (!rows.length)
      list.append(
        element(
          "p",
          "",
          this.destination
            ? tr("这里没有蓝图。可以直接保存，也可以再建一本蓝图簿。", "Save here or create a book first.")
            : tr(
                "这里没有蓝图。选中地图上的物体，点「复制」再点「存为蓝图」。",
                "Select objects on the map, choose Copy, then Save blueprint."
              )
        )
      );
    list.scrollTop = 0;
  }
}
