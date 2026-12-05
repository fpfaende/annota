# Annota · Literary devices for IB English A: Literature HL

A static study site to learn literary devices for IB English A: Literature HL
(poetry, prose, drama, songs): a dictionary illustrated with public-domain passages,
spaced and interleaved quizzes, and an AI reader for passages from class.

## Run it locally

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

Opening `index.html` straight from disk does not work: the page loads its data with `fetch()`.

## Publish on GitHub Pages

Settings → Pages → Deploy from branch → `main` / root. No build step.

## Structure

| Path | What it holds |
| --- | --- |
| `index.html` | Page shell (HTML5 UP Editorial layout, sidebar menu) |
| `assets/js/app.js` | Router, dictionary, quizzes, spaced repetition, AI reader |
| `assets/js/exam.js` | Exam practice (guided and timed, margin annotations), Explore (sourced research), Context pages |
| `assets/css/app.css` | Styles added on top of the template |
| `data/devices.json` | Devices: English term, French term, family, genres, definition, how to tell, confusables, effects, French example |
| `data/examples.json` | Passages: text, author, work, locator, year, genre, devices with the exact quoted span and effect note, source link, rights status, verified flag |
| `data/authors.json` | Short author context |
| `data/exams.json` | Unseen passages for Paper 1 practice: text, guiding question, model points (quote, devices, explanation, link to the question) |
| `data/contexts.json` | Context and allusions for a work, every statement tied to a numbered source |

Every example quote is checked at build time to be an exact substring of its passage.
`rights` is `public-domain` or `short-quote` (copyrighted, one line for analysis, with a link).
`verified: false` means the passage has not yet been compared word for word with its source.

## Explore: sourced answers only

Explore searches Wikiquote (to identify a work from an extract) and Wikipedia (for context), in the browser.
If an AI key is set, the model may only summarise those sources; every sentence must carry a citation
and uncited sentences are removed. If nothing is found, the page says "None available".

## AI reader and API keys

The AI reader calls an OpenAI-compatible endpoint (DeepSeek by default) **from the browser**,
with a key the user types in. The key is kept only in that browser's storage and is never
committed. Never put a key in this repository: GitHub Pages is public.
Every AI finding is kept only if its quote appears word for word in the pasted text,
and the AI may only use device ids from `data/devices.json`.

## Credits

Design: [Editorial by HTML5 UP](https://html5up.net/editorial), CC BY 3.0 (see `LICENSE-html5up.txt`).
Icons: Font Awesome 4.7. Texts: Project Gutenberg and other public-domain sources.
