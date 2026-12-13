# GarageDelivery — logo files

Open `preview.html` in a browser to see everything on one page.

The wordmark is **outlined paths**, not live text, so these files render identically
everywhere — no font to install, nothing to go wrong at a print shop.

## Files

| File | Use it for |
|---|---|
| `logo.svg` | Site header, invoices, anything on a light background |
| `logo-light.svg` | Dark headers, footer, van decals |
| `logo-stacked.svg` | Square spaces — shop sign, business card, social avatar |
| `mark.svg` | The badge alone: app icon, loading screen, watermark |
| `mark-orange.svg` | The badge on a dark surface |
| `mark-plain.svg` | No badge; outline inherits the surrounding text colour |
| `favicon.svg` | Browser tab, modern browsers |
| `favicon.ico` | Browser tab, old browsers (32 + 16 px inside) |
| `png/` | Anywhere SVG won't go — email signatures, print, Facebook |

## Colour

| | Hex | Use |
|---|---|---|
| Shop Black | `#15191C` | Text, badge background |
| Signal Orange | `#FF6A1A` | Slats, buttons, large type only |
| Ink Orange | `#C2410C` | Orange **words** on light — passes 4.5:1 contrast |
| Paper | `#F6F4EF` | Page background |

Signal Orange only reaches 2.6:1 on paper, so it must never be body text.

## Type

**Barlow** — free on Google Fonts, 800 for the logo, 400/600 for the site.
Barlow Condensed 700 for signage and small uppercase labels.

```html
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;600;700;800&display=swap">
```

## In the site

```html
<link rel="icon" href="/brand/favicon.svg">
<link rel="icon" href="/brand/favicon.ico" sizes="32x32">
<link rel="apple-touch-icon" href="/brand/png/apple-touch-icon.png">

<a href="/"><img src="/brand/logo.svg" alt="GarageDelivery" height="36"></a>
```

Set `height` only and let the width follow. Keep clear space around the lockup equal
to the height of the badge.

## Changing it

The files are generated, not hand-drawn. The door geometry lives in `mark.svg`;
the wordmark paths came from Barlow 800 outlined at 34 px. To change the wordmark
text you need to re-outline it from the font — ask and it gets regenerated.
