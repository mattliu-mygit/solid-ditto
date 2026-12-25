import { waitFor } from "@testing-library/dom";
import { describe, expect, it } from "vitest";
import { configureHighlighter, Diff, parsePatchFiles, warmHighlighter } from "./index";
import { render } from "./test/render";

const patch = ["diff --git a/limits.go b/limits.go", "--- a/limits.go", "+++ b/limits.go", "@@ -1,3 +1,3 @@", " package limits", "-const Max = 10", "+const Max = 20", " // end", ""].join("\n");

describe("Diff with workers the page refuses", () => {
  it("colors on the main thread without asking for workers again after warmHighlighter found them refused", async () => {
    let created = 0;
    configureHighlighter({
      workers: {
        create: () => {
          created += 1;
          throw new Error("Refused to create a worker");
        },
      },
    });
    await warmHighlighter({ languages: ["go"] });
    const tried = created;
    expect(tried).toBeGreaterThan(0);
    // Warming again, as a page may on its next review, doesn't start the failed pool again.
    const warming = warmHighlighter({ languages: ["go"] });
    render(() => <Diff file={parsePatchFiles(patch).flatMap((parsed) => parsed.files)[0]!} layout="unified" />);
    await waitFor(() => expect(document.querySelector("diffs-container")?.shadowRoot?.querySelector('[data-line="1"] [style*="keyword"]')).not.toBeNull(), { timeout: 10_000 });
    await warming;
    expect(created).toBe(tried);
    configureHighlighter({});
  });
});
