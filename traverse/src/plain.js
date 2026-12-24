// Everyday wording: messy questions people really type, the short warning that stays with each answer, and what to do with it.
// No browser code, so tests can load it.
const STREET = "st|street|ave|avenue|rd|road|dr|drive|ln|lane|blvd|boulevard|ct|court|pl|place|way|cir|circle|ter|terrace|pkwy|parkway|hwy|highway|trl|trail|loop|sq|square|run|row|pike|cv|cove|pt|point";
const ADDRESS = new RegExp(`^\\d{1,6}[a-z]?(?:\\s+[\\w.'-]+){1,5}?\\s+(?:${STREET})\\b\\.?(?:[\\s,#].*)?$`, "i");
const TOPIC = /\b(flood\w*|nois\w*|loud\w*|quiet\w*|crash\w*|accidents?|hospitals|weather|forecast|tallest|biggest|nearest|closest|coffee|launch\w*|miles|feet|ft|minutes?|hours|days|compare|show|how|what|which|where|when|see|satellites?|rain|slope|buildings?|people|restaurants?|parks|schools|population|elevation|highest|lowest|built|taller|over|within|under|near)\b/i;
const NOT_A_PLACE = /^(?:my|our|the|this|that|a|an|it|here|there|me|us|school|work|town|kids?|children|home|house|night|live|walk|bike|be|buy|rent|move)\b/i;
export const isAddress = (t) => ADDRESS.test(t.trim()) && !TOPIC.test(t);
// The place at the end of a sentence, if it names one: "is it safe to walk to Moultrie Middle School?"
const placeIn = (t, words) => { const all = [...t.matchAll(new RegExp(`\\b(?:${words})\\s+`, "gi"))].map((m) => t.slice(m.index + m[0].length).trim()); return all.find((x) => x.length > 2 && !NOT_A_PLACE.test(x) && !/^\w+ing\b/i.test(x)) || null; };
const NO_VERDICT = "I can't tell you whether a place is safe or good, and I have no crime data. This is what public records say about flooding, noise and road crashes.";
// -> { about, note } | { ask, note } | { surprise } | { help } | { cant } | null when the normal parser should read it
export function plainAsk(raw) {
  const t = raw.trim().replace(/[?!.\s]+$/, "").replace(/[\u2018\u2019]/g, "'"), strip = t.replace(/^(?:please\s+)?(?:(?:can|could) you\s+)?(?:tell me about|what about|how about|what should i know about|what do i need to know about|look up|check(?: out)?|about|search(?: for)?|find|info(?:rmation)? (?:on|about|for)|i live at|my address is)\s+/i, "");
  if (isAddress(strip)) return { about: strip };
  if (/^(?:help(?: me)?|how (?:does|do) (?:this|it|i) (?:work|use (?:this|it))|what (?:can|does|do) (?:this|it|you)(?: app| site| thing)? do(?: for me)?|what is this(?: app| site| thing)?|what can i (?:ask|do)(?: here)?|instructions|get(?:ting)? started|where do i start)$/i.test(t)) return { help: true };
  if (/^(?:(?:show|find|give|tell) me |got |i want to see |let'?s see )?(?:something|anything) (?:really |very |pretty )?(?:cool|fun|interesting|neat|amazing|beautiful|pretty|awesome|exciting|different|new)\b/i.test(t) || /^(?:surprise me|i'?m bored|wow me|impress me|show me anything)$/i.test(t)) return { surprise: true };
  if (/\bschools?\b/i.test(t) && /\b(?:good|best|better|bad|worst|rat(?:ed|ing|ings)|rank(?:ed|ing)?|test scores)\b/i.test(t) && !/\b(?:crash|accident|intersection|corner|flood|dangerous)/i.test(t)) return { cant: true };
  if (/\b(?:good|best|nice|safest|cheap(?:est)?)\b.*\b(?:places?|towns?|cit(?:y|ies)|states?|areas?|spots?)\b.*\b(?:retire|live|move|raise|settle)/i.test(t) || /\bwhere should (?:i|we) (?:live|move|retire)\b/i.test(t)) return { cant: true };
  if (/\b(?:safest|best|nicest|worst|most dangerous)\b.*\b(?:neighbou?rhoods?|areas?|parts? of town|suburbs?)\b/i.test(t) && !/\b(?:crash|flood|hurricane|earthquake|tornado|wildfire)/i.test(t)) return { cant: true };
  if (/\b(?:safe|safely|dangerous|unsafe)\b/i.test(t) && /\b(?:walk\w*|bik(?:e|ing)|cycl\w*|cross(?:ing)?|rid(?:e|ing)|scooter)\b/i.test(t)) { const p = placeIn(t, "to|near|at|around|by|outside|from|in"); return { ask: p ? `crashes near ${p}` : "crashes near my kids' school", place: p, note: "I can't tell you whether a walk or ride is safe. This shows where crashes were reported." }; }
  const named = "(?:my|this|our|the|that|an?|your) (?:new |next |future )?(?:address|house|home|neighbou?rhood|area|street|block|place|apartment|property|condo|part of town)";
  if (new RegExp(`\\b(?:know|tell me|learn|summary|overview|info(?:rmation)?|check|everything|look up|find out|report)\\b.*\\b${named}$`, "i").test(t) || new RegExp(`^(?:about |check )?${named}$`, "i").test(t)) return { about: true };
  if (/\b(?:should (?:i|we)|thinking (?:of|about)|good idea to|smart to|want(?:ing)? to|looking (?:to|at)|planning to|before (?:i|we))\b.*\b(?:buy(?:ing)?|rent(?:ing)?|mov(?:e|ing)|liv(?:e|ing))\b/i.test(t)) { const p = placeIn(t, "at|to|in|near|on|buy|rent|buying|renting"); return { about: p || true, note: NO_VERDICT }; }
  if (!/\b(?:crash|accident|intersection|corner|flood\w*|wildfires?|quake|earthquake|tsunami|hurricane)/i.test(t) && (new RegExp(`\\b(?:safe|safest|dangerous|bad|nice|good|sketchy)\\s+(?:\\w+\\s+)?(?:neighbou?rhood|area|block|part of town|place to live|address)\\b`, "i").test(t) || new RegExp(`\\b${named}\\b.*\\b(?:safe|dangerous|bad|nice|good|sketchy)$`, "i").test(t))) { const p = t.match(/^(?:is|how safe is) (.+?) (?:a |an )?(?:safe|dangerous|bad|nice|good|sketchy)\b/i)?.[1] || placeIn(t, "in|at|near|around"); return { about: p && !NOT_A_PLACE.test(p) && !/\b(?:safe|dangerous|bad|nice|good|sketchy)$/i.test(p) ? p : true, note: NO_VERDICT }; }
  return null;
}
// The four checks in "about this address", in reading order.
export const TOPICS = { inzone: "Flooding", noise: "Traffic noise", corners: "Crashes nearby", searise: "Rising seas" };
// What each answer can't tell you. Always on view beside it.
export const caveat = (op, R, wetDoc) => ({
  inzone: `FEMA's map says nothing about flooding from heavy rain, and doesn't know how high your floor is.${R.high ? "" : " Homes outside its high-risk zones flood too."}`,
  searise: R.inland ? null : "Coast only, and only normal high tides. Storm surge and waves would reach farther.",
  noise: "From a 2020 computer model of the 24-hour average, not a measurement at your door.",
  corners: R.ranked ? "Busy corners collect more crashes because more cars pass through, so this isn't a danger rating." : "This list only has crashes where someone died. Most crashes never appear in it.",
  cool: "This is how hot the ground gets on clear summer mornings, seen from space. It isn't the air temperature.",
})[op] || (wetDoc && /^(flood|surge)$/.test(op) ? "A rough estimate, not an official flood map or evacuation order." : null);
// Something useful to do with the answer.
export const nextStep = (op, R) => ({
  inzone: R.high ? "Look up the official map below, ask for the building's elevation certificate, and get a flood insurance quote. Regular home insurance usually doesn't cover floods." : "Ask the owner, landlord or neighbors whether it has flooded. Regular home insurance usually doesn't cover floods.",
  noise: "Before you decide on a place, stand outside at rush hour and again late at night.",
  corners: R.ranked ? "Take this to the school or town when you ask for a crossing guard, a crosswalk or a slower speed limit." : null,
  searise: R.first ? "Check NOAA's viewer below to see the water at this spot." : null,
})[op] || null;
// The rows worth seeing right away. The rest waits behind "More about this". Anything not listed shows in full.
export const keyRows = { inzone: /^(Risk|Insurance|Official)$/, noise: /^(Road traffic|Trains|Aircraft)$/, corners: /^([123]|Get the rest)$/, searise: /^(Low ground|Source)$/, cool: /^(?!(?:Pictures used|Not only trees|Areas|Keep in mind|Temperature|Trees)$)/ };
