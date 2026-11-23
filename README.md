<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/judy-hero-dark.svg">
    <img alt="Judy" src="docs/readme/judy-hero-light.svg" width="100%">
  </picture>
</p>

# Judy

Judy is a Windows desktop app for classifying text, records, images, video frames and audio with models that run on your own computer, then looking at the results and exporting them. It is made for digital humanists: load a model, load your data, write a rubric, judge, read the charts, export, and get back to your research.

Judy is not a full analysis suite. It assumes your data is ready and gets you from a question to evidence you can cite.

![Judy's workspace: narrative tension across The War of the Worlds](docs/readme/workspace.webp)

## What it does

**Classify.** Write a rubric: a question with ranked levels (Calm → Terrifying), categories, or tags that can apply together. Judy judges every passage, record, picture, video frame or audio clip against it.

**Choose and compare models.** Load models from the model panel: rubric-scoring models (KnowLine), zero-shot classifiers (GLiClass, DeBERTa), image and audio matchers (SigLIP 2, CLAP), or a compatible model of your own. Compare several engines on the same sample before a long run, see how often each agrees with your own labels, and keep the evidence.

**Check the results.** Try a rubric on 10 items before judging everything. Label items as you read, and the model scorecard reports agreement with your labels, with a confidence range, where each model goes wrong, and whether its confidence can be believed. Compare runs side by side with agreement and Cohen's κ.

**See it.** Nineteen chart types, from trajectories and probability rivers to heatmaps and ranked lists, built on Apache ECharts, plus cards that show the items themselves: a reader, gallery, timeline and source viewer. 92 color palettes, each tuned for dark and light, one click away. Click any mark to read the passage or see the picture behind it.

**Export it.** Charts as PNG or SVG, results as CSV, Excel or JSON, interactive pages that open in any browser, and research bundles that record the rubric, model and settings behind every result.

**Go further when you want to.** Search by meaning, find names and places in text, find objects in pictures, check claims against your sources, map items by similarity, label efficiently, run several questions at once, and queue batch runs overnight.

![Comparing models on the same rubric](docs/readme/compare-engines.webp)

## A closer look

Every picture below is Judy at work on public-domain material that comes with its guide, shown in the light and the dark theme.

### Judge a source and watch the workspace fill in

![Judging Edgar Allan Poe's The Tell-Tale Heart for narrative tension with GLiClass Edge, and the workspace drawing its charts](docs/readme/judge.gif)

Edgar Allan Poe's "The Tell-Tale Heart", the sample story that comes with Judy, judged two sentences at a time for narrative tension by GLiClass Edge on this computer. The charts appear as the results arrive.

### Read a novel alongside its chart

![Exploring narrative tension in Dracula: selecting peaks on the Trajectory moves the reader, the source viewer and the timeline to that passage](docs/readme/explore.gif)

Narrative tension through Bram Stoker's *Dracula*, judged passage by passage by KnowLine 4B. Select a peak on the Trajectory and the annotated reader, the source viewer and the source timeline all move to that passage, so you read what the model scored. One click switches between the dark and light themes.

### Follow a question through a year of newspapers

![427 passages from US newspapers in 1918, sorted into five kinds of influenza coverage and drawn along their publication dates](docs/readme/newspapers.webp)

427 passages from US newspapers of 1918, sorted by GLiClass Edge into cases and deaths, public health orders, medical advice, advertisements and other news. The spreadsheet's date field becomes the time axis, so every chart that follows the source runs from January to December, and each item is named by its newspaper.

![The card editor switches the Trajectory to the probability of public health orders, highlights that label and marks the second wave with a note](docs/readme/editor.gif)

The card editor changes what a card plots and how it reads. Here the Trajectory switches to the probability of *Public health orders*, highlights that label, and marks the autumn wave with a note. Long runs get a rolling mean by themselves and the axis says so; keys wrap instead of hiding labels; label names can be shortened for every chart at once; and a source line with the model, rubric and item count travels with every export.

### Write a rubric, then try it first

![A category rubric for vehicle complaints, with the exact prompt the model receives](docs/readme/rubric.webp)

A rubric is a question and its answers: ranked levels, categories, or tags that can apply together. Judy shows the exact prompt each model receives.

![Trying the narrative tension rubric on 10 passages of The War of the Worlds before judging all 365](docs/readme/trial.webp)

**Try on 10 items** judges a small sample before a long run. Tick or correct each answer and your labels count towards the model scorecard.

### Choose the model with your own labels

Compare engines on the same sample and see how often each one agrees with you, how fast it is, and where they disagree.

![The model scorecard for vehicle complaint categories: agreement with your labels, a confidence range, where each model goes wrong and whether its confidence can be believed](docs/readme/scorecard.webp)

The model scorecard reports agreement with your labels with a confidence range, which labels each model confuses, and whether its confidence matches how often it is right.

![A rubric test for vehicle complaints, pointing out two labels the model could not separate](docs/readme/rubric-test.webp)

**Test a rubric** looks for labels that overlap or are rarely chosen, before you trust a long run.

### See where runs disagree

![Two models judging how Dracula is told, stacked as run ribbons, with their scores overlaid and one passage compared across runs](docs/readme/compare-runs.webp)

Two models judged how *Dracula* is told: dialogue, action, description, reflection, or letter and journal. Run ribbons stack their labels item by item, the overlay draws both on one axis, and **Item across runs** shows the selected passage with every run's probabilities.

### 92 palettes, each tuned for dark and light

![Switching palettes and themes across the whole workspace](docs/readme/palettes.gif)

Palettes change the whole workspace or a single card. Labels keep their colors when you reorder them, and ranked levels step along a ramp from the weakest to the strongest.

### Pictures, video and sound

![Public-domain photos sorted into people and vehicles, wildlife, landscapes and spaceflight](docs/readme/photos.webp)

Images, video frames and audio clips are judged against the same kinds of rubrics, with the gallery, frame timeline and listening room built for them.

![Finding buses, cars and bison in a photo of a traffic jam in Yellowstone](docs/readme/objects.webp)

**Find objects** draws boxes around what you name, such as a bus, a car or a bison, across a whole folder of pictures.

### Search, check and map

![Searching The War of the Worlds by meaning for crowds fleeing in panic](docs/readme/search.webp)

**Search** ranks passages by meaning, not only by words: *crowds fleeing in panic* finds the flight from London in *The War of the Worlds*.

![Checking claims about the Challenger launch against the Rogers Commission report](docs/readme/claims.webp)

**Check claims** reads each claim against your sources and quotes the passages that support or contradict it, here the Rogers Commission report on the Challenger accident.

![1,457 vehicle complaints mapped by similarity and grouped by Judy](docs/readme/map.webp)

The **similarity map** places items near each other when they read alike, and can group them for you.

### Export for a paper or a slide

![The export window with the workspace's cards, formats and sizes](docs/readme/export.webp)

Save charts as PNG or SVG at slide, page or square shapes with larger text, results as CSV, Excel or JSON, interactive pages that open in any browser, or research bundles that record the rubric, model and settings behind every result.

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
