# Judy

Classify, visualize, explore — a standalone, local Windows application for text, structured records, images, and sampled video frames.

## Launch

Open **Judy / Judy.exe**. Keep the Judy and data folders inside this directory. Python, Qt, ECharts, and the font are bundled. No subscription, API key, account, or hosted service is required. Local models run offline; explicit downloads require internet once. API engines are optional and send items to the service you add.

## Workflow

1. Open the import panel for documents (PDF, EPUB, DOCX, TXT), structured data (CSV, TSV, XLSX, XLSM, JSON, JSONL), images, or video. Structured imports preview records and let you choose separators, encoding, headers, sheets, JSON collections, and fields to classify. Set frame interval and start/end times before importing video. Text can also be pasted; PDF OCR is optional.
2. Open the model button in the left panel. Load an installed model, download a library model, or attach a compatible local safetensors folder. Family-specific examples and model-card links are provided.
3. Name what to track, describe the criterion, and define ranked levels or unordered categories. For text, choose sentences, paragraphs, words, PDF pages, or estimated 300-word pages. Structured imports default to one record per chunk. **Inspect chunks** opens a live list and source preview: sliders and number fields update boundaries immediately. Saved scores appear only beside matching source chunks; changed settings require Judge to classify again.
4. Optional: **Try on 10 items** scores a small sample spread across the source, without saving a run. Each item appears beside its label distribution, along with label counts, warnings (every item got the same label, low certainty, items over the input limit), and an estimate of how long judging everything will take. **Try another sample** picks different items; the estimate stays beside Judge while the source, model and chunking are unchanged. In the trial, click **✓** when the model is right or click the right label when it’s wrong. Your labels are saved per label set (in `data/labels.json`) and every later trial re-scores up to 30 of them, each without itself as an example, to report how often the model agrees with you. With **Use my labels as examples** on, up to 8 labels, balanced across labels, guide KnowLine and GLiClass in trials and Judge; NLI and CLIP/SigLIP use labels only for agreement.
5. **Judge**. Thirteen visualization cards populate the workspace from the same results. During classification, the button becomes a text-free animated progress view.
6. **Compare engines** (the chart icon beside *Try on 10 items*, or *Compare engines* in the trial) scores the same sample, plus up to 30 of your labelled items, with 2 to 6 engines in turn, without saving a run. The leaderboard shows each engine's agreement with your labels (labelled items are scored without themselves as examples), average certainty, time per item and full-run estimate, how it scored, and cost where the provider reports it; **Use** makes an engine the one Judge runs. *Where they disagree* lists the items the engines split on most, with each engine's answer, and labelling them there updates the leaderboard immediately. An engine that cannot load or does not take this input is marked and the others continue; network engines are confirmed once, naming their hosts.
7. **Items** (workspace toolbar) lists every item of the current run. Search the text; show only low-certainty, labelled, unlabelled or disagreeing items; filter by the model's label; sort by position, certainty or score. Label in place with **✓** or the label menu, using the same labels as the trial. The summary shows how often the model agrees with your labels on this run, leaving out labels that guided the run as examples. Click an item to open its source; the source viewer's table icon jumps back to that row.
8. **Files.** Select the source card in the sidebar to open your file library. Import documents, data, images, video frames or audio, organize them into named groups, select one kind of file, and choose **Judge**. Several files are judged together as one source, and each item remembers the file it came from.
9. **Audio.** Imported audio is decoded on this computer and split into clips you can play and scrub anywhere a clip appears. Judge clips with CLAP (a separate download in Models) or a Chat API service whose model accepts audio.
10. **Search.** Choose **Search** in the sidebar and describe what you are looking for. Text, images, video frames and audio are ranked by meaning on this computer, and the top results can be exported or kept as a new file.
11. **Find objects.** Choose **Find objects** in the sidebar and name what to look for. Judy draws labeled boxes on images and video frames, counts them, and exports them as CSV or COCO JSON.
    **Find in text** does the same for words: name kinds of things, such as people, places or dates, and Judy marks each one in your text and exports the list as CSV or JSON.
