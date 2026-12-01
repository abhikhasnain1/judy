'use strict';
/* Everything Judy explains about itself: one entry per card, and the wiki. {metric} becomes "score" or "certainty".
   A line of the form ![Caption](name) shows ui/wiki/name-dark.webp or name-light.webp, matching Judy's theme. */
window.JUDY_GUIDE = {
cards: {
  area: {name: 'Trajectory', what: 'How the {metric} rises and falls from the start of your source to the end.', read: ['Left to right is the order of your source, or its dates when a spreadsheet has a date field.', 'Higher means a higher {metric}. On long sources the line is a rolling mean, named on the axis.', 'Each dot is one item, colored by its winning label.'], look: ['Peaks and valleys', 'Long flat stretches', 'Sudden jumps between neighboring items'], examples: [{title: "Where Dracula frightens most", question: "Where in Dracula does the tension rise, and where does it ease off?", picture: "card-area-dracula", why: "The Trajectory keeps your source in reading order, so peaks line up with places in the book. A 9-item moving average smooths passage-to-passage noise and leaves the shape of the story: click the highest peak to read it."}, {title: "When 1918 coverage turned alarmed", question: "Did American newspapers sound more alarmed about influenza as 1918 went on?", picture: "card-area-influenza", why: "The 427 passages are in date order, so left to right is January to December. The averaged line shows the tone climbing into the autumn wave, something a table of scores would hide."}]},
  radial: {name: 'Orbit', what: 'Your whole source wrapped into a circle, so its overall rhythm is visible at a glance.', read: ['Items run clockwise from the top.', 'A longer bar means a higher {metric}.', 'The number in the middle is the average {metric}.'], look: ['Bursts of long bars', 'Sections dominated by one color'], examples: [{title: "The rhythm of a whole novel", question: "Is Pride and Prejudice calm all the way through?", picture: "card-radial-pride", why: "The Orbit wraps all 628 passages into one circle, so the book's rhythm reads at a glance: short bars almost everywhere, one burst of longer ones, and a mean of 12 in the middle."}, {title: "A book under constant threat", question: "How much of The War of the Worlds is tense?", picture: "card-radial-wotw", why: "Next to a calm novel, the contrast is immediate: long bars all the way round and a much higher mean. The Orbit is for comparing the overall character of sources, not for locating a single passage."}]},
  stream: {name: 'Probability river', what: 'How likely the model thought each label was, for every item in order.', read: ['Each band is one label.', 'A thicker band means the model gave that label more probability.', 'The bands always add up to 100%.'], look: ['Bands that swell or vanish', 'Places where several bands are similar, which means the model was torn'], examples: [{title: "How Dracula is told", question: "Where is Dracula told through letters and journals, and where through dialogue?", picture: "card-stream-dracula", why: "The river shows every label's probability, not just the winner, so you see the narration shift gradually and see where the model was torn between journal and dialogue: a diary entry full of reported speech is both."}, {title: "What 1918 newspapers wrote about", question: "What were newspapers writing about influenza as the year went on?", picture: "card-stream-influenza", why: "With passages in date order, each band's thickness tracks a kind of coverage through the year: advertising early on, then public health orders swelling in the autumn wave."}]},
  heatmap: {name: 'Probability matrix', what: 'Every item against every label, showing exactly where the model put its confidence.', read: ['Each column is an item and each row is a label.', 'A stronger cell means a higher probability.'], look: ['One strong cell per column means clear decisions', 'Columns with several faint cells mean uncertain items'], examples: [{title: "Where a model hesitated", question: "Which paintings was GLiClass Vision unsure how to classify?", picture: "card-heatmap-paintings", why: "Every painting is a column and every subject a row. One strong cell means a clear decision; two medium cells mean a painting that sits between subjects, such as a landscape with a small mythological scene. Those are the ones to look at first."}, {title: "How decisively photos were sorted", question: "How confidently does SigLIP 2 sort the park and spaceflight photos?", picture: "card-heatmap-photos", why: "With 45 photos, the matrix shows each decision in full. Strong single cells across most columns say the scene labels are distinct; a column with spread-out cells is a photo worth checking."}]},
  ridge: {name: 'Ridges', what: 'For each label, the range of {metric} values among the items that won it.', read: ['Each row is a winning label.', 'A hill shows where those items cluster.'], look: ['Narrow hills, which mean consistent items', 'Wide or double hills, which mean mixed items'], examples: [{title: "Do the levels separate?", question: "Do passages labelled Tense really score higher than those labelled Uneasy?", picture: "card-ridge-janeeyre", why: "Each ridge is the score distribution of one winning level. Ridges that sit in order with little overlap mean the levels behave like a scale; heavy overlap suggests two levels the model can't tell apart, a cue to sharpen the rubric."}, {title: "How wide a tone label is", question: "How spread out are the passages the model called Concerned?", picture: "card-ridge-tone", why: "A narrow ridge means a label is used consistently; a wide one means it covers passages from nearly matter-of-fact to nearly alarmed. Wide ridges are where your own labels add the most."}]},
  distribution: {name: 'Distribution', what: 'How many items fall into each range of {metric}.', read: ['Each bar is a range of values.', 'A taller bar means more items in that range.'], look: ['Where most items sit', 'Two separate humps, which can mean two kinds of material'], examples: [{title: "How much of a novel is tense", question: "How much of Frankenstein is tense, and how much calm?", picture: "card-distribution-frankenstein", why: "The Distribution counts passages per score band. Frankenstein's spreads right across the scale, which says the novel moves between calm and crisis rather than staying in one register."}, {title: "How sure a model was", question: "Across 1,457 complaints, how confident was KnowLine in its categories?", picture: "card-distribution-complaints", why: "For categories, the Distribution counts certainty instead of a score. A tall bar near 100% with a thin tail means most decisions were clear; the tail is the share worth sampling before you rely on the counts."}]},
  scatter: {name: 'Certainty map', what: 'Each item as one dot, placed by its {metric} and by how sure the model was.', read: ['Each dot is one item, colored by its winning label.', 'Dots lower on a ranked rubric are less certain.'], look: ['Clusters of similar items', 'Outliers worth reading yourself'], examples: [{title: "Which items to check first", question: "Which vehicle complaints should I check by hand?", picture: "card-scatter-complaints", why: "Each dot is a complaint, placed by its certainty and colored by its category. The low cluster is where the model was least sure, so labelling a few of those in the Items table tells you most about its mistakes."}, {title: "Where a fast model guessed", question: "Where did SigLIP 2 guess rather than know?", picture: "card-scatter-paintings", why: "SigLIP 2 agreed with The Met's subjects on 54 of 90 paintings. Its low-certainty dots line up with most of the misses, which is why certainty is a useful first filter even before you label anything."}]},
  ranked: {name: 'Ranked lollipops', what: 'The items with the highest {metric}, in order. The card editor can show the lowest instead, and 3 to 40 items.', read: ['Each line is one item.', 'A longer line means a higher {metric}.', 'Select one to see the item.'], look: ['The strongest examples in your source', 'How quickly values drop down the list'], examples: [{title: "The passages to reread", question: "Which passages of Dracula did the model find most frightening?", picture: "card-ranked-dracula", why: "Ranked lollipops list the highest-scoring items with their numbers. Click one to open the passage: a quick route from a whole novel to the dozen passages that drive its tension."}, {title: "The most alarmed reporting", question: "Which 1918 passages sound most alarmed?", picture: "card-ranked-tone", why: "Sorting by score pulls the most urgent passages out of 427, ready to read in their newspapers. It is a reading list, not a verdict: the scores show where to look."}]},
  delta: {name: 'Changes', what: 'How much the {metric} changed from one item to the next.', read: ['Bars above the middle are increases and bars below are decreases; the key names both colors.', 'A taller bar is a bigger change.', 'On long sources the bars show changes in a rolling mean.'], look: ['The sharpest turning points', 'Calm sections with very small bars'], examples: [{title: "Sudden changes of pace", question: "Where does The War of the Worlds change pace suddenly?", picture: "card-delta-wotw", why: "Changes plots the difference from the previous item. Tall bars mark abrupt shifts, a calm passage followed by an attack, which are easy to miss on a smoothed trajectory."}, {title: "Where calm breaks", question: "Where do quiet chapters of Jane Eyre break into crisis?", picture: "card-delta-janeeyre", why: "In a novel that is mostly calm, the few large upward jumps are the turning points. Reading the passage after each tall bar is a fast way to find them."}]},
  cumulative: {name: 'Percentile curve', what: 'What share of your items sit at or below each {metric}.', read: ['Read across from 50% to find the middle item.', 'A steep section means many items share similar values.'], look: ['Steep climbs, which show common values', 'Long flat sections, which show rare values'], examples: [{title: "Share below a level", question: "What share of Pride and Prejudice stays below Tense?", picture: "card-cumulative-pride", why: "The Percentile curve answers 'what share is at or below this score' directly. Here it climbs almost to the top before the midpoint: nearly every passage is calm or uneasy."}, {title: "How much coverage was calm", question: "What share of 1918 coverage was matter-of-fact or calmer?", picture: "card-cumulative-tone", why: "Read off the curve at the score where Concerned begins to get one number for your write-up, with the whole distribution behind it rather than a single average."}]},
  transitions: {name: 'Label transitions', what: 'How the winning label changes as your source moves from item to item.', read: ['Each circle is a label, and a bigger circle has more items.', 'Arrows show a move from one label to the next.', 'A thicker arrow happens more often.'], look: ['Labels that often lead to each other', 'Labels that rarely connect'], examples: [{title: "How a story moves between modes", question: "How does Dracula move between journals, dialogue and action?", picture: "card-transitions-dracula", why: "Label transitions counts which label follows which. Thick arrows show the novel's habits, journal entries giving way to dialogue and back, which neither counts nor a timeline show."}, {title: "What follows reflection", question: "In Jane Eyre, what usually comes after a passage of reflection?", picture: "card-transitions-janeeyre", why: "Following the arrows out of Reflection shows whether Jane's thoughts tend to lead into dialogue or into events: a question about the novel's structure answered from 618 pages."}]},
  treemap: {name: 'Label landscape', what: 'How much of your source each label won.', read: ['Each block is one label.', 'A bigger block means more items.'], look: ['One dominant label', 'Labels the model almost never chose'], examples: [{title: "What most complaints concern", question: "What do most of the 1,457 vehicle complaints concern?", picture: "card-treemap-complaints", why: "The Label landscape gives each category an area in proportion to its count, so the dominant problems and the small ones are visible at once, ready to export for a slide."}, {title: "The shape of a year's coverage", question: "How much of 1918's influenza coverage was advertising, and how much reported cases or orders?", picture: "card-treemap-influenza", why: "Shares are the first thing a reader asks about a collection. The landscape shows them without a table, and pointing at a block gives the exact count and percentage."}]},
  context: {name: 'Context', what: 'One source item shown above a small chart, so you can read it where it happened. Choose the chart under Companion chart in the card editor.', read: ['Use the slider or arrows to move through items.', 'On a Trajectory or Probability river, a dashed line marks the current item.'], look: ['What the item really says at a peak or a dip'], examples: [{title: "A passage in its place", question: "Where does this passage sit in the whole of Dracula?", picture: "card-context-dracula", why: "The Context card shows one passage above a small chart with its position marked, so you read it and see where it falls in the book's tension at once."}, {title: "A passage in its year", question: "When in 1918 was this alarmed passage printed?", picture: "card-context-tone", why: "With the passages in date order, the marker places the passage in the year, so you see at once whether it came before, during or after the autumn wave."}]},
  source: {name: 'Source viewer', what: 'The selected item in full, with every label probability beside it.', read: ['Select an item on any chart to show it here.', 'The bold label won.', 'The arrows move to the previous or next item.'], look: ['Whether you agree with the winning label', 'Close second choices'], examples: [{title: "Read the peak", question: "What does Dracula's most tense passage actually say?", picture: "card-source-dracula", why: "The Source viewer shows the selected item with every level's probability. Read the text with the numbers beside it to decide whether the score is deserved."}, {title: "A painting between subjects", question: "Why was the model unsure about this painting?", picture: "card-source-painting", why: "For pictures, the viewer shows the image with the probabilities underneath. Seeing the painting makes the model's hesitation easy to understand, and easy to label."}]},
  gallery: {name: 'Source gallery', what: 'Every item as a tile, colored by its winning label. Tiles appear 60 at a time.', read: ['Filter by label with the buttons at the top.', 'Change the order to see the least certain items first.', 'Select a tile to show it across the workspace.'], look: ['Items that do not seem to belong under their label', 'The least certain items'], examples: [{title: "Browse by subject", question: "What did the model put under each subject?", picture: "card-gallery-paintings", why: "The Source gallery shows every picture with its label color and can be filtered by label, so you can scan one subject at a time and spot the odd one out."}, {title: "A photo collection at a glance", question: "How did SigLIP 2 sort the park and spaceflight photos?", picture: "card-gallery-photos", why: "With images, looking is the fastest check. A gallery filtered to one scene type shows in seconds whether the label means what you meant."}]},
  reader: {name: 'Annotated reader', what: 'Your full text, with each passage tinted by its winning label. It is for text and data, and shows up to 1,500 items from the card’s range.', read: ['Each tint is one label, as shown in the key.', 'To start later, for example after a book’s front matter, set First item in the card editor.', 'Select a passage to show it across the workspace.'], look: ['Where one label gives way to another', 'Long stretches with the same tint'], examples: [{title: "Read with the scores", question: "How does tension build across a chapter of The War of the Worlds?", picture: "card-reader-wotw", why: "The Annotated reader shows the full text tinted by label, so you read the story and see the model's judgment at the same time, passage by passage."}, {title: "See the narration change", question: "Where does a chapter of Dracula switch from journal to dialogue?", picture: "card-reader-dracula", why: "Tinting by narration mode makes switches visible in the text itself, which is how you check whether the model's labels match what a reader would say."}]},
  timeline: {name: 'Source timeline', what: 'Every item in source order as one colored bar. For audio, height follows loudness.', read: ['Each bar is one item, colored by its winning label.', 'Taller means a higher {metric}, or louder sound for audio.', 'The dashed line marks the selected item.'], look: ['Blocks of one color', 'Isolated items that break a pattern'], examples: [{title: "Where the letters are", question: "Where are the letters and journals in Dracula?", picture: "card-timeline-dracula", why: "The Source timeline draws every item in order as one colored mark, so long stretches of one mode stand out as blocks. Selecting a mark opens that passage in the reader and viewer."}, {title: "A video, frame by frame", question: "What does the launch footage show, from moment to moment?", picture: "card-timeline-launch", why: "For video, items are frames in time order, so the timeline reads like an edit decision list: where the camera holds on the rocket, where it follows the plume, where the sky fills the frame."}]},
  ribbon: {name: 'Run ribbons', what: 'Several runs of the same source stacked, so you can see where they gave different labels to the same item. Judy picks up to 5 related runs, or choose up to 7 under Runs to compare in the card editor.', read: ['Each row is a run and each column is an item.', 'The key under the chart names each color.', 'A fainter cell means the run was less certain.', 'Runs of the same model are named with their rubric version or the time they ran.'], look: ['Columns where colors differ', 'A run that behaves unlike the others'], examples: [{title: "Where two models disagree", question: "Do GLiClass Edge and KnowLine 4B classify the same 1918 passages the same way?", picture: "card-ribbon-influenza", why: "Run ribbons stack each run's label for every item, so agreement shows as matching colors in a column and disagreement as a break. The two models agree on 79% of passages here; the breaks are exactly the 21% to read."}, {title: "Disagreement with a pattern", question: "Where do two models read Dracula's narration differently?", picture: "card-ribbon-dracula", why: "Here the breaks cluster: one model follows the diary frame and the other the dialogue inside it. When disagreements form blocks, the rubric's wording is usually the cause, not the models."}]},
  overlay: {name: 'Run overlay', what: 'The {metric} from several runs of the same source drawn together on one chart. Choose the runs under Runs to compare in the card editor.', read: ['Each line is a run.', 'Lines that stay close mean the runs agree.'], look: ['Stretches where lines separate', 'A run that is always higher or lower'], examples: [{title: "Two models, one curve", question: "Do two models read the same tension curve in The War of the Worlds?", picture: "card-overlay-wotw", why: "Run overlay draws several runs' scores on one axis. Where the lines move together, the shape of the story does not depend on the model; where they part, check those passages before quoting either."}, {title: "Where both models are sure", question: "Where are both models confident about how Dracula is told?", picture: "card-overlay-dracula", why: "For category rubrics the overlay compares certainty. Stretches where both lines stay high are the parts of the book you can describe with most confidence."}]},
  tagtrack: {name: 'Tag timeline', what: 'Which tags apply to each item, in source order.', read: ['Each row is a tag and each column is an item.', 'A colored cell means the tag applies.', 'A stronger color means a higher probability.'], look: ['Stretches where one tag keeps appearing', 'Tags that start or stop at the same point'], examples: [{title: "Emotions through a novel", question: "Where does fear give way to love or wonder in Dracula?", picture: "card-tagtrack-dracula", why: "With tags, a passage can carry several emotions. The Tag timeline gives each tag its own lane in reading order, so you can see where fear dominates and where other emotions break through."}, {title: "Grief alongside fear", question: "Where in Frankenstein does grief appear alongside fear?", picture: "card-tagtrack-frankenstein", why: "Frankenstein's most frequent tag is Grief. The lanes show where it runs together with Fear and where it stands alone, a pattern that word counts would flatten."}]},
  labelbars: {name: 'Label counts', what: 'How many items each label won, as a count and a share.', read: ['Each bar is one label.', 'A longer bar means more items.', 'The numbers give the count and its share of all items.'], look: ['One label that takes most of the items', 'Labels the model almost never chose'], examples: [{title: "Which problems lead", question: "Which kinds of problem do the 1,457 vehicle complaints report most?", picture: "card-labelbars-complaints", why: "Bars sorted by count are the easiest way to compare categories. Engine and powertrain leads with 450 complaints, 31%, and the exact numbers sit beside each bar, ready to quote or export."}, {title: "A year's coverage, counted", question: "How much of the 1918 influenza coverage reported cases and deaths?", picture: "card-labelbars-influenza", why: "Cases and deaths and Other news are almost level, at 138 and 135 passages. That closeness is easier to read off two bars than off two areas in a treemap."}]},
  runnerup: {name: 'Second choices', what: 'For each label the model chose, which label it would have picked next.', read: ['Each row is the label the model chose.', 'Each column is the model’s next choice for those items.', 'The number is how many items fall in that pair.'], look: ['Pairs of labels the model keeps weighing against each other', 'Labels whose definitions may overlap'], examples: [{title: "Where the categories blur", question: "Which influenza categories did the model find hard to tell apart?", picture: "card-runnerup-influenza", why: "Cases and deaths and Other news were each other’s next choice on 194 of 427 passages. When two labels keep swapping places like this, their descriptions in the rubric may be worth sharpening."}, {title: "Neighbouring subjects", question: "When the model named a painting’s subject, what was its next thought?", picture: "card-runnerup-paintings", why: "Everyday life and Portrait were paired most often, on 18 of 90 paintings. That is a reasonable confusion for genre scenes with one main figure, and a good place to start a spot check."}]},
  breakdown: {name: 'Labels by column', what: 'Label counts for each value of a column in your table, such as a speaker, a maker or a section.', read: ['Each bar is one value of the column.', 'Each colored segment is a label.', 'Switch the bars to shares to compare values of different sizes.'], look: ['Values with a mix unlike the rest', 'A label that belongs mostly to one value'], examples: [{title: "Problems by manufacturer", question: "Do some manufacturers draw different kinds of complaint?", picture: "card-breakdown-makers", why: "Grouping by the manufacturer column shows each maker’s mix. Steering and suspension is a third of Honda’s 260 complaints, a much larger share than for most others."}, {title: "Complaints that mention a crash", question: "Are crash reports about different problems from the rest?", picture: "card-breakdown-crashes", why: "Shown as shares, the two bars can be compared even though only 64 complaints mention a crash. Brakes make up 23% of those against 15% of the others."}]},
  board: {name: 'Items by label', what: 'Every item placed under the label it won, with close calls marked.', read: ['Each column is one label, largest first.', 'The percentage is the model’s certainty in that label.', 'A dashed item is a close call: the next choice, named beside it, was within 10 points.'], look: ['Items that seem to sit under the wrong label', 'Close calls that show where two labels meet'], examples: [{title: "Reading the close calls first", question: "Which 1918 passages could the model barely place?", picture: "card-board-influenza", why: "Sorted with close calls first, each column opens on the passages the model hesitated over, with the label it nearly chose. Reading these is a quick way to judge whether the rubric holds up."}, {title: "Pictures sorted by subject", question: "What did the model put under each subject in the Met paintings?", picture: "card-board-paintings", why: "Seeing the whole collection laid out by subject makes an odd one out stand out at a glance. Only one of the 90 paintings is a close call."}]},
  tagbars: {name: 'Tag frequency', what: 'How many items carry each tag.', read: ['Each bar is one tag.', 'A longer bar means more items carry it.', 'An item can count toward several tags.'], look: ['Tags that appear almost everywhere', 'Tags that almost never appear'], examples: [{title: "Which emotions dominate", question: "Which emotions does Frankenstein carry most often?", picture: "card-tagbars-frankenstein", why: "Tag frequency counts the passages carrying each tag at the current cutoffs. Grief leads, not Fear, which is the kind of result worth checking against a sample before writing it up."}, {title: "A comedy's emotional mix", question: "What emotional mix does Pride and Prejudice have?", picture: "card-tagbars-pride", why: "Love and Anger lead here, with Joy close behind. Comparing this card across novels gives a quick profile of each book's register."}]},
  cooccur: {name: 'Tag pairs', what: 'How often two tags appear on the same item.', read: ['Find one tag across the top and another down the side.', 'The number is how many items carry both.', 'The diagonal shows the total for each tag.'], look: ['Tags that usually appear together', 'Tags that never overlap'], examples: [{title: "Emotions that travel together", question: "Which emotions come together in the same passages of Dracula?", picture: "card-cooccur-dracula", why: "Tag pairs counts how often two tags share a passage. Strong links, such as Fear with Wonder, describe the book's particular kind of horror better than either tag alone."}, {title: "Love and its companions", question: "In Jane Eyre, which emotions appear with Love?", picture: "card-cooccur-janeeyre", why: "Following the links from Love shows whether it tends to arrive with Joy or with Grief, a question about how the novel frames feeling."}]},
  tagcount: {name: 'Tags per item', what: 'How many tags items usually carry.', read: ['Each bar is a number of tags.', 'A taller bar means more items carry that many.'], look: ['Many items with no tags', 'Items that carry too many tags, which can mean a cutoff is too low'], examples: [{title: "One emotion or several", question: "Are passages of Pride and Prejudice tagged with one emotion or several?", picture: "card-tagcount-pride", why: "Tags per item shows how many tags passages usually carry. Many passages with three or more suggest a dense register, or a cutoff set too low: check a few before deciding."}, {title: "How mixed a register is", question: "How often do Dracula's passages carry more than one emotion?", picture: "card-tagcount-dracula", why: "Comparing this card between two novels at the same cutoffs shows which one mixes emotions more."}]},
  across: {name: 'Item across runs', what: 'How every compared run judged the selected item.', read: ['The top names the selected item and shows its opening words or picture.', 'Each block below is one run, with its probability for every label; the winning label is in bold.'], look: ['Items where runs disagree', 'Runs that agree but with very different confidence'], examples: [{title: "One passage, every judgment", question: "How did each model and rubric judge this one newspaper passage?", picture: "card-across-influenza", why: "Item across runs shows a single passage with every run's answer beside it. Pick a passage where the models disagree and read it: the text usually explains the disagreement in seconds."}, {title: "Four runs on one complaint", question: "How did four runs judge the same vehicle complaint?", picture: "card-across-complaints", why: "When several models and settings were tried on the same records, this card puts their answers for one complaint side by side, which is how you decide which run to keep."}]}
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

See also: [[importing|Importing files]], [[audio|Working with audio]]`, examples: [{title: "A library for a whole project", task: "Keep three novels, an accident report and a table of complaints in one place, sorted so each study is easy to find.", picture: "files-library", why: "Every file you import stays in the library with its word count and the runs made from it. Groups keep a mixed project tidy, and choosing a group selects all its files at once, so you never have to hunt for the right edition again."}, {title: "Four novels judged as one set", task: "Judge Dracula, Frankenstein, Jane Eyre and Pride and Prejudice with the same rubric, to compare them on equal terms.", picture: "fx-files-group", why: "A group of four novels is selected in one click, and **Judge these 4 files** starts a batch with the same rubric and model for each. Treating the novels as a group keeps the settings identical, so differences between the results come from the books and not from how each run was set up."}]},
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

See also: [[audio|Working with audio]], [[limits|Limits]]`, examples: [{title: "Only the field that matters", task: "Import 1,457 vehicle complaints from a spreadsheet and judge only what people wrote.", picture: "import-data", why: "The preview shows the first records so you can check the file was read correctly, and the field list decides what the model reads. Choosing only the summary keeps IDs, dates and makes out of the model's view, while they stay attached to each item for the Items table and exports."}, {title: "427 newspaper passages from 1918", task: "Import a CSV of newspaper passages about influenza, one passage per row with its date, newspaper and place.", picture: "fx-import-newspapers", why: "Each row becomes one item, so the date order of the file becomes the order of every chart. Only **passage** is ticked: the newspaper's name and place stay with each item for reading and exporting, but they cannot sway the model's answer."}]},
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

See also: [[models|Choosing a model]], [[search|Search and ranking]]`, examples: [{title: "Sorting field recordings", task: "Sort 133 ten-second clips of field recordings and music by what can be heard in them.", picture: "audio-workspace", why: "Judy splits each recording into clips and CLAP compares every clip with your label text, such as birdsong, rain or a brass band. The source viewer plays the selected clip, so you can listen to any answer before you trust it."}, {title: "Finding every clip of birdsong", task: "Find the clips most likely to contain birdsong across eight recordings.", picture: "fx-audio-birdsong", why: "In the Items table, filtering by Birdsong and sorting by **Most certain first** turns 133 clips into a list of 24, each playable where it stands. Listening to the top few confirms the label, and the last few on the list are where the model was least sure."}]},
// --- Rubrics and labels -----------------------------------------------------------------------------
{id: 'pictures', group: 'Your material', title: 'Images and video frames', body: `
Images and video frames are judged one picture at a time. In {{files|Files}}, choose **Import files**, then **Images** for up to 2,000 pictures or **Video frames** for one video.

## Video frames
Judy takes frames at the interval you choose, up to 2,000 frames per video. Each frame keeps its time in the video, so charts read left to right as the video plays.

## Which models can judge pictures
KnowLine 4B, GLiClass Vision 2B and SigLIP 2 run on this computer. Chat API services can judge pictures if the service's model accepts images.

The chunk settings are hidden for pictures, because each image or frame is already one item.

See also: [[objects|Finding objects]], [[importing|Importing files]]`, examples: [{title: "Sorting a photo collection", task: "Sort 45 photographs of Yellowstone by the kind of scene they show.", picture: "photos-workspace", why: "Each image is one item, so the same cards that read a novel can show how a collection divides into scenes. The gallery keeps the pictures in view beside the charts, which matters because a label is only as useful as the image you can check it against."}, {title: "A video as a timeline of frames", task: "Follow a rocket launch through its stages, one frame at a time.", picture: "video-workspace", why: "Judy takes frames from the video at the interval you choose and judges each one, so left to right on a chart is the running time of the video. Changes between stages show as changes in the line, and any frame can be opened to see what the model saw."}]},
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

See also: [[examples|Labels and examples]], [[trials|Trying a rubric]]`, examples: [{title: "Tension, level by level", task: "Write a five-level rubric for narrative tension in a novel.", picture: "rubric-workspace", why: "Ranked levels give every passage a score, so tension can rise and fall on a chart. The panel on the right shows exactly what the model will read with a real passage from the book, so vague level descriptions are easy to spot before anything is judged."}, {title: "What a newspaper passage is about", task: "Write categories for 1918 newspaper passages: cases and deaths, public health orders, medical advice, advertisements and other news.", picture: "fx-rubric-coverage", why: "Categories suit a question with one answer per item. Each description says what belongs in it, which is what separates an advertisement for a tonic from medical advice. The preview on the right shows the passage, question and labels exactly as GLiClass Edge receives them."}]},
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

