# Apexle data pipeline

Offline extractor that turns real F1 telemetry into the game's bundled JSON. It runs
**at build time only** — the web app ships the generated files, so the live site is
fully static and never touches Python or the F1 API.

## What it produces

- `../src/data/corners.json` — one entry per corner: an anonymised speed/steering/throttle/brake
  display trace plus the comparison attributes (min speed, braking distance, corner angle,
  gradient, min gear, lateral G, direction, DRS, …). **All** attributes are always computed
  and stored, so enabling/disabling any of them in the app is just a flag flip — no re-run.
- `../src/data/circuits.json` — circuit id, name, country, corner count.

## Run it

```bash
cd data-pipeline
python -m venv .venv && .venv\Scripts\activate   # optional (Windows)
pip install -r requirements.txt

python extract.py            # SEED circuits only (Monaco, Silverstone, Monza, Spa, Suzuka)
python extract.py --all      # every configured circuit (slow on first run — downloads + caches)
python extract.py monza spa  # just these circuit ids
```

Runs accumulate: the script merges new circuits into the existing JSON, so you can fill
in the roster a few circuits at a time. Downloaded sessions are cached in `cache/`
(git-ignored), so re-runs are fast.

## Adding / changing circuits

FastF1 3.10 needs a Formula 1 account to download sessions that aren't cached yet: set
`F1_USERNAME` and `F1_PASSWORD` first. (The December 2026 data was built by running this
script's code over the same qualifying laps from the public OpenF1 API instead.)

Edit the `CIRCUITS` dict in [`extract.py`](extract.py). Each entry picks a recent **dry
qualifying** session for a clean representative fastest lap:

```python
"monza": CircuitCfg("Autodromo Nazionale Monza", "Italy", 2023, "Italy", seed=True),
#                    display name                 country  year  grand-prix  ship-now?
```

Pick dry sessions — a wet qualifying lap distorts every speed/braking figure. Famous
corners can be given names in `CORNER_NAMES`.

## Well-known corners (daily weighting)

Each corner gets a `notable` flag. The daily puzzle draws from notable corners ~75% of
the time (the weighting + the 500-day repeat cycle live in `src/game/data.ts`). Control
which corners are notable in `extract.py`:

- **`FULLY_NOTABLE`** — circuit ids where *every* corner counts (the legendary tracks).
- **`NOTABLE_CORNERS`** — `{circuit_id: {turn numbers}}` for the famous corners elsewhere.
- Any **named** corner is automatically notable, and the pipeline guarantees **at least 2
  notable corners per circuit** (falling back to the slowest + fastest if you list none).

The run prints `N corners (M notable)` per circuit so you can sanity-check coverage.

## How a corner is measured

1. The lap's path is drawn through the real position samples only, by its own length
   (`_lap_path`). FastF1's filled-in positions and the timing jitter both look like steering.
2. The path is cut into bends, runs that turn one way (`_bends`), and each official corner
   marker is matched to one in lap order (`_match_bends`).
3. Direction and angle are the turn of that whole bend, and the apex is the slowest point
   inside it (`_apex`). Looking for the slowest point *near* the marker instead gives both
   halves of a chicane the same one, and so the same direction.

`steer` in the trace is how sharply that path turns, since F1 publishes no steering data.

The kinks that are never the daily answer are listed in `DAILY_KINKS` in `src/game/data.ts`.
Changing that list, or adding a corner, reshuffles the daily puzzles to come.

## Tuning / validation

After a run the script prints a sanity table. Eyeball it against reality:
- **Direction (L/R)** depends on the telemetry's coordinate orientation. If corners come
  out mirrored (e.g. Monaco T1 / Sainte Devote should be a **right**), flip the
  `FLIP_DIRECTION` constant.
- **Lateral G** should peak around ~3–5 g in fast corners. If it's ~10× off, the
  `POS_TO_M` position-unit scale needs adjusting.
- **Gradient** is the least reliable attribute (telemetry elevation `Z` is noisy); it's
  shipped as an approximate figure and can be disabled in the app if it looks off.

Window size, trace resolution, and DRS codes are constants near the top of `extract.py`.

## Data & licensing

Telemetry is accessed via [FastF1](https://github.com/theOehrly/Fast-F1) for a personal,
non-commercial fan project. Only **derived, anonymised** values are shipped — never raw
timing or driver data. Not affiliated with Formula 1, the FIA, or any team.