12. **Check claims.** Choose **Check claims** in the sidebar to see which passages in your files support or contradict each statement.
13. **Similarity map.** Choose **Similarity map** in the sidebar to see every item placed near the items most like it, in named groups.
14. **Smart labelling.** Choose **Smart labelling** in the sidebar to label the items that teach a model the most, using one key per answer.
    **Model scorecard** shows how often each model agrees with your labels, whether its confidence can be believed, and how many found objects or text items are right at each cutoff.
    **Test a rubric** tries a rubric on a small sample before a long run, points out overlapping or unused labels, and compares two versions of its wording.
15. **Several questions.** Choose **Several questions** in the sidebar to answer 2 to 8 rubrics about every item in one pass and read the answers side by side. Each question is saved as its own run.
16. **Batch runs.** Choose **Batch runs** in the sidebar to judge every combination of files, rubrics and models unattended. Judy shows the plan and an estimated time, skips work it has already finished, continues past failures, and can pause and resume, even after closing.
17. **Database.** Choose **Database** in the workspace toolbar to compare saved runs. Items line up across rubrics, versions, models and sources, with agreement, Cohen's kappa, cross-tabs and label mixes. Rearrange and resize the panels and columns, save views, and export CSV, Excel, JSON, or a research bundle that records the rubric, model and prompts behind every result.
11. **Source workspaces.** **Add chart** now includes cards that show the items themselves: a source viewer, gallery, annotated reader and timeline. Selecting an item on any chart updates them all. Run ribbons, run overlays and item-across-runs compare models or rubrics in the grid. **Layout → Workspaces** arranges a ready-made grid for your kind of data.
12. **Help.** The info icon on every card explains the chart and what it shows for your data. Press **F1** for the wiki, or **Ctrl K** to search every command, chart, rubric, saved run and help article.
13. **Tags.** Choose **Tags** as a rubric's answer type when an item can have several answers. Each tag gets its own probability and cutoff. Adjust cutoffs in the Items table, or learn them from your labels without scoring again.
14. **Rubrics.** Select the rubric card in the sidebar to open the rubric workspace. The library keeps every rubric you save. The builder separates your own notes from what the model is asked, and the right side shows the exact text the chosen engine receives, updating as you type, with each part colored by where it came from. Changing the question, answer type or labels saves a new version; every run records the version it used. Labels stay with their own rubric, even if another rubric uses the same label names.
15. **Arrange the grid** from the **Layout** menu: choose 1 to 6 cards per row and a row height. Drag a card's edge or corner to resize it. Cards snap to whole columns and full rows, up to 4 rows tall, with equal spacing. The arrows icon makes a card fill its row.
16. **Palettes** come in two groups, Harmonies and Tonal, each tuned separately for dark and light. Categories always get different colors, and ordered levels step from weakest to strongest.
17. Edit with the pencil, toggle labels with the eye, and change each card’s theme or palette with its icons. Click a data mark to inspect its source. Card and workspace download icons open the export panel.

## Visualizations and editing

Trajectory, orbit, probability river, probability matrix, ridges, distribution, certainty map, ranked lollipops, changes, percentile curve, label transitions, label landscape, and a browsable context card with a selectable companion visualization.

The original eight soft palettes—Aurora, Lagoon, Ember, Orchid, Citrus, Ocean, Clay, and Silver—use coordinated pastel colors on tinted Midnight backgrounds or off-white Paper. Midnight and Paper themes work globally or per card. Controls include card size, title, color direction, background, axes, grids, legends, typography, opacity, curve, line/point size, gradient strength, bin count, radial rotation/radius, ranking order, item range, trailing average, and reference line where applicable. Cards can be added, duplicated, reordered, or removed. **Reset defaults** restores one card; the toolbar reset restores the complete default grid.

Drag a card by its header or grip. A chart preview follows your cursor and neighboring cards reorder live. Resize using the inset bottom-right handle: horizontal movement trades width with the neighboring card, and vertical movement changes the whole row’s height. Rows always fill their width with consistent gutters. Width ratios stay between 0.5 and 2; row heights stay between 300 and 600 px. Ultrawide screens add cards per row. Arrow keys on grips and resize handles provide keyboard alternatives. Escape cancels an active resize. The floating editor dims other cards and leaves the grid dimensions unchanged.

The layout menu applies presets and exposes inline rename/delete controls with Undo. Save a new preset from the name field at its bottom. Presets retain order, ratios, row heights, chart parameters, and per-card appearance. Default layout restores the responsive arrangement. The palette icon opens a compact anchored panel; the sun/moon icon switches the workspace theme.

