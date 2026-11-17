# Judy dashboard refinement

Implemented the palette-linked Generate button, responsive GridStack workspace, ECharts legends/scales, external source hover cards, current-file gallery, visible rank-card actions, auto-growing descriptions, and themed Shoelace selection menus. The Qt shell and offline model engine are unchanged.

## Framework decision

- **GridStack 12.4.2**: selected for dashboard collision handling, resizing, dynamic columns and saved coordinates in the existing JavaScript/Qt WebEngine application. [Official project](https://github.com/gridstack/gridstack.js)
- **SortableJS 1.15.6**: used for animated rank-list reordering and pointer-following cards. [Official project](https://github.com/SortableJS/Sortable)
- **Shoelace 2.20.1**: used for themed, keyboard-accessible menus without the Windows-native select popup. Its design tokens share Judy's palette, typography, fields and focus styling. [Customization documentation](https://shoelace.style/getting-started/customizing)
- **Apache ECharts 6.1.0**: retained for charts, real scroll legends, probability scales and pixel-to-data hit testing. Canvas is used for live charts; PNG and SVG export remain supported.

Dependencies and fonts are bundled locally. The UI's existing request interceptor continues to block network schemes. No paid components, CDN, hosted service or account is required. The source bundle and pinned dependency lockfile are under `ui-build`.

## Executed checks

- 35 backend tests passed.
- Qt WebEngine integration suite passed: bundled component registration; twelve GridStack cards; caption removal; native legends; orbit text clearance; palette/theme propagation; rank actions and description growth; selection event bridging; saved geometry; stable chart instances; PNG/SVG export including the embedded font and orbit text; current files; hover non-overlap; live drag placeholder; continuous-pointer chart and rank reordering.
- Responsive captures reviewed at 1,480 × 960, 3,000 × 1,200 and 1,000 × 760. At 3,000 px the workspace used 32 columns and five cards on the first row. At 1,000 px the edited card remained 373 px wide and the editor began 16 px beyond its right edge.
- Final responsive capture run logged no JavaScript errors or ResizeObserver feedback warnings.
- Actual native corner resizing was exercised. Automated continuous-pointer tests verified drag/drop behavior; the native automation tool's short drag strokes did not provide reliable reorder observations.
- Dark/light menus, expanded rank descriptions, text hover cards, and a sampled-video-frame hover card were visually checked. Test screenshots use isolated synthetic classification fixtures, not a model-quality benchmark.

## Preserved behavior

Existing source files, analyses and model weights remain in the original data directory. Only the application's bundled UI was replaced; its prior UI is backed up outside the delivery folder. Older views receive legible legend/font/radius defaults while retaining their analysis results. Layout geometry is retained per column count; switching presets does not classify again.

Hover cards avoid the plotted charts. When no adjacent space is free, they appear over the sidebar region. Descriptions cannot be manually stretched; they grow with their contents. Grid resizing snaps to columns and 36 px rows, with the active card following the pointer between snap positions.
