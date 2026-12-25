import type { FileContents } from "@pierre/diffs";

// An invented Go test file before and after a change, with strings, keywords, function names,
// numbers, and comments, so every Sigil code color shows.
export const oldFile: FileContents = {
  name: "review/score_test.go",
  contents: `package review

import (
	"testing"
	"time"
)

// TestScoreThreshold checks that scores at the boundary pass.
func TestScoreThreshold(t *testing.T) {
	cases := []struct {
		name  string
		score float64
		want  bool
	}{
		{"below", 0.49, false},
		{"exact", 0.5, true},
		{"above", 0.75, true},
	}
	for _, tc := range cases {
		got := passes(tc.score, 0.5)
		if got != tc.want {
			t.Errorf("passes(%v) = %v, want %v", tc.score, got, tc.want)
		}
	}
}

func TestTimeout(t *testing.T) {
	start := time.Now()
	waitFor(100 * time.Millisecond)
	if time.Since(start) < 100*time.Millisecond {
		t.Fatal("returned too early")
	}
}
`,
};

export const newFile: FileContents = {
  name: "review/score_test.go",
  contents: `package review

import (
	"testing"
	"time"
)

// passThreshold is the lowest score that counts as a pass.
const passThreshold = 0.5

// TestScoreThreshold checks that scores at the boundary pass.
func TestScoreThreshold(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name  string
		score float64
		want  bool
	}{
		{"below", 0.49, false},
		{"exact", passThreshold, true},
		{"above", 0.75, true},
		{"max", 1.0, true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := passes(tc.score, passThreshold)
			if got != tc.want {
				t.Errorf("passes(%v) = %v, want %v", tc.score, got, tc.want)
			}
		})
	}
}

func TestTimeout(t *testing.T) {
	start := time.Now()
	waitFor(250 * time.Millisecond)
	if elapsed := time.Since(start); elapsed < 250*time.Millisecond {
		t.Fatalf("returned after %v, want at least 250ms", elapsed)
	}
}
`,
};

export interface DraftComment {
  id: string;
  line: number;
  label: string;
  body: string;
}

export const drafts: DraftComment[] = [
  {
    id: "c1",
    line: 9,
    label: "nit",
    body: "Name the constant after what it gates, for example minPassingScore, so the cases read as rules.",
  },
  {
    id: "c2",
    line: 25,
    label: "question",
    body: "These subtests don't call t.Parallel(), so only the parent test runs in parallel. Is that intended?",
  },
];

/** An invented TypeScript file's patch for Diff's folds and highlights: an import block above a helper and its two callers. */
export const helperPatch = [
  "diff --git a/src/cache.ts b/src/cache.ts",
  "--- a/src/cache.ts",
  "+++ b/src/cache.ts",
  "@@ -1,14 +1,15 @@",
  ' import { readFile } from "node:fs/promises";',
  ' import { join } from "node:path";',
  ' import { parse } from "./config";',
  ' import { log } from "./log";',
  " ",
  " function cacheKey(scope: string, name: string): string {",
  "   return `${scope}:${name}`;",
  " }",
  " ",
  " export async function load(scope: string) {",
  '-  return parse(await readFile(join(scope, "cache.json"), "utf8"));',
  '+  log(cacheKey(scope, "load"));',
  '+  return parse(await readFile(join(scope, cacheKey(scope, "cache.json")), "utf8"));',
  " }",
  " ",
  " // end",
  "",
].join("\n");

/**
 * An invented patch of `files` TypeScript files, each one hunk that changes a line among a few
 * dozen, for Diff's `lazy`: file n has n % 5 * 8 + 12 lines, so the files' heights differ.
 */
export function lazyPatch(files = 24): string {
  return Array.from({ length: files }, (_, index) => {
    const count = (index % 5) * 8 + 12;
    const line = (n: number) => `export const setting${index}_${n} = ${n * 3}; // limit ${n} of file ${index}`;
    const lines = Array.from({ length: count }, (_, n) => ` ${line(n + 1)}`);
    lines.splice(Math.floor(count / 2), 1, `-${line(Math.floor(count / 2) + 1)}`, `+${line(Math.floor(count / 2) + 1).replace("limit", "the new limit")}`);
    return [`diff --git a/src/settings${index}.ts b/src/settings${index}.ts`, `--- a/src/settings${index}.ts`, `+++ b/src/settings${index}.ts`, `@@ -1,${count} +1,${count} @@`, ...lines].join("\n");
  }).join("\n") + "\n";
}
