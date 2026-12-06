// Chooses the build target. The LLM proposes; this module validates against what is installed and supplies the offline default.
const { detect } = require('./toolchain');
const GODOT_FIT = /\b(godot|gdscript|tilemap|metroidvania|roguelike|rpg|tower defen[cs]e|card game|deck|board game|farming|visual novel|point.and.click|puzzle platformer|top.?down (?:shooter|adventure)|pixel.?art)\b/i;
const D3 = /\b(3d|three.?d|open.?world|minecraft|voxel|raft|survival|gta|driving|racing|flight|first.?person|fps|third.?person|island|city|terrain|ocean|sandbox)\b/i;
/** Deterministic routing rubric. */
function route(prompt, tc = detect()) {
  const wants3d = D3.test(prompt), godotFit = GODOT_FIT.test(prompt) && !wants3d;
  if (/\bgodot|gdscript\b/i.test(prompt) && tc.godot) return { target: 'godot', why: 'you asked for Godot' };
  if (godotFit && tc.godot) return { target: 'godot', why: 'scene-heavy 2D game: Godot node system and tilemaps fit best' };
  if (tc.ts) return { target: 'web-ts', why: wants3d ? '3D game: three.js + physics engine, tiny download' : 'lightweight browser game: TypeScript + three.js, instant load' };
  if (tc.godot) return { target: 'godot', why: 'only Godot toolchain available' };
  return { target: 'template', why: 'no build toolchain installed: using built-in engines' };
}
/** Merge LLM-chosen target with availability. */
function resolveTarget(planTarget, prompt, tc = detect()) {
  const base = route(prompt, tc); if (planTarget === 'godot' && tc.godot) return { target: 'godot', why: null };
  if (planTarget === 'web-ts' && tc.ts) return { target: 'web-ts', why: null };
  return { ...base, fallback: !!planTarget };
}
module.exports = { route, resolveTarget };
