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
3. **Fill in the two secrets** when Render asks (or later under **Environment**):
   - `ADMIN_PASSWORD`: a long password only you know.
   - `GEMINI_API_KEY`: your Gemini key.
4. Click **Apply**. The first build takes several minutes (it installs Chromium). When it says **Live**, open your `https://sk-game-studio-xxxx.onrender.com` address.
5. Click **Studio** or **Developer Console**. A sign-in box appears; enter `ADMIN_PASSWORD`.

### Doing it by hand instead of the Blueprint
New > Web Service > your repo > **Runtime: Docker**. Instance type Standard. Under **Advanced**: add a disk named `studio-data`, mount path `/var/data`, 5 GB; health check path `/healthz`. Add the environment variables below.

## Environment variables
| Name | Required | Value |
|---|---|---|
| `ADMIN_PASSWORD` | **Yes** | Password for the Studio and Developer Console. Without it, those areas stay locked on Render. |
| `GEMINI_API_KEY` | For AI games | Your Google Gemini key. |
| `SESSION_SECRET` | Recommended | Any random string (the Blueprint generates one). Signs the login cookie. |
| `STUDIO_DATA` | **Yes** | `/var/data` (must match the disk mount path). Holds the database and all game builds. |
| `GEMINI_MODEL` | No | Planning model, default `gemini-flash-latest`. |
| `GEMINI_CODE_MODEL` | No | Model for writing game code. The Blueprint uses `gemini-flash-latest`; set a stronger one if your key has it. |
| `STUDIO_MAX_FIXES` | No | Auto-fix rounds per game, default 3. |
| `STUDIO_CRITIC` | No | `1` to let the AI review screenshots (costs more tokens). |
| `STUDIO_ENGINE` | No | `templates` forces the built-in offline games. |
| `PORT` | No | Render sets it (10000). Do not change it. |

You do not need `CHROME_PATH`; the Dockerfile sets it.

## What is public and what is private
- **Public:** the Playstore, My Library, game pages (`/p/name`), play pages and embeds. Anyone can install, play and review.
- **Private (needs the admin password):** the Studio (creating games) and the whole Developer Console. This stops visitors from using your Gemini key or deleting games.
- Wrong passwords are limited to 5 tries per minute per visitor.

## After it is running
- **Updates:** push to GitHub; Render redeploys automatically. Data on the disk stays.
- **Backups:** the disk keeps one database (`studio.db`) and the game builds. In each game's **Settings** you can download a full backup. You can also enable Render disk snapshots.
- **Custom domain:** Render dashboard > Settings > Custom Domains. HTTPS is automatic.
- **One instance only.** A disk can be attached to one instance, and the database is a single SQLite file, so do not scale to several instances.
- **Not supported on this setup:** Godot (GDScript) games need a ~500 MB download the Docker image does not include, so the agent uses TypeScript + three.js for everything.
- **Cold starts and jobs:** a game build runs in memory. If Render restarts the service mid-build, the build is lost; just run it again. Finished games are never lost.

## Troubleshooting
- *"Admin login required" never goes away:* clear cookies for the site and sign in again; check that `ADMIN_PASSWORD` has no trailing space.
- *"Set the ADMIN_PASSWORD environment variable":* you have not set it yet.
- *Games vanish after a deploy:* the disk is missing or `STUDIO_DATA` does not equal the mount path.
- *Build killed / "out of memory":* use the Standard plan.
- *AI builds fail with model errors:* set `GEMINI_CODE_MODEL=gemini-flash-latest`.
