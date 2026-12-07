# Deploying SK Game Studio on Render

## What you need
- A GitHub account and a Render account (render.com).
- A Gemini API key (aistudio.google.com/apikey) for AI-written games. Without it the site still works with the built-in game templates.
- A paid Render instance. A **persistent disk** (needed so your games and database survive deploys) is not available on the free plan. The AI agent compiles and tests games, which peaked at about 760 MB of memory in my test, so the 512 MB Starter plan is too small for AI builds. Use **Standard (2 GB)**, or Starter if you only want templates.

## Steps
1. **Push the project to GitHub.** Unzip it, then in the folder run:
   ```bash
   git init && git add . && git commit -m "SK Game Studio"
   git branch -M main
   git remote add origin https://github.com/YOUR_NAME/sk-game-studio.git
   git push -u origin main
   ```
   (`.gitignore` already keeps `.env`, `node_modules` and `data` out of GitHub. Never commit your API key.)
2. **Create the service.** In Render: **New > Blueprint**, connect the repository, pick it. Render reads `render.yaml`, which creates a Docker web service with a 5 GB disk mounted at `/var/data`.
3. **Enter your Gemini key** when Render asks (or later under **Environment**): `GEMINI_API_KEY`.
4. Click **Apply**. The first build takes several minutes (it installs Chromium). When it says **Live**, open your `https://sk-game-studio-xxxx.onrender.com` address.
5. Click **Studio** and describe a game.

### Doing it by hand instead of the Blueprint
New > Web Service > your repo > **Runtime: Docker**. Instance type Standard. Under **Advanced**: add a disk named `studio-data`, mount path `/var/data`, 5 GB; health check path `/healthz`. Add the environment variables below.

## Environment variables
| Name | Required | Value |
|---|---|---|
| `GEMINI_API_KEY` | For AI games | Your Google Gemini key. |
| `STUDIO_DATA` | **Yes** | `/var/data` (must match the disk mount path). Holds the database and all game builds. |
| `GEMINI_MODEL` | No | Planning model, default `gemini-flash-latest`. |
| `GEMINI_CODE_MODEL` | No | Model for writing game code. The Blueprint uses `gemini-flash-latest`; set a stronger one if your key has it. |
| `STUDIO_MAX_FIXES` | No | Auto-fix rounds per game, default 3. |
| `STUDIO_CRITIC` | No | `1` to let the AI review screenshots (costs more tokens). |
| `STUDIO_ENGINE` | No | `templates` forces the built-in offline games. |
| `PORT` | No | Render sets it (10000). Do not change it. |

You do not need `CHROME_PATH`; the Dockerfile sets it.

## Important: the site is open to everyone
There is no login. Anyone who knows your address can use the Studio (spending your Gemini quota) and the Developer Console (including deleting games). Share the address only with people you trust, or add protection later (for example, Render's private service options or a login in front of it).

## After it is running
- **Updates:** push to GitHub; Render redeploys automatically. Data on the disk stays.
- **Backups:** the disk keeps one database (`studio.db`) and the game builds. In each game's **Settings** you can download a full backup. You can also enable Render disk snapshots.
- **Custom domain:** Render dashboard > Settings > Custom Domains. HTTPS is automatic.
- **One instance only.** A disk can be attached to one instance, and the database is a single SQLite file, so do not scale to several instances.
- **Not supported on this setup:** Godot (GDScript) games need a ~500 MB download the Docker image does not include, so the agent uses TypeScript + three.js for everything.
- **Cold starts and jobs:** a game build runs in memory. If Render restarts the service mid-build, the build is lost; just run it again. Finished games are never lost.

## Troubleshooting
- *Games vanish after a deploy:* the disk is missing or `STUDIO_DATA` does not equal the mount path.
- *Build killed / "out of memory":* use the Standard plan.
- *AI builds fail with model errors:* set `GEMINI_CODE_MODEL=gemini-flash-latest`.
- *"Planner call failed: fetch failed":* the server cannot reach Google. Open `/api/llm-check` for the exact reason. On a home PC check VPN/firewall/DNS, set `HTTPS_PROXY` if you use a proxy, `NODE_OPTIONS=--dns-result-order=ipv4first` for IPv6 trouble, `NODE_EXTRA_CA_CERTS` for company certificates. On Render this is rare; check the GEMINI_API_KEY value.