See also: [[examples|Labels and examples]], [[rubrics-writing|Writing a good rubric]]`, examples: [{title: "Every emotion a passage carries", task: "Write a rubric that marks fear, love, grief, anger, joy and wonder wherever they appear in a novel.", picture: "fx-tags-rubric", why: "A passage of Dracula can be frightening and tender at once. Choosing **Tags** lets each emotion be judged on its own, so one answer never has to crowd out another."}, {title: "Reading emotions across Dracula", task: "See where each emotion appears through Dracula, and which emotions appear together.", picture: "fx-tags-review", why: "The tag timeline shows each emotion through the book, the frequency card counts them, and the pairs card shows which emotions share passages. Fear and love together on the same passages is the kind of pattern single-answer labels would hide."}]},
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

Batch runs have their own setting, **Teach models with my labels**, which is off by default.`, examples: [{title: "Labelling paintings by subject", task: "Check a vision model's subject labels on 90 European paintings and record where you disagree.", picture: "fx-labels-items", why: "Your labels are the reference the model is measured against. The Items table shows each painting with the model's answer and yours, and the agreement figure at the top updates as you label."}, {title: "Showing the model what you mean", task: "Try the painting subjects again with your earlier labels sent as examples.", picture: "fx-labels-trial-examples", why: "With **Use my labels as examples** on, the model reads some of your labelled items before each new one. A trial with and without examples shows whether they help on your material before you spend time on a full run."}]},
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

