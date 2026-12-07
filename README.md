# SK Game Studio

Type the game you want. The studio researches open-source projects for that genre, designs the look, characters and mechanics, builds a playable browser game (3D or 2D), choosing the best language/engine for it (TypeScript/three.js or GDScript/Godot), and lets you publish it to a built-in **virtual Playstore** with a publisher console that tracks downloads, play time and more.

## Run it

Requires Node.js 22.5+ (built-in `node:sqlite`).

```bash
npm install                       # three.js, cannon-es, TypeScript, esbuild, playwright
npm run setup                     # checks the toolchain, installs a headless Chromium for self-tests
npm run setup:godot               # optional: Godot 4.4.1 + web export templates (enables the GDScript target)
export GEMINI_API_KEY=...         # Google Gemini (https://aistudio.google.com/apikey)
npm start                         # http://localhost:3000
npm run seed                      # optional: fake traffic so the dashboards fill up
npm test                          # template smoke test; npm run test:agent / test:e2e for the agent and store flow
```

Without an API key the studio still runs, using its built-in offline genre engines (2D arcade and three 3D engines).

## Genres it can build

Say what you want in plain words; the studio detects the genre and uses its blueprint (mechanics, minimum scope, suggested engine) to guide the agent.

| Genre | Examples of what to type | Engine |
|---|---|---|
| Creature collector RPG | "a pokemon style game where I catch monsters and battle gym trainers" | TypeScript. A complete original game (Critter Quest) is bundled, so it works even offline |
| Raft / ocean survival | "raft survival on the ocean with sharks" | built-in three.js engine offline; agent in AI mode |
| Minecraft-style sandbox, GTA-style open city | "minecraft like block world", "gta open world city" | built-in three.js engines offline; agent in AI mode |
| Land survival & crafting, FPS, racing, flight/space combat, stealth/horror, physics sandbox | "survive in the wilderness crafting tools", "first person shooter arena", "kart racing" | TypeScript + three.js (agent) |
| Tower defense, roguelike dungeon, farming sim, city builder / RTS | "tower defense", "roguelike dungeon crawler", "stardew style farming" | Godot (agent) or TypeScript, chosen per game |
| Tycoon / business management | "cafe tycoon", "theme park manager", "idle mine tycoon" | TypeScript. Complete original game (Cafe Empire: managers, milestones, prestige, offline earnings) is bundled |
| Tower defense, racing | "tower defense", "kart racing" | Bundled originals (Bastion Rush, Neon Circuit) work offline and are adapted by the agent |
| 2D fighting, rhythm, idle/clicker, wave survival, platformer, shooter, runner, breakout, memory, snake | | TypeScript / built-in templates |

Offline (no API key) the studio builds the bundled reference game where one exists (currently the creature RPG), the built-in engines for the 9 classic genres, and for the other genres falls back to the nearest classic engine and says so. With an API key the agent writes a real game for every genre. Games are always original: the agent is told never to copy characters, names or art from existing franchises.

## Graphics

- **Market-reference polish**: `src/agent/references.js` gives the agent per-genre notes on what top Play Store games do (readability, game feel, juice, progression). It learns principles only and never copies characters or assets. Shared kit UI (title card, glass HUD, glossy bars, floating numbers) is styled for every game.
- **studio-kit 3D** (all AI-written TypeScript games): 4x MSAA, ACES tone mapping, bloom, colour grading with vignette and film grain, physically based sky that also lights the scene (image-based lighting), drifting clouds, soft sun shadows, textured terrain with detail noise, animated water with foam and sky reflections, swaying instanced grass, shaded low-poly trees, particles. Resolution scales down automatically on slow devices.
- **Creature RPG**: hand-made pixel-art tiles (animated water, flowers, tall grass), sprite trees and buildings, shadows, shaded creature art, animated battles (lunges, hit flashes, damage numbers, HP tween, faint).
- **2D classics**: parallax hills, glowing sun/moon, twinkling stars, fireflies, gradient-lit shapes, glow on sprites, vignette.
- **Built-in 3D engines** (voxel, raft, city): colour grading and vignette on top of their lit/shadowed scenes.

## How a game is made

1. **Research**: detects the genre and searches GitHub for open-source projects (stars, licence), plus a built-in knowledge base of mechanics and free asset sources. Cached for 24 h.
2. **Design**: a design document (title, look, characters, mechanics, difficulty, age rating).
3. **Plan and pick the language** (needs an API key): the LLM writes a plan and chooses the target that fits the game best:
   - **TypeScript + three.js + studio-kit** (`kit/`): 3D worlds, physics games, arcade and 2D action. About 0.7 MB, loads instantly. The kit gives the model a lit/shadowed/bloomed renderer, terrain, sky, water, cannon-es physics, character controller, animated characters, particles, AI (steering, A*, FSM), HUD, audio and input (keyboard, mouse, gamepad, touch).
   - **GDScript on Godot 4** (WebAssembly, ~44 MB): scene-heavy 2D games, tilemaps, roguelikes, card/board games, or when you ask for Godot.
   The choice is validated against what is installed (`src/agent/router.js`).
