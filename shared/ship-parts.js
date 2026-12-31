/**
 * Offline ship-part vocabulary and matching.
 * Page text is never sent anywhere.
 *
 * findShipMatches(text) → [{ start, end, word, part }]
 * lookup(word) → part | null
 * listParts() → part[]
 */
(() => {
  if (globalThis.FireffectShipParts) return;

  /**
   * @typedef {{ id: string, name: string, aliases: string[], description: string }} ShipPart
   */

  /** @type {ShipPart[]} */
  const PARTS = [
    {
      id: "foredeck",
      name: "Foredeck",
      aliases: ["foredeck", "fore deck", "fore-deck"],
      description: "The forward weather deck, running from amidships toward the bow.",
    },
    {
      id: "afterdeck",
      name: "Afterdeck",
      aliases: ["afterdeck", "after deck", "after-deck", "aft deck", "aft-deck"],
      description: "The rear weather deck, running from amidships toward the stern.",
    },
    {
      id: "poop",
      name: "Poop deck",
      aliases: ["poop deck", "poopdeck", "poop-deck"],
      description: "A raised deck at the stern, above the afterdeck.",
    },
    {
      id: "quarterdeck",
      name: "Quarterdeck",
      aliases: ["quarterdeck", "quarter deck", "quarter-deck"],
      description: "The after deck area, traditionally reserved for officers.",
    },
    {
      id: "forecastle",
      name: "Forecastle",
      aliases: [
        "forecastle",
        "fore castle",
        "fo'c'sle",
        "fo’c’sle",
        "foc'sle",
        "foc’sle",
        "focsle",
        "fo'csle",
        "fo’csle",
      ],
      description: "The raised deck and crew space at the bow.",
    },
    {
      id: "maindeck",
      name: "Main deck",
      aliases: ["main deck", "maindeck", "main-deck"],
      description: "The principal continuous deck of the ship.",
    },
    {
      id: "upperdeck",
      name: "Upper deck",
      aliases: ["upper deck", "upper-deck"],
      description: "A deck above the main deck.",
    },
    {
      id: "lowerdeck",
      name: "Lower deck",
      aliases: ["lower deck", "lower-deck"],
      description: "A deck below the main deck.",
    },
    {
      id: "weatherdeck",
      name: "Weather deck",
      aliases: ["weather deck", "weather-deck"],
      description: "The uppermost deck exposed to the weather.",
    },
    {
      id: "boatdeck",
      name: "Boat deck",
      aliases: ["boat deck", "boat-deck"],
      description: "The deck where lifeboats are stowed.",
    },
    {
      id: "orlop",
      name: "Orlop deck",
      aliases: ["orlop deck", "orlop", "orlop-deck"],
      description: "The lowest deck, just above the hold.",
    },
    {
      id: "midships",
      name: "Midships",
      aliases: ["midships", "amidships", "mid-ships"],
      description: "The middle of the ship, halfway between bow and stern.",
    },
    {
      id: "hull",
      name: "Hull",
      aliases: ["hull"],
      description: "The watertight body of the ship, from keel to deck edge.",
    },
    {
      id: "keel",
      name: "Keel",
      aliases: ["keel"],
      description: "The central spine along the bottom of the hull.",
    },
    {
      id: "bilge",
      name: "Bilge",
      aliases: ["bilge", "bilges"],
      description: "The curved bottom of the hull, where the sides meet the keel.",
    },
    {
      id: "bulkhead",
      name: "Bulkhead",
      aliases: ["bulkhead", "bulkheads"],
      description: "A vertical partition that divides the hull into compartments.",
    },
    {
      id: "superstructure",
      name: "Superstructure",
      aliases: ["superstructure"],
      description: "The built-up structure above the main deck.",
    },
    {
      id: "transom",
      name: "Transom",
      aliases: ["transom"],
      description: "The flat or curved surface that closes the stern.",
    },
    {
      id: "prow",
      name: "Prow",
      aliases: ["prow"],
      description: "The foremost part of the bow, where the hull cuts the water.",
    },
    {
      id: "sternpost",
      name: "Sternpost",
      aliases: ["sternpost", "stern post", "stern-post"],
      description: "The upright timber or frame at the stern that supports the rudder.",
    },
    {
      id: "freeboard",
      name: "Freeboard",
      aliases: ["freeboard", "free board", "free-board"],
      description: "The height of the hull side from the waterline to the deck.",
    },
    {
      id: "waterline",
      name: "Waterline",
      aliases: ["waterline", "water line", "water-line"],
      description: "The line where the hull meets the water.",
    },
    {
      id: "gunwale",
      name: "Gunwale",
      aliases: ["gunwale", "gunwales", "gunnel", "gunnels"],
      description: "The upper edge of the hull side, where the deck meets the topsides.",
    },
    {
      id: "bulwark",
      name: "Bulwark",
      aliases: ["bulwark", "bulwarks"],
      description: "The raised plating along the deck edge that keeps seas off the deck.",
    },
    {
      id: "taffrail",
      name: "Taffrail",
      aliases: ["taffrail", "taff rail", "taff-rail"],
      description: "The rail around the stern of the ship.",
    },
    {
      id: "figurehead",
      name: "Figurehead",
      aliases: ["figurehead", "figure head", "figure-head"],
      description: "A carved figure mounted at the bow, below the bowsprit.",
    },
    {
      id: "bowsprit",
      name: "Bowsprit",
      aliases: ["bowsprit", "bow sprit", "bow-sprit"],
      description: "A spar projecting forward from the bow.",
    },
    {
      id: "bulbousbow",
      name: "Bulbous bow",
      aliases: ["bulbous bow", "bulbous-bow"],
      description: "A protruding bulb at the bow below the waterline that reduces drag.",
    },
    {
      id: "bridge",
      name: "Navigation bridge",
      aliases: ["navigation bridge", "ship's bridge", "ship’s bridge", "ships bridge", "ships' bridge"],
      description: "The command station from which the ship is steered and navigated.",
    },
    {
      id: "wheelhouse",
      name: "Wheelhouse",
      aliases: ["wheelhouse", "wheel house", "wheel-house"],
      description: "The enclosed house on the bridge that shelters the helm.",
    },
    {
      id: "binnacle",
      name: "Binnacle",
      aliases: ["binnacle"],
      description: "The stand that houses the ship's compass beside the helm.",
    },
    {
      id: "helm",
      name: "Helm",
      aliases: ["helm"],
      description: "The steering station: wheel, tiller, or controls that turn the rudder.",
    },
    {
      id: "tiller",
      name: "Tiller",
      aliases: ["tiller"],
      description: "A lever attached to the rudder head, used to steer.",
    },
    {
      id: "crowsnest",
      name: "Crow's nest",
      aliases: ["crow's nest", "crow’s nest", "crows nest", "crows-nest", "crow nest"],
      description: "A lookout platform high on the mast.",
    },
    {
      id: "mast",
      name: "Mast",
      aliases: ["mast", "masts"],
      description: "A vertical spar that carries sails, rigging, or lookout platforms.",
    },
    {
      id: "foremast",
      name: "Foremast",
      aliases: ["foremast", "fore mast", "fore-mast"],
      description: "The mast nearest the bow.",
    },
    {
      id: "mainmast",
      name: "Mainmast",
      aliases: ["mainmast", "main mast", "main-mast"],
      description: "The principal mast, usually the tallest.",
    },
    {
      id: "mizzenmast",
      name: "Mizzenmast",
      aliases: ["mizzenmast", "mizzen mast", "mizzen-mast", "mizzen"],
      description: "The after mast on a ship with three or more masts.",
    },
    {
      id: "yardarm",
      name: "Yardarm",
      aliases: ["yardarm", "yard arm", "yard-arm", "yardarms"],
      description: "Either end of a yard, the spar set across a mast to carry a square sail.",
    },
    {
      id: "jib",
      name: "Jib",
      aliases: ["jib"],
      description: "A triangular headsail set forward of the foremast.",
    },
    {
      id: "mainsail",
      name: "Mainsail",
      aliases: ["mainsail", "main sail", "main-sail"],
      description: "The principal sail set on the mainmast.",
    },
    {
      id: "rudder",
      name: "Rudder",
      aliases: ["rudder", "rudders"],
      description: "The hinged blade at the stern that steers the ship.",
    },
    {
      id: "propeller",
      name: "Propeller",
      aliases: ["propeller", "propellers", "ship's propeller", "ship’s propeller"],
      description: "The screw at the stern that drives the ship through the water.",
    },
    {
      id: "bowthruster",
      name: "Bow thruster",
      aliases: ["bow thruster", "bow-thruster", "bow thrusters"],
      description: "A sideways propeller in the bow used for harbour manoeuvring.",
    },
    {
      id: "sternthruster",
      name: "Stern thruster",
      aliases: ["stern thruster", "stern-thruster", "stern thrusters"],
      description: "A sideways propeller in the stern used for harbour manoeuvring.",
    },
    {
      id: "capstan",
      name: "Capstan",
      aliases: ["capstan", "capstans"],
      description: "A vertical drum used to heave in cables and hawsers.",
    },
    {
      id: "windlass",
      name: "Windlass",
      aliases: ["windlass", "windlasses"],
      description: "A horizontal winch on the forecastle used to raise the anchor.",
    },
    {
      id: "davit",
      name: "Davit",
      aliases: ["davit", "davits"],
      description: "A crane-like arm used to lower and hoist a lifeboat.",
    },
    {
      id: "gangway",
      name: "Gangway",
      aliases: ["gangway", "gangways", "gang way"],
      description: "A ramp or passage used to board the ship from a quay.",
    },
    {
      id: "companionway",
      name: "Companionway",
      aliases: ["companionway", "companion way", "companion-way"],
      description: "A stair or ladder from one deck to another.",
    },
    {
      id: "hawse",
      name: "Hawsehole",
      aliases: ["hawsehole", "hawse hole", "hawse-hole", "hawsepipe", "hawse pipe", "hawse"],
      description: "The hole in the bow through which the anchor cable runs.",
    },
    {
      id: "scupper",
      name: "Scupper",
      aliases: ["scupper", "scuppers"],
      description: "An opening in the bulwark that drains water off the deck.",
    },
    {
      id: "porthole",
      name: "Porthole",
      aliases: ["porthole", "portholes", "port hole", "port-hole"],
      description: "A round window in the hull or superstructure.",
    },
    {
      id: "cargohold",
      name: "Cargo hold",
      aliases: ["cargo hold", "cargo-hold", "cargo holds"],
      description: "The interior space below deck used to stow cargo.",
    },
    {
      id: "engineroom",
      name: "Engine room",
      aliases: ["engine room", "engine-room"],
      description: "The compartment that houses the main engines.",
    },
    {
      id: "galley",
      name: "Galley",
      aliases: ["galley", "ship's galley", "ship’s galley"],
      description: "The ship's kitchen.",
    },
    {
      id: "lifeboat",
      name: "Lifeboat",
      aliases: ["lifeboat", "lifeboats", "life boat", "life-boat"],
      description: "A boat carried for abandoning ship in an emergency.",
    },
    {
      id: "funnel",
      name: "Funnel",
      aliases: ["ship's funnel", "ship’s funnel", "smokestack", "smoke stack"],
      description: "The uptake that carries exhaust from the engine room.",
    },
  ];

  const APOSTROPHE = /['’]/g;

  function normalizeKey(value) {
    return String(value || "")
      .toLowerCase()
      .replace(APOSTROPHE, "'")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  const ALIAS_TO_PART = new Map();
  const ALIAS_PATTERNS = [];

  for (const part of PARTS) {
    for (const alias of part.aliases) {
      const key = normalizeKey(alias);
      if (!key || ALIAS_TO_PART.has(key)) continue;
      ALIAS_TO_PART.set(key, part);
      ALIAS_PATTERNS.push({ key, part, alias });
    }
  }

  ALIAS_PATTERNS.sort((a, b) => b.key.length - a.key.length || a.key.localeCompare(b.key));

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function aliasToPattern(key) {
    return key
      .split(" ")
      .map((word) => escapeRegExp(word).replace(/'/g, "['’]?"))
      .join("[\\s-]+");
  }

  const MATCH_PATTERN = new RegExp(
    `(?<![A-Za-z0-9])(?:${ALIAS_PATTERNS.map((entry) => aliasToPattern(entry.key)).join("|")})(?![A-Za-z0-9])`,
    "gi"
  );

  function lookup(word) {
    return ALIAS_TO_PART.get(normalizeKey(word)) || null;
  }

  function findShipMatches(text) {
    const source = String(text || "");
    if (!source) return [];

    const matches = [];
    MATCH_PATTERN.lastIndex = 0;
    let match;
    while ((match = MATCH_PATTERN.exec(source)) !== null) {
      const part = lookup(match[0]);
      if (!part) continue;
      matches.push({
        start: match.index,
        end: match.index + match[0].length,
        word: match[0],
        part,
      });
      if (match[0].length === 0) MATCH_PATTERN.lastIndex += 1;
    }
    return matches;
  }

  function listParts() {
    return PARTS.slice();
  }

  function normalizeSettings(raw) {
    return {
      enabled: raw?.enabled !== false,
    };
  }

  globalThis.FireffectShipParts = {
    findShipMatches,
    lookup,
    listParts,
    normalizeKey,
    normalizeSettings,
  };
})();
