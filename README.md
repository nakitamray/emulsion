# Emulsion

A daily photo ritual for a small circle of friends — no captions, no comments, no feed.

Once a day everyone in your circle gets the same notification: **shutter open**. You take one photo. The phone reads its colours, matches it to a classic film stock, and lays it down as the newest layer of your group's month.

The app is black. The only colour on screen comes from photos someone took.

![Developing: the photo arrives as a smear of its own colours and settles into focus](docs/develop-sequence.png)

## What's built so far

**Camera.** Full screen, nothing else. The four colours of whatever you're pointing at glow as light streaks along the bottom and shift as you move. The shutter is a thin ring. **Roll** opens your camera roll from the last month; a photo goes on the day it was taken, so you can fill in a day you missed.

**Developing.** The photo arrives as a sideways smear of its own colours and settles into focus from the middle out, while its four colours are found one at a time underneath.

**Film.** Thirteen stocks, from Portra 400 and Gold 200 to Velvia, CineStill 800T, Lomochrome Purple, HP5 and Tri-X, as one quiet line of names. The meter's suggestion has a dot. By default the stock is only a label; **graded** applies the look and is remembered for next time. Behind it all, the room glows in the photo's own colours.

**Tuning.** Drag on the photo to finish it: drag ↕ to choose a control (strength, grain, fade, vignette, warmth), drag ↔ to change it. Nothing is baked in; the stock and finish are stored with the photo and applied when it's drawn.

**Home: rings, strata, year.** The same days three ways.

- **Rings** — this month as a long exposure. Every day is a ring around the centre, oldest inside, today outermost, coloured by that day's photos smeared all the way round. A missed day leaves a gap; today is a dotted outline until someone shoots.
- **Strata** — every day as a layer, newest on top: everyone's photos smeared sideways into one band.
- **Year** — the whole year as a core sample, a hairline of colour for every day.

Pinch apart to go from rings into strata, pinch together to step out to the year. Tap any ring, layer or line to open that day.

**A photo.** Fills the top of the screen and fades into black, with one line of place and time, one of film and optics, and its four colours.

## How it works

| Stage | Where | Notes |
| --- | --- | --- |
| Camera + live palette | `modules/emulsion-optics` (Kotlin) | CameraX preview + capture; an `ImageAnalysis` pass samples a 28×28 grid of each frame and runs a warm-started k-means in Lab space so the stripes don't flicker |
| Subject cutout | `modules/emulsion-optics` (Kotlin) | ML Kit subject segmentation, on-device; trimmed to the subject's bounding box and saved as transparent WebP |
| Smear | `src/color/smear.ts` | Each photo becomes a 32×8 grid of its own colours, each cell a weighted average of the pixels under it (saturated mid-tones count most). The grid paints its strata layer; its columns wrap around its ring and fill its line in the year |
| Swatch | `src/color/swatch.ts` | 64×64 downsample → CIELAB → weighted k-means (k = 4). Weights favour saturated mid-tones so a white wall doesn't win |
| Film stock match | `src/color/filmStock.ts` | Reads warmth, saturation, contrast and darkness of the whole frame |
| Looks | `src/color/films.ts` | Each stock is a 4×5 colour matrix plus default grain / fade / vignette / warmth. Grain is a Skia runtime shader |
| Developing | `src/screens/DevelopScreen.tsx` | Skia canvas driven by Reanimated shared values: a directional blur that eases to zero while a radial mask brings focus out from the centre |
| Rings, strata, year | `src/render/` | Skia: sweep gradients for the rings, the smear grid drawn stretched and blurred sideways for the layers |
| Backend | `supabase/migrations` | Postgres + row-level security. One entry per person per day, visible on every shelf they share with you |

The palette, smear and film-matching code is plain TypeScript with unit tests (`npm test`).

## Running it

You need Node 22 and, for the phone build, Android Studio (or just the Android SDK) with JDK 17.

```bash
npm install
cp .env.example .env   # fill in your Supabase URL + publishable key
```

**On an Android phone** (the camera and cutouts are native, so Expo Go won't work):

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```

The APK lands in `android/app/build/outputs/apk/release/`.

**In a browser** (for working on the screens; uses a still photo instead of the camera):

```bash
npm run web
```

Add `?scene=develop` to the URL to jump straight to developing, or `?mode=strata` / `?mode=year` for the other home views.

## Database

`supabase/migrations` holds the schema:

- `profiles`, `shelves`, `shelf_members` — people and their private circles (joined by an 8-character invite code)
- `daily_calls` — each shelf's shutter window for the day
- `entries` — one per person per day: cutout + frame paths, swatch, stock, finish, place, optics
- `ticket_collections` — torn-off tickets in someone's scrapbook
- `blocks`, `reports` — safety

Visibility is a single rule: you can see an entry if you share a shelf with its author and neither of you has blocked the other. Files live in a private `film` storage bucket under each user's own folder with the same rule.

## Roadmap

- [x] Camera with live colour streaks, capture, roll
- [x] On-device cutout, swatch, smear, film stock matching
- [x] Developing sequence, film choice, tuning gesture
- [x] Home: rings, strata and year, with pinch between them
- [x] Schema + row-level security
- [ ] Sign-in and circles (create / join by code), so friends' photos join your rings
- [ ] Keeping a friend's photo (hold to keep) and the wall of kept photos
- [ ] Daily shutter call notifications
- [ ] Month and year export as a poster or short video
