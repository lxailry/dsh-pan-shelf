# PanShelf (dsh-pan-shelf)

A DeepSeek Harness plugin that scans your Quark Drive for anime, movies and series, then serves a searchable read-only local catalog site.

- DSH plugin: Host tool `pan_shelf`, a Settings UI section, and a standalone local site
- Zero runtime dependencies (Node built-ins only)
- Tested on DSH `0.2.2-rc.1`, Windows, Node 24

## What it does

1. Recursively walks Quark Drive from root (`fid=0`) and collects video files (mp4/mkv/webm/mov/avi/ts/flv/...).
2. Groups videos by the first two folder levels and computes video count, total size, update time and a quality label.
3. Classifies groups as **Anime / Movie / Series / Other** with simple heuristics.
4. Serves a read-only local site at `http://127.0.0.1:8791/` by default: search, category chips, sort, file list per title, copy filename.
5. Adds a **Pan shelf** section to DSH Settings: site status, stats, scan now, start/stop, and settings.
6. Exposes the `pan_shelf` tool for `status`, `scan`, `site`, `query`, `config`, `open`.

## Setup

1. Save your Quark cookie (one line from a browser request to `pan.quark.cn`) into a text file. The cookie stays server-side.
2. Install the plugin (plugin manager, or `dsh plugin --profile <profile> add github:lxailry/dsh-pan-shelf`) and make sure `dsh-pan-shelf` is listed in the profile's `dsh.profile.bundles`.
3. Open DSH Settings → **Pan shelf**, set `cookiePath`, save.
4. Click **Scan now**, then **Open site** (default <http://127.0.0.1:8791/>).

## Settings

Stored in `dataDir/settings.json`:

| key | default | meaning |
|---|---|---|
| `cookiePath` | `$DSH_HOME/pan-shelf/quark-cookie.txt` | Quark cookie file |
| `dataDir` | `$DSH_HOME/pan-shelf` | data directory (profile config) |
| `sitePort` | `8791` | local site port |
| `siteHost` | `127.0.0.1` | `0.0.0.0` exposes the catalog to the LAN (explicit opt-in) |
| `autoStart` | `true` | start the site when the plugin loads |

## Tool

`pan_shelf({ action })`:

- `status`
- `scan` — `wait` (default true)
- `site` — `state`: `start` | `stop`
- `query` — `query`, `category`, `limit`
- `config` — `cookiePath`, `sitePort`, `siteHost`, `autoStart`
- `open`

## Privacy

The cookie is read only by the Host and is never written into `catalog.json`, served by the site, or returned by tools. The site is read-only and exposes no download/playback links. It binds to `127.0.0.1` unless you explicitly choose `0.0.0.0`.

## Test

```powershell
node scripts/smoke.mjs
```

## License

MIT