To see every model that fits this computer, not only the first suggestion, use {{find-models|Find models for this computer}}. See [[finding-models|Finding models]].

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

See also: [[comparing-engines|Comparing engines]], [[case-complaints|Sorting vehicle complaints]]`, examples: [{title: "Getting a first model", task: "Start Judy for the first time and get a model that suits this computer.", picture: "fx-first-start", why: "**Let Judy choose** checks the graphics card, memory and free disk space on this computer and suggests one model. Here a 16 GB graphics card means KnowLine 4B fits and runs quickly. It saves guessing which of several downloads will run well, and the check never leaves the computer."}, {title: "Keeping everything on this computer", task: "Make sure no passage is sent to an online service unless you decide it should be.", picture: "fx-api-off", why: "API engines stay off until you turn them on under **API** in the Models window. With them off, every model runs on this computer, which matters for material you are not free to share."}]},
{id: 'finding-models', group: 'Judging', title: 'Finding models', body: `
{{find-models|Find models for this computer}} lists the models Judy can run, grouped by what they do, and says how each one would run on this computer. Open it from **Find models for this computer** in {{models|Models}}, from the command palette, or from the first-start window.

![Find models, with this computer's graphics card, memory and free disk space at the top.](fx-find-models)

## What you see
- **This computer:** the graphics card and its memory, the computer's memory, and the free space on the drive that holds Judy's data. Judy reads these on this computer.
- **Groups:** **Rubric judges** read your question and score levels or choose categories. **Fast text classifiers** match text to your labels quickly. **Images and video frames** and **Sound** judge pictures, frames and audio. Each group names the model families Judy runs in it.
- **Recommended for this computer:** in each group, the most capable model that runs well here, preferring models tried with Judy.
- On every model: how it would run here, with the memory it needs; its size, what it handles, its licence, and how often it has been downloaded and when it was last updated on Hugging Face.

| Label | Meaning |
| --- | --- |
| Runs on your graphics card | It fits in the graphics card's memory, so it runs quickly |
| Runs well on the processor | It is small enough to run without a graphics card |
| Runs, but slowly | It fits in memory, but no graphics card here can hold it |
| Too large for this computer | It needs more memory or disk space than this computer has |

**Tried with Judy** marks models that Judy's makers have run in Judy. **Not yet tried** models belong to a family Judy runs but haven't been checked; try one on a sample before a long run.

## Finding the newest models
Finding models online is off until you choose **Turn on and look**. Judy then asks Hugging Face's public model listing for the models in each family it runs, and reads Judy's own model list from its public repository. Only model searches are sent, never your files, rubrics, labels or results. **Look for new models** checks again, and **Turn off** stops it; Judy then shows what it found last time.

Judy only lists models it can run safely: plain safetensors weights, no code supplied by the model, no sign-up or accepted terms needed, and an architecture its family recognises.

## Order and filters
**Recommended** puts models tried with Judy first, then those that fit this computer, then how widely they are used. You can also order by **Most downloaded**, **Trending**, **Newest** or **Smallest**. **Only models that run well here** hides models that would be slow or too large.

The order is not a judgment of how well a model handles your rubric. Download two or three likely models, then try them on your own items with [[comparing-engines|Compare engines]] and check them against your labels in the [[scorecard|Model scorecard]].

## Downloading
**Download** adds the model to your library and downloads it, once, from its public page. When it is ready, choose it in {{models|Models}} or with **Use** in this window.

See also: [[models|Choosing a model]], [[privacy|Privacy and your data]]`, examples: [{title: "Picking a judge for a new computer", task: "See which models will run well on this computer before downloading anything.", picture: "fx-find-models", why: "The window reads the graphics card, memory and free disk space, then marks every model with how it would run here. Each group's recommendation is the most capable model that fits, so you start with a model this computer can actually use."}, {title: "Looking for newer image models", task: "Find newer models for judging pictures and video frames, newest first.", picture: "fx-find-models-images", why: "With finding models online turned on, Judy lists the newest models in the families it can run, and marks which ones have been tried with Judy. Untried models are worth a trial on your own pictures before a long run."}]},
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

See also: [[examples|Labels and examples]], [[rubric-testing|Testing a rubric]]`, examples: [{title: "A trial before a long run", task: "Try a tension rubric on 10 passages before judging a whole novel.", picture: "trial", why: "A trial shows every label's probability for a few items and saves nothing. Ten passages are enough to see whether the levels mean what you meant, and fixing a rubric now costs minutes instead of a rerun."}, {title: "Checking newspaper categories", task: "Try the influenza coverage rubric on 10 newspaper passages.", picture: "fx-trial-coverage", why: "Each passage shows the model's answer and how sure it was. When it confuses medical advice with advertisements, that is a sign to rewrite the two descriptions before judging all 427 passages."}]},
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
Before judging, Judy checks every chunk against the model's input limit. If one is too long, the run stops and names the item. Nothing is cut short. Use a smaller size or a model with a longer limit.`, examples: [{title: "Paragraphs for a novel", task: "Divide Dracula into chunks of four paragraphs for a tension rubric.", picture: "fx-chunks-paragraphs", why: "Tension builds over several paragraphs, so a chunk needs enough text for the model to feel it. **Inspect chunks** shows exactly where each chunk starts and ends before anything is judged."}, {title: "Pages for even steps", task: "Divide Pride and Prejudice into pages of about 300 words each.", picture: "fx-chunks-pages", why: "Novels mix short exchanges of dialogue with long paragraphs. Pages of about 300 words give every item roughly the same amount of text, so positions along a chart correspond to steady steps through the book."}]},
{id: 'comparing-engines', group: 'Judging', title: 'Comparing engines', body: `
**Compare engines** scores the same sample with 2 to 6 engines side by side, along with up to 30 of your labelled items. Nothing is saved as a run. Open it from the trial window, the command palette, or the icon beside **Try on 10 items**.

![Three engines tried on the same passages of The War of the Worlds.](compare-engines)

Only downloaded engines that accept your kind of data are listed, and Judy remembers your choice. Choose a sample of 5, 10 or 20 items.

The table shows, for each engine, how often it **agrees with your labels**, its average certainty, its speed and the estimated full run. **Use** makes that engine the current model. **Where they disagree** lists the items the engines answered differently, so you can label them on the spot.

To compare complete saved runs, use the [[database|Database]] or the [[scorecard|Model scorecard]].`, examples: [{title: "Three engines on one novel", task: "Try three engines on the same passages of The War of the Worlds before choosing one.", picture: "compare-engines", why: "Comparing engines on your own material shows which reads your rubric as you meant it, and how much faster a smaller engine is. Your labels in the comparison count toward agreement for each engine."}, {title: "A fast engine against a careful one", task: "See whether GLiClass Edge agrees with KnowLine 4B on 1918 newspaper passages.", picture: "fx-compare-coverage", why: "If a fast engine agrees with a careful one on a sample, it may be good enough for the whole collection. Where they disagree is where to look first, and those passages often show a category that needs clearer wording."}]},
{id: 'judging', group: 'Judging', title: 'Judging and progress', body: `
Select **Judge** at the bottom of the sidebar to judge the current source with the current rubric and model. The button becomes a progress wave, and charts fill in as items are finished.

![The War of the Worlds after judging, in the Pearl Tide palette and light mode.](workspace-pearl-tide)

## Pausing and resuming
**Pause** finishes the current items and stops. **Resume** continues from the same place. If Judy closes during a run, the run reopens as paused, ready to resume.

## Recent analyses
**Recent analyses** lists every run, newest first. Select one to open it with the workspace you left it in. Judy opens your newest finished run when it starts.

## Running out of memory
Large models need a graphics card with enough memory. If a model fails to load, unload other models in {{models|Models}} or choose **Run on: CPU**.`, examples: [{title: "Coming back to earlier work", task: "Reopen a run from last week exactly as you left it.", picture: "fx-recent-analyses", why: "**Recent analyses** lists every run, newest first, with its file, rubric and model. Opening one brings back its results and its workspace, so you can carry on reading or compare it with a newer run."}, {title: "A finished run", task: "Judge all 365 passages of The War of the Worlds for tension and read the result.", picture: "workspace-pearl-tide", why: "When a run completes, every card fills in at once. You can pause a long run and resume it later, and results saved so far are kept if Judy closes."}]},
{id: 'questions', group: 'Judging', title: 'Several questions', body: `
{{ask|Ask several questions}} to answer 2 to 8 saved rubrics about every item in the current source, and read the answers side by side.

![Two questions about every passage of The War of the Worlds, answered side by side.](several-questions)

Judy uses the model, chunk and example settings from the workspace. Each question is saved as its own run, so you can open it, chart it or compare it in the [[database|Database]]. Select a column's heading to open that question as a run.

## Reading the answers
Choose a label at the top of a column to show only the items with that answer. **Search items** finds text, and **Least certain first** brings up the items most worth checking. **Compare in Database** opens all the questions together.

**Pause** and **Resume** work as for a single run. Earlier question sets are listed on the side, and the last 100 are kept.

## Speed
Services that follow the System One format receive all the questions for an item in one request. Models on this computer answer one question at a time.

To run many files or models at once, use [[batch|Batch runs]].`, examples: [{title: "Two questions in one pass", task: "Ask how tense each passage of The War of the Worlds is, and what kind of passage it is, side by side.", picture: "several-questions", why: "Answering several questions about the same items lets you set one answer against the other, such as whether the tensest passages are action or description."}, {title: "Topic and tone of 1918 news", task: "Ask what each newspaper passage is about and how alarmed it sounds.", picture: "fx-questions-newspapers", why: "Topic and tone together show more than either alone: whether public health orders were reported calmly or with alarm, and whether that changed through the year."}]},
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

