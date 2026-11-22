'use strict';
/* Everything Judy explains about itself: one entry per card, and the wiki. {metric} becomes "score" or "certainty".
   A line of the form ![Caption](name) shows ui/wiki/name-dark.webp or name-light.webp, matching Judy's theme. */
window.JUDY_GUIDE = {
cards: {
  area: {name: 'Trajectory', what: 'How the {metric} rises and falls from the start of your source to the end.', read: ['Left to right is the order of your source.', 'Higher means a higher {metric}.', 'Each dot is one item, colored by its winning label.'], look: ['Peaks and valleys', 'Long flat stretches', 'Sudden jumps between neighboring items']},
  radial: {name: 'Orbit', what: 'Your whole source wrapped into a circle, so its overall rhythm is visible at a glance.', read: ['Items run clockwise from the top.', 'A longer bar means a higher {metric}.', 'The number in the middle is the average {metric}.'], look: ['Bursts of long bars', 'Sections dominated by one color']},
  stream: {name: 'Probability river', what: 'How likely the model thought each label was, for every item in order.', read: ['Each band is one label.', 'A thicker band means the model gave that label more probability.', 'The bands always add up to 100%.'], look: ['Bands that swell or vanish', 'Places where several bands are similar, which means the model was torn']},
  heatmap: {name: 'Probability matrix', what: 'Every item against every label, showing exactly where the model put its confidence.', read: ['Each column is an item and each row is a label.', 'A stronger cell means a higher probability.'], look: ['One strong cell per column means clear decisions', 'Columns with several faint cells mean uncertain items']},
  ridge: {name: 'Ridges', what: 'For each label, the range of {metric} values among the items that won it.', read: ['Each row is a winning label.', 'A hill shows where those items cluster.'], look: ['Narrow hills, which mean consistent items', 'Wide or double hills, which mean mixed items']},
  distribution: {name: 'Distribution', what: 'How many items fall into each range of {metric}.', read: ['Each bar is a range of values.', 'A taller bar means more items in that range.'], look: ['Where most items sit', 'Two separate humps, which can mean two kinds of material']},
  scatter: {name: 'Certainty map', what: 'Each item as one dot, placed by its {metric} and by how sure the model was.', read: ['Each dot is one item, colored by its winning label.', 'Dots lower on a ranked rubric are less certain.'], look: ['Clusters of similar items', 'Outliers worth reading yourself']},
  ranked: {name: 'Ranked lollipops', what: 'The items with the highest {metric}, in order. The card editor can show the lowest instead, and 3 to 40 items.', read: ['Each line is one item.', 'A longer line means a higher {metric}.', 'Select one to see the item.'], look: ['The strongest examples in your source', 'How quickly values drop down the list']},
  delta: {name: 'Changes', what: 'How much the {metric} changed from one item to the next.', read: ['Bars above the middle are increases.', 'Bars below the middle are decreases.', 'A taller bar is a bigger change.'], look: ['The sharpest turning points', 'Calm sections with very small bars']},
  cumulative: {name: 'Percentile curve', what: 'What share of your items sit at or below each {metric}.', read: ['Read across from 50% to find the middle item.', 'A steep section means many items share similar values.'], look: ['Steep climbs, which show common values', 'Long flat sections, which show rare values']},
  transitions: {name: 'Label transitions', what: 'How the winning label changes as your source moves from item to item.', read: ['Each circle is a label, and a bigger circle has more items.', 'Arrows show a move from one label to the next.', 'A thicker arrow happens more often.'], look: ['Labels that often lead to each other', 'Labels that rarely connect']},
  treemap: {name: 'Label landscape', what: 'How much of your source each label won.', read: ['Each block is one label.', 'A bigger block means more items.'], look: ['One dominant label', 'Labels the model almost never chose']},
  context: {name: 'Context', what: 'One source item shown above a small chart, so you can read it where it happened. Choose the chart under Companion chart in the card editor.', read: ['Use the slider or arrows to move through items.', 'On a Trajectory or Probability river, a dashed line marks the current item.'], look: ['What the item really says at a peak or a dip']},
  source: {name: 'Source viewer', what: 'The selected item in full, with every label probability beside it.', read: ['Select an item on any chart to show it here.', 'The bold label won.', 'The arrows move to the previous or next item.'], look: ['Whether you agree with the winning label', 'Close second choices']},
  gallery: {name: 'Source gallery', what: 'Every item as a tile, colored by its winning label. Tiles appear 60 at a time.', read: ['Filter by label with the buttons at the top.', 'Change the order to see the least certain items first.', 'Select a tile to show it across the workspace.'], look: ['Items that do not seem to belong under their label', 'The least certain items']},
  reader: {name: 'Annotated reader', what: 'Your full text, with each passage tinted by its winning label. It is for text and data, and shows the first 1,500 items.', read: ['Each tint is one label, as shown in the key.', 'Select a passage to show it across the workspace.'], look: ['Where one label gives way to another', 'Long stretches with the same tint']},
  timeline: {name: 'Source timeline', what: 'Every item in source order as one colored bar. For audio, height follows loudness.', read: ['Each bar is one item, colored by its winning label.', 'Taller means a higher {metric}, or louder sound for audio.', 'The dashed line marks the selected item.'], look: ['Blocks of one color', 'Isolated items that break a pattern']},
  ribbon: {name: 'Run ribbons', what: 'Several runs of the same source stacked, so you can see where they gave different labels to the same item. Judy picks up to 5 related runs, or choose up to 7 under Runs to compare in the card editor.', read: ['Each row is a run and each column is an item.', 'The same color in a column means the same label when runs share labels.', 'A fainter cell means the run was less certain.'], look: ['Columns where colors differ', 'A run that behaves unlike the others']},
  overlay: {name: 'Run overlay', what: 'The {metric} from several runs of the same source drawn together on one chart. Choose the runs under Runs to compare in the card editor.', read: ['Each line is a run.', 'Lines that stay close mean the runs agree.'], look: ['Stretches where lines separate', 'A run that is always higher or lower']},
  tagtrack: {name: 'Tag timeline', what: 'Which tags apply to each item, in source order.', read: ['Each row is a tag and each column is an item.', 'A colored cell means the tag applies.', 'A stronger color means a higher probability.'], look: ['Stretches where one tag keeps appearing', 'Tags that start or stop at the same point']},
  tagbars: {name: 'Tag frequency', what: 'How many items carry each tag.', read: ['Each bar is one tag.', 'A longer bar means more items carry it.', 'An item can count toward several tags.'], look: ['Tags that appear almost everywhere', 'Tags that almost never appear']},
  cooccur: {name: 'Tag pairs', what: 'How often two tags appear on the same item.', read: ['Find one tag across the top and another down the side.', 'The number is how many items carry both.', 'The diagonal shows the total for each tag.'], look: ['Tags that usually appear together', 'Tags that never overlap']},
  tagcount: {name: 'Tags per item', what: 'How many tags items usually carry.', read: ['Each bar is a number of tags.', 'A taller bar means more items carry that many.'], look: ['Many items with no tags', 'Items that carry too many tags, which can mean a cutoff is too low']},
  across: {name: 'Item across runs', what: 'How every compared run judged the selected item.', read: ['Each block is one run.', 'The colored bar shows that run’s probability for each label.'], look: ['Items where runs disagree', 'Runs that agree but with very different confidence']}
},
groups: ['Start here', 'Your material', 'Rubrics and labels', 'Judging', 'Reading results', 'Finding and checking', 'Worked examples', 'Charts and cards', 'Reference'],
articles: [
// --- Start here -------------------------------------------------------------------------------------
{id: 'welcome', group: 'Start here', title: 'Welcome to Judy', body: `
Judy reads your material with AI models that run on this computer, and turns what they decide into charts you can explore. It works with books and reports, data tables, photos, video and sound.

![A finished workspace: 365 passages of **The War of the Worlds** judged for tension, in the Judy Prism palette.](welcome-workspace)

## What you can do with it
- **Judge every item against a rubric.** Ask a question, such as "how tense is this passage?" or "what part of the car failed?", and get an answer with a probability for every item. See [[rubrics-writing|Writing a good rubric]].
- **Search by meaning.** Find the passages, pictures or sounds that match a description, even when they use different words. See [[search|Search and ranking]].
- **Find things.** Box the objects in photos and video frames, or mark the people, places and dates in text. See [[objects|Finding objects]] and [[mentions|Finding things in text]].
- **Check claims.** See whether your own documents support or contradict a statement. See [[claims|Checking claims]].
- **See the shape of a collection.** Map a whole file so that similar items sit together. See [[map|The similarity map]].
- **Measure how far a model can be trusted.** Compare models with each other and with your own judgment. See [[scorecard|Model scorecard]].

## The basic steps
1. **Choose your files.** {{files|Open your files}} and import something, or pick a file you already have.
2. **Write a rubric.** {{rubrics|Open the rubric workspace}} and say what the model should judge.
3. **Choose a model.** {{models|Open Models}}, download one that accepts your kind of data, and select it.
4. **Try it.** **Try on 10 items** checks your rubric on a small sample before you commit to a long run.
5. **Judge.** Charts fill in as each item is finished.
6. **Compare and export.** {{database|Open the Database}} to compare runs and save your results.

Everything stays on this computer unless you add an online service yourself. See [[privacy|Privacy and your data]].

## Find anything quickly
Press **Ctrl K** to search every action, chart, palette, rubric and saved run. Press **F1** to open this wiki from anywhere.

![The command palette finds actions, charts, palettes, rubrics, saved runs and wiki articles.](command-palette)

Next: [[first-project|Your first project]]`},
{id: 'first-project', group: 'Start here', title: 'Your first project', body: `
This walk-through follows a real project: measuring how tension rises and falls across H. G. Wells's **The War of the Worlds**. It takes about ten minutes, and most of that is the model working.

## 1. Bring in the book
Open {{files|Files}} from the **Source** card in the sidebar, choose **Import files**, then **Documents**. Choose the EPUB and select **Import**. Judy reads it on this computer and adds it to your library.

![The Files library with three novels, a Space Shuttle accident report and a table of vehicle complaints, sorted into groups.](files-library)

Give the file a readable name in the panel on the right. Then select it and choose **Judge this file** to make it the current source.

## 2. Decide how to divide it
A novel is judged in pieces called chunks. Under **Chunks** in the sidebar, choose **Paragraphs** and a size of 3. That turns this book into 365 passages, each long enough to have a mood. See [[chunks|Chunks and context]].

## 3. Write the rubric
Select the **Rubric** card to open the rubric workspace, then **New rubric**. This project uses five ranked levels:

| Level | Description |
| --- | --- |
| Calm | Everyday life, reflection or description. Nothing threatens anyone. |
| Uneasy | Something is strange or slightly wrong. Curiosity or mild worry, but no danger yet. |
| Tense | A clear threat is building. People are anxious, hiding or bracing for danger. |
| Alarming | Danger is happening now: an attack, a flight, injury or destruction. |
| Terrifying | Overwhelming horror or chaos: mass death, panic, or certain doom. |

The question was: "How much tension or danger does this passage make the reader feel? Judge what happens and the atmosphere, not single frightening words."

![Writing the rubric. The panel on the right shows exactly what the model will read, using a real passage from the book.](rubric-workspace)

Select **Save**, then **Use this rubric**.

## 4. Try it on 10 passages
Select **Try on 10 items**. In this project KnowLine 4B rated an early passage about the orbit of Mars as Calm, and a passage where black smoke rises over a quiet wheat field as Alarming. The trial also estimated that the whole book would take about 3 minutes.

![A trial on 10 passages. Each answer shows every label's probability, and the check mark records that you agree.](trial)

Use the check mark on answers you agree with, or choose the right label when the model is wrong. Your labels are kept and can guide later runs. See [[trials|Trying a rubric]].

## 5. Judge the whole book
Select **Judge all**. Charts fill in as passages arrive, so you can watch the story take shape. When it finished, the average tension was 50 out of 100, with long quiet stretches broken by the Martian attacks.

## 6. Explore
- Hover over a chart to read the passage behind any point.
- Open **Items** to sort every passage, or to see the least certain ones first.
- Try another palette with the palette button, or switch to light mode.

Next: [[examples-overview|Worked examples]]`},
{id: 'examples-overview', group: 'Start here', title: 'Worked examples', body: `
Each worked example uses real, openly licensed material and shows what Judy found.

- [[case-tension|Tension in The War of the Worlds]]: a public-domain novel judged with a ranked rubric, then searched by meaning.
- [[case-complaints|Sorting vehicle complaints]]: 1,457 complaints filed with the US road safety agency, sorted by two models and checked against the official coding.
- [[case-challenger|Checking the Challenger report]]: claims checked against the official accident report, and how to read the passages.
- [[case-sherlock|People and places in Sherlock Holmes]]: finding the people, places and dates in a story collection.
- [[case-pictures|Pictures, video and sound]]: finding animals and vehicles in national park photos, following a rocket launch frame by frame, and sorting field recordings.

The books come from Project Gutenberg. The complaints and the report are US government works.`},
// --- Your material ----------------------------------------------------------------------------------
{id: 'files', group: 'Your material', title: 'Files and groups', body: `
{{files|Open your files}} from the **Source** card in the sidebar. Everything you import stays in this library until you remove it.

![The Files library. Kinds and groups are on the left, files in the middle, and the selected file's options on the right.](files-library)

## Choosing what to judge
Select one or more files, then choose **Judge this file** or **Judge these files**. That makes them the current source. Then select **Judge** in the sidebar when your rubric and model are ready. Double-click a file to make it the source straight away.

Several files are judged together as one source. Text and data items remember which file they came from. You can judge one kind of file at a time, so if your selection mixes kinds, Judy offers a **Keep** button for each kind.

## Finding files
Use **Search files**, sort by **Newest** or **Name**, or choose a kind on the left, such as **Documents** or **Images**. The library remembers the view you used last.

## Naming a file
Select one file and type a new name under **This file**. Names can be up to 160 characters. Runs that were saved earlier keep the name the file had when they were made.

## Groups
Groups are named collections, such as "Classic novels" or "Interviews, round one". Select files, type a name under **New group name**, and choose **Create**. To add files to a group you already have, select them and click the group's name. A file can be in several groups. Choosing a group selects all of its files.

Open a group to **Rename** it or **Delete group**. Deleting a group keeps its files.

## Removing a file
**Remove from library** hides the file and takes it out of every group. Saved runs that used it keep their results.

See also: [[importing|Importing files]], [[audio|Working with audio]]`},
{id: 'importing', group: 'Your material', title: 'Importing files', body: `
In {{files|Files}}, choose **Import files** and the kind of file. Everything is read on this computer.

| Kind | Formats | One import |
| --- | --- | --- |
| Documents | PDF, EPUB, DOCX, TXT | One file, up to 100 MB |
| Structured data | CSV, TSV, Excel (XLSX, XLSM), JSON, JSONL, NDJSON | One file, up to 30,000 records and 200 fields |
| Images | PNG, JPG, WebP, BMP, TIFF | Up to 2,000 images |
| Video frames | MP4, MOV, MKV, AVI, WebM, M4V | One video, up to 2,000 frames |
| Audio | WAV, MP3, M4A, AAC, FLAC, OGG, Opus, WMA, AIFF, and the sound of a video | Up to 500 files |

The menu also has **Paste text**, for typing or pasting up to 5 million characters, and **Sample story**, Edgar Allan Poe's "The Tell-Tale Heart" (1843, public domain), to try Judy with.

## Documents
PDFs are read by a document reader that needs a one-time download. Choose **Download PDF reader** in {{models|Models}} first. Turn on **Read scanned pages with OCR** for scanned pages without a text layer. OCR text can contain small mistakes, and they carry through to anything a model reads.

## Data tables
Judy shows the first 12 records so you can check the file was read correctly. You can change the **Separator**, **Encoding**, **First row contains field names**, the **Worksheet** of an Excel file, or the **Record collection** of a JSON file.

![Importing 1,457 vehicle complaints. Only the summary field is chosen, so the model reads the complaint itself and not the IDs or dates.](import-data)

**Fields to classify** decides what the model reads. Judy picks fields whose names suggest prose, such as summary, review or comment, or else the fields that hold the longest text. Check this before importing. Leaving IDs, dates and codes out keeps the model focused on what matters. The other fields stay attached to each record, so you can still see and export them.

## Images and video
Images are stored with their longest side at most 2,048 pixels. For a video, choose **Every (seconds)** to set how often a frame is taken. The default is every 2 seconds. **Start** and **End** keep part of a video.

See also: [[audio|Working with audio]], [[limits|Limits]]`},
{id: 'audio', group: 'Your material', title: 'Working with audio', body: `
Judy decodes audio on this computer and splits it into clips. Each clip is judged as one item.

![133 clips of field recordings and music, sorted by CLAP. The source viewer plays the selected clip.](audio-workspace)

## Clip length
The default is 10 seconds. Choose any length from 1 to 3,600 seconds, or 0 to keep each file whole. Shorter clips show changes in more detail, and longer clips give the model more to hear. A leftover piece shorter than half a second joins the clip before it.

You can also import the sound of a video file.

## Which models can judge audio
- **CLAP** runs on this computer. It matches how something sounds against your label text, so it suits birdsong, rain, music, machinery and similar sounds.
- **Chat API services** can judge audio if the service's model accepts audio.

CLAP hears sounds, not words, so it cannot tell what someone is saying.

## Writing labels for CLAP
Describe the sound itself, such as "birds singing" or "a brass band playing a march". Label wording strongly affects CLAP's results, so run a trial on your own recordings first.

See also: [[models|Choosing a model]], [[search|Search and ranking]]`},
// --- Rubrics and labels -----------------------------------------------------------------------------
{id: 'rubrics-writing', group: 'Rubrics and labels', title: 'Writing a good rubric', body: `
A rubric tells the model what to judge. {{rubrics|Open the rubric workspace}} from the **Rubric** card in the sidebar.

![The rubric workspace. The library is on the left, the rubric in the middle, and the exact text the model receives on the right.](rubric-workspace)

## What the model reads
The **question**, the **answer type** and each **label with its description** are sent to the model. The name, notes and tags under **About this rubric** are only for you.

The panel on the right shows what the selected engine receives, using a real item from your source, and updates as you type. It is marked **Exact text** for KnowLine and for language models that are loaded. For other engines it shows the text before the model's own template is applied.

## Answer types
- Use **Ranked levels** when the answers have an order, such as Calm to Terrifying. List them from lowest to highest. Judy turns the probabilities into a score from 0 to 100.
- Use **Categories** when order does not matter, such as Brakes or Engine. Each item gets one.
- Use **Tags** when several answers can apply to one item. See [[tags|Multi-tagging]].

A rubric has 2 to 20 labels. Colors come from the palette you choose, not from the rubric.

## Tips
- Ask about one thing at a time.
- Describe what belongs under each label, and how neighboring labels differ.
- Say what should not count. For example, "judge the atmosphere, not single frightening words".
- For categories, say how to choose when an item mentions several things. For example, "choose the part that failed, not every part the owner mentions".
- Test the rubric on a small sample before judging everything. See [[rubric-testing|Testing a rubric]].

## Saving and versions
**Save** keeps the rubric in your library, and **Use this rubric** makes it the current rubric. Changing the question, the answer type, or any label or description creates a new version. Editing the name, notes or tags does not. Every run records the version it used, and you can open older versions under **Versions**.

**Duplicate** starts a new rubric from this one. Labels you made stay with the original. **Remove from library** hides a rubric, and runs keep its wording.

If you judge or label with a rubric you have not saved, Judy saves it to the library for you.

See also: [[examples|Labels and examples]], [[trials|Trying a rubric]]`},
{id: 'tags', group: 'Rubrics and labels', title: 'Multi-tagging', body: `
Choose **Tags** as the answer type when one item can have several answers, such as Weather and Family on the same passage.

## How tags are scored
Each tag gets its own yes-or-no probability, so these probabilities do not add up to 100%. A tag applies when its probability reaches its **cutoff**, which starts at 50%.

## Which models can tag
KnowLine, language models, GLiClass, GLiClass Vision, DeBERTa, SigLIP, System One services and Chat API services can tag. CLAP cannot, because it only compares labels with each other.

KnowLine, language models and chat services ask one question per tag, so more tags take longer. System One services receive all the tags for an item in one request.

## Adjusting cutoffs
Open the **Items** table to move a cutoff under **Tag cutoffs**. The results and charts update without scoring anything again. **Reset to 50%** undoes your changes.

To let Judy choose, label at least 3 items and choose **Learn from my labels**. A tag needs both items that have it and items that do not. SigLIP's probabilities are often low, so it usually needs learned cutoffs.

## Labelling
Select every tag that belongs on an item, or use the check mark when the model's tags are right. Choosing no tags is also an answer.

See also: [[examples|Labels and examples]], [[rubrics-writing|Writing a good rubric]]`},
{id: 'examples', group: 'Rubrics and labels', title: 'Labels and examples', body: `
A label is your own answer for an item. You can add labels in a trial, a comparison, the Items table and Smart labelling.

## What labels do
- **Measure agreement.** Judy compares the model's answers with yours, in the Items table and the [[scorecard|Model scorecard]].
- **Guide the model.** With **Use my labels as examples** on, Judy adds some of your labels to what the model reads. This is on by default.

## How examples are chosen
Judy sends up to 8 examples, newest first and balanced across labels. Each example is limited to 600 characters. KnowLine, language models, GLiClass, GLiClass Vision, System One services and Chat API services read examples. SigLIP, CLAP and DeBERTa do not.

Examples are text. For images and audio, only online services read them.

## Examples make runs slower
Examples are added to every item the model reads. In the vehicle complaints example, 8 examples made KnowLine take about 4 seconds per complaint instead of under a second. For a long run, turn examples off unless they clearly help. A trial with and without them shows the difference.

## What labels do not do
Labels never retrain a model, and they do not change results you already have. Examples apply to the next new trial, comparison or run.

Labels belong to one rubric. Another rubric with the same label names does not share them. If you rename, add or remove a label, labels made under the earlier label set stop applying.

## Keeping agreement fair
Trials and comparisons never show an item its own label. In a full run, labels that guided the run are left out of its agreement score, and the Items table marks them **guided this run**.

Batch runs have their own setting, **Teach models with my labels**, which is off by default.`},
// --- Judging ----------------------------------------------------------------------------------------
{id: 'models', group: 'Judging', title: 'Choosing a model', body: `
{{models|Open Models}} from the **Model** card in the sidebar to download, load or choose an engine. Filter the list by **Text**, **Images & frames** or **Audio**.

![The Models window.](models)

| Engine | Accepts | Download | Good for |
| --- | --- | --- | --- |
| KnowLine 4B | Text, images, frames | 9 GB | Careful rubric scoring, and the default |
| GLiClass Edge | Text | 900 MB | Fast text classification |
| GLiClass Vision 2B | Text, images, frames | about 5 GB | Text and image classification |
| DeBERTa Zero-shot | Text | about 400 MB | Compact text classification |
| SigLIP 2 | Images, frames | about 1.5 GB | Fast visual matching |
| CLAP | Audio | about 630 MB | Sound and music matching |

Models are only downloaded when you choose **Download**. After that the button reads **Load** and then **Use**. **Unload from memory** frees the graphics card for something else.

## Your first model
When Judy starts without a model of its own, it offers two ways to get one. **Let Judy choose** checks this computer's graphics card, memory and free disk space, and suggests the model that will run best: KnowLine 4B on a graphics card with 12 GB or more, GLiClass Vision 2B with 8 GB or more, and otherwise GLiClass Edge, which runs well without a graphics card. The check happens on this computer and nothing is sent anywhere. **Choose a model yourself** opens the model library.

## How fast is it?
Speed depends on the model, your graphics card and the length of each item. In the worked examples, GLiClass Edge sorted 1,457 complaints in 27 seconds, while KnowLine 4B took about half a second per passage of a novel. A trial always reports the speed it measured and estimates the full run.

The gear on a model's card opens its settings. **Run on** chooses **Auto**, an **NVIDIA GPU** or the **CPU**. The CPU works on any computer but is much slower.

## Adding a model
Choose **Add a model**, then:
- **Local folder** or **Hugging Face** for a model in a supported family, such as KnowLine, GLiClass, CLIP or SigLIP, CLAP, an NLI classifier, or a chat language model ("LLM, System One scoring"). The folder needs config.json and safetensors files. GGUF files are not supported.
- **API** for a service: a **Chat API** (OpenAI-compatible, including Ollama or llama.cpp on this computer), a **System One service**, or **Gemini Decisions**.

## Local and online engines
Local engines run on this computer. Online engines send your items to the service you added, and Judy asks before sending anything. See [[privacy|Privacy and your data]].

## How probabilities are measured
Every result records its **fidelity**:
- **Exact:** read directly from the model on this computer.
- **Reported:** returned by a System One service.
- **Top-k:** taken from the top token probabilities a chat service returns.
- **Sampled:** the share of repeated answers, used when a service gives no probabilities.

See also: [[comparing-engines|Comparing engines]], [[case-complaints|Sorting vehicle complaints]]`},
{id: 'trials', group: 'Judging', title: 'Trying a rubric', body: `
**Try on 10 items** scores a spread-out sample of your source. Nothing is saved as a run.

![A trial on The War of the Worlds. The chips at the top count each label, and every answer shows all its probabilities.](trial)

Choose 5, 10, 20 or 50 items under **Sample**. The summary shows the model, how many items were tried, the speed per item and how long the whole source would take. That estimate also appears beside **Judge** until you change the source, model or chunks.

## What the trial warns about
- Items too long for the model. Judy never cuts text short, so a run would stop at that item.
- Every item getting the same answer.
- An average certainty below 50%, which often means labels overlap.

## Checking the answers
Use the check mark when the model is right, or choose the correct label when it is wrong. Your labels are saved, and up to 30 of them are checked again in each trial so the agreement score covers your earlier work.

**Try another sample** tests different items. **Compare engines** tries the same sample with other models. **Stop** ends the trial, and closing the window cancels it. When you are happy, choose **Judge all**.

See also: [[examples|Labels and examples]], [[rubric-testing|Testing a rubric]]`},
{id: 'chunks', group: 'Judging', title: 'Chunks and context', body: `
Text is divided into **chunks**, and each chunk is judged separately. Choose the **Unit** and **Size** under **Chunks** in the sidebar.

| Unit | One chunk is |
| --- | --- |
| Sentences | One or more sentences |
| Paragraphs | One or more paragraphs |
| Words | A fixed number of words |
| PDF pages | Real pages of a PDF |
| Pages ≈ 300 words | About 300 words |
| Records | One or more rows of a data table |

Size can be 1 to 10,000 units. Smaller chunks show more detail, while larger chunks give the model more to read. Three paragraphs of a novel is a good start for mood and tension. One run can have up to 30,000 chunks.

**Inspect chunks** shows exactly how your source will be divided, before you judge anything. For images, frames and clips, it shows the items.

## Context
Open **Context** to give the model up to 1,000 words just before each chunk as background. The model is told to judge only the chunk itself. Context helps with text where meaning carries over, such as dialogue.

Images, video frames and audio clips are already separate items, so the chunk settings are hidden for them.

## Items that are too long
Before judging, Judy checks every chunk against the model's input limit. If one is too long, the run stops and names the item. Nothing is cut short. Use a smaller size or a model with a longer limit.`},
{id: 'comparing-engines', group: 'Judging', title: 'Comparing engines', body: `
**Compare engines** scores the same sample with 2 to 6 engines side by side, along with up to 30 of your labelled items. Nothing is saved as a run. Open it from the trial window, the command palette, or the icon beside **Try on 10 items**.

![Three engines tried on the same passages of The War of the Worlds.](compare-engines)

Only downloaded engines that accept your kind of data are listed, and Judy remembers your choice. Choose a sample of 5, 10 or 20 items.

The table shows, for each engine, how often it **agrees with your labels**, its average certainty, its speed and the estimated full run. **Use** makes that engine the current model. **Where they disagree** lists the items the engines answered differently, so you can label them on the spot.

To compare complete saved runs, use the [[database|Database]] or the [[scorecard|Model scorecard]].`},
{id: 'judging', group: 'Judging', title: 'Judging and progress', body: `
Select **Judge** at the bottom of the sidebar to judge the current source with the current rubric and model. The button becomes a progress wave, and charts fill in as items are finished.

![The War of the Worlds after judging, in the Pearl Tide palette and light mode.](workspace-pearl-tide)

## Pausing and resuming
**Pause** finishes the current items and stops. **Resume** continues from the same place. If Judy closes during a run, the run reopens as paused, ready to resume.

## Recent analyses
**Recent analyses** lists every run, newest first. Select one to open it with the workspace you left it in. Judy opens your newest finished run when it starts.

## Running out of memory
Large models need a graphics card with enough memory. If a model fails to load, unload other models in {{models|Models}} or choose **Run on: CPU**.`},
{id: 'questions', group: 'Judging', title: 'Several questions', body: `
{{ask|Ask several questions}} to answer 2 to 8 saved rubrics about every item in the current source, and read the answers side by side.

![Two questions about every passage of The War of the Worlds, answered side by side.](several-questions)

Judy uses the model, chunk and example settings from the workspace. Each question is saved as its own run, so you can open it, chart it or compare it in the [[database|Database]]. Select a column's heading to open that question as a run.

## Reading the answers
Choose a label at the top of a column to show only the items with that answer. **Search items** finds text, and **Least certain first** brings up the items most worth checking. **Compare in Database** opens all the questions together.

**Pause** and **Resume** work as for a single run. Earlier question sets are listed on the side, and the last 100 are kept.

## Speed
Services that follow the System One format receive all the questions for an item in one request. Models on this computer answer one question at a time.

To run many files or models at once, use [[batch|Batch runs]].`},
{id: 'batch', group: 'Judging', title: 'Batch runs', body: `
{{batch|Open batch runs}} to judge many combinations without watching over them. Choose files or groups, rubrics and models, and Judy runs every combination, one at a time. A batch can hold up to 200 runs.

![Planning a batch: the Classic novels group, one rubric and one model.](batch)

## Before you start
Set **Divide text into**, **Units per item** and **Context words** for the whole batch. **Teach models with my labels** is off by default. Name the batch, check the plan, then choose **Start**.

The plan lists every run and an estimated time. Estimates come from how each model performed on earlier runs of the same kind of data, so a model you have not used yet has no estimate.

| In the plan | Meaning |
| --- | --- |
| Ready | This run will be judged. |
| Already judged | A finished run has the same source, rubric wording, model, chunks and examples. Turn on **Run finished work again** to repeat it. |
| Can't run | The model cannot handle this data or rubric, or is not downloaded. The reason is shown beside the run. |

## While it runs
The sidebar shows the batch's progress. If one run fails, Judy records the reason and moves on. **Pause** stops after the current items and keeps them. **Resume** continues from the same place, even after closing Judy. **Stop** cancels the runs that have not finished.

While a batch is running, other analyses are refused until you pause it.

## Afterwards
Every run is saved like any other. Open one, or choose **Compare in Database** to compare up to 8 of them. Past batches are under **History**.

Models that use an online service ask for your agreement before anything is sent. See [[privacy|Privacy and your data]].`},
// --- Reading results --------------------------------------------------------------------------------
{id: 'workspace', group: 'Reading results', title: 'Arranging the workspace', body: `
The workspace is a grid of up to 24 cards. Each card shows your results in a different way.

![The workspace in the Judy Pastels collection's Pearl Tide palette, in light mode.](workspace-pearl-tide)

## A card's buttons
From left to right, a card's header has:
- **Grip:** drag to move the card, or use the arrow keys.
- **Info:** what the card shows, how to read it and one observation from this run.
- **Labels:** turn axes, values and the legend on or off.
- **Card theme:** fix this card to light or dark.
- **Card palette:** give this card its own colors.
- **Fill the whole row:** widen the card, and select again to return.
- **Edit:** open the card editor.
- **Export:** export this card.

Drag a card's edge or corner to resize it. Cards snap to whole columns and full rows, up to 4 rows tall.

![A card's info panel explains the chart and adds one observation from this run.](card-info)

## Layout
Open **Layout** to choose **Cards per row** (1 to 6) and **Row height** (Compact, Medium or Tall). Choosing a number of cards per row makes every card one column wide again. Numbers the window is too narrow for are greyed out.

![The Layout menu, with ready-made workspaces and saved layouts.](layout-menu)

**Workspaces** are ready-made grids: Close reading, Image review, Frame timeline, Listening room, Tag review, Compare models and Compare rubrics. Judy offers the ones that suit your data. Choosing one replaces every card.

To keep a layout, type a name under **Name this layout** and save it. Up to 50 layouts can be saved, each with its cards, palette, theme and grid. **Default layout** and **Reset workspace** go back to Judy's standard cards, palette and dark theme.

## Adding charts
**Add chart** lists every card type, grouped as charts, source cards and cards that compare runs. Tag runs offer the tag cards.

## Linked items
When a source viewer, gallery, reader, Item across runs or Context card is on the grid, selecting an item on any chart shows it in those cards. Without one, selecting an item opens it in its own window.

See also: [[card-editor|The card editor]], [[palettes|Palettes and themes]]`},
{id: 'card-editor', group: 'Reading results', title: 'The card editor', body: `
Select a card's pencil to open the editor beside it. Changes show at once.

![The card editor beside a Trajectory card.](card-editor)

- **Visualization** changes the card's type. Context cards also have **Companion chart**.
- The icons move the card earlier or later, **Duplicate card** or **Remove card**.
- **Title** renames the card.
- **Color** chooses a palette for this card, or **Workspace palette** to follow the workspace.
- **Theme** is Workspace, Midnight or Paper. **Background** can be automatic or a custom color, and **Reverse palette** flips the color order.
- **Detail** turns axes, grid lines, value labels and the legend on or off, and sets the chart's text size.
- Other settings depend on the chart, such as curve, line width, point size, spacing, bins, rotation, how many items a ranked chart shows, or a reference line.
- **Range** limits the card to some of the items.
- **Runs to compare** chooses up to 7 other runs for the cards that compare runs.

**Reset defaults** restores the card, and **Export** opens the export window with this card selected. Press **Esc** to close the editor.`},
{id: 'palettes', group: 'Reading results', title: 'Palettes and themes', body: `
The palette button at the top of the workspace opens the palette panel. The sun and moon buttons switch light and dark, and each swatch row is a palette.

![The palette panel. Judy's own collections keep the same colors in light and dark mode.](palette-panel)

| Group | What it is |
| --- | --- |
| Harmonies | Blends of related hues, adjusted separately for light and dark |
| Tonal | Palettes centered on one hue, adjusted separately for light and dark |
| Judy collection | Original Judy palettes built on Judy's own five colors, and the softer Judy Pastels |
| Mid-tone collection | Complementary, jewel and earth tones that read well on both backgrounds |
| Pastel collection | Soft palettes from well-known pastel sets |

The palettes in the three collections use exactly the same colors in light and dark mode, so a chart looks the same in a report whichever theme you used. Only the card background changes.

Categories each get their own color, and ranked levels step from the weakest color to the strongest. If a palette's last step would almost vanish on a light card, single-color charts use the palette's strongest visible color instead.

Each card can have its own palette or theme from its header. The palette panel opened from a card has **Follow workspace** to undo that.

![The same workspace in the Misty Fjord palette.](workspace-misty-fjord)`},
{id: 'items-table', group: 'Reading results', title: 'The Items table', body: `
Select **Items** at the top of the workspace to see every item in a sortable table.

![The Items table: every item with the model's answer, its certainty, its score and your label.](items-table)

- **Search text** finds words in the items.
- **Show** filters to low-certainty items, items you labelled or did not label, or items where the model disagrees with you.
- The label filter shows only items with one answer.
- **Sort** orders by source order, certainty or score.
- **Your label** records your answer. The check mark agrees with the model.

The summary shows how often the model agrees with your labels on this run. Pages hold 50 items. Select an item to open it in full.

Tag runs add **Tag cutoffs**. See [[tags|Multi-tagging]].

![One passage in full, with every label's probability.](source-viewer)`},
{id: 'reading-numbers', group: 'Reading results', title: 'Understanding the numbers', body: `
| Term | Meaning |
| --- | --- |
| Probability | How much of the model's confidence went to one label. For levels and categories, a result's probabilities add up to 100%. Each tag has its own probability. |
| Winning label | The label with the highest probability. |
| Certainty | The probability of the winning label. |
| Score | On a ranked rubric, the average level weighted by probability, scaled from 0 to 100. |
| Position | How far through the source an item is, from 0% to 100%. |

High certainty means the model was confident. It does not prove the model was correct, so check samples against your own judgment. The [[scorecard|Model scorecard]] measures how often a model's confidence can be believed.

## Large runs
When a run has more items than a chart has room to show, some charts draw averages over short stretches of the source instead of every item. The Trajectory, Probability river and Source timeline do this above 1,500 to 2,000 items, the Probability matrix above 800 and the Orbit above 720. Point at one of these marks to see which items it covers. The Certainty map shows an even sample of 4,000 items. Counts, shares, means and exports always use every item.`},
{id: 'database', group: 'Reading results', title: 'The Database', body: `
{{database|Open the Database}} to compare up to 8 saved runs.

![The Database comparing GLiClass Edge and KnowLine 4B on the same complaints.](database)

## Choosing runs
Runs are grouped by rubric. Search by rubric, model or source, or use **Other models** and **Other rubrics** to add related runs of the same source.

## How items line up
The same text, image or audio clip becomes one row across runs. Text is matched after tidying spaces, so runs that use different chunk sizes only share the items that match.

## Panels
- **Results** shows each item with every run's answer. Filter to items where runs disagree or differ from your label, and sort by the biggest differences. Each column's **Open** button opens that run.
- **Agreement** measures how closely each pair of runs agrees. Select a cell to see that pair in Cross-tab.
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
| Correlation (r) | For runs with different labels, whether two score lines rise and fall together, from -1 to 1. |

Percent agreement and kappa need runs with the same labels.

See also: [[exports|Exporting results]]`},
{id: 'exports', group: 'Reading results', title: 'Exporting results', body: `
Exports go to your export folder unless you choose another one. It is the **exports** folder inside Judy's data folder, or **Documents\\Judy exports** if your data is in Judy's usual place, **%LOCALAPPDATA%\\Judy\\data**. When a file is saved, Judy shows where, with an **Open folder** button.

## Cards and charts
The export button at the top of the workspace, a card's export icon and the card editor all open the export window.

![The export window. Choose cards, a format and a size.](export-studio)

| Format | Best for |
| --- | --- |
| PNG image | Slides and documents. Choose 1×, 2× or 3× resolution and a transparent background. |
| SVG vector | Print and further editing |
| HTML, offline | An interactive page that works without Judy. **Copy** copies an embed code. |
| JSON | The cards and their data |
| CSV | The data behind the cards |

**Composition** saves the grid as one image, and **Separate cards** saves each card at a chosen width from 600 to 3,000 pixels. Several images, or images with data, are saved together as a ZIP file. Interactive HTML leaves out the source viewer, gallery, reader and Item across runs.

## From the Database
| Format | Best for |
| --- | --- |
| Research bundle | A complete record with results, rubrics, prompts, model details, checksums and a README |
| Excel workbook | Browsing results, runs and agreement on separate sheets |
| CSV, long format | R, Python and statistics tools |
| CSV, side by side | Comparing runs row by row |
| JSON | Every result, including every label probability |
| Parquet | Compact long-format data for data tools |

**Only the items the Results filter shows** exports just the filtered rows.

## From the tools
Search, Find objects, Find in text, Check claims and the Model scorecard each have their own CSV or JSON export.

API keys are never included in exports.`},
// --- Finding and checking ---------------------------------------------------------------------------
{id: 'search', group: 'Finding and checking', title: 'Search and ranking', body: `
{{search|Search your files}} by describing what you are looking for. Every item is ranked by how closely it matches, even when it does not use your exact words.

![Searching The War of the Worlds for "crowds fleeing in panic along the roads". The top result has none of those words.](search)

Choose files or groups under **Search in**, type up to 500 characters, and select **Search**. For text, **Divide text into** sets the size of each result.

| Kind of file | How it is matched | Needs |
| --- | --- | --- |
| Text and data | BGE Small compares meaning, and items containing your exact words move up and are marked **Contains your words**. | 134 MB download |
| Images and video frames | SigLIP 2 compares your description with each picture. | SigLIP 2 in Models |
| Audio | CLAP compares your description with each clip. | CLAP in Models |

The first search of a file reads every item. Judy keeps what it learned on this computer, so later searches are much faster. Changing **Divide text into** means reading the file again.

The best 200 results are kept, 40 at a time. The bar beside a result compares it with the other results. It is not a measure of accuracy.

## Using the results
**Keep top 50 as a file** adds the best results to your library, ready to judge with any rubric. **Export CSV** saves the ranking. Searches are not saved, so export or keep what you need.`},
{id: 'objects', group: 'Finding and checking', title: 'Finding objects', body: `
{{objects|Find objects in pictures}} by naming what to look for, such as "person, bus, dog". Judy draws a labeled box around each one in your images or video frames.

![Cars and a bus found in a Yellowstone traffic jam. The list on the left counts each object across all 45 photos.](find-objects)

Choose a file under **Images or video frames**, type up to 20 names separated by commas, and select **Find objects**. Simple, concrete names work best. Grounding DINO Tiny runs on this computer and needs a one-time download of about 690 MB.

## Reading the results
Choose an object in the list to show or hide it. **Confidence cutoff** sets how sure the model must be before a box appears. It starts at 40% and can go from 15% to 90%. Lower finds more but makes more mistakes. Changing it is immediate, because every box is already saved.

**Only pictures with these objects** hides pictures with no boxes. Use the arrow keys or the strip of pictures to move around. Video frames also get a timeline showing when each object appears. Select a mark to jump to that frame.

If you stop a search early, **Resume** finishes it later. Earlier searches are listed on the first screen, with their cutoffs.

## Using the results
**Keep these pictures as a file** adds the pictures with visible boxes to your library. **Export CSV** and **Export COCO JSON** save the visible boxes, in pixels.

A box is the model's best guess, so check a sample before relying on counts. The [[scorecard|Model scorecard]] can measure how many boxes are right.`},
{id: 'mentions', group: 'Finding and checking', title: 'Finding things in text', body: `
{{mentions|Find things in text}} by naming the kinds of things to look for, such as "person, place, date". Judy marks each one where it appears and lists what it found most often.

![People, places, dates and sums of money in The Adventures of Sherlock Holmes.](find-in-text)

Choose a text or data file, type up to 20 kinds separated by commas, and select **Find in text**. Short, general names work best. GLiNER Medium runs on this computer and needs a one-time download of about 745 MB. Text is read paragraph by paragraph, and data one record at a time.

## Reading the results
Each marked item has a confidence score. **Confidence cutoff** starts at 50% and can go from 20% to 95%. Move it to show more or fewer without searching again. Select a kind of thing to show or hide it.

**Most mentioned** lists the 100 things found most often. Select one to read only the passages that contain it, and **Show all passages** to go back.

## Using the results
**Keep these passages as a file** adds the passages to your library. **Export CSV** and **Export JSON** save the marked items at the current cutoff, with some words of context around each. The Most mentioned filter does not change what is kept or exported.

Each marked item is the model's best guess, so check a sample before relying on counts. In the Sherlock Holmes example, "sir" and "my companion" were found as people. They are, but you may not want to count them.`},
{id: 'claims', group: 'Finding and checking', title: 'Checking claims', body: `
{{claims|Check claims against your files}} to see what your own documents say about a statement.

![Six claims checked against the Challenger accident report. Each verdict shows the passages it rests on.](check-claims)

Type up to 20 claims, one per line, and choose the text files to check them against. Choose the model that reads the passages under **Model that reads the passages**. Claim checking also needs a one-time 134 MB download.

## How it works
For each claim, Judy finds the 8 passages closest in meaning across your files. A passage is three paragraphs. The model then reads each passage and decides whether it supports the claim, contradicts it, or is unrelated. A passage counts only when the model is at least 60% sure.

| Verdict | Meaning |
| --- | --- |
| Supported | At least one passage clearly backs the claim, and none clearly goes against it. |
| Contradicted | At least one passage clearly goes against the claim, and none clearly backs it. |
| Conflicting | Passages clearly point both ways. Read them side by side. |
| Not found | No passage was clear either way. The relevant passages may be missing or worded very differently. |

## Read the passages
A verdict describes your files. It does not prove that a claim is true in the world, and a model can misread a passage. Each verdict shows its strongest passages with their page numbers, and **Show all passages read** shows the rest. See [[case-challenger|Checking the Challenger report]] for a verdict that went wrong and how the passages show it.

The last 50 checks are kept under **Earlier checks**. **Export CSV** saves every verdict with its passages. An online model sends up to 8 passages per claim to its service, and Judy asks first.`},
{id: 'map', group: 'Finding and checking', title: 'The similarity map', body: `
{{map|Open the similarity map}} to see a whole file at once. Each point is one item, and items with similar meaning sit close together.

![1,457 vehicle complaints, colored by the category GLiClass Edge chose. Complaints about the same problem gather together.](map-by-model)

Choose a file and select **Build map**. Text maps need a one-time 134 MB download. Image maps use SigLIP 2 and audio maps use CLAP.

## Groups
Judy sorts the items into up to 8 groups. Text groups are named after the words that are common inside the group and rarer outside it, such as "coolant, leaking, leak". **Keep** saves a group as a new file.

![The same complaints in the groups Judy found by itself.](map-groups)

## Coloring by a run
**Color by** can also show what a finished run on the same file decided. That makes it easy to spot a model treating similar items differently, or groups that a rubric has no label for.

## Reading the map
Scroll to zoom, drag to move around, and choose a point to read it. Only closeness matters. Left, right, up and down have no meaning, and the distance between faraway groups is only a rough guide. Files over 4,000 items are thinned evenly. Maps are not saved, so build the map again when you come back.`},
{id: 'smart-labelling', group: 'Finding and checking', title: 'Smart labelling', body: `
{{smart|Start smart labelling}} on a finished run. Judy shows the items where your judgment teaches the most: the model was unsure, models disagree, or the answer is rare.

![Smart labelling. Each item says why it was chosen, and number keys give your answer.](smart-labelling)

Each item shows the model's suggestion and why it was chosen. "Models disagree" needs another model's finished run of the same rubric on the same file.

| Key | Action |
| --- | --- |
| 1 to 9 | Choose that label, or turn that tag on or off |
| Enter | Accept the suggestion, or save your tags |
| S | Skip this item |
| Z | Undo your last label |

After a label, Judy may offer up to 4 very similar items that got the same answer. Nothing is labelled unless you select it. Items come 40 at a time, and **Show more items** fetches the next batch.

**Run again with my labels** judges the source again using your labels as examples. Compare the two runs in the [[database|Database]] to see whether it helped.

Agreement on this screen is measured on the hardest items, so it will usually be lower than agreement across a whole run.`},
{id: 'scorecard', group: 'Finding and checking', title: 'Model scorecard', body: `
The {{scorecard|model scorecard}} shows how far each model can be trusted, measured against your own judgment. It uses your labels and saved runs, so nothing is judged again.

![The scorecard for the vehicle complaints, comparing two models against 66 labelled complaints.](scorecard)

## Rubrics
Choose a rubric on the left. Each model shows how often it **agrees with you**, with the range the true figure probably falls in. **Same answer every time** is the score from giving the most common answer to everything, so a useful model should clearly beat it.

Judy draws no conclusion from fewer than 10 labelled items. It names a leader only when the models scored the same labelled items and the gap is unlikely to be luck. Labels that guided a run as examples are left out of that run's score.

![Where the answers differ, how each label does, and the biggest misses.](scorecard-detail)

- **Where answers differ** shows which of your labels each model confuses.
- **By label** shows, for each label, how often the model is right when it chooses it and how much it finds.
- **Can its confidence be believed?** compares what a model says with how often it is right. This needs at least 30 labels.
- **Biggest misses** lists confident answers that were wrong.

**Label more items** opens [[smart-labelling|Smart labelling]], and **Export CSV** saves the figures.

## Found items
Select an object or text search and mark a sample of its found items **Right** or **Wrong**. The sample covers every confidence level. After 20 checks Judy estimates how many found items are right at each cutoff and suggests one that keeps about 80% right. Its **Use cutoff** button applies it to the search.

| Key | Action |
| --- | --- |
| Y | Right |
| N | Wrong |
| S | Can't tell |
| Z | Undo |

Spot checks show how many found items are right. They can't show what the model missed.`},
{id: 'rubric-testing', group: 'Finding and checking', title: 'Testing a rubric', body: `
{{rubric-test|Test a rubric}} on a small sample before a long run. Judy points out wording that may cause trouble, and nothing is saved as a run.

Choose the rubric and version, a file, a sample of 10, 30 or 50 items, and up to 3 models on this computer. Text is sampled paragraph by paragraph, without examples.

## What it looks for
Issues are marked **Fix**, **Look** or **Note**.
- **Overlapping labels:** the model could not choose between two answers.
- **Unused or rare labels:** an answer was never or seldom given. The sample may not contain it, so check before removing it.
- **One answer for everything:** the rubric may not separate your items.
- **Unsure on many items:** the labels may need clearer descriptions.
- **Missing or repeated descriptions:** labels with nothing to tell them apart.
- **Models disagreeing:** with two or more models, agreement below 70% suggests the question can be read more than one way.

## Checking a rewrite
Choose a second version under **Compare it with**. Both versions must have the same answer type. If at least 10 of the tested items have your labels, Judy reports which version matches them better. Without labels it can only say which version left the model more decided, which doesn't mean more correct.

Earlier tests are kept on the right. A clean result means no problems showed up in this sample. It doesn't prove the rubric is good.`},
// --- Worked examples --------------------------------------------------------------------------------
{id: 'case-tension', group: 'Worked examples', title: 'Tension in The War of the Worlds', body: `
**Question:** how does tension rise and fall across H. G. Wells's novel?

**Material:** The War of the Worlds, from Project Gutenberg, divided into 365 passages of three paragraphs.

**Rubric:** five ranked levels from Calm to Terrifying. The full rubric is in [[first-project|Your first project]].

**Model:** KnowLine 4B, about half a second per passage on a graphics card.

![The finished workspace in the Judy Prism palette.](welcome-workspace)

## What Judy found
- The average tension across the book is 50 out of 100.
- The book opens calm. The first passages describe Mars and the narrator's life, and the model rated them Calm or Uneasy.
- Tension arrives in waves. The Trajectory card shows long climbs to Alarming and Terrifying around the first attacks and the flight from London, with quiet reflective stretches between them.
- The very first and last passages are not the story at all: they are Project Gutenberg's licence text, which the EPUB includes. The model rightly rated them Calm, but they pull the average down and flatten the ends of the chart. Use **Range** in the card editor to leave them out, or remove the licence from the file before importing.

## Searching inside the book
A meaning-based search for "crowds fleeing in panic along the roads" ranked first a passage beginning "They're coming!", which shares none of those words.

![Search finds the panic scenes by meaning.](search)

## Asking a second question
[[questions|Several questions]] asked "What is this passage mostly made of?" alongside the tension rubric, using GLiClass Edge for speed. Reflection was the most common answer, with 130 of 365 passages, then Action with 105. Reading the two answers side by side shows which kinds of passage carry the tension.

## Comparing engines on a sample
[[comparing-engines|Compare engines]] tried KnowLine 4B, GLiClass Edge and GLiClass Vision 2B on 10 passages. On one night-time scene, the three engines gave three different answers, each only 32% certain. Passages like that are the ones worth labelling yourself.

![Where the engines disagree.](compare-engines)

## What to try next
- Compare the tension and passage-type runs with the Run overlay card.
- Use **Compare engines** to see whether a faster model gives a similar curve.`},
{id: 'case-complaints', group: 'Worked examples', title: 'Sorting vehicle complaints', body: `
**Question:** can a model sort written vehicle complaints by the part that failed, and how far can it be trusted?

**Material:** 1,457 complaints filed with the US National Highway Traffic Safety Administration about 12 popular 2018 to 2021 vehicles. Only the written summary was given to the model. NHTSA's own component coding stayed attached to each record, out of the model's sight.

**Rubric:** six categories: Brakes, Air bags and seat belts, Engine and powertrain, Electrical and electronics, Steering and suspension, and Body and other.

![The complaints rubric. Each description says what belongs in the category.](rubric-categories)

## Two models
- **GLiClass Edge** sorted all 1,457 complaints in 27 seconds.
- **KnowLine 4B** is slower and reads more carefully. With 8 examples from the labels it took about 4 seconds per complaint.

## Checking against the official coding
66 complaints were labelled using NHTSA's own component, about a dozen per category. The [[scorecard|Model scorecard]] then compared each model with those labels.

![The scorecard: KnowLine 4B is the clear leader, and GLiClass Edge is too confident.](scorecard)

| Model | Agrees with the official coding | Likely range | Confidence |
| --- | --- | --- | --- |
| KnowLine 4B, with examples | 86% of 58 complaints | 75% to 93% | Matches results |
| GLiClass Edge | 76% of 66 complaints | 64% to 84% | Too confident |
| Same answer every time | 19% | | |

**Biggest misses** is worth reading closely. KnowLine's most confident "mistakes" included a complaint about door locks that NHTSA coded as electrical and the model called body, and a failed camera circuit that NHTSA coded under collision avoidance, which this project counted as brakes. Some disagreements show where the official coding, or the way it was mapped to categories, is itself debatable.

KnowLine scored 58 rather than 66, because the 8 labels it was given as examples are left out of its score. On the 58 complaints both models scored, KnowLine was right on 6 that GLiClass Edge missed, and wrong on none that GLiClass Edge got right, so Judy named it the clear leader.

## Improving the rubric
[[rubric-testing|Testing the rubric]] on 30 complaints with both models flagged that "Body and other" and "Engine and powertrain" overlap, and that "Air bags and seat belts" was rarely chosen in the sample. A sharper description of where one category ends and the next begins is the next step.

![The rubric test's issues.](rubric-test)

[[smart-labelling|Smart labelling]] then brought up the complaints where the two models disagreed. One of the first was a complaint whose whole summary was "Out side of charlotte North Carolina", which no model could place. Some disagreements are about the data, not the models.

![Smart labelling brings up the complaints where the models disagree.](smart-labelling)

## Seeing the whole collection
The similarity map placed complaints about the same problem together, without being told the categories. Its groups were named after their own words, such as "coolant, leaking, leak" and "steering, wheel, sticky".

![The complaints map, colored by GLiClass Edge's categories.](map-by-model)

## Lessons
- Choose only the summary field when importing. Leaving in IDs and dates adds noise.
- Examples can make a careful model several times slower. Try a run with and without them first.
- A fast model is a good first pass. Use the scorecard to decide whether the slower one is worth it.`},
{id: 'case-challenger', group: 'Worked examples', title: 'Checking the Challenger report', body: `
**Question:** what does the official investigation say about the causes of the Space Shuttle Challenger accident?

**Material:** the Report of the Presidential Commission on the Space Shuttle Challenger Accident, Volume 1, a 261-page scanned report with an OCR text layer. Judy read it in about 20 seconds.

**Model:** KnowLine 4B reads the passages.

![Six claims checked against the report.](check-claims)

## The claims and verdicts
| Claim | Verdict |
| --- | --- |
| The launch was colder than any earlier Space Shuttle launch. | Supported, from the report's account of the 36°F launch temperature |
| The accident was caused by a failure of the Space Shuttle main engines. | Conflicting. Read the passages: the report places the cause in the solid rocket booster joint. |
| Engineers warned before the launch that the O-rings might not seal in cold weather. | Contradicted, which is wrong. See below. |

## One sentence taken for the whole story
The report clearly says engineers raised concerns about the O-rings in cold weather, and a supporting passage from page 148 was found. But the strongest passage, from page 92, says that "no concerns were expressed about the O-rings" at a NASA management meeting that afternoon. That is true of that meeting. The same passage goes on to describe the Thiokol engineers meeting about the cold, but the model weighed the first sentence more heavily. Because one passage clearly contradicted the claim, the verdict became Contradicted.

The quoted passages and their page numbers make this easy to spot, which is why every verdict shows its passages.

## Lessons
- Read the passages behind every verdict before you rely on it.
- Scanned documents carry OCR mistakes into what the model reads.
- Short, specific claims work best. Try rewording a claim that gets a surprising verdict.`},
{id: 'case-pictures', group: 'Worked examples', title: 'Pictures, video and sound', body: `
Three short projects show how Judy works with media. Everything ran on this computer.

## Photos: what is in each picture?
**Material:** 45 public-domain photos: city streets and national park traffic, wildlife, landscapes, and spaceflight from NASA.

**Rubric:** four categories: People and vehicles, Wildlife, Landscape, Spaceflight. **Model:** SigLIP 2, which judged all 45 photos in 4 seconds.

![The photos sorted by scene, in the Sage Sorbet palette.](photos-workspace)

Then [[objects|Find objects]] looked for "person, bus, car, bison, elk, bird, rocket". It found 106 people in 10 photos, 27 cars, 7 buses, 15 bison, 11 elk, 4 birds and 5 rockets.

![A Yellowstone traffic jam. Judy boxed the bus and seven cars, but at the default 40% cutoff it missed the bison beside the road.](find-objects)

The bison by the road are a useful lesson. At 40% the model only reported what it was fairly sure of. Lowering the **Confidence cutoff** shows less certain matches, including some mistakes, so check a few pictures at each setting.

## Video: following a launch frame by frame
**Material:** NASA's tracking shot of the Artemis I launch, imported with a frame every 3 seconds, which gave 114 frames.

**Rubric:** four categories: On the pad, Liftoff, Climbing, Smoke and sky. **Model:** SigLIP 2, 114 frames in 14 seconds. The Frame timeline workspace arranged the cards.

![The launch as a timeline of frames.](video-workspace)

The launch happened at night, so the first frames are almost black and the model's certainty stays low throughout. The timeline still shows the shape of the launch: pad, liftoff, then a long climb and the smoke trail. For dark footage, try more specific labels, or check uncertain frames with [[smart-labelling|Smart labelling]].

## Sound: sorting field recordings and music
**Material:** 8 public-domain recordings, cut into 133 clips of 10 seconds: a chaffinch singing, rain and thunder, waves, wind with passing cars, and orchestral, piano and brass band music.

**Rubric:** seven categories, one for each kind of sound. **Model:** CLAP, 133 clips in 7 seconds. The Listening room workspace adds a player to every clip.

![Field recordings and music sorted by sound, with the player for the selected clip.](audio-workspace)

Most clips of each recording got the same answer, so the timeline shows clear blocks, one per recording. Where the certainty dips, the clip is worth hearing: select any bar to play it.`},
{id: 'case-sherlock', group: 'Worked examples', title: 'People and places in Sherlock Holmes', body: `
**Question:** who and where appears across The Adventures of Sherlock Holmes?

**Material:** the twelve stories from Project Gutenberg, read as 2,772 paragraphs.

**Looked for:** person, place, date, sum of money.

![The most mentioned people and places, with each passage marked.](find-in-text)

## What Judy found
- Holmes is mentioned most, followed by Watson, Baker Street and London.
- Characters from single stories, such as Lord St. Simon, Miss Hunter and Irene Adler, show which stories they belong to.
- Some marked words are like "sir" and "my companion". They refer to people, but you may want to leave them out of counts.

Select a name under **Most mentioned** to read only the passages that contain it.

![Everything marked in the stories, before filtering.](find-in-text-all)`},
// --- Reference --------------------------------------------------------------------------------------
{id: 'privacy', group: 'Reference', title: 'Privacy and your data', body: `
Your files, rubrics, labels and results are stored on this computer in Judy's data folder. Unless you chose another folder during setup, it is **%LOCALAPPDATA%\\Judy\\data**. Uninstalling Judy keeps it.

Your files and results never leave your computer. Judy goes online only to download the models you choose, from each model's public page, and it works fully offline after that. It sends no usage statistics.

API engines, which use a model running as a service, are off until you turn them on in {{models|Models}} → **API**. A hosted service then receives the items you judge, along with any labelled examples. Judy tells you what will be sent and asks first, once per session for each engine, and again if the examples change. A service on this computer, such as Ollama, is treated the same way. Turn API engines off again at any time in the same place.

Your API key is sent only to that service. It is stored in Judy's data folder on this computer without encryption, and it is never written into runs or exports.`},
{id: 'installing', group: 'Reference', title: 'Installing and updating', body: `
Judy runs on 64-bit Windows 10 and 11. The installer sets Judy up for your Windows account. It does not need administrator rights unless you choose to install for everyone.

During setup you choose two folders: where Judy is installed, and where it keeps your data. AI models can use up to 18 GB, so choose a drive with room. Updating Judy skips the data step and keeps your data where it is.

## Keeping Judy in one folder
If you install Judy to a folder of your own, such as **D:\\Judy**, setup suggests **D:\\Judy\\data** for your data. Keep that, and your files, results, models and exports all stay in that folder. Outside it, Judy keeps only its shortcuts, its entry in Windows' list of installed apps, and a one-line note in **%LOCALAPPDATA%\\Judy** saying where your data is.

Installs to Program Files, and the standard install for your account, keep data in **%LOCALAPPDATA%\\Judy\\data**, because those program folders are not meant for your own files.

## Graphics cards
Judy uses an NVIDIA graphics card when one is available, and the computer's processor otherwise. Everything works without a graphics card, but large models are much slower.

## Your data
Uninstalling keeps your files, results and downloaded models. Delete the data folder yourself to remove them. See [[privacy|Privacy and your data]].

## Licenses
Judy is free software under the MIT License. The open-source parts it includes, the models it downloads, and the public-domain material shown in this guide are listed in **THIRD-PARTY-NOTICES.md** in the folder where Judy is installed.`},
{id: 'shortcuts', group: 'Reference', title: 'Keyboard shortcuts', body: `
| Keys | Action |
| --- | --- |
| Ctrl K | Open or close the command palette |
| F1 | Open this wiki |
| Up and Down arrows | Move through command palette results |
| Enter | Run the selected command |
| Esc | Close the current window, the card editor or a menu, or cancel a resize |
| Arrow keys on a card's grip | Move the card |
| Arrow keys on a card's resize handle | Resize the card |
| Up and Down on a label's grip | Reorder rubric labels |
| Enter or Space on a gallery tile or reader passage | Select that item |
| Left and Right in Find objects | Previous or next picture |
| 1 to 9, Enter, S, Z in Smart labelling | Choose, accept, skip, undo |
| Y, N, S, Z in scorecard spot checks | Right, wrong, can't tell, undo |`},
{id: 'limits', group: 'Reference', title: 'Limits', body: `
| Item | Limit |
| --- | --- |
| Labels in a rubric | 2 to 20 |
| Rubric question | 8,000 characters |
| Label description | 1,000 characters |
| Cards in a workspace | 24 |
| Saved layouts | 50 |
| Items in one trial | 50 |
| Engines in one comparison | 6 |
| Runs compared in the Database | 8 |
| Questions in Several questions | 2 to 8 |
| Runs in one batch | 200 |
| Text chunks in one run | 30,000 |
| Chunk size | 1 to 10,000 units |
| Context | 1,000 words |
| Document size | 100 MB |
| Records in a data table | 30,000 |
| Fields in a data table | 200 |
| Pasted text | 5,000,000 characters |
| Images in one import | 2,000 |
| Video frames in one import | 2,000 |
| Audio files in one import | 500 |
| Audio clips in one import | 5,000 |
| Length of one audio file | 6 hours |
| Names in Find objects or Find in text | 20 |
| Claims checked at once | 20 |
| Points on a similarity map | 4,000 |
| Examples sent to a model | 8, of up to 600 characters each |`},
{id: 'glossary', group: 'Reference', title: 'Glossary', body: `
| Term | Meaning |
| --- | --- |
| Rubric | The question and labels a model uses to judge items. |
| Label | One possible answer in a rubric, or your own answer for an item. |
| Item | One thing that is judged: a text chunk, data record, image, frame or audio clip. |
| Chunk | A piece of text judged as one item, such as three paragraphs. |
| Source | The file or combined files being judged. |
| Group | A named collection of files in your library. |
| Run | One saved judgment of a source by one model and one rubric version. |
| Trial | A quick test on a sample. Nothing is saved as a run. |
| Batch | Many runs queued together. |
| Engine | A model or service that scores items. |
| Example | One of your labelled items sent to the model as guidance. |
| Cutoff | The probability a tag or found item must reach to count. |
| Card | One chart or view on the workspace. |
| Palette | The set of colors charts use. |
| Agreement | How often two runs, or a run and your labels, give the same answer. |
| Kappa | Agreement beyond what chance would produce. |
| Fidelity | How a result's probabilities were obtained. |`}
]};
