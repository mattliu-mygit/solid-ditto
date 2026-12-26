import { render as renderSolid, type JSX } from "@solidjs/web";
import axe from "axe-core";
import { flush } from "solid-js";

const mounted: { dispose: () => void; container: HTMLElement }[] = [];

/** Renders into a fresh element in document.body and applies the first update; setup.ts unmounts it after the test. */
export function render(view: () => JSX.Element) {
  const container = document.body.appendChild(document.createElement("div"));
  mounted.push({ dispose: renderSolid(view, container), container });
  flush();
  return container;
}

export function cleanup() {
  for (const { dispose, container } of mounted.splice(0)) {
    dispose();
    container.remove();
  }
}

/**
 * The ids of axe's violations in the whole document. jsdom draws nothing, so color contrast is
 * checked by src/theme.test.ts instead; "region" (all content inside landmarks) is the page's job.
 */
export async function axeViolations(): Promise<string[]> {
  const result = await axe.run(document.body, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
  return result.violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.html).join(" | ")}`);
}

/** The violations of only the axe rules named, such as "region" for a component that draws outside its page's landmarks. */
export async function axeRuleViolations(rules: readonly string[]): Promise<string[]> {
  const result = await axe.run(document.body, { runOnly: { type: "rule", values: [...rules] } });
  return result.violations.flatMap(({ id, nodes }) => nodes.map((n) => `${id}: ${n.html}`));
}
