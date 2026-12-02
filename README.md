# Neofetch Profile

A Vercel serverless function that renders the SVG card on my GitHub profile:

- a random painting from `Slideshow/` (art by Бато Дугаржапов) drawn as colored ASCII art, picked fresh on every load
- today's Montreal bird stats from the [eBird API](https://documenter.getpostman.com/view/664302/S1ENwy59): most-seen bird and up to three notable sightings

## Usage

```markdown
![Neofetch Profile](https://<your-deployment>.vercel.app/api)
```

| Parameter | Values | Default |
|-----------|--------|---------|
| `theme` | `auto`, `github-dark`, `github-light` | `auto` (follows the viewer's light/dark mode) |

## Files

| Path | Purpose |
|------|---------|
| `api/index.js` | The function: image → ASCII, eBird stats, SVG output |
| `Slideshow/` | Images to pick from (`.jpg`, `.jpeg`, `.png`, `.gif`, `.webp`, `.avif`) |
| `vercel.json` | Function config (bundles `Slideshow/`) and routes |

## Setup

Set `EBIRD_API_KEY` in the Vercel project's environment variables. Without it the card shows "Montreal bird stats unavailable".

To run locally:

```bash
npm install
npx vercel dev
```

Then open `http://localhost:3000/api`.
