# Contributing

Corrections are the most useful thing you can send. If a fact is wrong, open an issue with the sentence and a primary source, such as an RFC or the vendor's own documentation.

## Before you open a pull request

1. Run `npm run check` and `npm run test:e2e`.
2. If you changed something visible, look at it at 390 px and 1440 px in both themes.
3. If you stated a fact, link its source. If it can change, add the date you checked it.

## Writing

- Use your own words and your own drawings. Do not copy or closely paraphrase a source. Link it under "Further reading".
- Short sentences, plain English. Explain a term the first time, or link it with `<Term id="...">`.
- Each concept has one home lesson. Other lessons link to it.
- Keep the section order of the template. A test checks it.
- Say so when something applies to one vendor only.
- Use only `example.com`, the documentation ranges (RFC 5737, RFC 3849) and private addresses (RFC 1918).

## Cases

The casebook lives in `src/data/cases.ts`. A case begins with what you would see, never with the cause. Give two or three hints that each make the search smaller, then the answer, a command that proves it, and a link to the section that explains it. If the output was not recorded from a real run, set `example: true`. The tests check that hints, commands and links are there.

## Security content

It is defensive: how an attack works, how to notice it, how to stop it. We do not accept attack tools, or scripts aimed at systems the reader does not own. Labs run on the reader's own machine only.

## Animations

See [docs/ANIMATION_GUIDE.md](docs/ANIMATION_GUIDE.md).

## Licence

By contributing you agree that your code is licensed under MIT and your content under CC BY 4.0.
