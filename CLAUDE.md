# CLAUDE.md

## Project

Personal portfolio for Abdulrehman Irfan — CS graduate of UNC Charlotte (May 2026), software developer and IT professional.

## Tech Stack

Vanilla HTML, CSS, JavaScript. No React, no build tools, no package.json. Preview by opening `index.html` directly in a browser or with any static file server (e.g. `python3 -m http.server`).

## Design

Dark-preferred, developer aesthetic. Not corporate. Mobile responsive. The hero section has two interactive flourishes: an animated F1 car (SVG, top-down view, roams freely) and a mouse-following radial glow. Both are intentional and should be preserved unless explicitly changed.

## Code Architecture

Site interactions initialize independently from `script.js`. Current modules:
- **Terminal greeting** — typewriter that cycles phrases across languages/runtimes
- **F1 car** — physics-based animation using `requestAnimationFrame`; edge-avoidance steering toward centre
- **Hero glow** — CSS custom properties `--glow-x` / `--glow-y` updated on `mousemove`
- **Nav** — hamburger toggle + scroll-spy active link highlighting
- **Contact dropdown** — copy-to-clipboard for email/phone, with a toast notification

CSS uses custom properties (defined on `:root`) for colors and spacing. No CSS preprocessor.

`index.html` is a single-page document with anchor-linked sections: `#hero`, `#about`, `#skills`, `#projects`, `#contact`.

## Adding a Page

Include the shared stylesheet and script in the head of each new static page.

```html
<link rel="stylesheet" href="styles.css" />
<script src="script.js"></script>
```

Adjust the relative paths for nested pages and put the page content in a semantic `<main>`. The shared script loads `swarm.js`, which finds headings, cards, and other content blocks automatically. The homepage hero keeps its custom choreography. The animation plays on the first eligible visit to each page and can be restarted with the floating Replay control.

## Content Rules

- Keep all contact info (email, phone, LinkedIn) consistent between the hero dropdown and the contact section.
- Project cards are static HTML in `index.html` — numbered 01, 02, 03. Add new projects by duplicating an `<article class="project-card">` block.
- Initialize page interactions through `whenReady` in `script.js`.