Models that use an online service ask for your agreement before anything is sent. See [[privacy|Privacy and your data]].`, examples: [{title: "One rubric, several novels", task: "Judge a group of classic novels with the same rubric and model, one after another.", picture: "batch", why: "A batch keeps every setting the same across files and runs them without supervision, so the results can be compared fairly in the Database."}, {title: "Keeping track of batches", task: "Find the two batches run over four novels: narration and emotion with GLiClass Edge, and tension with KnowLine 4B.", picture: "fx-batch-history", why: "**History** lists every batch with its model and how many of its runs finished. A comparison made weeks ago can be found again, and its runs open in the Database side by side."}]},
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

See also: [[card-editor|The card editor]], [[palettes|Palettes and themes]]`, examples: [{title: "Starting from a ready-made workspace", task: "Set up the cards for a new kind of question without building them one by one.", picture: "layout-menu", why: "The Layout menu offers ready-made workspaces for common questions, such as tags through a text or a collection of images, and keeps your own saved layouts. Any card can then be moved, resized or replaced."}, {title: "A collection of paintings", task: "Set up a workspace for 90 paintings judged by subject.", picture: "fx-image-review", why: "The images workspace shows how the collection divides into subjects, how sure the model was, and which paintings to check first. Saving the arrangement as a layout reuses it for the next collection."}]},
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
- **Data** chooses what the card plots: the score, the certainty, or the probability of one label. Charts that follow your source in order can run along the position in the source, the item number, the time, or a date or number field of a spreadsheet, and can draw a **Rolling mean** over a few items. **Automatic** smooths long runs by itself and says so on the axis. **Value range** can fit the chart to your data, and **Label order** sorts rows by the rubric, by count or by name.
- **Labels and key** places the key below, above or beside the chart, wraps or shortens long label names, and can **Highlight** one label and grey the rest. Untick a label to leave it off this card, or type a shorter name for it to use on every chart in the workspace. The rubric keeps the full name.
- **Text** shows a description under the title, which you can rewrite, sets your own axis titles, and adds a source line naming the model, the rubric and the number of items, in exports or also in the workspace.
- **Notes on the chart** mark one item, or a span from one item to another, with a short note, such as a chapter or an outbreak.
- **Range** limits the card to some of the items.
- **Runs to compare** chooses up to 7 other runs for the cards that compare runs.

