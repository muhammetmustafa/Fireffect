const test = require("node:test");
const assert = require("node:assert/strict");

require("../shared/sound-sense.js");
const { isSoundUse, findSoundMatches } = globalThis.FireffectSoundSense;

const WORDS = [
  "ring",
  "ding",
  "click",
  "pop",
  "boom",
  "crash",
  "bark",
  "splash",
  "ouchh",
  "whoosh",
  "meow",
];

function kept(text) {
  return findSoundMatches(text, WORDS)
    .map((m) => m.word.toLowerCase())
    .join(" ");
}

test("storage ring is an object, not a sound", () => {
  assert.equal(isSoundUse("ring", "The lab stores particles in a storage ring."), false);
  assert.equal(kept(".... storage ring..."), "");
});

test("phone and doorbell rings stay sounds", () => {
  assert.equal(isSoundUse("ring", "The doorbell went ring and then another ding."), true);
  assert.equal(isSoundUse("ring", "Wait until the phone will ring."), true);
  assert.equal(kept("The doorbell went ring and then another ding echoed in the hall."), "ring ding");
});

test("onomatopoeia is kept even without extra cues", () => {
  assert.equal(isSoundUse("ouchh", "He yelled ouchh."), true);
  assert.equal(isSoundUse("ding", "another ding echoed"), true);
  assert.equal(kept("The cartoon fox said boing, then honk, and finally meow."), "meow");
});

test("object compounds and UI clicks are skipped", () => {
  assert.equal(kept("She wore a wedding ring."), "");
  assert.equal(kept("Please click here to continue."), "");
  assert.equal(kept("He likes pop music."), "");
  assert.equal(kept("The tree bark is rough."), "");
  assert.equal(kept("Take a crash course."), "");
});

test("clear sound uses in the test page stay marked", () => {
  assert.equal(kept("A soft whoosh, a tiny click, then splash as the bottle hit the water."), "whoosh click splash");
  assert.equal(kept("He stubbed his toe and yelled ouchh before the big boom outside."), "ouchh boom");
});

test("hearing an object does not turn it into a sound", () => {
  assert.equal(kept("I heard about the storage ring yesterday."), "");
  assert.equal(kept("I heard a loud ring in the hall."), "ring");
});

test("a ring of radiance is a shape, not a sound", () => {
  const text =
    "It formed a ring of blue radiance that expanded outward from the center, spreading with shocking speed.";
  assert.equal(isSoundUse("ring", text), false);
  assert.equal(kept(text), "");
  assert.equal(kept("A ring of fire circled the stage."), "");
  assert.equal(kept("It formed a ring around the stone."), "");
});

test("the ring of a bell stays a sound", () => {
  assert.equal(kept("I heard the ring of the doorbell."), "ring");
});

test("same block can mix object and sound uses", () => {
  const text = "The storage ring is loud when the alarm goes ring.";
  const matches = findSoundMatches(text, WORDS);
  assert.deepEqual(
    matches.map((m) => text.slice(m.start, m.end).toLowerCase()),
    ["ring"]
  );
  assert.equal(text.slice(matches[0].start, matches[0].end).toLowerCase(), "ring");
  assert.ok(matches[0].start > text.indexOf("storage"));
});
