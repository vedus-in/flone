# Flone brand kit

![The Flone brand sheet](brand-sheet.png)

> The logo is a recommendation and nothing in the app uses it yet. The [four directions](alternatives/directions.png) are side by side for the final choice.

## The idea

Two columns with a card moving between them. It is also “fl”, the first two letters of the name. The logo is lowercase; in text, write **Flone**.

## What to use

| For | File |
| --- | --- |
| Most places | [`logo/svg/flone-wordmark-on-light.svg`](logo/svg/flone-wordmark-on-light.svg), [`-on-dark.svg`](logo/svg/flone-wordmark-on-dark.svg) |
| Small or square spaces | `logo/svg/flone-mark-*.svg` |
| Next to other companies' icons | `logo/svg/flone-lockup-*.svg` (icon and name together) |
| One colour only | the `-black` and `-white` version of each |
| No SVG support | the same names in `logo/png/`, with a transparent background |
| Browser tab | `icons/favicon.svg`, `icons/favicon.ico` |
| iPhone and iPad home screen | `icons/apple-touch-icon.png` (180 px) |
| Installed app | `icons/app-icon-192.png`, `icons/app-icon-512.png`, `icons/app-icon-maskable-512.png` |
| Google's sign-in screen | `icons/google-sign-in-120.png` (120 px) |
| Link previews | `social/social-share-1200x630.png` |
| GitHub social preview | `social/github-preview-1280x640.png` |

## Rules

- Keep one card-height of space clear on every side. The card is the orange bar.
- Smallest height: 18 px or 6 mm for the wordmark, 20 px or 6 mm for the mark. Below 48 px, use the favicon files for the icon.
- Don't recolour, stretch or tilt the logo, and don't move or remove the card.
- Don't put the light version on a dark background, or the dark version on a light one.
- Don't use the icon in place of letters in the name.

## Colour

Every value is in [`colors.css`](colors.css).

| Colour | Value | Use |
| --- | --- | --- |
| Pine 600 | `#0B6B5C` | The brand colour. Buttons and links on light |
| Pine 500 | `#1B806F` | Buttons on dark |
| Pine 400 | `#50B6A2` | Links on dark |
| Apricot 400 | `#FFB469` | The card, on pine or dark |
| Apricot 500 | `#E8862E` | The card, on light |

Apricot is only ever the card, in the logo and in pictures. It is never a status or a button: the app already uses orange and yellow for urgent and warning.

Measured contrast. Text needs at least 4.5:1, logo parts and icons 3:1.

| Pair | Light | Dark |
| --- | --- | --- |
| Main text | 18.3:1 | 17.4:1 |
| Quiet text | 5.3:1 | 7.1:1 |
| Quiet text on a grey surface | 4.7:1 | 6.6:1 |
| Links | 6.4:1 | 7.4:1 |
| Button text | 6.4:1 | 4.8:1 |

In the logo, the card is 3.7:1 on pine and 10.4:1 on dark. On white it is 2.7:1, below the 3:1 mark, so use the black logo where contrast matters.

## Type

| Font | Use | Weights |
| --- | --- | --- |
| [Figtree](https://github.com/erikdkennedy/figtree) | Headlines | 600, with −2% letter spacing |
| [Inter](https://github.com/rsms/inter) | Reading text and the interface | 400, 500, 600 |
| The system's monospace font | Keys, issue numbers, commands | 500 |

| Style | Size / line height |
| --- | --- |
| Page headline | 56 / 60 px |
| Section | 36 / 42 px |
| Card title | 22 / 28 px |
| Reading | 16 / 26 px |
| Interface | 13 / 20 px |

Figtree and Inter are both under the SIL Open Font License 1.1, which allows self-hosting. The logo is drawn as shapes and needs no font.

## Voice

Plain, calm and specific. Short sentences. Say what happened and what to do next.

| Say | Not |
| --- | --- |
| Drag a card to Done. | Supercharge your workflow. |
| Your agent moved FLO-142 to In Review. | AI-powered magic, unleashed. |
| That link has expired. Ask for a new one. | Oops! Something went wrong. |

## Using the name and logo

> Draft wording, waiting for the maintainer to confirm it.

Flone's code is under the [AGPL-3.0](../LICENSE). That licence covers the code. It does not give you rights to the Flone name or logo as a trademark.

You're welcome to use them, unchanged, to:

- write or talk about Flone
- show that something works with Flone
- run Flone yourself, with its name and logo in place

Please don't use them:

- as the name or logo of your own product, company or changed version of Flone
- in a way that suggests we made or endorse something we didn't
