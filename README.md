# Emulsion

A daily photo ritual for a small circle of friends — no captions, no comments, no feed.

Once a day everyone in a shelf gets the same notification: **SHUTTER OPEN**. You take one photo. The phone lifts the subject out of the frame, pulls a four-stripe colour swatch from it, matches it to a classic film stock, and binds it as a book spine on a shared bookshelf next to your friends' frames from the same day.

![Viewfinder → darkroom → slide mount](docs/develop-sequence.png)

## What's built so far

**Viewfinder.** A full-bleed CameraX viewfinder with rangefinder crop marks. A live colour barometer under the frame shows the four stripes you're about to bind before you press the shutter, and the meter reads which film stock the scene looks like. Roll = month, frame = day (`ROLL 12 · FR 16/31`). The shutter half-presses with a light tick and fires with a focal-plane curtain sweep. *Today's roll* opens a strip of 35mm film with every photo you've taken since midnight, if you'd rather pull one from your camera roll.

**Darkroom.** After the shutter the screen goes dark under a red safelight and the print sits in the tray as an orange-masked colour negative. When processing finishes it develops to positive, the room lights come up to paper white, and the subject lifts off the print onto a backlit slide mount. The swatch drops in underneath.

**Film.** Thirteen stocks to load, from Portra 400 and Gold 200 to Velvia, CineStill 800T, Lomochrome Purple, HP5 and Tri-X. The meter suggests one; tap any canister to load another. By default the stock is only a label — flip **DEVELOPED** on and the look is applied (and remembered for next time).

**Tuning.** Drag on the print to finish it: drag ↕ to choose a control (strength, grain, fade, vignette, warmth), drag ↔ to change it. Nothing is baked in — the stock and finish are stored with the entry and applied when it's drawn.

![Film picker and tuning](docs/film-picker.png)

## How it works

| Stage | Where | Notes |
| --- | --- | --- |
| Camera + live palette | `modules/emulsion-optics` (Kotlin) | CameraX preview + capture; an `ImageAnalysis` pass samples a 28×28 grid of each frame and runs a warm-started k-means in Lab space so the stripes don't flicker |
| Subject cutout | `modules/emulsion-optics` (Kotlin) | ML Kit subject segmentation, on-device; trimmed to the subject's bounding box and saved as transparent WebP |
| Swatch | `src/color/swatch.ts` | 64×64 downsample → CIELAB → weighted k-means (k = 4). Weights favour saturated mid-tones so a white wall doesn't win |
| Film stock match | `src/color/filmStock.ts` | Reads warmth, saturation, contrast and darkness of the whole frame |
| Looks | `src/color/films.ts` | Each stock is a 4×5 colour matrix plus default grain / fade / vignette / warmth. Grain is a Skia runtime shader |
| Darkroom animation | `src/screens/DevelopScreen.tsx` | Skia canvas driven by Reanimated shared values: negative → positive matrix, safelight → room light, print → slide mount |
| Backend | `supabase/migrations` | Postgres + row-level security. One entry per person per day, visible on every shelf they share with you |

The palette and film-matching code is plain TypeScript with unit tests (`npm test`).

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

Add `?scene=develop` to the URL to jump straight to the darkroom.

## Database

`supabase/migrations` holds the schema:

- `profiles`, `shelves`, `shelf_members` — people and their private circles (joined by an 8-character invite code)
- `daily_calls` — each shelf's shutter window for the day
- `entries` — one per person per day: cutout + frame paths, swatch, stock, finish, place, optics
- `ticket_collections` — torn-off tickets in someone's scrapbook
- `blocks`, `reports` — safety

Visibility is a single rule: you can see an entry if you share a shelf with its author and neither of you has blocked the other. Files live in a private `film` storage bucket under each user's own folder with the same rule.

## Roadmap

- [x] Viewfinder, live barometer, capture, today's roll
- [x] On-device cutout, swatch, film stock matching
- [x] Darkroom develop sequence
- [x] Film picker + tuning gesture
- [x] Schema + row-level security
- [ ] Sign-in and shelves (create / join by code)
- [ ] The bookshelf: linen spines, haptic scrubbing, lightbox view
- [ ] Opening a volume: slide mount + loupe, perforated ticket you tear off
- [ ] Daily shutter call notifications
- [ ] Monthly monograph + story export