Colored class rows follow your pointer during dragging, with live movement of neighboring rows. Grips also support arrow-key reordering. Click a label to edit it; drag from the row or grip to move it. Each rank card exposes drag, description, move up, move down, and remove icons; **Add level/category** opens a compact form with duplicate-label validation. Descriptions travel with their labels, and category colors remain attached through reordering. Ranked mode shows level numbers; category mode uses neutral dots.

Edits are saved with the analysis. Recent analyses restores the rubric, results, source, and saved layout. Edits to the left-panel rubric apply to the next analysis.

## Export

Select one card or a collection, then choose PNG, SVG, self-contained HTML, structured JSON, or CSV. Images can use the current composition or separate files. PNG/SVG with data and separate-card collections are bundled as ZIP files. Choose 1×–3× resolution, transparency, source inclusion, and destination; filenames never overwrite existing exports. The width field applies to separate cards; compositions retain the screen’s proportions.

HTML bundles ECharts, fonts, card settings, ranking, and optional source images into one offline file. Context cards retain their source browser. Copy in HTML mode produces a sandboxed iframe embed; JSON and CSV can also be copied. JSON uses the `judy.cards/v1` schema and preserves per-card ranges and model settings. SVG charts are vector; context snapshots and source photos are raster images within SVG. Source inclusion can be disabled.

## Models

| Family | Inputs | Role |
| --- | --- | --- |
| KnowLine 4B Gen5.5 | Text, images, frames | Default rubric classifier |
| GLiClass v4 Edge | Text | Fast text option |
| SigLIP 2 / CLIP | Images, frames | Fast image–label similarity |
| GLiClass Vision | Text, images, frames | Optional vision classifier |
| NLI | Text | Optional entailment classifier |
| LLM (System One scoring) | Text | Any decoder language model with a chat template |
| System One API | Text, images, frames | System One decision services: OpenRouter or Zenmux (TypeSafe Jev), Gemini Decisions, self-hosted |
| Chat API (OpenAI-compatible) | Text, images, frames | Hosted APIs, Ollama, llama.cpp server, LM Studio, vLLM |

KnowLine, Edge, GLiClass Vision 2B, and SigLIP 2 weights and Docling PDF/OCR assets are installed. The model library shows installed/download status. Other checkpoints must match a supported family and use Transformers-compatible safetensors; GGUF is not supported. Custom remote Python code is disabled. Links open externally in your browser. Use short visual labels with SigLIP/CLIP. Model quality depends on the rubric and material; a model family is not a guarantee of accuracy.

**System One scoring.** KnowLine and the LLM family ask each item as one System One question (the rubric as ordered levels or categories) and read the probability of every option's answer token in a single pass, so every item gets a full label distribution, not just one label. The LLM family accepts any Transformers decoder checkpoint with a chat template (`…ForCausalLM`, or a multimodal checkpoint used for its text). Reading the input twice is a trained KnowLine behaviour, so it is on for KnowLine and off by default for other models. Checked on the KnowLine weights: the LLM family with read-twice on reproduces native KnowLine scores exactly. Quality varies by model; use the trial and your labels to measure it.

**API engines.** In Models, **Add a model → API** adds a network engine by URL. All kinds below send the items you judge to that service: model cards say so, and Judy asks once per session before the first trial or Judge. Keys are stored in `data/models/registry.json` on this computer, sent only to that service, and never shown in the interface or written into runs or exports.

