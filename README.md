# Judy

Judy is a Windows desktop app for classifying text, records, images, video frames and audio with models that run on your own computer, then looking at the results and exporting them. It is made for digital humanists: load a model, load your data, write a rubric, judge, read the charts, export, and get back to your research.

Judy is not a full analysis suite. It assumes your data is ready and gets you from a question to evidence you can cite.

![Judy's workspace: narrative tension across The War of the Worlds](ui/wiki/welcome-workspace-light.webp)

## What it does

**Classify.** Write a rubric: a question with ranked levels (Calm → Terrifying), categories, or tags that can apply together. Judy judges every passage, record, picture, video frame or audio clip against it.

**Choose and compare models.** Load models from the model panel: rubric-scoring models (KnowLine), zero-shot classifiers (GLiClass, DeBERTa), image and audio matchers (SigLIP 2, CLAP), or a compatible model of your own. Compare several engines on the same sample before a long run, see how often each agrees with your own labels, and keep the evidence.

**Check the results.** Try a rubric on 10 items before judging everything. Label items as you read, and the model scorecard reports agreement with your labels, with a confidence range, where each model goes wrong, and whether its confidence can be believed. Compare runs side by side with agreement and Cohen's κ.

**See it.** Nineteen chart types, from trajectories and probability rivers to heatmaps and ranked lists, built on Apache ECharts, plus cards that show the items themselves: a reader, gallery, timeline and source viewer. 92 color palettes, each tuned for dark and light, one click away. Click any mark to read the passage or see the picture behind it.

**Export it.** Charts as PNG or SVG, results as CSV, Excel or JSON, interactive pages that open in any browser, and research bundles that record the rubric, model and settings behind every result.

**Go further when you want to.** Search by meaning, find names and places in text, find objects in pictures, check claims against your sources, map items by similarity, label efficiently, run several questions at once, and queue batch runs overnight.

![Comparing models on the same rubric](ui/wiki/compare-engines-light.webp)

## Download and install

1. Go to [Releases](../../releases) and download every file of the latest version: `Judy-Setup-<version>.exe` and its `.bin` parts (about 3 GB in all). Keep them in the same folder.
2. Run `Judy-Setup-<version>.exe`. Windows may say it protected your PC, because the installer isn't signed yet. Choose **More info**, then **Run anyway**.
3. Choose where to install Judy and where to keep your data. If you install Judy to a folder of your own, such as `D:\Judy`, your files, results, models and exports all stay in that folder.

Judy installs for your Windows account and doesn't need administrator rights.

**Requirements**

- 64-bit Windows 10 or 11.
- About 6 GB for Judy, plus up to 18 GB for the models you choose to download.
- An NVIDIA graphics card is optional. Judy uses one when it's available and the processor otherwise. Everything works without one, but large models are much slower.
- An internet connection the first time you download each model. After that, Judy works offline.

## First steps

1. Open **Files** and import a document, a spreadsheet, pictures, a video or audio. Or choose **Sample story** to try Edgar Allan Poe's "The Tell-Tale Heart".
2. Open **Models** and download a model. GLiClass Edge is small and fast for text; KnowLine 4B is the most capable.
3. Write a rubric, or use the default one for narrative tension.
4. Choose **Try on 10 items** to check the rubric, then **Judge**.
5. Read the workspace, change the palette, and export what you need.

The built-in guide (press **F1**) covers every feature, with pictures in both themes.

## Your data stays on your computer

Judy reads your files, runs its models and keeps your results on this computer. Nothing is uploaded. Models are downloaded only when you ask, from their public pages. If you add an online engine, Judy shows what it will send and asks before sending anything.

## Building from source

Judy is Python 3.12 with PySide6 (Qt WebEngine) and a plain JavaScript interface.

```bash
python -m venv runtime
runtime\Scripts\pip install -r requirements.txt
runtime\Scripts\python desktop.py
```

Run the tests with `python -m pytest tests -q`. Package the app with `python -m PyInstaller Judy.spec`, then build the installer with Inno Setup: `ISCC.exe /DDist="<folder holding Judy.exe>" installer\judy.iss`.

## License

Judy is released under the [MIT License](LICENSE). The open-source components it includes, the models it can download, and the public-domain material used in its guide are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
