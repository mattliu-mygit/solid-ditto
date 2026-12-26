import { fireEvent, screen, within } from "@testing-library/dom";
import { createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { squarify, Treemap, type Rect, type TreemapTile } from "./Treemap";
import { axeViolations, render } from "../test/render";

const gib = (value: number) => `${value} GiB`;
const TILES: TreemapTile[] = [
  { id: "target", label: "widgets/target", value: 150, tone: "danger", detail: "Can be deleted" },
  { id: "uv", label: ".cache/uv", value: 20, tone: "danger", detail: "Can be deleted" },
  { id: "sessions", label: ".codex/sessions", value: 6, tone: "warning", detail: "Check first" },
  { id: "photos", label: "Pictures", value: 90 },
  { id: "tiny", label: ".npm/_logs", value: 0.2 },
];

describe("squarify", () => {
  const box: Rect = { x: 0, y: 0, w: 600, h: 200 };
  const overlap = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6;

  it("gives each value an area in proportion to it, inside the box, with no two overlapping, in the order given", () => {
    const values = [6, 150, 20, 90, 3];
    const rects = squarify(values, box);
    const total = values.reduce((a, b) => a + b, 0);
    rects.forEach((r, i) => {
      expect(r.w * r.h).toBeCloseTo((values[i] / total) * box.w * box.h, 6);
      expect(r.x).toBeGreaterThanOrEqual(-1e-9);
      expect(r.y).toBeGreaterThanOrEqual(-1e-9);
      expect(r.x + r.w).toBeLessThanOrEqual(box.w + 1e-6);
      expect(r.y + r.h).toBeLessThanOrEqual(box.h + 1e-6);
    });
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect({ i, j, overlap: overlap(rects[i], rects[j]) }).toEqual({ i, j, overlap: false });
    // The largest starts at the corner, along the short side.
    expect(rects[1]).toMatchObject({ x: 0, y: 0, h: 200 });
  });

  it("keeps tiles closer to square than slicing would", () => {
    const rects = squarify([10, 10, 10, 10, 10, 10], box);
    const worst = Math.max(...rects.map((r) => Math.max(r.w / r.h, r.h / r.w)));
    // Six equal slices of 600 × 200 would be 100 × 200 (2:1) at best; strips 600 × 33 would be 18:1.
    expect(worst).toBeLessThanOrEqual(2);
  });

  it("gives a value of 0 or less an empty rectangle and lays out the rest", () => {
    const rects = squarify([0, 5, -1, 5], box);
    expect(rects[0].w * rects[0].h).toBe(0);
    expect(rects[2].w * rects[2].h).toBe(0);
    expect(rects[1].w * rects[1].h + rects[3].w * rects[3].h).toBeCloseTo(600 * 200, 6);
  });
});

describe("Treemap", () => {
  it("names each tile by its label, value, and detail, writes labels only on tiles large enough, and calls onSelect on a click", async () => {
    const onSelect = vi.fn();
    render(() => <Treemap label="Disk map" tiles={TILES} format={gib} onSelect={onSelect} legend={[{ tone: "danger", label: "Can be deleted" }, { tone: "warning", label: "Check first" }, { tone: "neutral", label: "In use or not labeled" }]} />);
    const map = screen.getByRole("group", { name: "Disk map" });
    const tiles = within(map).getAllByRole("button");
    // Largest first, so Tab and a screen reader meet them in that order.
    expect(tiles.map((tile) => tile.getAttribute("aria-label"))).toEqual([
      "widgets/target 150 GiB · Can be deleted",
      "Pictures 90 GiB",
      ".cache/uv 20 GiB · Can be deleted",
      ".codex/sessions 6 GiB · Check first",
      ".npm/_logs 0.2 GiB",
    ]);
    expect(tiles[0]).toHaveAttribute("data-tone", "danger");
    expect(tiles[1]).toHaveAttribute("data-tone", "neutral");
    expect(tiles[3]).toHaveAttribute("data-tone", "warning");
    expect(tiles[0]).toHaveTextContent("widgets/target 150 GiB · Can be deleted");
    // A label cut short reads in full in the tooltip.
    expect(tiles.map((tile) => tile.getAttribute("title"))).toEqual(tiles.map((tile) => tile.getAttribute("aria-label")));
    // 0.2 of 266.2 of 600 × 210 pixels is about 95 square pixels: too small for any words.
    expect(tiles[4]).toHaveTextContent("");
    fireEvent.click(tiles[2]);
    expect(onSelect).toHaveBeenCalledWith("uv");
    expect(screen.getByRole("list")).toHaveTextContent("Can be deletedCheck firstIn use or not labeled");
    expect(await axeViolations()).toEqual([]);
  });

  it("is one Tab stop that the arrow keys, Home, and End move through, starting at the selected tile", () => {
    render(() => <Treemap label="Disk map" tiles={TILES} format={gib} selected="uv" />);
    const tile = (name: RegExp) => screen.getByRole("button", { name });
    const stops = () => screen.getAllByRole("button").filter((b) => b.tabIndex === 0);
    expect(stops()).toEqual([tile(/^\.cache\/uv/)]);
    expect(tile(/^\.cache\/uv/)).toHaveAttribute("aria-current", "true");
    // target fills the left side; the rest sit to its right.
    tile(/^widgets/).focus();
    fireEvent.keyDown(tile(/^widgets/), { key: "ArrowRight" });
    flush();
    expect(document.activeElement).not.toBe(tile(/^widgets/));
    expect(document.activeElement?.getAttribute("aria-label")).not.toMatch(/^widgets/);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    flush();
    expect(document.activeElement).toBe(tile(/^widgets/));
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    flush();
    expect(document.activeElement).toBe(tile(/^\.npm/));
    expect(stops()).toEqual([tile(/^\.npm/)]);
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    flush();
    expect(document.activeElement).toBe(tile(/^widgets/));
    // Nothing is left of the leftmost tile: the focus stays.
    fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
    flush();
    expect(document.activeElement).toBe(tile(/^widgets/));
  });

  it("stripes a busy tile with its words, keeping its element and the focus as the words change", () => {
    const [percent, setPercent] = createSignal(41);
    render(() => <Treemap label="Disk map" tiles={TILES.map((t) => (t.id === "target" ? { ...t, busy: `Cleaning ${percent()}%` } : t))} format={gib} />);
    const busy = screen.getByRole("button", { name: "widgets/target 150 GiB · Cleaning 41%, Can be deleted" });
    expect(busy).toHaveAttribute("data-busy");
    expect(busy).toHaveTextContent("150 GiB · Cleaning 41%");
    busy.focus();
    setPercent(42);
    flush();
    expect(busy).toHaveAttribute("aria-label", "widgets/target 150 GiB · Cleaning 42%, Can be deleted");
    expect(document.activeElement).toBe(busy);
    expect(screen.getByRole("button", { name: /^Pictures/ })).not.toHaveAttribute("data-busy");
  });

  it("draws one level of children as a named group under its label, the group's unclaimed value as a plain block", async () => {
    const onSelect = vi.fn();
    render(() => (
      <Treemap
        label="Disk map"
        format={gib}
        onSelect={onSelect}
        tiles={[
          { id: "repos", label: "repos", value: 200, children: [{ id: "a", label: "a/target", value: 150, tone: "danger" }, { id: "b", label: "b/node_modules", value: 30 }] },
          { id: "cache", label: ".cache", value: 50, tone: "warning" },
        ]}
      />
    ));
    const group = screen.getByRole("group", { name: "repos, 200 GiB" });
    expect(group).toHaveTextContent("repos · 200 GiB");
    // The group's label is cut to its width; the tooltip has it whole.
    expect(group.querySelector(".dt-treemap-group-label")).toHaveAttribute("title", "repos · 200 GiB");
    const [a, b] = within(group).getAllByRole("button");
    expect(a).toHaveAccessibleName("a/target 150 GiB");
    expect(b).toHaveAccessibleName("b/node_modules 30 GiB");
    // The group isn't a tile; its children are, after it in Tab order the cache tile.
    expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["a/target 150 GiB", "b/node_modules 30 GiB", ".cache 50 GiB"]);
    // 180 of the group's 200 is drawn; its children's areas are 150 and 30 of its 200.
    const area = (el: HTMLElement) => (parseFloat(el.style.width) * parseFloat(el.style.height)) / 10_000;
    expect(area(a) / area(b)).toBeCloseTo(5, 6);
    expect(area(a) + area(b)).toBeLessThan(0.9 * 1.0001);
    // The other 20 of 200 is a gray block, hidden from screen readers.
    const rest = group.querySelector<HTMLElement>(".dt-treemap-rest")!;
    expect(rest).toHaveAttribute("aria-hidden", "true");
    expect(area(rest) / area(b)).toBeCloseTo(20 / 30, 6);
    fireEvent.click(b);
    expect(onSelect).toHaveBeenCalledWith("b");
    expect(await axeViolations()).toEqual([]);
  });
});
