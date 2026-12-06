const { complete, extractJson, provider } = require('./llm');
const { GENRES } = require('./research');

const THEMES = {
  space:   { kw: ['space', 'galaxy', 'star', 'alien', 'planet', 'cosmic', 'rocket'], pal: ['#070b1f', '#1b1f4a', '#2a2f6e', '#ffd166', '#e8ecff'], hero: ['Nova', 'robot'], foes: [['Zorb', 'alien'], ['Glitchbug', 'bug']], item: 'Star shard' },
  forest:  { kw: ['forest', 'jungle', 'tree', 'nature', 'wood', 'animal'], pal: ['#0d2b1a', '#1f5a34', '#3b7d3a', '#ffcc4d', '#eaffe8'], hero: ['Fern', 'cat'], foes: [['Thornling', 'bug'], ['Mosshog', 'blob']], item: 'Acorn' },
  ocean:   { kw: ['ocean', 'sea', 'water', 'fish', 'under', 'pirate', 'dive'], pal: ['#04233b', '#0a4d7a', '#146c94', '#ffd36b', '#e6f6ff'], hero: ['Bubbles', 'fish'], foes: [['Spiker', 'bug'], ['Goop', 'blob']], item: 'Pearl' },
  desert:  { kw: ['desert', 'sand', 'pyramid', 'egypt', 'canyon', 'western'], pal: ['#3a2410', '#8a5a2b', '#c98b47', '#38e1c2', '#fff4e0'], hero: ['Dune', 'knight'], foes: [['Scarab', 'bug'], ['Mummy', 'ghost']], item: 'Gem' },
  candy:   { kw: ['candy', 'sweet', 'cake', 'sugar', 'cute', 'happy', 'kid'], pal: ['#ffe3f1', '#ffb3d9', '#ff7eb6', '#6c4bff', '#4a1d3d'], hero: ['Gumi', 'blob'], foes: [['Sour', 'bug'], ['Crumb', 'ghost']], item: 'Candy' },
  cyber:   { kw: ['cyber', 'neon', 'robot', 'future', 'hack', 'tech', 'synth'], pal: ['#0a0014', '#240046', '#3c096c', '#00f5d4', '#f1e9ff'], hero: ['Volt', 'robot'], foes: [['Drone', 'alien'], ['Virus', 'bug']], item: 'Data chip' },
  lava:    { kw: ['lava', 'fire', 'volcano', 'dragon', 'hell', 'demon'], pal: ['#1a0500', '#5c1a00', '#a63a00', '#ffd23f', '#fff0e0'], hero: ['Ember', 'knight'], foes: [['Magmite', 'blob'], ['Imp', 'ghost']], item: 'Fire crystal' },
  snow:    { kw: ['snow', 'ice', 'winter', 'arctic', 'penguin', 'frozen'], pal: ['#0b1f33', '#2c5a82', '#9fd0f0', '#ff7a59', '#f2faff'], hero: ['Frost', 'cat'], foes: [['Icicle', 'bug'], ['Yeti', 'blob']], item: 'Snowflake' },
  haunted: { kw: ['haunt', 'ghost', 'spooky', 'halloween', 'horror', 'night', 'witch'], pal: ['#120b1d', '#2b1646', '#4b2a73', '#ffb347', '#f4eaff'], hero: ['Wisp', 'ghost'], foes: [['Boo', 'ghost'], ['Creep', 'bug']], item: 'Soul orb' }
};
const PREFIX = ['Super', 'Turbo', 'Mega', 'Hyper', 'Tiny', 'Epic', 'Neo', 'Wild'];
const SUFFIX = ['Quest', 'Rush', 'Run', 'Blitz', 'Odyssey', 'Dash', 'Legends', 'Escape'];

function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function pick(arr, h, o = 0) { return arr[(h + o) % arr.length]; }

function offlineDesign(prompt, genre, research) {
  const p = prompt.toLowerCase(); const h = hash(prompt);
  let themeId = Object.keys(THEMES).find(t => THEMES[t].kw.some(k => p.includes(k))) || pick(Object.keys(THEMES), h);
  const T = THEMES[themeId], G = GENRES[genre];
  const [bg, bg2, ground, accent, text] = T.pal;
  const hard = /hard|difficult|challenging|tough/.test(p) ? 4 : /easy|chill|relax|kid/.test(p) ? 1 : 2;
  const title = `${pick(PREFIX, h)} ${T.hero[0]} ${pick(SUFFIX, h, 3)}`;
  const heroColor = accent;
  return {
    title, genre, theme: themeId, tagline: `${/^[aeiou]/.test(themeId) ? 'An' : 'A'} ${themeId}-themed ${G.label.toLowerCase()} made from your idea.`,
    story: `${T.hero[0]} must survive the ${themeId} world, collect ${T.item.toLowerCase()}s and beat the high score.`,
    palette: { bg, bg2, ground, accent, text, hero: heroColor, enemy: '#ff5d73', item: accent },
    hero: { name: T.hero[0], kind: T.hero[1], color: heroColor },
    enemies: T.foes.map(([name, kind], i) => ({ name, kind, color: i ? '#ff9f43' : '#ff5d73' })),
    itemName: T.item, mechanics: research && research.mechanics ? research.mechanics.slice(0, 5) : G.mechanics,
    difficulty: hard, powerups: ['shield', 'speed'], controls: G.is3d ? 'WASD to move, mouse to look, click to act (full list shown on the title screen). On touch: joystick + buttons.' : 'Arrow keys / WASD to move, Space to act. On touch: on-screen buttons.',
    category: G.category, ageRating: /horror|haunt|demon|hell/.test(p) || genre === 'city' ? 'T' : (G.is3d ? 'E10' : 'E'), iconColor: accent,
    grid: genre === 'memory' ? (hard > 2 ? 6 : 4) : undefined, notes: 'Designed offline by the rule-based studio (no LLM key set).'
  };
}

async function design(prompt, genre, research) {
  const base = offlineDesign(prompt, genre, research);
  if (!provider()) return { design: base, mode: 'offline' };
  const sys = 'You are the creative director of a game studio. Reply with ONLY one JSON object, no prose.';
  const usr = `Player request: "${prompt}"
Genre decided: ${genre}. Research findings (open-source projects and mechanics):
${JSON.stringify({ repos: (research.repos || []).slice(0, 6).map(r => ({ name: r.name, desc: r.description, stars: r.stars })), mechanics: research.mechanics, assets: research.assetSources })}
Produce a game design with exactly this shape (colors are #rrggbb; kinds must be one of blob, robot, cat, ship, ghost, alien, knight, bug, fish):
${JSON.stringify(base, null, 1)}
Be original, fit the request, keep difficulty 1-5, ageRating one of E,E10,T. Keep "genre" unchanged.`;
  try {
    const d = extractJson(await complete(sys, usr, { maxTokens: 2500 }));
    d.genre = genre;
    return { design: { ...base, ...d, palette: { ...base.palette, ...(d.palette || {}) }, hero: { ...base.hero, ...(d.hero || {}) } }, mode: 'llm' };
  } catch (e) { base.notes = 'LLM design failed (' + e.message + '); used rule-based design.'; return { design: base, mode: 'offline-fallback' }; }
}
module.exports = { design, offlineDesign, hash };