**Chat API (OpenAI-compatible).** Any `/chat/completions` service: hosted APIs, or local runtimes such as Ollama (`http://127.0.0.1:11434/v1`) and llama.cpp's `llama-server` (`http://127.0.0.1:8080/v1`); **List models** fills in what the service offers. The rubric is asked with lettered options, and on loading Judy probes the service to choose the best method it supports:
- *Token probabilities* (`top-k`): the probability of each option letter as the first answer token, from the service's top 20 alternatives, renormalised over the letters. Where it measurably helps, the request ends with an assistant turn `Answer:` that the model continues; reasoning is turned off with `reasoning_effort: none` where accepted. Each item records its *coverage*, the share of first-token probability that landed on option letters.
- *Sampled*: the question is asked N times (5 by default), constrained to a valid letter with a JSON schema where supported, and the distribution is the share of answers. Used when the service gives no token probabilities, or for any item whose coverage is below 50%.
Every result records how it was scored (`fidelity`: exact, reported, top-k or sampled), and the trial and Items table say so. Settings (*Classification*): `method` (auto, top-k, sampled), `samples`, `min_coverage`, `thinking`, `concurrency` (2), `timeout`, and `extra` request fields passed through. Checked with Ollama 0.40 (llama3.2 1B, Qwen 3.5 4B with reasoning off: 99.8–99.9% coverage) and llama.cpp b12110 serving the same llama3.2 GGUF (same top label on 8 of 8 items as Ollama, within 0.07).

**System One.** System One is a de facto request format from the Jev / OpenJev ecosystem, not a formal standard: a shared input plus named questions of type `noul` (yes/no), `choice` (categories) or `score` (ordered levels), answered with a probability for every option. TypeSafe's Jev models use it (served by OpenRouter and Zenmux at `/api/v1/systemone`), the bundled KnowLine server implements it, and Google's Gemini Decisions API uses the same question types under its own envelope. Judy asks one question per item (your rubric). Providers differ, so each System One entry has a dialect:

| Kind / preset | Endpoint | Key | Notes |
| --- | --- | --- | --- |
| Gemini Decisions | `generativelanguage.googleapis.com/v1beta/decisions` | `x-goog-api-key` | model `gemini-decision-1`; `input` text or image blocks; `resolution` setting for images |
| OpenRouter (Jev) | `openrouter.ai/api/v1/systemone` | Bearer | model required, e.g. `typesafe/jev-1.14`; images as `assets` |
| Zenmux | `zenmux.ai/api/v1/systemone` | Bearer | model required; text only in Judy (Zenmux takes images as multipart uploads) |
| Self-hosted | any `…/v1/systemone` | Bearer (optional) | e.g. the bundled KnowLine server; choice options keyed by index |

Hosted dialects key choice options by your label names. Known hosts are recognised from a pasted URL. A provider's refusal or safety block is an item-level outcome: a trial shows it on that item and continues; Judge stops at that item with completed items saved. Rate limits (HTTP 429) are retried with the provider's `Retry-After`. These dialects follow each provider's published API documentation and are tested against strict fakes of those contracts; they have not yet been run against the live hosted services.

The *System One service* kind takes a service URL, an optional API key and an optional model name. Judy sends each item as a System One request and maps the returned option probabilities onto your labels; requests run in parallel (4 by default). Checked against the bundled KnowLine server running locally: identical scores to native KnowLine.

**Model worker.** Models load and run in a separate worker process (`Judy.exe --worker`), not in the window's process. Pause and Stop finish the current batch, and end the worker if that takes more than 3 seconds; completed items stay saved and the next run starts a fresh worker. If model code crashes, the run reports it and the window stays open. The worker's log is `data/logs/worker.log`.

**Batching.** Encoder families batch by default (GLiClass 16, GLiClass Vision 4, CLIP/SigLIP 32, NLI 16 on a GPU). When a model first scores, Judy scores a few items both one at a time and batched, and batches only if the results agree (probabilities within 0.02) and batching is faster; while running, two slow batches in a row halve the batch size, and that cap is remembered per model, device and settings in `data/models/batching.json`. Language models (KnowLine, LLM) score one item at a time by default so scores are exactly reproducible: measured on KnowLine, batching shifted probabilities by up to 0.03 and only batches of 2 were faster. Set *Classification → batch_size* in the model's settings to opt in. Measured end to end on an RTX 5080: GLiClass Edge 2.8× faster (same top label on 210 of 210 items), SigLIP 2 identical results.

The model downloader retries interrupted metadata and file requests, retains completed downloads, and checks model files before marking them ready. Interrupted downloads offer **Retry** in the library.

Judy’s logo is a cluster of five eyes at different angles, blinking independently. Reduced-motion preferences disable blinking.

## Interpretation and limits

Ranked score = expected rubric index, scaled to 0–100, assuming equally spaced levels. Category mode never invents a rank: numeric charts show top-label probability and category views show the supplied labels. These probabilities are relative to the selected labels, not independently calibrated accuracy. Curve and trailing-average edits change the view, not saved scores.

