const test = require("node:test");
const assert = require("node:assert/strict");

require("../shared/ship-parts.js");
require("../shared/ship-meshes.js");

const { findShipMatches, lookup, listParts } = globalThis.FireffectShipParts;
const { buildShip } = globalThis.FireffectShipMeshes;

function ids(text) {
  return findShipMatches(text)
    .map((match) => match.part.id)
    .join(" ");
}

test("foredeck and spaced aliases match", () => {
  assert.equal(ids("They gathered on the foredeck at dawn."), "foredeck");
  assert.equal(ids("The fore deck was wet."), "foredeck");
  assert.equal(ids("Stand on the FORE-DECK."), "foredeck");
});

test("longer phrases win over shorter aliases", () => {
  assert.equal(ids("The crew waited on the poop deck."), "poop");
  assert.equal(ids("Officers kept the quarterdeck."), "quarterdeck");
  assert.equal(ids("Stores went into the cargo hold."), "cargohold");
});

test("apostrophe variants of forecastle and crow's nest match", () => {
  assert.equal(ids("Hands were berthed in the fo'c'sle."), "forecastle");
  assert.equal(ids("Hands were berthed in the fo’c’sle."), "forecastle");
  assert.equal(lookup("crow’s nest")?.id, "crowsnest");
  assert.equal(ids("The lookout climbed to the crow's nest."), "crowsnest");
});

test("embedded letters are not treated as ship parts", () => {
  assert.equal(ids("That hullabaloo woke the harbour."), "");
  assert.equal(ids("foredecks"), "");
  assert.equal(ids("a storage ring"), "");
});

test("ambiguous everyday words stay unmarked", () => {
  assert.equal(ids("Take a bow and hold the door."), "");
  assert.equal(ids("Click the bridge and open the port."), "");
  assert.equal(ids("The boom echoed across the bay."), "");
});

test("every listed part has offline geometry focus", () => {
  const ship = buildShip();
  assert.ok(ship.meshes.length > 10);
  for (const part of listParts()) {
    assert.ok(ship.focus[part.id], `missing 3D focus for ${part.id}`);
  }
  for (const mesh of ship.meshes) {
    assert.equal(mesh.positions.length, mesh.normals.length);
    assert.ok(mesh.indices.length > 0);
    const maxIndex = mesh.indices.reduce((max, value) => Math.max(max, value), 0);
    assert.ok(maxIndex < 65536);
    assert.ok(mesh.parts.length > 0);
  }
});

test("highlight blink colors are unused on the ship model", () => {
  const reserved = [
    [1.0, 0.0, 0.78],
    [0.18, 1.0, 0.22],
  ];
  const ship = buildShip();
  for (const mesh of ship.meshes) {
    for (const blink of reserved) {
      const distance = Math.hypot(
        mesh.color[0] - blink[0],
        mesh.color[1] - blink[1],
        mesh.color[2] - blink[2]
      );
      assert.ok(distance > 0.35, `mesh color ${mesh.color} is too close to blink ${blink}`);
    }
  }
});
