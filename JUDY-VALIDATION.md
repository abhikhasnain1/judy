# Judy — current validation

Updated 9 November 2026 for typed model controls and viewport-filling layouts.

Latest layout correction: rows now cap at four cards, with a 440 px target width before adding a column. Card height is capped by the narrowest width in its row, so layouts and resizing cannot produce portrait cards. Proportion and spacing checks passed from 1,000 to 4,000 px, including tall windows, older 600 px row preferences, unequal width ratios, and extreme resize requests. Native pointer dragging and coupled resizing passed with the wider cards. This supersedes the earlier unrestricted-column and unconditional viewport-fill behavior below.

- **Typed control checks passed:** all five registered model families render; numeric bounds, boolean defaults, example text/label lists, KnowLine rotations, per-field/global resets, save/reopen, optional JSON-to-controls synchronization, and light-theme inheritance. JSON is no longer required for provider settings.
- **Viewport geometry checks passed:** 1,000, 1,480, 3,000, and 4,000 px widths; one, four, and thirteen-card collections. Outer edges and internal gaps are 16 px, including scrollbar compensation. Short layouts fill the available height; adjacent rows exchange space on vertical resize. Preferred heights remain separate from viewport expansion.
- **Regression checks rerun:** all 50 Python tests, the desktop workspace interaction suite, and native continuous drag/coupled-resize tests passed after this update. UI assets are updated in the existing desktop package; no backend or runtime rebuild was needed.

- **50 Python tests passed.** Coverage includes document and structured imports, source provenance, download recovery, provider parameter validation, local-only constraints, export filtering, source omission, CSV formula protection, standalone HTML escaping, and ZIP packages.
- **Qt/WebChannel UI checks passed.** Filled rows and uniform gutters; synchronized row heights; unchanged grid geometry while editing; card-level label/theme controls; palette-aware Judge; compact palette and theme controls; layout rename/delete/undo; context browsing and selectable companion; hover placement above the cursor; text-free live progress; provider settings persistence; reset rebinding.
- **Native Qt mouse tests passed.** Continuous header dragging reorders the actual card list with a rendered chart preview. Corner dragging changes width and neighboring widths while maintaining equal row heights. Pointer ownership releases after the gesture.
- **Export checks passed.** Complete collections rendered and saved as PNG, SVG, HTML, JSON, and CSV; context PNG snapshot; copyable sandboxed iframe; persistent context slider during continuous input. The generated standalone HTML opened with network requests blocked and rendered all 13 ECharts instances plus context browsing.
- **Visual review:** dark and light desktop, 3,000 px ultrawide, compact palette, 1,000 px editor, export panel, model parameters, and context card. Ultrawide adds cards per row; the editor leaves card sizes and positions unchanged.
- **Offline inference passed:** GLiClass Edge defaults, multiple-label classification with a nondefault threshold and prompt, hierarchical output, examples and forward settings; KnowLine with read-twice disabled and two option rotations; GLiClass Vision with a custom input limit. These are functionality checks, not a ranking-quality benchmark.
- **Packaged runtime passed:** the rebuilt executable’s archive contains the new provider/export modules and bridge routes. Offline KnowLine and GLiClass ordinal and category inference passed in the installed executable. No new runtime dependencies were introduced. The existing validated runtime was reused after a redundant full-copy build ran out of disk space.

Tests used scratch documents, jobs and export destinations. Existing user analyses were not used as test fixtures. The previous executable and UI are backed up in the workspace’s `work/judy-before-studio` directory.

## Scope

Each row fills the workspace with constrained ratios and shared height. Larger collections retain readable minimum heights and scroll. Context SVG exports embed a raster snapshot. Typed provider controls and optional advanced JSON expose inference keyword arguments; actual support is checkpoint-specific. Local loading, application source inputs, and no-silent-truncation behavior remain managed. Video consists of sampled still frames; audio and temporal video inference are not included.
