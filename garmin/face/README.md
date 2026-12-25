# RoadTo watch face for Garmin

The time, today's next session, the day as a ring and the days to the race. Contract with the server: `docs/ARCHITECTURE.md` §40.

| File | What |
| --- | --- |
| `source/App.mc` | app, secret of the watch and background request |
| `source/Plan.mc` | what to say at each moment (tests in `PlanTest.mc`) |
| `source/FaceView.mc` | drawing. The preview in the app (`src/features/watchFace`) uses the same colours and places: change both |
| `resources*/fonts` | written by `python scripts/garmin/render-fonts.py` (Barlow, SIL Open Font License 1.1) |
| `store/listing.md` | texts for Garmin's store |

## Compile and test

1. Connect IQ SDK 9.3.1 or later with the device files (SDK Manager, needs a Garmin account), and Java 11 or later.
2. A developer key, once and for ever: whoever loses it cannot publish updates. Never in the repository.
   `openssl genrsa -out developer_key.pem 4096`
   `openssl pkcs8 -topk8 -inform PEM -outform DER -in developer_key.pem -out developer_key.der -nocrypt`
3. With `EXPO_PUBLIC_SUPABASE_URL`, `CIQ_SDK` and `CIQ_KEY` in the environment:
   - `node scripts/garmin/build-face.mjs fr265 --test`, then `monkeydo garmin/face/bin/fr265.prg fr265 -t` with the simulator open.
   - `node scripts/garmin/build-face.mjs --release` writes `garmin/face/bin/RoadTo.iq` (about 10 minutes). Do not run another compile meanwhile: they share a temporary folder and the package comes out incomplete.

Checked on 2026-12-24 with SDK 9.3.1 in the simulator: the package for the 86 products, unit tests, requests against the real handler, a server error, and memory (worst case 55 of 124 kB, fēnix 6X). Screens seen: 218, 240, 280, 416 and 454 px, and always-on. Not on a real watch.

To try it on a watch without the store: copy the `.prg` of that model to `GARMIN/Apps` over USB.

Not supported: Forerunner 55 (8 colours), watches below API 3.2 (the background cannot read the storage: fēnix 5, Forerunner 645 and 935), golf, diving and aviation models.
