## Simulator versions

For every new simulator version, include an annotated comparison with the previous release. Capture matching 1280 × 800 screenshots in fresh browser contexts with identical cameras, stock, tool, zoom and cycle state. Put the previous build on the left in gold and the new one on the right in teal. Circle each visible change on both sides and describe it in one plain sentence. For motion or logic changes, capture the relevant states or include verified test results.

Use scripts/annotate.mjs with a version-specific JSON file and paired PNG captures. Review the rendered panel visually for accurate placement and readable labels. Archive the PNG and JSON in docs/changes, link the panel in README.md and share it with the user. Keep videos local. Work on a feature branch and publish to main only when explicitly requested.