Structured imports accept up to 30,000 records, 200 fields, and 100 MB per file. Excel formulas use their last saved values and are never executed. JSON record collections use JSON Pointer paths; nested field values are retained. Empty selected fields are skipped with a visible explanation. Legacy .xls files should be saved as .xlsx or CSV first.

Video is sampled into individual still frames. This version does not infer motion, cross-frame events, or audio. Frame times use frame index / reported FPS; variable-frame-rate timestamps may be approximate. Images sort naturally by filename. Imports retain managed JPEG copies at up to 2,048 px; original files are untouched. Collections are limited to 2,000 images/frames.

KnowLine uses its released prompt layout and label-token scoring, BF16 on CUDA, and capped image resolution. It does not reproduce the vendor's SGLang/FP8 serving benchmark. Full inputs are checked against application limits rather than silently truncated. English sentence rules and approximate Docling page provenance are used. Complex document reading order and OCR deserve inspection.

## Local storage and development

Back up **data** to preserve documents, media, model weights, analyses, and settings. The embedded interface blocks network requests and communicates directly through Qt WebChannel; there is no localhost server. Only the separate model downloader and API engines (from the model worker) access the network. Pause/resume preserves completed items; closing the app interrupts an in-progress operation after saving completed work.

Source: `desktop.py`, `studio/`, `ui/`, `vendor/`. Python 3.12; requirements are listed in `requirements.txt`. Run `python desktop.py`; test with `python -m pytest tests -q`; package with `Judy.spec`. See `JUDY-VALIDATION.md` for the current tested scope.


### Dashboard and controls

Qt/PySide6 packages the local desktop application. SortableJS 1.15.6 handles pointer-driven card and rank reordering, a constrained filled-row layout manages coupled resizing with equal 16 px outer and inner spacing, Shoelace 2.20.1 supplies themed accessible menus, and ECharts supplies chart marks, scales, and legends. Manrope and all UI assets are bundled locally.

X/Y meanings appear as ECharts legend keys. Dense numeric mark labels are off by default; the editor can enable them. Hover source cards follow the pointer, preferring the space above it and flipping below near the top edge. The files grid and gallery link to live chunk inspection. Per-card light/dark mode and palettes also apply to the card editor and source hover.

### Provider parameters

Use the settings icon beside an engine in the model library. Common controls cover device, precision, token limit, classification mode, and threshold where supported. Expand the engine-specific stages for labeled switches, number fields, choices, lists, and nested-field editors: weight loading, tokenizer/processor construction, prompt layout, input processing, pipeline calls, and native forward calls. Native checkpoint signatures populate additional controls after loading. Every option has a reset; Reset engine defaults clears overrides. Examples and concise help accompany the controls. Raw JSON is an optional, collapsed advanced view with an explicit Apply action. Settings are saved per engine and copied into each analysis and structured export.

KnowLine supports header/read-twice layout options and explicit option rotations. GLiClass supports its native classification call options, including examples, retrieval examples, prompt overrides, thresholds, hierarchical output, and adapter IDs when the checkpoint supports them. Batch size is passed to the provider, but Judy currently submits one source item at a time so progress and pause checkpoints remain per item. Multiple-label provider scores and raw output are retained; charts use normalized shares for a comparable ranking.

Checkpoint-specific keyword arguments are passed through, rather than limited to a fixed UI whitelist. Their support depends on the installed provider/checkpoint and available optional dependencies; incompatible options produce provider errors. Input text/images/classes, device selection, tensor format, local-only loading, and disabled remote code/truncation are explicitly listed as managed inputs. Audio and training APIs are outside this application’s inference scope.

The already-built UI is included. To rebuild its bundled dependencies, use `npm ci` then `npm run build` in `ui-build` (requires Node.js only for development). Python packaging continues to use `Judy.spec`.

Rows hold at most four cards, with fewer columns on narrower windows to give charts room. Cards remain square or horizontally rectangular, including when resizing or restoring older layouts. Short collections can expand only within those proportions; a balanced composition takes priority over filling unused vertical space. Larger collections scroll with uniform 16 px gaps and outer margins. Viewport expansion does not overwrite saved preferred row heights.
