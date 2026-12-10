# Contributing

This repo is a dataset of AI visibility and optimization tools plus `loop.mjs`, a small Node script that reads it. Corrections, new tools and code changes are all welcome.

## Changing the data

1. Edit [tools.json](tools.json). Each tool lists the loop steps it covers in `covers`.
2. Run `node loop.mjs write` to regenerate both tables between the markers in the README.
3. Run `node loop.mjs check` and `node --test tests/`.
4. Open a PR with a link to the vendor page that backs each change.

## What gets merged

- A step added to `covers` only when the vendor's own feature page describes something aimed at that step.
- Real prices with the billing unit named in `billing`. A price quoted by sales is `null`, never a guess.
- Trials and free plans stated as such, with the card requirement when the vendor publishes it.
- A real limit in `watch` for every tool. An empty limit fails `check`.
- Code changes that come with a test and add no dependencies.

## What gets rejected

- Affiliate links. Vendor domain only.
- Review site scores. They move weekly and they say nothing about which step a tool covers.
- Hyphens, semicolons or dashes inside the text fields, because the README tables are generated from them.

## Setup

```bash
node loop.mjs table        # preview both tables
node loop.mjs write        # write them into README.md
node loop.mjs cheapest     # cheapest stacks that cover every step
node --test tests/
```
