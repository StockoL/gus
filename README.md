# gus.

_A culinary notebook and working environment for cooks and chefs._

![The Library on the desk: a preparation with two formulations being read beside the list, one in force in the kitchen](docs/images/gus-library-desk.png)

## Introduction

Gus is the notebook I wish I'd had from my first day in a professional kitchen.

I'm a commis chef, and I'm building Gus for my own use first. Working in a kitchen means constantly encountering new ingredients, techniques, recipes and ways of doing things. Much of that knowledge is scattered across handwritten notes, photographs, conversations, cookbooks and experience. Recording it is one thing; turning it into something useful is another.

Gus brings that knowledge together. It keeps preparations, formulations, dishes and ingredients alongside the experience of making them: what changed, what worked, what didn't, and why. It is intended to support both the practical work of cooking and the development of a cook's understanding.

It's named after Auguste Escoffier, and its wordmark is the lowercase `gus.`

One principle runs through all of it:

> The more someone uses Gus, the more capable they should become of cooking without needing to consult it.

Gus isn't meant to be a recipe box you read from on every shift. It's meant to help you understand what you cook, develop your own practice and become increasingly independent in your work.

Gus follows an earlier project of mine, **Mep**, a prep-planning notebook I built in 2026. Developing Mep helped me understand what I wanted from a chef's notebook, but its interaction design wasn't intuitive enough for the way I wanted to work. Gus is the result of reconsidering those foundations.

