# Zahra Rasulova — Portfolio

Personal portfolio of a Computer Engineering student at ADA University with a focus on cybersecurity.

**Live site:** https://zahrarasulova07.github.io

## Pages

- **Home** (`index.html`): introduction, photo and links to the rest of the site.
- **About** (`about.html`): education, achievements, tools, skills and languages.
- **Projects** (`projects.html`): three school projects, each with its video.
- **Game** (`game.html`): two small games, chosen with tabs. The site remembers your choice.
  - **Rooftop Run:** a side-scrolling runner over night-time, Paris-style rooftops. Land on six glowing rose windows to open six parts of the portfolio, then reach the tower at the end.
    - Run: hold `←` `→` or `A` `D`
    - Jump: `Space`, `↑` or `W`. Press again in the air for a double jump.
    - Pause: `P`. Close a card: `Esc`.
    - Touch screens: on-screen ◀ ▶ and Jump buttons.
    - "Skip the game — read everything" shows all the content as a plain list.
  - **Capture the Flag: Zahra:** five short security puzzles (a Caesar cipher, a leaky login, matching tools to jobs, a weak password and a final lock). Each solved flag opens one section of my profile. Wrong answers give a hint, and every challenge can be skipped.

## Design: "Ink & Cipher"

The site has a deep aubergine background, a rose accent and an apricot support colour. Headings are set in Fraunces, body text in Instrument Sans and code-like details in JetBrains Mono. There is one motion moment: on the Home page my name "decrypts" from cipher symbols, and then a rose brushstroke paints in underneath it.

**Accessibility**

- Colour contrast meets WCAG AA throughout; body text is above 7:1.
- Every page works with the keyboard only. It has a "Skip to main content" link and a visible focus ring.
- Animations respect `prefers-reduced-motion`: movement is removed and gentle fades stay.
- Touch targets are at least 44 × 44 px.
- Screen readers get the plain name on Home, labelled icons, and live announcements in both games.

**Performance**

- Images are WebP with a PNG fallback, and each has a set width and height.
- Project videos load only when you press Play (youtube-nocookie embed). Until then, a local thumbnail is shown.
- There is no framework and no build step. Each page loads only the CSS and JS it needs.
- The game loop runs only while a game is active, and it pauses when the tab is hidden.

## Tech stack

- HTML5
- CSS: custom properties as design tokens; no framework
- Vanilla JavaScript; no libraries
- GitHub Pages for hosting

## Folder structure

```
.
├── index.html          Home page
├── about.html          About page
├── projects.html       Projects page
├── game.html           Game page (Rooftop Run + Capture the Flag)
├── css/
│   ├── style.css       Design tokens, shared components and page styles
│   ├── game.css        Game page tabs and the Capture the Flag game
│   └── runner.css      Rooftop Run game
├── js/
│   ├── main.js         Navigation, Home intro animation, video players
│   ├── game.js         Game tabs and the Capture the Flag game
│   └── runner.js       Rooftop Run game (canvas)
├── assets/
│   ├── favicon.svg            "ZR" site icon
│   ├── apple-touch-icon.png   Icon for phone home screens
│   └── images/
│       ├── profile.webp / profile.png   My photo (WebP + PNG fallback)
│       └── projects/                    Video thumbnails for the Projects page
├── ai-chat/            Chat logs from building the site with AI
└── README.md
```

## Run locally

This is a static site, so it needs no install and no build.

1. Clone or download the repository.
2. Open the folder in VS Code and start **Live Server** (right-click `index.html` → "Open with Live Server").
   Or use any static server, for example `python3 -m http.server` in the project folder, then open http://localhost:8000.

## Built with AI assistance

- **Antigravity** set up the skeleton of the site and its content.
- **Claude Code** did the design ("Ink & Cipher"), the accessibility work and both games.
- The AI chat logs are in [`ai-chat/`](ai-chat/).

## Course

SITE 1101 — Principles of Information Systems, ADA University
