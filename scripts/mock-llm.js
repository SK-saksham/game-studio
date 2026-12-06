// Preload (node -r) that replaces the LLM client with a deterministic stand-in, so the whole studio can be exercised without an API key.
const fs = require('fs'), path = require('path'), llm = require('../src/llm');
const GOOD = fs.readFileSync(path.join(__dirname, '../kit/showcase/main.ts'), 'utf8');
const GD = process.env.MOCK_TARGET === 'godot'; const GDSRC = fs.readFileSync(path.join(__dirname, 'fixtures/demo.gd'), 'utf8');
llm.provider = () => 'mock';
llm.complete = async (sys) => {
  if (/lead designer and technical director/.test(sys)) return JSON.stringify({ title: 'Island Relics', tagline: 'Find the glowing relics', genre: 'adventure', dimension: '3d', target: GD ? 'godot' : 'web-ts', rationale: 'mock', coreLoop: 'collect relics, avoid monsters', scope: ['terrain', 'relics', 'enemies'] });
  if (/game programmer/.test(sys)) return GD ? `=== FILE: main.gd ===\n${GDSRC}\n=== END FILE ===` : `=== FILE: src/main.ts ===\n${GOOD}\n=== END FILE ===`;
  return 'not json';
};