**Reset defaults** restores the card, and **Export** opens the export window with this card selected. Press **Esc** to close the editor.`, examples: [{title: "Tuning a Trajectory", task: "Smooth a Trajectory and change its labels without leaving the workspace.", picture: "card-editor", why: "The editor changes one card at a time and shows the result at once. A moving average makes the overall shape readable, and **Reset card** brings back the defaults."}, {title: "Smoothing a year of newspapers", task: "Smooth the tone of 1918 influenza coverage over 15 passages.", picture: "fx-card-editor", why: "A wider window hides day-to-day noise between newspapers and leaves the shape of the year. Leaving the dots visible keeps the individual passages in view, so the smoothing never hides what it summarizes."}]},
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

![The same workspace in the Misty Fjord palette.](workspace-misty-fjord)`, examples: [{title: "Colors for a slide", task: "Choose a palette that reads well on a projector and for readers with color blindness.", picture: "palette-panel", why: "The palette panel shows every collection in light and dark mode. Judy's own palettes keep the same colors in both, so a chart exported in dark mode for a talk matches the light version in the paper."}, {title: "A quiet palette for print", task: "Prepare the same workspace for a printed page.", picture: "workspace-misty-fjord", why: "A softer palette keeps attention on the shape of the data rather than on the colors. Changing the palette repaints every card at once without judging anything again."}]},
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

