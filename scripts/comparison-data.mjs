// Data behind docs/images/comparison.png — the "Trellis vs. the field" table.
//
// This is a maintained, living comparison. Every time a release changes one of
// the rows below (a feature lands, a platform matures, a gap closes), update
// the matching cell here and regenerate the image:
//
//   npm run docs:comparison
//
// Values should trace back to docs/status-review.md (the honest review) so the
// marketing image never claims more than the review backs up. `asOf` is a
// human-set fact (when this table was last actually re-verified against the
// other tools), not the render date — bump it only when you've rechecked the
// other projects, not every time you re-run the script.

export const asOf = "December 2026";

// Column order. `me: true` highlights that column (Trellis).
export const apps = [
  { key: "trellis", name: "Trellis", me: true },
  { key: "gitcraft", name: "GitCraft" },
  { key: "fork", name: "Fork" },
  { key: "gittyup", name: "Gittyup" },
  { key: "gitkraken", name: "GitKraken" },
  { key: "sourcetree", name: "Sourcetree" },
  { key: "sublimemerge", name: "Sublime<br>Merge" },
  { key: "tower", name: "Tower" },
];

// Cell legend: "y" solid/mature, "p" present-but-partial/young, "n" absent,
// "u" not independently verified (shown as "?").
export const sections = [
  {
    title: "Project",
    rows: [
      {
        label: "Open source",
        type: "dot",
        values: ["y", "y", "n", "y", "n", "n", "n", "n"],
      },
      {
        label: "License / price",
        type: "text",
        values: [
          "MIT, free",
          "MIT/Apache, free",
          "Paid",
          "MIT, free",
          "Freemium / sub.",
          "Free, closed",
          "Paid",
          "Subscription",
        ],
      },
      {
        label: "Age",
        type: "text",
        values: [
          "~2 weeks",
          "~6 weeks",
          "~8 years",
          "~10 years",
          "~10 years",
          "~13 years",
          "~8 years",
          "~15 years",
        ],
      },
    ],
  },
  {
    title: "Platform",
    rows: [
      {
        label: "Linux",
        type: "dot",
        values: ["y", "y", "n", "y", "y", "n", "y", "n"],
      },
      {
        label: "Windows",
        type: "dot",
        values: ["p", "y", "y", "y", "y", "y", "y", "y"],
      },
      {
        label: "macOS",
        type: "dot",
        values: ["p", "p", "y", "y", "y", "y", "y", "y"],
      },
    ],
  },
  {
    title: "Core workflows",
    rows: [
      {
        label: "Commit graph",
        type: "dot",
        values: ["y", "y", "y", "y", "y", "y", "y", "y"],
      },
      {
        label: "Conflict editor",
        type: "dot",
        values: ["p", "p", "y", "p", "y", "p", "y", "y"],
      },
      {
        label: "Interactive rebase",
        type: "dot",
        values: ["y", "y", "y", "n", "y", "p", "p", "y"],
      },
      {
        label: "Drag-and-drop graph ops",
        type: "dot",
        values: ["y", "n", "p", "n", "y", "n", "n", "y"],
      },
      {
        label: "Undo / redo",
        type: "dot",
        values: ["p", "y", "n", "n", "y", "n", "p", "y"],
      },
      {
        label: "Bisect in UI",
        type: "dot",
        values: ["y", "n", "n", "n", "n", "n", "n", "n"],
      },
      {
        label: "File history / pickaxe",
        type: "dot",
        values: ["y", "y", "y", "y", "y", "y", "y", "y"],
      },
      {
        label: "Side-by-side diff",
        type: "dot",
        values: ["y", "u", "y", "y", "y", "y", "y", "y"],
      },
      {
        label: "Worktrees",
        type: "dot",
        values: ["y", "y", "y", "n", "y", "n", "n", "y"],
      },
      {
        label: "Git LFS",
        type: "dot",
        values: ["y", "n", "y", "y", "y", "y", "y", "y"],
      },
      {
        label: "Integrated terminal (pty)",
        type: "dot",
        values: ["p", "y", "n", "n", "y", "n", "n", "n"],
      },
      {
        label: "Credential prompting",
        type: "dot",
        values: ["p", "u", "y", "y", "y", "y", "y", "y"],
      },
      {
        label: "Large-repo performance",
        type: "dot",
        values: ["p", "u", "y", "y", "p", "p", "y", "y"],
      },
    ],
  },
];
