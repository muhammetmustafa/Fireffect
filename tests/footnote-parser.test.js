const test = require("node:test");
const assert = require("node:assert/strict");

require("../shared/footnote-parser.js");

const { parseDefinition, findReferences, analyzePage, cleanNoteBody } = globalThis.FireffectFootnotes;

test("novel numbered footnote definition is parsed", () => {
  const def = parseDefinition(" 1. Instant Made In Abyss vibes ☜");
  assert.equal(def.id, "1");
  assert.equal(def.body, "Instant Made In Abyss vibes");
  assert.equal(def.style, "numbered");
  assert.equal(def.hasBacklink, true);
});

test("bracket and CJK definitions are parsed", () => {
  assert.equal(parseDefinition("[1] Translator note about the abyss.").body, "Translator note about the abyss.");
  assert.equal(parseDefinition("【2】Cultivation realm aside.").id, "2");
  assert.equal(parseDefinition("Note 3: A short aside.").body, "A short aside.");
});

test("backlink glyphs are stripped from note bodies", () => {
  assert.equal(cleanNoteBody("Instant Made In Abyss vibes ☜"), "Instant Made In Abyss vibes");
});

test("bracket references are found and array indexes are skipped", () => {
  const refs = findReferences("The cliff walls hosted twisted plants. [1]");
  assert.equal(refs.length, 1);
  assert.equal(refs[0].id, "1");
  assert.equal(refs[0].raw, "[1]");
  assert.equal(findReferences("return items[1];").length, 0);
});

test("page analysis pairs the user's novel example", () => {
  const page = [
    "The cliff walls were no longer bare rock but hosted a menagerie of bizarre, twisted plants. [1]",
    "There were glowing willow-thin tendrils, pines that mimicked stone to ambush prey.",
    "1. Instant Made In Abyss vibes ☜",
  ];
  const { notes, definitionBlocks } = analyzePage(page);
  assert.equal(notes["1"].body, "Instant Made In Abyss vibes");
  assert.deepEqual(definitionBlocks, [2]);
});

test("numbered footnotes pair even when the backlink glyph is missing", () => {
  const def = parseDefinition("1. Instant Made In Abyss vibes");
  assert.equal(def.id, "1");
  assert.equal(def.body, "Instant Made In Abyss vibes");
  assert.equal(def.hasBacklink, false);

  const { notes } = analyzePage([
    "The cliff walls were no longer bare rock but hosted a menagerie of bizarre, twisted plants. [1]",
    "There were glowing willow-thin tendrils, pines that mimicked stone to ambush prey.",
    "1. Instant Made In Abyss vibes",
    "Previous chapter",
    "Next chapter",
    "Comments",
  ]);
  assert.equal(notes["1"].body, "Instant Made In Abyss vibes");
});

test("numbered lists without references have no footnote markers to hover", () => {
  const page = ["Follow these steps.", "1. Mix the flour.", "2. Add the eggs."];
  assert.equal(findReferences(page.join("\n")).length, 0);
  const { notes } = analyzePage(page);
  assert.equal(notes["1"].body, "Mix the flour.");
});

test("unmatched bracket markers stay unpaired", () => {
  const { notes } = analyzePage(["See figure [1] for the layout.", "The diagram is below."]);
  assert.equal(notes["1"], undefined);
});

test("multiple notes pair with later references", () => {
  const { notes } = analyzePage([
    "He drew the sword. [1] Then he waited. [2]",
    "1. A jian, not a western longsword.",
    "2. Dawn was still an hour away.",
  ]);
  assert.equal(notes["1"].body, "A jian, not a western longsword.");
  assert.equal(notes["2"].body, "Dawn was still an hour away.");
});

test("trailing numbered notes stay available for superscript references", () => {
  const { notes } = analyzePage([
    "The cliff walls hosted twisted plants.",
    "1. Instant Made In Abyss vibes",
  ]);
  assert.equal(notes["1"].body, "Instant Made In Abyss vibes");
});

test("multi-paragraph notes keep the quoted continuation through the backlink", () => {
  const page = [
    "Fake liquor kills. Li Fan sighed softly, then fell into thought.[1]",
    "Had the Myriad Immortals Alliance silenced him to prevent a leak?",
    "1. This phrase originated from real incidents of methanol poisoning from bootleg liquor. In colloquial use, it has become a lighthearted, self-deprecating way to say:",
    '"I did something really foolish—I must have been out of my mind." ☜',
    "Chapter 476: Heavenly Providence Obscures Mans Providence",
    "Comments",
  ];
  const { notes, definitionBlocks } = analyzePage(page);
  assert.equal(
    notes["1"].body,
    'This phrase originated from real incidents of methanol poisoning from bootleg liquor. In colloquial use, it has become a lighthearted, self-deprecating way to say:\n"I did something really foolish—I must have been out of my mind."'
  );
  assert.deepEqual(definitionBlocks, [2, 3]);
});

test("a one-line note does not swallow the following paragraph", () => {
  const { notes, definitionBlocks } = analyzePage([
    "The cliff walls hosted twisted plants. [1]",
    "1. Instant Made In Abyss vibes",
    "Previous chapter",
    "Next chapter",
  ]);
  assert.equal(notes["1"].body, "Instant Made In Abyss vibes");
  assert.deepEqual(definitionBlocks, [1]);
});