![One passage in full, with every label's probability.](source-viewer)`, examples: [{title: "Checking the model's answers", task: "Go through every item with the model's answer, its certainty and your label.", picture: "items-table", why: "The Items table is where you check the model's answers one by one. Sorting by certainty puts the doubtful items first, and every label you add counts toward agreement."}, {title: "Reading one passage in full", task: "Open a single passage and see every label's probability.", picture: "source-viewer", why: "A chart says where something happens. The source viewer shows the passage itself, so you can decide whether the answer holds up before you quote it."}]},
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

See also: [[exports|Exporting results]]`, examples: [{title: "Two engines side by side", task: "Compare GLiClass Edge and KnowLine 4B on the same vehicle complaints.", picture: "database", why: "The Database lines up runs item by item, with agreement for each pair. It is the place to decide whether a faster model is close enough to a careful one for your purpose."}, {title: "A collection judged twice", task: "Compare KnowLine 4B and GLiClass Edge on the influenza coverage of 427 newspaper passages.", picture: "fx-database-coverage", why: "The cross-tab shows where the two runs part ways, such as passages one model calls public health orders and the other calls other news. Comparing runs on the same passages shows which categories are stable and which depend on the model. A research bundle export records both runs with their rubric, prompts and model details, so the comparison can be repeated."}]},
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

API keys are never included in exports.`, examples: [{title: "Cards for a paper", task: "Export the cards of a workspace as images for a paper.", picture: "export-studio", why: "Choose the cards, a format and a size in one window. SVG keeps the charts sharp in print, and **Export settings** in the sidebar sets the default format, resolution and folder."}, {title: "Dracula for a talk", task: "Export the tension workspace for Dracula as one image and as an interactive page.", picture: "fx-export-dracula", why: "A composition keeps the cards together as you arranged them, and the offline HTML page lets an audience hover over the same charts without Judy."}]},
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
**Keep top 50 as a file** adds the best results to your library, ready to judge with any rubric. **Export CSV** saves the ranking. Searches are not saved, so export or keep what you need.`, examples: [{title: "Searching by meaning", task: "Find passages in The War of the Worlds about crowds fleeing in panic.", picture: "search", why: "Search compares meaning, not words, so the top passage can describe the scene without using any of your words. It finds what you remember even when you cannot recall the wording."}, {title: "Closures in 1918 newspapers", task: "Find passages about schools, churches and theatres being closed by order.", picture: "fx-search-newspapers", why: "A search across 427 passages brings the closure notices together in seconds, wherever they are in the year. Each result opens in the source viewer, and the list exports as CSV."}]},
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

A box is the model's best guess, so check a sample before relying on counts. The [[scorecard|Model scorecard]] can measure how many boxes are right.`, examples: [{title: "Counting vehicles in photographs", task: "Find the cars and buses in 45 photographs of a Yellowstone traffic jam.", picture: "find-objects", why: "Find objects draws a box around each thing you name and counts it across the collection, so a question like how many photos show a bus has a direct answer you can check box by box."}, {title: "Motifs in European painting", task: "Find horses, dogs, skulls, ships and flowers in 90 paintings.", picture: "fx-objects-paintings", why: "Searching for motifs across a collection shows which paintings share them, such as the two hunting dogs beside Diana. The counts on the left are where to start checking: 22 skulls in 21 paintings is more than this collection seems likely to hold, so look through those boxes, or raise the cutoff, before you count on them."}]},
{id: 'mentions', group: 'Finding and checking', title: 'Finding things in text', body: `
{{mentions|Find things in text}} by naming the kinds of things to look for, such as "person, place, date". Judy marks each one where it appears and lists what it found most often.

![People, places, dates and sums of money in The Adventures of Sherlock Holmes.](find-in-text)

Choose a text or data file, type up to 20 kinds separated by commas, and select **Find in text**. Short, general names work best. GLiNER Medium runs on this computer and needs a one-time download of about 745 MB. Text is read paragraph by paragraph, and data one record at a time.

## Reading the results
Each marked item has a confidence score. **Confidence cutoff** starts at 50% and can go from 20% to 95%. Move it to show more or fewer without searching again. Select a kind of thing to show or hide it.

**Most mentioned** lists the 100 things found most often. Select one to read only the passages that contain it, and **Show all passages** to go back.

## Using the results
**Keep these passages as a file** adds the passages to your library. **Export CSV** and **Export JSON** save the marked items at the current cutoff, with some words of context around each. The Most mentioned filter does not change what is kept or exported.

Each marked item is the model's best guess, so check a sample before relying on counts. In the Sherlock Holmes example, "sir" and "my companion" were found as people. They are, but you may not want to count them.`, examples: [{title: "People and places in Sherlock Holmes", task: "Mark the people, places, dates and sums of money in The Adventures of Sherlock Holmes.", picture: "find-in-text", why: "Find in text marks every mention of the kinds you name, so you can list the people of a story or follow a place through a collection without reading every line."}, {title: "Where the 1918 news came from", task: "Mark the cities, states, people and organizations named in 427 newspaper passages.", picture: "fx-mentions-newspapers", why: "Counting the places and organizations named shows which cities and health boards the coverage centred on. The list links back to each passage, so any name can be read in context."}]},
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

