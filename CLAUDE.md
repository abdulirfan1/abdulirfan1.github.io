# CLAUDE.md

## Project

Personal portfolio for Abdulrehman Irfan — CS graduate of UNC Charlotte (May 2026), software developer and IT professional.

## Tech Stack

Vanilla HTML, CSS, JavaScript. No React, no build tools, no package.json. Preview by opening `index.html` directly in a browser or with any static file server (e.g. `python3 -m http.server`).

## Design

Dark-preferred, developer aesthetic. Mobile responsive. The homepage pairs a closed-loop SVG racing simulation with a mouse-following radial glow.

## Code Architecture

Site interactions initialize independently from `script.js`. Current modules:
- **Terminal greeting** — typewriter that cycles phrases across languages/runtimes
- **Hero glow** — CSS custom properties `--glow-x` / `--glow-y` updated on `mousemove`
- **Nav** — hamburger toggle + scroll-spy active link highlighting
- **Contact dropdown** — copy the email address to the clipboard and show a toast notification

CSS uses custom properties (defined on `:root`) for colors and spacing. No CSS preprocessor.

The homepage loads the racing simulation independently of the shared script. See [RACING.md](RACING.md) for the circuit, driving model, and configuration.

`index.html` is a single-page document with anchor-linked sections: `#hero`, `#about`, `#skills`, `#projects`, `#contact`.

## Adding a Page

Include the shared stylesheet and script in the head of each new static page.

```html
<link rel="stylesheet" href="styles.css" />
<script src="script.js"></script>
```

Adjust the relative paths for nested pages and put the page content in a semantic `<main>`. The shared script loads `swarm.js`, which finds headings, cards, and other content blocks automatically. The homepage hero keeps its custom choreography. The animation plays on the first eligible visit to each page and can be restarted with the floating Replay control.

## Content Rules

- Keep the email address and LinkedIn link consistent between the hero dropdown, contact section, and résumé.
- Project cards are static HTML in `index.html`. Duplicate a `.project-card` article and supply desktop and mobile screenshots in `assets/` to add a project.
- Initialize page interactions through `whenReady` in `script.js`.
