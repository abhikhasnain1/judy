# Validation — Narrative Studio 02

Tested on this Windows computer, NVIDIA RTX 5080 (16 GB), CUDA PyTorch 2.9.1, Python 3.12, Qt 6.12.

## Source and interface checks passed

- 24 automated tests: text chunk coverage/offsets, page handling, input validation, probability normalization, persistence, pause/resume, no silent truncation, natural image ordering, managed copies, video sampling/time bounds, model-family compatibility, media jobs, and layout persistence.
- Real offline KnowLine inference on text and two extracted video frames. Both visual color categories were correctly selected. GLiClass Edge text inference was rechecked. These are functionality checks, not a literary or visual quality benchmark.
- Real offline SigLIP 2 image inference selected both expected color categories. Its second warmed-up image took about 0.03 seconds on this GPU; startup and the first inference were substantially slower. This is a small synthetic smoke test, not a representative latency benchmark.
- Desktop integration through the actual Qt WebChannel bridge: import images and video, attach the local SigLIP checkpoint, generate, populate twelve charts, inspect the underlying image, and export the grid. Both runs completed with expected labels.
- All twelve visualization types exported as PNG and SVG. Whole-grid PNG, CSV, and JSON were saved through the native bridge. Ordered and categorical views were exercised.
- Card editing, reset defaults, source selection, global palettes, Paper/Midnight themes, and saved views were checked. Grid, editor, model-library, and exported grid were visually reviewed.
- Previous version's packaged TXT/DOCX/EPUB/PDF/OCR and KnowLine/Edge checks remain recorded in validation-results.json; unchanged document ingestion still uses Docling.

Source model reports: validation-v2-models.json and validation-v2-siglip.json. The sample-grid.png uses real KnowLine output for the included original story, not synthetic chart scores.

## Packaged runtime

The rebuilt App 02 executable passed offline KnowLine and GLiClass text checks, category scoring, video decoding, and KnowLine classification of both extracted frames. See validation-v2-packaged.json.

## Limits

GLiClass Vision and NLI adapters are available but their optional weights have not been downloaded or exercised here. Custom checkpoints must match a supported architecture. CPU-only operation, a clean Windows machine, long-book endurance, non-English segmentation, variable-frame-rate timestamp precision, and independent ranking quality have not been validated. Video processing classifies still frames without temporal understanding or audio.

The portable app is unsigned. Keep App 02 and data together. Model downloads are explicit; classification is local. See README.md for score semantics, model/input limits, and export controls.

The final App 02 interface was opened natively. SigLIP 2 loaded successfully from the bundled runtime. A stale chunk-preview count on reopened analyses was corrected and verified. SVG exports include the bundled Manrope font.
Native one-click full-grid and individual-card PNG exports also passed in the final executable.