The last 50 checks are kept under **Earlier checks**. **Export CSV** saves every verdict with its passages. An online model sends up to 8 passages per claim to its service, and Judy asks first.`, examples: [{title: "Checking a report's statements", task: "Check six statements against the Challenger accident report.", picture: "check-claims", why: "Each verdict comes with the passages it rests on, so you can read why a statement was judged supported or contradicted before you repeat it."}, {title: "Checking a summary of Dracula", task: "Check four statements about Dracula against the novel itself.", picture: "fx-claims-dracula", why: "Summaries and study notes can get a plot wrong. Checking statements against the text, with the passages shown, catches a mistake like Lucy recovering from her illness."}]},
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
Scroll to zoom, drag to move around, and choose a point to read it. Only closeness matters. Left, right, up and down have no meaning, and the distance between faraway groups is only a rough guide. Files over 4,000 items are thinned evenly. Maps are not saved, so build the map again when you come back.`, examples: [{title: "Complaints that belong together", task: "See how 1,457 vehicle complaints group by what they describe.", picture: "map-by-model", why: "The similarity map places similar items near each other. Coloring by the model's answer shows whether its categories match the natural groups in the material."}, {title: "Paintings by resemblance", task: "Map 90 European paintings by how they look.", picture: "fx-map-paintings", why: "Paintings that look alike sit together, so portraits, landscapes and religious scenes form their own regions. A painting in the wrong region is often the most interesting one to look at."}]},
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

