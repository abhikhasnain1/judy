'use strict';
/* Everything Judy explains about itself: one entry per card, and the wiki. {metric} becomes "score" or "certainty". */
window.JUDY_GUIDE = {
cards: {
  area: {name: 'Trajectory', what: 'How the {metric} rises and falls from the start of your source to the end.', read: ['Left to right is the order of your source.', 'Higher means a higher {metric}.', 'Each dot is one item, colored by its winning label.'], look: ['Peaks and valleys', 'Long flat stretches', 'Sudden jumps between neighboring items']},
  radial: {name: 'Orbit', what: 'Your whole source wrapped into a circle, so its overall rhythm is visible at a glance.', read: ['Items run clockwise from the top.', 'A longer bar means a higher {metric}.', 'The number in the middle is the average {metric}.'], look: ['Bursts of long bars', 'Sections dominated by one color']},
  stream: {name: 'Probability river', what: 'How likely the model thought each label was, for every item in order.', read: ['Each band is one label.', 'A thicker band means the model gave that label more probability.', 'The bands always add up to 100%.'], look: ['Bands that swell or vanish', 'Places where several bands are similar, which means the model was torn']},
  heatmap: {name: 'Probability matrix', what: 'Every item against every label, showing exactly where the model put its confidence.', read: ['Each column is an item and each row is a label.', 'A brighter cell means a higher probability.'], look: ['One bright cell per column means clear decisions', 'Columns with several dim cells mean uncertain items']},
  ridge: {name: 'Ridges', what: 'For each label, the range of {metric} values among the items that won it.', read: ['Each row is a winning label.', 'A hill shows where those items cluster.'], look: ['Narrow hills, which mean consistent items', 'Wide or double hills, which mean mixed items']},
  distribution: {name: 'Distribution', what: 'How many items fall into each range of {metric}.', read: ['Each bar is a range of values.', 'A taller bar means more items in that range.'], look: ['Where most items sit', 'Two separate humps, which can mean two kinds of material']},
  scatter: {name: 'Certainty map', what: 'Each item as one dot, placed by its {metric} and by how sure the model was.', read: ['Each dot is one item, colored by its winning label.', 'Dots lower on a ranked rubric are less certain.'], look: ['Clusters of similar items', 'Outliers worth reading yourself']},
  ranked: {name: 'Ranked lollipops', what: 'The items with the highest {metric}, in order.', read: ['Each line is one item.', 'A longer line means a higher {metric}.', 'Select one to see the item.'], look: ['The strongest examples in your source', 'How quickly values drop down the list']},
  delta: {name: 'Changes', what: 'How much the {metric} changed from one item to the next.', read: ['Bars above the middle are increases.', 'Bars below the middle are decreases.', 'A taller bar is a bigger change.'], look: ['The sharpest turning points', 'Calm sections with very small bars']},
  cumulative: {name: 'Percentile curve', what: 'What share of your items sit at or below each {metric}.', read: ['Read across from 50% to find the middle item.', 'A steep section means many items share similar values.'], look: ['Steep climbs, which show common values', 'Long flat sections, which show rare values']},
  transitions: {name: 'Label transitions', what: 'How the winning label changes as your source moves from item to item.', read: ['Each circle is a label, and a bigger circle has more items.', 'Arrows show a move from one label to the next.', 'A thicker arrow happens more often.'], look: ['Labels that often lead to each other', 'Labels that rarely connect']},
  treemap: {name: 'Label landscape', what: 'How much of your source each label won.', read: ['Each block is one label.', 'A bigger block means more items.'], look: ['One dominant label', 'Labels the model almost never chose']},
  context: {name: 'Context', what: 'One source item shown above a small chart, so you can read it where it happened.', read: ['Use the slider or arrows to move through items.', 'The dashed line marks the current item on the chart.'], look: ['What the item really says at a peak or a dip']},
  source: {name: 'Source viewer', what: 'The selected item in full, with every label probability beside it.', read: ['Select an item on any chart to show it here.', 'The bold label won.', 'The arrows move to the previous or next item.'], look: ['Whether you agree with the winning label', 'Close second choices']},
  gallery: {name: 'Source gallery', what: 'Every item as a tile, colored by its winning label.', read: ['Filter by label with the buttons at the top.', 'Change the order to see the least certain items first.', 'Select a tile to show it across the workspace.'], look: ['Items that do not seem to belong under their label', 'The least certain items']},
  reader: {name: 'Annotated reader', what: 'Your full text, with each passage tinted by its winning label.', read: ['Each tint is one label, as shown in the key.', 'Select a passage to show it across the workspace.'], look: ['Where one label gives way to another', 'Long stretches with the same tint']},
  timeline: {name: 'Source timeline', what: 'Every item in source order as one colored bar. For audio, height follows loudness.', read: ['Each bar is one item, colored by its winning label.', 'Taller means a higher {metric}, or louder sound for audio.', 'The dashed line marks the selected item.'], look: ['Blocks of one color', 'Isolated items that break a pattern']},
  ribbon: {name: 'Run ribbons', what: 'Several runs stacked, so you can see where they gave different labels to the same item.', read: ['Each row is a run and each column is an item.', 'The same color in a column means the same label when runs share labels.', 'A fainter cell means the run was less certain.'], look: ['Columns where colors differ', 'A run that behaves unlike the others']},
  overlay: {name: 'Run overlay', what: 'The {metric} from several runs drawn together on one chart.', read: ['Each line is a run.', 'Lines that stay close mean the runs agree.'], look: ['Stretches where lines separate', 'A run that is always higher or lower']},
  tagtrack: {name: 'Tag timeline', what: 'Which tags apply to each item, in source order.', read: ['Each row is a tag and each column is an item.', 'A colored cell means the tag applies.', 'A stronger color means a higher probability.'], look: ['Stretches where one tag keeps appearing', 'Tags that start or stop at the same point']},
  tagbars: {name: 'Tag frequency', what: 'How many items carry each tag.', read: ['Each bar is one tag.', 'A longer bar means more items carry it.', 'An item can count toward several tags.'], look: ['Tags that appear almost everywhere', 'Tags that almost never appear']},
  cooccur: {name: 'Tag pairs', what: 'How often two tags appear on the same item.', read: ['Find one tag across the top and another down the side.', 'The number is how many items carry both.', 'The diagonal shows the total for each tag.'], look: ['Tags that usually appear together', 'Tags that never overlap']},
  tagcount: {name: 'Tags per item', what: 'How many tags items usually carry.', read: ['Each bar is a number of tags.', 'A taller bar means more items carry that many.'], look: ['Many items with no tags', 'Items that carry too many tags, which can mean a cutoff is too low']},
  across: {name: 'Item across runs', what: 'How every compared run judged the selected item.', read: ['Each block is one run.', 'The colored bar shows that run’s probability for each label.'], look: ['Items where runs disagree', 'Runs that agree but with very different confidence']}
},
groups: ['Start here', 'Your material', 'Judging', 'Reading results', 'Charts and cards', 'Reference'],
articles: [
{id: 'welcome', group: 'Start here', title: 'Welcome to Judy', body: `
Judy uses AI models to rank or classify your text, data, images, video frames and audio, then shows the results as they arrive.

## The basic steps
1. **Choose your files.** {{files|Open your files}} and import something, or choose a file you already have.
2. **Write a rubric.** {{rubrics|Open the rubric workspace}} and say what the model should judge.
3. **Choose a model.** {{models|Open Models}} and pick one that accepts your kind of data.
4. **Try it.** Use **Try on 10 items** to check your rubric before judging everything.
5. **Judge.** Charts fill in as each item is finished.
6. **Compare and export.** {{database|Open the Database}} to compare runs and save your results.

## Find anything quickly
Press **Ctrl K** to open the command palette and search for any action. Press **F1** to open this wiki.

Next: [[rubrics-writing|Writing a good rubric]]`},
{id: 'files', group: 'Your material', title: 'Files and groups', body: `
{{files|Open your files}} from the source card in the sidebar. Everything you import stays in this library.

## Choosing what to judge
Select one or more files, then choose **Judge**. Several files are judged together as one source, and text and data items remember which file they came from.

You can judge one kind of file at a time. If your selection mixes kinds, Judy asks you to keep one.

## Groups
Groups are named collections, such as "Interviews, round one". Select files and create a group, or add them to one you already have. Choosing a group selects all of its files. A file can be in several groups.

## Removing a file
**Remove from library** only hides the file. Saved runs that used it keep their results.

## What each import accepts
| Kind | Formats |
| --- | --- |
| Documents | PDF, EPUB, DOCX, TXT |
| Structured data | CSV, TSV, Excel, JSON, JSONL |
| Images | PNG, JPG, WebP, BMP, TIFF |
| Video frames | MP4, MOV, MKV, AVI, WebM, M4V |
| Audio | WAV, MP3, M4A, AAC, FLAC, OGG, Opus, WMA, AIFF |

See also: [[audio|Working with audio]], [[limits|Limits]]`},
{id: 'audio', group: 'Your material', title: 'Working with audio', body: `
Judy decodes audio on this computer and splits it into clips. Each clip is judged as one item.

## Clip length
The default is 10 seconds. Set the length to 0 to keep each file whole. Shorter clips show changes in more detail, and longer clips give the model more to hear.

## Which models can judge audio
- **CLAP** runs on this computer. It matches how something sounds against your label text, so it suits music, machinery, weather and similar sounds.
- **Chat API services** can judge audio if the service's model accepts audio.

CLAP does not understand the words someone says. Judy does not transcribe speech yet.

## Writing labels for CLAP
Describe the sound itself, such as "a rhythmic drum beat". Label wording strongly affects CLAP's results, so run a trial on your own recordings first.

See also: [[models|Choosing a model]]`},
{id: 'rubrics-writing', group: 'Your material', title: 'Writing a good rubric', body: `
A rubric tells the model what to judge. {{rubrics|Open the rubric workspace}} to write one.

## What the model reads
The **question**, the **answer type**, and each **label with its description** are sent to the model. The name, notes and tags are only for you.

The panel on the right shows the exact text the selected engine receives, updating as you type.

## Ranked levels or categories
- Use **ranked levels** when the answers have an order, such as Calm to Critical. List them from lowest to highest. Judy calculates a score from 0 to 100.
- Use **categories** when order does not matter, such as Dialogue or Action.
- Use **tags** when several answers can apply to one item. See [[tags|Multi-tagging]].

## Tips
- Ask about one thing at a time.
- Describe what belongs under each label, and how neighboring labels differ.
- Say what should not count. For example, "violent words alone do not imply tension".
- Test the rubric on a small sample before judging everything.

## Versions
Changing the question, answer type or labels creates a new version. Editing the name, notes, tags or colors does not. Every run records the version it used.

See also: [[examples|Labels and examples]], [[trials|Trying a rubric]]`},
{id: 'tags', group: 'Your material', title: 'Multi-tagging', body: `
Choose **Tags** as the answer type when one item can have several answers, such as Weather and Family on the same passage.

## How tags are scored
Each tag gets its own yes-or-no probability, so these probabilities do not add up to 100%. A tag applies when its probability reaches its **cutoff**, which starts at 50%.

## Which models can tag
KnowLine, language models, GLiClass, GLiClass Vision, DeBERTa, SigLIP, System One services and Chat API services can tag. CLAP cannot, because it only compares labels with each other.

Language models and chat services ask one question per tag, so more tags take longer.

## Adjusting cutoffs
Open the **Items** table to move a cutoff. The results and charts update without scoring anything again.

To let Judy choose, label at least 3 items and choose **Learn from my labels**. A tag needs both items that have it and items that do not. SigLIP's probabilities are often low, so it usually needs learned cutoffs.

## Labelling
Select every tag that belongs on an item, or use the check mark when the model's tags are right. Choosing no tags is also an answer.

See also: [[examples|Labels and examples]], [[rubrics-writing|Writing a good rubric]]`},
{id: 'examples', group: 'Your material', title: 'Labels and examples', body: `
A label is your own answer for an item. You can add labels in a trial, a comparison or the Items table.

## What labels do
- **Measure agreement.** Judy compares the model's answers with yours.
- **Guide the model.** With **Use my labels as examples** on, Judy adds your labels to the prompt for engines that support examples.

## How examples are chosen
Judy sends up to 8 examples, newest first and balanced across labels. Each example is limited to 600 characters. Examples are text only, so labels on images and audio clips are used for agreement but are not sent as examples.

## What labels do not do
Labels never retrain a model, and they do not change results you already have. Examples apply to the next new trial, comparison or run.

Labels belong to one rubric. Another rubric with the same label names does not share them. If you rename, add or remove a label, labels made under the earlier label set stop applying.

## Keeping agreement fair
Trials and comparisons never show an item its own label. In a full run, labels that guided the run are left out of its agreement score.`},
{id: 'models', group: 'Judging', title: 'Choosing a model', body: `
{{models|Open Models}} to download, add or choose an engine.

| Engine | Accepts | Good for |
| --- | --- | --- |
| KnowLine 4B | Text, images, frames | Careful rubric scoring |
| GLiClass Edge | Text | Fast text classification |
| GLiClass Vision 2B | Text, images, frames | Text and image classification |
| DeBERTa Zero-shot | Text | Compact text classification |
| SigLIP 2 | Images, frames | Fast visual matching |
| CLAP | Audio | Sound and music matching |
| Language model | Text | Any local model with a chat template |
| System One API | Text, images, frames | Hosted decision services |
| Chat API | Text, images, frames, audio | Ollama, llama.cpp and OpenAI-compatible services |

## Local and network engines
Local engines run on this computer. Network engines send your items to the service you added, and Judy asks before sending anything.

## How probabilities are measured
Every result records its **fidelity**:
- **Exact:** read directly from the model on this computer.
- **Reported:** returned by a System One service.
- **Top-k:** taken from the top token probabilities a chat service returns.
- **Sampled:** the share of repeated answers, used when a service gives no probabilities.

See also: [[privacy|Privacy]], [[comparing-engines|Comparing engines]]`},
{id: 'trials', group: 'Judging', title: 'Trying a rubric', body: `
**Try on 10 items** scores a spread-out sample of your source. Nothing is saved as a run.

You can try 5, 10, 20 or 50 items. Judy estimates how long the full source will take.

## Checking the answers
Use the check mark when the model is right, or choose the correct label when it is wrong. Your labels are saved, and up to 30 of them are checked again in each trial so the agreement score covers your earlier work.

Try another sample to test different items. When you are happy, choose **Judge**.

See also: [[examples|Labels and examples]]`},
{id: 'chunks', group: 'Judging', title: 'Chunks and context', body: `
Text is divided into **chunks**, and each chunk is judged separately.

| Unit | One chunk is |
| --- | --- |
| Sentences | One or more sentences |
| Paragraphs | One or more paragraphs |
| Words | A fixed number of words |
| PDF pages | Real pages of a PDF |
| Pages | About 300 words |

Smaller chunks show more detail, while larger chunks give the model more to read.

**Preceding context** gives the model the words just before each chunk as background. The model is told to judge only the chunk itself.

Images, video frames, audio clips and data records are already separate items.`},
{id: 'comparing-engines', group: 'Judging', title: 'Comparing engines', body: `
**Compare engines** scores the same sample with 2 to 6 engines side by side, along with up to 30 of your labelled items. Nothing is saved as a run.

Use it to choose a model before a long run. To compare complete saved runs, use the [[database|Database]].`},
{id: 'search', group: 'Judging', title: 'Search and ranking', body: `
{{search|Search your files}} by describing what you are looking for. Every item is ranked by how closely it matches, even when it does not use your exact words.

| Kind of file | How it is matched |
| --- | --- |
| Text and data | BGE Small compares meaning, and items containing your exact words move up. |
| Images and video frames | SigLIP 2 compares your description with each picture. |
| Audio | CLAP compares your description with each clip. |

The first search of a file reads every item. Judy keeps what it learned on this computer, so later searches are much faster. Text search needs a one-time 134 MB download.

The bar beside a result compares it with the other results. It is not a measure of accuracy.

## Using the results
**Export CSV** saves the ranking. **Keep top results as a file** adds them to your library, ready to judge with any rubric.`},
{id: 'objects', group: 'Judging', title: 'Finding objects', body: `
{{objects|Find objects in pictures}} by naming what to look for, such as "person, red car, dog". Judy draws a labeled box around each one in your images or video frames.

Simple, concrete names work best. Grounding DINO Tiny runs on this computer and needs a one-time download of about 690 MB.

## Reading the results
Choose an object in the list to show or hide it. **Confidence cutoff** sets how sure the model must be before a box appears. Lower finds more but makes more mistakes. Changing it is immediate, because every box is already saved.

Video frames also get a timeline showing when each object appears. Select a mark to jump to that frame.

## Using the results
**Keep these pictures as a file** adds the pictures showing these objects to your library. **Export CSV** and **Export COCO JSON** save the boxes at the current cutoff in pixels.

A box is the model's best guess, so check a sample before relying on counts.`},
{id: 'mentions', group: 'Judging', title: 'Finding things in text', body: `
{{mentions|Find things in text}} by naming the kinds of things to look for, such as "person, place, date". Judy marks each one where it appears in your text and lists what it found most often.

Short, general names work best. GLiNER Medium runs on this computer and needs a one-time download of about 745 MB.

## Reading the results
Each finding has a confidence score. Move the **confidence cutoff** to show more or fewer without searching again. Select a kind of thing to show or hide it, or select an entry under **Most mentioned** to read only the passages that contain it.

## Using the results
**Keep these passages as a file** adds the passages to your library, ready to judge with any rubric. **Export CSV** and **Export JSON** save what is showing at the current cutoff.

A finding is the model's best guess, so check a sample before relying on counts.`},
{id: 'claims', group: 'Judging', title: 'Checking claims', body: `
{{claims|Check claims against your files}} to see what your own documents say about a statement.

For each claim, Judy finds the 8 passages closest in meaning. The model you choose then reads each passage and decides whether it supports the claim, contradicts it, or is unrelated.

| Verdict | Meaning |
| --- | --- |
| Supported | At least one passage clearly backs the claim, and none clearly goes against it. |
| Contradicted | At least one passage clearly goes against the claim, and none clearly backs it. |
| Conflicting | Passages clearly point both ways. Read them side by side. |
| Not found | No passage was clear either way. The evidence may be missing or worded very differently. |

A verdict describes your files. It does not prove that a claim is true in the world, and a model can misread a passage, so check the quoted evidence before relying on it.`},
{id: 'map', group: 'Reading results', title: 'The similarity map', body: `
{{map|Open the similarity map}} to see a whole file at once. Each point is one item, and items with similar meaning sit close together.

Judy sorts the items into up to 8 groups and names text groups after the words that set them apart. **Color by** can also show what a saved run decided, which makes it easy to spot a model treating similar items differently.

Scroll to zoom, drag to move around, and choose a point to read it. **Keep** saves a group as a new file.

Only closeness matters. Left, right, up and down have no meaning, and the distance between faraway groups is only a rough guide. Files over 4,000 items are thinned evenly.`},
{id: 'scorecard', group: 'Your material', title: 'Model scorecard', body: `
The {{scorecard|model scorecard}} shows how far each model can be trusted, measured against your own judgment. It uses your labels and saved runs, so nothing is judged again.

## Rubrics
Each model shows how often it **agrees with you**, with the range the true figure probably falls in. **Same answer every time** is the score from giving the most common answer to everything, so a useful model should clearly beat it.

Judy names a leader only when the models scored the same items and the gap is unlikely to be luck. Labels that guided a run as examples are left out of that run's score.

**Can its confidence be believed?** compares what a model says with how often it is right. This needs at least 30 labels.

## Found items
Select an object or text search and mark a sample of its findings **Right** or **Wrong**. The sample covers every confidence level. Judy then estimates how many findings are right at each cutoff and can suggest one.

| Key | Action |
| --- | --- |
| Y | Right |
| N | Wrong |
| S | Can't tell |
| Z | Undo |

Spot checks show how many findings are right. They can't show what the model missed.`},
{id: 'rubric-testing', group: 'Your material', title: 'Testing a rubric', body: `
{{rubric-test|Test a rubric}} on a small sample before a long run. Judy points out wording that may cause trouble, and nothing is saved as a run.

## What it looks for
- **Overlapping labels:** the model could not choose between two answers.
- **Unused labels:** an answer was never given. The sample may not contain it, so check before removing it.
- **One answer for everything:** the rubric may not separate your items.
- **Missing or repeated descriptions:** labels with nothing to tell them apart.
- **Models disagreeing:** test with two models to see whether the question can be read more than one way.

## Checking a rewrite
Choose a second version under **Compare it with**. If at least 10 of the tested items have your labels, Judy reports which version matches them better. Without labels it can only say which version left the model more decided, which doesn't mean more correct.

A clean result means no problems showed up in this sample. It doesn't prove the rubric is good.`},
{id: 'smart-labelling', group: 'Your material', title: 'Smart labelling', body: `
{{smart|Start smart labelling}} on a finished run. Judy shows the items where your judgment teaches the most: the model was unsure, models disagree, or the answer is rare.

| Key | Action |
| --- | --- |
| 1 to 9 | Choose that label, or turn that tag on or off |
| Enter | Accept the suggestion, or save your tags |
| S | Skip this item |
| Z | Undo your last label |

After a label, Judy may offer very similar items that got the same answer. Nothing is labelled unless you select it.

**Run again with my labels** judges the source again using your labels as examples. Compare the two runs in the [[database|Database]] to see whether it helped.

Agreement on this screen is measured on the hardest items, so it will usually be lower than agreement across a whole run.`},
{id: 'questions', group: 'Judging', title: 'Several questions', body: `
{{ask|Ask several questions}} to answer 2 to 8 rubrics about every item in the current source, and read the answers side by side.

Judy uses the model and chunk settings you have chosen in the workspace. Each question is saved as its own run, so you can open it, chart it or compare it in the [[database|Database]].

## Reading the answers
Choose a label at the top of a column to show only the items with that answer. **Least certain first** brings up the items most worth checking.

## Speed
Services that follow the System One format receive all the questions for an item in one request. Models on this computer answer one question at a time.

To run many files or models at once, use [[batch|Batch runs]].`},
{id: 'batch', group: 'Judging', title: 'Batch runs', body: `
{{batch|Open batch runs}} to judge many combinations without watching over them. Choose files or groups, rubrics and models, and Judy runs every combination, one at a time.

## Before you start
The plan lists every run and an estimated time. Estimates come from how each model performed on earlier runs, so a model you have not used yet has no estimate.

| In the plan | Meaning |
| --- | --- |
| Ready | This run will be judged. |
| Already judged | A finished run has the same source, rubric wording, model, chunks and examples. Turn on **Run finished work again** to repeat it. |
| Can't run | The model cannot handle this data or rubric, or is not downloaded. The reason is shown beside the run. |

## While it runs
If one run fails, Judy records the reason and moves on to the next. **Pause** stops after the current items and keeps them. **Resume** continues from the same place, even after closing Judy. **Stop** cancels the runs that have not finished.

Other analyses wait until the batch is paused or finished.

## Afterwards
Every run is saved like any other. Open one, or choose **Compare in Database** to compare up to 8 of them.

Models that use an online service ask for your agreement before anything is sent. See [[privacy|Privacy]].`},
{id: 'workspace', group: 'Reading results', title: 'Arranging the workspace', body: `
## Layout
Open **Layout** to choose 1 to 6 cards per row and a row height. A workspace can hold up to 24 cards.

Drag a card's header to move it. Drag its edge or corner to resize it. Cards snap to whole columns and full rows, up to 4 rows tall. The arrows icon makes a card fill its row.

## Ready-made workspaces
**Layout → Workspaces** arranges a grid for your kind of data, or for comparing models or rubrics.

## Linked items
When a source card is on the grid, selecting an item on a chart shows it in every linked card.

## Palettes
The palette button changes the colors. **Harmonies** blend related hues and **Tonal** palettes center on one hue. Every category gets its own color, and ranked levels step from weakest to strongest. Each card can also use its own palette or theme.

See also: [[reading-numbers|Understanding the numbers]]`},
{id: 'reading-numbers', group: 'Reading results', title: 'Understanding the numbers', body: `
| Term | Meaning |
| --- | --- |
| Probability | How much of the model's confidence went to one label. A result's probabilities add up to 100%. |
| Winning label | The label with the highest probability. |
| Certainty | The probability of the winning label. |
| Score | On a ranked rubric, the average level weighted by probability, scaled from 0 to 100. |
| Position | How far through the source an item is, from 0% to 100%. |

High certainty means the model was confident. It does not prove the model was correct, so check samples against your own judgment.`},
{id: 'database', group: 'Reading results', title: 'The Database', body: `
{{database|Open the Database}} to compare up to 8 saved runs.

## How items line up
The same text, image or audio clip becomes one row across runs. Text must match exactly, so runs that use different chunk sizes only share the items that match.

## Panels
- **Results** shows each item with every run's answer.
- **Agreement** measures how closely each pair of runs agrees.
- **Cross-tab** shows how two runs' labels meet.
- **Label mix** shows how each run spreads across its labels.

Panels can be moved, resized and hidden. Columns can be rearranged and resized. **Saved views** keep the runs you are comparing.

## Agreement measures
| Measure | Meaning |
| --- | --- |
| Percent agreement | The share of shared items with the same label. |
| Cohen's kappa (κ) | Agreement beyond what chance would produce. 1 is perfect and 0 is chance level. |
| Weighted kappa | Kappa for ranked levels, where near misses count for more than distant ones. |
| Tag overlap | For tag runs, how much two runs' tag sets overlap on an item, averaged across items. |
| Correlation (r) | Whether two score lines rise and fall together, from -1 to 1. |

See also: [[exports|Exporting results]]`},
{id: 'exports', group: 'Reading results', title: 'Exporting results', body: `
## From the Database
| Format | Best for |
| --- | --- |
| Research bundle | A complete record with results, rubrics, prompts, model details, checksums and a README |
| Excel workbook | Browsing results, runs and agreement on separate sheets |
| CSV, long format | R, Python and statistics tools |
| CSV, side by side | Comparing runs row by row |
| JSON | Every result, including every label probability |
| Parquet | Compact long-format data for data tools |

## From the workspace
The export button saves selected cards as PNG, SVG, interactive HTML, JSON or CSV. Interactive HTML includes chart cards but leaves out the source viewer, gallery, reader and Item across runs.

API keys are never included in exports. Source images and audio are referred to by name.`},
{id: 'privacy', group: 'Reference', title: 'Privacy', body: `
Your files, rubrics, labels and results are stored on this computer in Judy's data folder.

Local engines process everything on this computer. Models are only downloaded when you ask for them.

A network engine sends the items you judge to the service you added, along with any labelled examples. Judy tells you what will be sent and asks first. Your API key is sent only to that service.`},
{id: 'shortcuts', group: 'Reference', title: 'Keyboard shortcuts', body: `
| Keys | Action |
| --- | --- |
| Ctrl K | Open the command palette |
| F1 | Open this wiki |
| Up and Down arrows | Move through command palette results |
| Enter | Run the selected command |
| Esc | Close the current window |
| Arrow keys on a card's resize handle | Resize the card |
| Arrow keys on a card's grip | Move the card |`},
{id: 'limits', group: 'Reference', title: 'Limits', body: `
| Item | Limit |
| --- | --- |
| Labels in a rubric | 2 to 20 |
| Rubric question | 8,000 characters |
| Cards in a workspace | 24 |
| Items in one trial | 50 |
| Engines in one comparison | 6 |
| Runs compared in the Database | 8 |
| Text chunks in one run | 30,000 |
| Document size | 100 MB |
| Images in one import | 2,000 |
| Video frames in one import | 2,000 |
| Audio files in one import | 500 |
| Audio clips in one import | 5,000 |
| Length of one audio file | 6 hours |`},
{id: 'glossary', group: 'Reference', title: 'Glossary', body: `
| Term | Meaning |
| --- | --- |
| Rubric | The question and labels a model uses to judge items. |
| Label | One possible answer in a rubric, or your own answer for an item. |
| Item | One thing that is judged: a text chunk, data record, image, frame or audio clip. |
| Source | The file or combined files being judged. |
| Run | One saved judgment of a source by one model and one rubric version. |
| Trial | A quick test on a sample. Nothing is saved as a run. |
| Engine | A model or service that scores items. |
| Example | One of your labelled items sent to the model as guidance. |
| Fidelity | How a result's probabilities were obtained. |`}
]};
