import { createMemo, createSignal, createUniqueId, For, onSettled, Show } from "solid-js";
import { formatNumber } from "./common";

/** A tile's fill: red, amber, gray, or green, each a strong fill with dark labels in light mode. */
export type TreemapTone = "danger" | "warning" | "neutral" | "success";

export interface TreemapTile {
  id: string;
  label: string;
  /** Sets the tile's area. A tile with a value of 0 or less isn't drawn. */
  value: number;
  /** Default "neutral". A group with children draws no fill of its own. */
  tone?: TreemapTone;
  /** Words after the value, such as "Can be deleted", in the tile and its name. */
  detail?: string;
  /** Work running on the item, such as "Cleaning 41%": the tile is striped and shows these words in place of `detail`. */
  busy?: string;
  /**
   * One level of tiles inside this one, drawn as a group under its label. The group's `value` sets
   * its area and the children fill it in proportion to theirs; when they add up to less, the rest
   * is a plain gray block that isn't a tile. Children's own children are not drawn.
   */
  children?: TreemapTile[];
}

export interface TreemapProps {
  tiles: TreemapTile[];
  /** The map's accessible name, such as "Disk map". */
  label: string;
  /** Writes a value, such as 150 → "150 GiB". Default: the number. */
  format?: (value: number) => string;
  /** Called with a tile's id on a click, Enter, or Space. Groups are not tiles. */
  onSelect?: (id: string) => void;
  /** The id of the tile to mark as the current one, such as the row the page shows. */
  selected?: string;
  /** The map's height in pixels. Default 210. */
  height?: number;
  /** A key under the map: each tone's swatch beside its words. */
  legend?: { tone: TreemapTone; label: string }[];
  class?: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Squarified layout (Bruls, Huizing, and van Wijk, 2000): the largest values first, laid in rows
 * along the rectangle's shorter side, each row taking values while that keeps its tiles closer to
 * square. Returns each value's rectangle in the order given; a value of 0 or less gets an empty one.
 */
export function squarify(values: readonly number[], rect: Rect): Rect[] {
  const out: Rect[] = values.map(() => ({ x: rect.x, y: rect.y, w: 0, h: 0 }));
  const order = values.map((_, i) => i).filter((i) => values[i] > 0).sort((a, b) => values[b] - values[a]);
  const total = order.reduce((sum, i) => sum + values[i], 0);
  if (total <= 0 || rect.w <= 0 || rect.h <= 0) return out;
  const scale = (rect.w * rect.h) / total;
  const area = (i: number) => values[i] * scale;
  // The worst aspect ratio in a row of these areas laid along `side`.
  const worst = (sum: number, min: number, max: number, side: number) => Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  let { x, y, w, h } = rect;
  let next = 0;
  while (next < order.length) {
    const side = Math.min(w, h);
    const row = [order[next++]];
    let sum = area(row[0]);
    while (next < order.length) {
      const a = area(order[next]);
      // Values are sorted, so the row's smallest is the newest and its largest the first.
      if (worst(sum + a, a, area(row[0]), side) > worst(sum, area(row.at(-1)!), area(row[0]), side)) break;
      row.push(order[next++]);
      sum += a;
    }
    const thick = sum / side;
    let offset = 0;
    for (const i of row) {
      const length = area(i) / thick;
      out[i] = w >= h ? { x, y: y + offset, w: thick, h: length } : { x: x + offset, y, w: length, h: thick };
      offset += length;
    }
    if (w >= h) {
      x += thick;
      w -= thick;
    } else {
      y += thick;
      h -= thick;
    }
  }
  return out;
}

/** The map's width before it is measured, in pixels, such as in a test. */
const FALLBACK_WIDTH = 600;
/** A group's label strip, in pixels, drawn when the group is at least twice as tall and GROUP_LABEL_MIN wide. */
const GROUP_HEADER = 18;
const GROUP_LABEL_MIN = 72;
/** A tile writes its label and value from this size, and its label alone from the smaller one; under it, only its name says what it is. */
const FULL_LABEL = { w: 72, h: 36 };
const SHORT_LABEL = { w: 44, h: 20 };

interface Placed {
  tile: TreemapTile;
  /** Relative to the parent: the map or the group's box. */
  rect: Rect;
  /** On the map, for the arrow keys. */
  at: Rect;
  children?: Placed[];
  /** In a group whose children add up to less than its value: the rest's area, drawn as a plain gray block. */
  rest?: Rect;
  header: boolean;
}

/**
 * A treemap: each tile's area is its value, its fill its tone, and a click, Enter, or Space on it
 * calls onSelect with its id. Tiles sit 2 pixels apart and write their label, value, and detail
 * when they are large enough; each tile's accessible name always holds them. The map is one Tab
 * stop: the arrow keys move to the nearest tile that way, Home and End to the first and the last
 * tile in reading order. A busy tile is striped and shows its busy words, such as "Cleaning 41%".
 */
export function Treemap(props: TreemapProps) {
  const id = createUniqueId();
  const [width, setWidth] = createSignal(0);
  const [active, setActive] = createSignal<string | null>(null);
  let map: HTMLDivElement | undefined;
  onSettled(() => {
    if (!map || typeof ResizeObserver === "undefined") return;
    const target = map;
    setWidth(target.clientWidth);
    const observer = new ResizeObserver(() => setWidth(target.clientWidth));
    observer.observe(target);
    return () => observer.disconnect();
  });
  const height = () => props.height ?? 210;
  const format = (value: number) => (props.format ?? formatNumber)(value);

  const placed = createMemo((): Placed[] => {
    const box: Rect = { x: 0, y: 0, w: width() || FALLBACK_WIDTH, h: height() };
    const tiles = props.tiles.filter((tile) => tile.value > 0);
    const rects = squarify(tiles.map((tile) => tile.value), box);
    return order(tiles, rects).map(({ tile, rect }) => {
      const kids = tile.children?.filter((child) => child.value > 0);
      if (!kids?.length) return { tile, rect, at: rect, header: false };
      const header = rect.h >= GROUP_HEADER * 2 && rect.w >= GROUP_LABEL_MIN;
      const inner: Rect = { x: 0, y: header ? GROUP_HEADER : 0, w: rect.w, h: rect.h - (header ? GROUP_HEADER : 0) };
      // The rest of the group's value, when its children add up to less, holds the leftover area.
      const rest = Math.max(0, tile.value - kids.reduce((sum, child) => sum + child.value, 0));
      const all = squarify([...kids.map((child) => child.value), rest], inner);
      const children = order(kids, all.slice(0, kids.length)).map(({ tile: child, rect: r }) => ({ tile: child, rect: r, at: { ...r, x: r.x + rect.x, y: r.y + rect.y }, header: false }));
      return { tile, rect, at: rect, children, rest: rest > 0 ? all[kids.length] : undefined, header };
    });
  });
  /** Every tile a reader can pick, largest first within each level, in the order Tab and the screen reader meet them. */
  const leaves = createMemo(() => placed().flatMap((node) => node.children ?? [node]));
  const focusId = () => {
    const ids = leaves().map((node) => node.tile.id);
    for (const candidate of [active(), props.selected]) if (candidate && ids.includes(candidate)) return candidate;
    return ids[0];
  };
  const domId = (tileId: string) => `${id}-${leaves().findIndex((node) => node.tile.id === tileId)}`;

  const move = (event: KeyboardEvent, from: string) => {
    const all = leaves();
    const here = all.find((node) => node.tile.id === from);
    if (!here) return;
    let next: Placed | undefined;
    if (event.key === "Home") next = all[0];
    else if (event.key === "End") next = all.at(-1);
    else {
      const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[event.key];
      if (!dir) return;
      const center = (r: Rect) => [r.x + r.w / 2, r.y + r.h / 2];
      const [cx, cy] = center(here.at);
      let best = Infinity;
      for (const node of all) {
        if (node === here) continue;
        const [x, y] = center(node.at);
        // How far along the arrow's direction, and how far off it, which counts double.
        const along = (x - cx) * dir[0] + (y - cy) * dir[1];
        const across = Math.abs((x - cx) * dir[1] + (y - cy) * dir[0]);
        if (along <= 0.5) continue;
        const score = along + 2 * across;
        if (score < best) {
          best = score;
          next = node;
        }
      }
    }
    event.preventDefault();
    if (!next) return;
    setActive(next.tile.id);
    document.getElementById(domId(next.tile.id))?.focus();
  };

  /** The meta line a tile draws under its label: its size, then what it is doing or else its detail. */
  const meta = (tile: TreemapTile) => [format(tile.value), tile.busy ?? tile.detail].filter(Boolean).join(" · ");
  /** A tile's name starts with its label and meta line as drawn, then the detail the meta line leaves out. */
  const name = (tile: TreemapTile) => [`${tile.label} ${meta(tile)}`, tile.busy ? tile.detail : undefined].filter(Boolean).join(", ");
  const percent = (r: Rect, of: Rect) => ({
    left: `${(r.x / of.w) * 100}%`,
    top: `${(r.y / of.h) * 100}%`,
    width: `${(r.w / of.w) * 100}%`,
    height: `${(r.h / of.h) * 100}%`,
  });

  const Tile = (tileProps: { node: Placed; parent: Rect }) => {
    const tile = () => tileProps.node.tile;
    const size = () => tileProps.node.rect;
    const full = () => size().w >= FULL_LABEL.w && size().h >= FULL_LABEL.h;
    const short = () => size().w >= SHORT_LABEL.w && size().h >= SHORT_LABEL.h;
    return (
      <button
        type="button"
        id={domId(tile().id)}
        class="dt-tile"
        data-tone={tile().tone ?? "neutral"}
        data-busy={tile().busy ? "" : undefined}
        tabindex={focusId() === tile().id ? 0 : -1}
        aria-label={name(tile())}
        // A tile's label and meta are cut to its size; the tooltip has them whole.
        title={name(tile())}
        aria-current={props.selected === tile().id ? "true" : undefined}
        style={percent(size(), tileProps.parent)}
        onClick={() => {
          setActive(tile().id);
          props.onSelect?.(tile().id);
        }}
        onKeyDown={(event: KeyboardEvent) => move(event, tile().id)}
      >
        <Show when={short()}>
          <span class="dt-tile-label" aria-hidden="true">
            {tile().label}
          </span>
        </Show>
        <Show when={full()}>
          {" "}
          <span class="dt-tile-meta" aria-hidden="true">
            {meta(tile())}
          </span>
        </Show>
      </button>
    );
  };

  const mapRect = (): Rect => ({ x: 0, y: 0, w: width() || FALLBACK_WIDTH, h: height() });
  return (
    <div class={["dt-treemap", props.class]}>
      <div ref={(element: HTMLDivElement) => (map = element)} class="dt-treemap-map" role="group" aria-label={props.label} style={{ "block-size": `${height()}px` }}>
        {/* Keyed by id, so a tile keeps its element, and the focus, as its value or busy words change. */}
        <For each={placed()} keyed={(node) => node.tile.id}>
          {(node) => (
            <Show when={node().children} fallback={<Tile node={node()} parent={mapRect()} />}>
              {(children) => (
                <div class="dt-treemap-group" role="group" aria-label={`${node().tile.label}, ${format(node().tile.value)}`} style={percent(node().rect, mapRect())}>
                  <Show when={node().header}>
                    {/* Cut to the group's width; the tooltip has it whole, and the group's name says it. */}
                    <span class="dt-treemap-group-label" aria-hidden="true" title={`${node().tile.label} · ${format(node().tile.value)}`}>
                      {node().tile.label} · {format(node().tile.value)}
                    </span>
                  </Show>
                  <For each={children()} keyed={(child) => child.tile.id}>
                    {(child) => <Tile node={child()} parent={node().rect} />}
                  </For>
                  <Show when={node().rest}>{(rest) => <i class="dt-treemap-rest" aria-hidden="true" style={percent(rest(), node().rect)} />}</Show>
                </div>
              )}
            </Show>
          )}
        </For>
      </div>
      <Show when={props.legend?.length}>
        <ul class="dt-treemap-legend">
          <For each={props.legend}>
            {(entry) => (
              <li>
                <i class="dt-treemap-swatch" data-tone={entry.tone} aria-hidden="true" />
                {entry.label}
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  );
}

/** Tiles with their rectangles, largest first, so the DOM, Tab, and a screen reader meet them in that order. */
function order(tiles: TreemapTile[], rects: Rect[]) {
  return tiles.map((tile, i) => ({ tile, rect: rects[i] })).sort((a, b) => b.tile.value - a.tile.value);
}