Much of this describes what Gus is for rather than what it does today: the [Status](#status) below says what's built, what's in progress and what's planned.

## Status

Gus is in development. It isn't released, and I don't use it for real work yet.

| | |
| --- | --- |
| **Built and tested** | The Windows desktop app (Tauri, with a Rust storage core); the Library for reading preparations, dishes and ingredients; formulation development (drafts, adoption, revisions, comparison); which formulation is in force in a kitchen; scaling through nested preparations; allergens; workplace restrictions; backups with verification and restore; recovery copies; several windows on one notebook; and a layout that adapts continuously from phone to desk |
| **In progress** | The rest of the Library (creating and archiving dishes, ingredients, products and menus), search, then refinement, keyboard and assistive-technology work |
| **Planned** | Capture (text, photos, dictation) and checked transfer between devices; then culinary enquiry and reference (a journal, clarifications, experiments, investigations and a limited literature reference); later the operations of a section: prep sheets, timings, stock, labels and service |
| **Not yet** | A production release, Android on a physical device, iOS, any network service |

The current phase and its criteria are in [`docs/gus/F2_PLAN.md`](docs/gus/F2_PLAN.md), and every decision is in [`docs/gus/GUS_DECISIONS.md`](docs/gus/GUS_DECISIONS.md).

## Contents

- [Philosophy](#philosophy)
- [Overview](#overview)
- [Design](#design)
- [Technical approach](#technical-approach)
- [Documentation](#documentation)
- [Repository structure](#repository-structure)
- [Developing, building and testing](#developing-building-and-testing)
- [Data and privacy](#data-and-privacy)
- [Roadmap](#roadmap)
- [Origins](#origins)
- [Credits and licence](#credits-and-licence)

## Philosophy

Gus serves three connected purposes:

- **Perform**: work well during a shift, from culinary knowledge you can rely on.
- **Understand**: develop that knowledge through literature, observation, enquiry and reflection.
- **Develop**: apply what you understand through experiment, recipe development and better ways of working.

A few rules follow from them:

These are the rules Gus is built to; the [Status](#status) says how much of it exists so far.

- **Nothing is invented.** If a yield, a development state or an allergen hasn't been recorded, Gus says so rather than guessing. Allergens are never "complete" while anything is unrecorded.
- **Your practice and your workplace's recipes stay apart.** Workplace material is marked as such, and copying, deriving or restoring doesn't loosen that mark; only you can.
- **History is kept.** An adopted revision isn't rewritten. A draft never silently replaces the recipe, and an experimental formulation is never used by default.
- **Local first.** Gus works without a connection. It has no account, no server and no feature that sends your notebook anywhere.

## Overview

A **preparation** is something you make: a romesco, a chicken stock. It can have several **formulations**, such as the house version in one kitchen, another kitchen's, and your own. Each formulation has **revisions**, adopted one at a time, and a **draft** you can work on without changing what's in force.

<p>
  <img src="docs/images/gus-preparation-phone.png" alt="A preparation being read on a phone: its formulation, the kitchen it is in force in, and the scale" width="260">
  <img src="docs/images/gus-editor-desk.png" alt="The formulation editor on the desk: ingredients beside the method" width="560">
</p>

Which formulation is **in force** in a kitchen is worked out by rules you can read on the page: your explicit choice, otherwise the only established one for that kitchen, otherwise your own practice. When more than one could apply, Gus asks you to choose instead of picking one for you.

**Dishes** are made of preparations and ingredients, and their allergens are worked out through every nested preparation. **Working quantities** scale a recipe and everything it uses, by the share of each nested preparation's yield, with exceptions for lines that don't scale.

## Design

Gus has its own visual identity: Newsreader for reading and DM Sans for the interface, light and dark themes, and the `gus.` wordmark. Its styles are built on [LooseLeaf UI](https://github.com/StockoL/looseleaf-ui), my CUBE CSS design system, and Gus's tokens are compiled by LooseLeaf's compiler.

The layout is fluid rather than a set of fixed breakpoints. The Library list folds beside a record when there's room, the editor's ingredients and method sit side by side or become tabs, and the navigation becomes a rail or a bar. Each of those changes happens at a measured width. Resizing is designed to keep your place, your draft, your focus and text you're still composing, and the journeys check that at the widths they cover.

![A preparation in the dark theme on a compact tablet, landscape](docs/images/gus-library-tablet-dark.png)

The automated journeys run axe-core in light and dark themes, check 200 % text and 48 px targets, in the Windows test app. That is evidence for what those checks test, not a claim that Gus is accessible: overflow at enlarged text, keyboard use and screen readers still have to be verified (W7b and W8 in the [F2 plan](docs/gus/F2_PLAN.md)).

## Technical approach

```text
Tauri (Windows now; Android builds, not yet verified on a device)
  ├─ Rust storage core: SQLite notebooks, content-addressed media,
  │    atomic commits with preconditions, recorded notebook switches,
  │    streamed backups, restores checked in staging,
  │    recovery copies
  └─ WebView2 page: Preact and TypeScript
       ├─ domain/    culinary rules (pure, tested): formulations, scaling,
       │             allergens, restriction, quantities, the step reader
       ├─ data/      the one data layer: records, drafts, backups, integrity
       └─ features/  screens, built on LooseLeaf UI
```

- **TypeScript decides, Rust stores.** The culinary rules are TypeScript, in pure modules with their own tests. The Rust core carries out durable transactions and mechanical work, and knows nothing about cooking.
- **Writes that depend on what was read carry a precondition.** When a write was decided from earlier reads, it states what it read; if another window or a background job has changed that in the meantime, the core refuses the write and the writer decides again from a fresh read.
- **Whole-notebook replacements are recorded switches.** A restore is checked in a staging notebook first, then switched in. If the app stops part-way, the next start finishes or abandons the switch, as the storage core's kill tests check. The notebook it replaced is kept as a recovery copy until you remove it.
- **Change metadata on every record** (version vectors, dots and epochs) prepares for checked transfer between devices later.
- **Original media is kept.** Files are stored once, by their hash, and cleanup removes only what it can prove nothing uses.

## Documentation

Everything is in [`docs/`](docs/). Start with the [documentation index](docs/README.md), which separates current guidance from historical material. The documents I use most:

| Document | What's in it |
| --- | --- |
| [Product brief](docs/GUS.md) | What Gus is for, and the design intent behind it |
| [Decisions](docs/gus/GUS_DECISIONS.md) | Every decision, its status and what it supersedes |
| [Architecture](docs/gus/GUS_ARCHITECTURE.md) | The approved technical architecture |
| [Roadmap](docs/gus/GUS_ROADMAP.md) | How Gus is built, verified and released, in stages |
| [F2 plan](docs/gus/F2_PLAN.md) | The current phase: work, acceptance criteria and estimate |
| [Building and testing](docs/gus/BUILDING.md) | Building from a clean clone and running every test |
| [Design](docs/gus/GUS_DESIGN.md) | The visual identity and composition |
| [Backup format](docs/gus/GUS_BACKUP_FORMAT.md) | The backup file, version 1 |

## Repository structure

```text
src/
  domain/      culinary rules: pure TypeScript, no storage or interface
  data/        the data layer: schema, records, drafts, backups, integrity
  app/         actions across the data layer (adopting, backups, recovery)
  features/    screens: library, settings, capture, the destinations
  ui/          shell, compositions, primitives, hooks
  platform/    the bridge to the native app
  core/        logic from Mep waiting for its phase (prep, stock, techniques)
src-tauri/
  src/         the Tauri app
  store/       gus-store, the Rust storage core, with its kill tests
tests/
  fixtures/    native synthetic notebooks, made by Gus's own data layer
  guards/      architecture guards (boundaries, isolation, workflows)
  setup/       the storage core's test bridge for Vitest
e2e/           journeys in the Windows test app (Playwright over WebView2)
design/        tokens and the theme
docs/          documentation (see docs/README.md)
scripts/       recorded builds, tokens, measurements
```

## Developing, building and testing

You need Windows 10 or 11, Node.js 24, Rust through rustup and the Visual Studio C++ build tools. The exact versions, and how to keep the tools in one folder, are in [`docs/gus/BUILDING.md`](docs/gus/BUILDING.md).

```powershell
npm ci
npm run app:dev              # the development app (Gus Development, with its own data folder)
npm run typecheck            # TypeScript, strict: app, tests and config
npm test                     # Vitest: rules, the data layer against the real storage core, guards
npm run test:rust            # the storage core, including its kill tests
npm run build:windows:test   # a recorded test build (needs a clean tree and GUS_TOOLS)
npx playwright test          # the journeys, in the test app (set GUS_APP to its gus.exe)
```

Run the tests from PowerShell or cmd: in Git Bash, a drive letter can make Vitest load its files twice. The test app runs off-screen and never takes the focus. The development, test and production apps each have their own identifier and data folder, so testing never touches a real notebook.

The native fixtures in `tests/fixtures/notebooks` are synthetic Gus backups, made by Gus's own data layer and restored by the journeys as a chef would restore one. To write them again after a change:

```powershell
$env:GUS_WRITE_FIXTURES = '1'; npx vitest run tests/fixtures/notebooks
```

## Data and privacy

- Your notebook lives on your computer, in the app's own data folder. There's no account and no server. Gus's features don't use the network, and the app's content security policy allows connections only to its own storage core. That describes how it's built and configured; it hasn't been independently audited.
- Backups are zip files you keep wherever you choose. A backup can be checked without restoring it, and a restore keeps the notebook it replaces as a recovery copy.
- Workplace material (house recipes, menus, supplier products) is marked, and that mark is never loosened automatically.
- Gus's fixtures and screenshots use synthetic data, an invented "Example Kitchen". Mep's seed menus in `seed/` are kept as Mep's history; Gus doesn't use them.

## Roadmap

Gus is released in permanent stages on one architecture and one notebook, never as a throwaway prototype:

1. **The Notebook release**: the foundations, the Library with menus, scaling, search, capture and checked transfer between devices. It's the first version I intend to adopt for real work.
2. **Culinary enquiry and reference** (F8, the first update): a journal, clarifications, experiments and investigations, and a limited literature reference.
3. **First Professional Use**: the working environment for a section, with prep sheets and plans, timings, stock, labels and service.
4. **The complete scope**: fuller literature, deeper knowledge organisation, and iOS.

The detail, and what's deliberately deferred, is in [`docs/gus/GUS_ROADMAP.md`](docs/gus/GUS_ROADMAP.md).

## Origins

Gus began as a reconstruction of Mep, the chef's notebook and prep planner I built and tested in 2026: a local-first web app with Dexie and a service worker. Mep's last version is tagged `mep-final`. Its documents stay in [`docs/`](docs/) as history, and the assessment of Mep as it stood is [`docs/gus/ARCHITECTURE_BASELINE.md`](docs/gus/ARCHITECTURE_BASELINE.md).

For a while Gus could import a Mep backup, with every Mep record accounted for. I've since decided there was nothing in Mep worth carrying over, so that import has been removed (decision D168). A notebook that imported Mep is upgraded without losing anything that mattered: what was in force stays in force, and where a recipe came from is kept as its source (schema v7, D169). The import's final implementation is kept at the tag `gus-mep-migration-final`, and the reports from that work are in [`docs/gus/reports/`](docs/gus/reports/).

## Credits and licence

- Auguste Escoffier, after whom Gus is named.
- [Newsreader](https://github.com/productiontype/Newsreader) and [DM Sans](https://github.com/googlefonts/dm-fonts), self-hosted under the SIL Open Font Licence 1.1 (the licence texts are in `public/fonts/`).
- [Tauri](https://tauri.app), [Preact](https://preactjs.com), [SQLite](https://sqlite.org) through rusqlite, [Vite](https://vite.dev), [Vitest](https://vitest.dev), [Playwright](https://playwright.dev) and [axe-core](https://github.com/dequelabs/axe-core).
- [LooseLeaf UI](https://github.com/StockoL/looseleaf-ui), my own design system, after _Every Layout_ (Heydon Pickering and Andy Bell) and Andy Bell's CUBE CSS.
- I build Gus with Claude Code as a pair programmer. The decisions, the reviews and the culinary judgement are mine.

**Licence**: none yet. The repository has no licence file, so all rights are reserved for now; I'll choose a licence before the first public release. The name "Gus" is provisional until trademark and domain checks are done.