Agreement on this screen is measured on the hardest items, so it will usually be lower than agreement across a whole run.`, examples: [{title: "Labelling the useful items first", task: "Label vehicle complaints in the order that helps most.", picture: "smart-labelling", why: "Smart labelling picks the items where your answer adds the most: doubtful ones, rare labels and items unlike those already labelled. Number keys make each label one keystroke."}, {title: "Newspaper passages worth a second look", task: "Label the 1918 newspaper passages where GLiClass Edge was least sure of the topic.", picture: "fx-smart-newspapers", why: "Each passage shows why it was chosen, such as KnowLine 4B and GLiClass Edge giving it different topics. A few minutes spent on the doubtful passages gives a fairer measure of agreement than labelling the easy ones."}]},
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

Spot checks show how many found items are right. They can't show what the model missed.`, examples: [{title: "Two models against your labels", task: "Compare two models on 66 labelled vehicle complaints.", picture: "scorecard", why: "The scorecard measures each model against your labels, with agreement beyond chance. It turns the choice between models into a figure you can report."}, {title: "How a vision model did on paintings", task: "See how a vision model's subject labels compare with yours on European paintings.", picture: "fx-scorecard-paintings", why: "Agreement for each label shows where the model is reliable and where it is not, such as everyday life scenes against portraits. That tells you which results to check before you rely on them."}]},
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

Earlier tests are kept on the right. A clean result means no problems showed up in this sample. It doesn't prove the rubric is good.`, examples: [{title: "Finding weak spots in categories", task: "Test the complaints rubric before a run of 1,457 items.", picture: "rubric-test", why: "The test points out labels the model could not tell apart and labels it never used. Fixing them on a sample of 30 is quicker than finding them after a long run."}, {title: "Testing a tension rubric", task: "Test the narrative tension rubric on 30 passages of Dracula.", picture: "fx-rubric-test-tension", why: "Here GLiClass Edge called 26 of 30 passages calm, so the rubric may not separate the passages as it stands. Rewording the levels and testing again takes a few minutes and saves a full run that says little."}]},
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

**Finding models online** is off until you turn it on in {{find-models|Find models for this computer}}. Judy then asks Hugging Face's public model listing for models in the families it runs, and reads Judy's own model list from its public repository. Only model searches are sent: never your files, rubrics, labels or results. Turn it off there, and Judy shows the list it last found.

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
| Y, N, S, Z in scorecard spot checks | Right, wrong, can't tell, undo |`, examples: [{title: "Every action from the keyboard", task: "Open any tool, chart, palette or article without leaving the keyboard.", picture: "command-palette", why: "The command palette finds actions, charts, palettes, rubrics, saved runs and wiki articles by name. It is the quickest way to reach a tool whose place in the sidebar you don't remember."}, {title: "Exporting in two keystrokes", task: "Export the current workspace by typing what you want.", picture: "fx-command-palette", why: "Typing export lists every export action for the open run. The palette works the same everywhere, so learning one shortcut reaches everything in Judy."}]},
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