4. **Write, build, test, fix**: the LLM writes the code; it is type-checked (`tsc`) or parsed by Godot, bundled/exported, then run in headless Chromium. The self-test checks for runtime errors, a running render loop, a non-blank picture that changes with input. Failures go back to the LLM with the exact errors (up to 3 rounds; `STUDIO_MAX_FIXES`). Optional vision critic: `STUDIO_CRITIC=1`.
5. **Fallback**: if no passing build is reached, the studio falls back to the built-in template engines, so you always get a playable game.
6. **Review and publish**: automated store review (no network/eval/external resources, size and file-type limits), then publish to the Playstore. Edit requests ("make it harder") on agent-built games re-run the same build/test loop on the stored source.

Env: `STUDIO_ENGINE=templates` forces offline engines; `GEMINI_MODEL` (planning, default `gemini-flash-latest`), `GEMINI_CODE_MODEL` (code writing, default `gemini-4-argon`, auto-falls back to `GEMINI_MODEL`), `GODOT_BIN`, `CHROME_PATH` override defaults.

## Deploying

See **DEPLOY.md** for Render (Dockerfile and `render.yaml` included).

## The virtual Playstore

- Browse, search, filter by category, sort by top, trending, newest or best rated.
- Install and uninstall per device, personal library, ratings and reviews (only installers can review), report a game.
- Games run in a sandboxed iframe (no access to the store or cookies).

## Game Manager (one workspace per game, like a site builder's dashboard)

Open **Developer Console**, then click a game. Sections:

- **Overview**: key numbers, a game-health score with fix buttons, quick actions and an activity timeline.
- **Editor**: chat with the AI ("make it harder", "add a boss"), with live progress. Template games also get instant **visual controls** (difficulty, hero and accent colour). The preview can be switched between desktop, tablet and phone sizes.
- **Versions & releases**: every edit is saved as a **draft**; players keep the **live** version until you release. Preview any version, edit from an older one, release, roll back, download any version. Releases go through the automated store review first.
- **Store listing**: title, tagline, description, search tags, category, age rating, price, icon colour and your own **web address** (`/p/your-name`), with a live card preview. Listing changes apply immediately.
- **Analytics**: downloads, active installs, play time, sessions, DAU/WAU/MAU, retention, session length, ratings, usage per version, simulated revenue, CSV export.
- **Reviews**: reply, hide spam from the store (hidden reviews no longer count towards the rating).
- **Health & quality**: readiness checklist, top runtime errors with a **Fix with AI** button, player reports.
- **Share & embed**: public game page with link-preview tags, embed code for other websites, published or unlisted.
- **Settings**: **maintenance mode** with a message, full JSON backup, game download, analytics CSV, delete.

Revenue is **simulated** (no payment system). Tests: `npm run test:manager`.

## Layout

```
server.js            HTTP server and API
src/research.js      GitHub research + genre detection
src/designer.js      design document (offline or LLM)
src/generator.js     pipeline, versions
kit/                 studio-kit: TypeScript game engine used by LLM-written games (+ API.md, showcase)
kit/starters/        complete reference games per genre (creature RPG so far)
src/genres*.js       genre blueprints (25 genres)
src/agent/           planner/router, code parser, TS + Godot builders, headless self-test, fix loop
src/bundles.js       storage/serving/review/zip for multi-file builds
src/templates/       six 2D genre engines + shared runtime
src/templates3d/     three 3D engines (voxel, raft, city) + shared 3D runtime
src/vendor/          bundled three.js
src/review.js        automated store review
src/analytics.js     all metrics
public/              studio, store and console UI + sdk.js (tracking)
```

## Limits to know

- **The LLM path has not been run against a real model here.** The plumbing (planning, parsing, builders, self-test, fix loop, store, SDK) is tested with a scripted stand-in LLM (`npm run test:agent`, `test:e2e`). How good the games are depends on the model you plug in; expect to iterate on `src/agent/prompts.js`.
- Targets are browser-only: TypeScript/three.js and Godot web. Rust/WASM, Unity and Unreal are not supported (not buildable or runnable inside the store sandbox here).
- Godot games are ~44 MB and run single-threaded; the store review can only lint their GDScript source, not inspect the WebAssembly. Godot's automatic download is implemented for Linux/Windows; on macOS install Godot yourself and set `GODOT_BIN`.
- The self-test needs Chromium; without it games are built but not run. Headless software GL is slow, so frame-rate is not judged.
- Procedural low-poly graphics, not AAA assets. Real model/texture packs are listed by research but not downloaded.
- Open-source repos are references only; their code is never copied in automatically. Check licences before reusing anything.
- One local developer account, anonymous device IDs, SQLite storage. Real accounts, payments and hosting are the next step. Build files of unpublished games are served to anyone who knows the game id.
