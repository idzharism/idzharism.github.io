# Portfolio

A plain static site. There is nothing to install and nothing to build.

## Run it

Serve this folder with any static web server, then open the address it prints:

    npx serve .

On GitHub Pages, put the contents of this folder at the root of the site.

## Files

| File | What it is |
| --- | --- |
| `index.html` | All the text. It reads fine without JavaScript. |
| `styles.css` | Colours, type and layout. |
| `scenes.js` | The glowing line and the picture for each chapter. |
| `main.js` | Scrolling, the SQL demo, copy email. |
| `fonts/` | Schibsted Grotesk, under the SIL Open Font License. |
| `preview.jpg` | The picture shown when the link is shared. |
| `Idzhari-Syaeful-Mamun-CV.pdf` | The CV that "Download CV" saves. |

## Changing things

- Words: edit `index.html`. A story caption changes at the scroll point in its `data-at` (0 is the start of the chapter, 1 the end).
- Accent colours: `--lime` and `--amber` at the top of `styles.css`, and `PAL` at the top of `scenes.js`.
- Speed of a chapter: `--len` on its section in `index.html`. A bigger number means more scrolling.
