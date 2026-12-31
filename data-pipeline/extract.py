#!/usr/bin/env python3
"""
Apexle telemetry extractor.

Pulls a representative fast lap per circuit via FastF1, slices each corner, and
emits anonymised display traces + comparison attributes to:

    ../src/data/corners.json
    ../src/data/circuits.json

This runs OFFLINE at build time only. The web app ships the resulting JSON, so the
site stays fully static and never depends on Python or the F1 API at runtime.

Usage:
    pip install -r requirements.txt
    python extract.py              # seed circuits only (fast)
    python extract.py --all        # every configured circuit (slow first run)
    python extract.py monaco monza # specific circuit ids

F1 telemetry is used here for a personal, non-commercial fan project. Only derived,
anonymised values are shipped — never raw timing/driver data.
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import sys
from dataclasses import dataclass, asdict
from pathlib import Path

import numpy as np
import pandas as pd

import fastf1
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d

# ----------------------------------------------------------------------------
# Paths & logging
# ----------------------------------------------------------------------------
HERE = Path(__file__).resolve().parent
CACHE_DIR = HERE / "cache"
OUT_DIR = HERE.parent / "src" / "data"
CACHE_DIR.mkdir(exist_ok=True)
OUT_DIR.mkdir(parents=True, exist_ok=True)

fastf1.Cache.enable_cache(str(CACHE_DIR))
fastf1.set_log_level("WARNING")
logging.basicConfig(level=logging.INFO, format="%(message)s")
log = logging.getLogger("apexle")

# ----------------------------------------------------------------------------
# Circuit config
#   id -> (display name, country, (year, grand-prix, session))
#   Pick recent DRY qualifying sessions for clean, representative fast laps.
#   `seed=True` circuits are extracted by default; the rest fill in with --all.
# ----------------------------------------------------------------------------
@dataclass
class CircuitCfg:
    name: str
    country: str
    year: int
    gp: str
    short: str  # abbreviated name for compact UI (no "Circuit"/"International"/etc.)
    seed: bool = False
    session: str = "Q"


CIRCUITS: dict[str, CircuitCfg] = {
    # --- seed (real data shipped now) ---
    "monaco":      CircuitCfg("Circuit de Monaco", "Monaco", 2024, "Monaco", "Monaco", seed=True),
    "silverstone": CircuitCfg("Silverstone Circuit", "Great Britain", 2023, "Great Britain", "Silverstone", seed=True),
    "monza":       CircuitCfg("Autodromo Nazionale Monza", "Italy", 2023, "Italy", "Monza", seed=True),
    "spa":         CircuitCfg("Circuit de Spa-Francorchamps", "Belgium", 2024, "Belgium", "Spa-Francorchamps", seed=True),
    "suzuka":      CircuitCfg("Suzuka International Racing Course", "Japan", 2024, "Japan", "Suzuka", seed=True),
    # --- modern recurring roster (run with --all when ready) ---
    "bahrain":     CircuitCfg("Bahrain International Circuit", "Bahrain", 2024, "Bahrain", "Bahrain"),
    "jeddah":      CircuitCfg("Jeddah Corniche Circuit", "Saudi Arabia", 2024, "Saudi Arabia", "Jeddah"),
    "albert_park": CircuitCfg("Albert Park Circuit", "Australia", 2024, "Australia", "Albert Park"),
    "imola":       CircuitCfg("Autodromo Enzo e Dino Ferrari", "Emilia-Romagna", 2024, "Emilia Romagna", "Imola"),
    "miami":       CircuitCfg("Miami International Autodrome", "Miami", 2024, "Miami", "Miami"),
    "catalunya":   CircuitCfg("Circuit de Barcelona-Catalunya", "Spain", 2024, "Spain", "Barcelona"),
    "montreal":    CircuitCfg("Circuit Gilles Villeneuve", "Canada", 2024, "Canada", "Montreal"),
    "red_bull_ring": CircuitCfg("Red Bull Ring", "Austria", 2024, "Austria", "Red Bull Ring"),
    "hungaroring": CircuitCfg("Hungaroring", "Hungary", 2024, "Hungary", "Hungaroring"),
    "zandvoort":   CircuitCfg("Circuit Zandvoort", "Netherlands", 2024, "Netherlands", "Zandvoort"),
    "baku":        CircuitCfg("Baku City Circuit", "Azerbaijan", 2024, "Azerbaijan", "Baku"),
    "marina_bay":  CircuitCfg("Marina Bay Street Circuit", "Singapore", 2024, "Singapore", "Marina Bay"),
    "cota":        CircuitCfg("Circuit of the Americas", "United States", 2024, "United States", "COTA"),
    "rodriguez":   CircuitCfg("Autodromo Hermanos Rodriguez", "Mexico", 2024, "Mexico City", "Mexico City"),
    "interlagos":  CircuitCfg("Autodromo Jose Carlos Pace", "Brazil", 2024, "Sao Paulo", "Interlagos"),
    "vegas":       CircuitCfg("Las Vegas Strip Circuit", "Las Vegas", 2024, "Las Vegas", "Las Vegas"),
    "lusail":      CircuitCfg("Lusail International Circuit", "Qatar", 2024, "Qatar", "Lusail"),
    "yas_marina":  CircuitCfg("Yas Marina Circuit", "Abu Dhabi", 2024, "Abu Dhabi", "Yas Marina"),
    "shanghai":    CircuitCfg("Shanghai International Circuit", "China", 2024, "China", "Shanghai"),
}

# Flavour: (circuit id, FastF1 corner number) -> real corner name.
# Mapped from each session's telemetry signature (slowest = hairpin, flat-out
# high-speed = the famous fast corners, etc.) cross-checked against track maps.
# Only confident, well-known corners are named; the rest stay as "T<n>". Verify
# the numbering against the printed sample if you add a new circuit.
CORNER_NAMES: dict[tuple[str, int], str] = {
    # Monaco
    ("monaco", 1): "Sainte Devote",
    ("monaco", 3): "Massenet",
    ("monaco", 4): "Casino",
    ("monaco", 5): "Mirabeau",
    ("monaco", 6): "Grand Hotel Hairpin",
    ("monaco", 8): "Portier",
    ("monaco", 9): "Tunnel",
    ("monaco", 10): "Nouvelle Chicane",
    ("monaco", 12): "Tabac",
    ("monaco", 13): "Swimming Pool",
    ("monaco", 18): "La Rascasse",
    ("monaco", 19): "Anthony Noghes",
    # Silverstone
    ("silverstone", 1): "Abbey",
    ("silverstone", 3): "Village",
    ("silverstone", 4): "The Loop",
    ("silverstone", 6): "Brooklands",
    ("silverstone", 7): "Luffield",
    ("silverstone", 9): "Copse",
    ("silverstone", 10): "Maggotts",
    ("silverstone", 11): "Becketts",
    ("silverstone", 15): "Stowe",
    ("silverstone", 16): "Vale",
    ("silverstone", 18): "Club",
    # Monza
    ("monza", 1): "Variante del Rettifilo",
    ("monza", 3): "Curva Grande",
    ("monza", 4): "Variante della Roggia",
    ("monza", 6): "Lesmo 1",
    ("monza", 7): "Lesmo 2",
    ("monza", 8): "Variante Ascari",
    ("monza", 11): "Parabolica",
    # Spa
    ("spa", 1): "La Source",
    ("spa", 2): "Eau Rouge",
    ("spa", 3): "Raidillon",
    ("spa", 5): "Les Combes",
    ("spa", 11): "Pouhon",
    ("spa", 16): "Blanchimont",
    ("spa", 18): "Bus Stop Chicane",
    ("spa", 19): "Bus Stop Chicane",
    # Suzuka
    ("suzuka", 7): "Dunlop Curve",
    ("suzuka", 8): "Degner 1",
    ("suzuka", 9): "Degner 2",
    ("suzuka", 11): "Hairpin",
    ("suzuka", 13): "Spoon Curve",
    ("suzuka", 15): "130R",
    ("suzuka", 16): "Casio Triangle",
    ("suzuka", 17): "Casio Triangle",
}

# Legendary circuits: every corner counts as "well known".
FULLY_NOTABLE: set[str] = {"monaco", "spa", "suzuka", "monza", "silverstone", "interlagos"}

# Well-known corners on the remaining circuits, by (official) turn number. FastF1
# uses official numbering, so these line up. Any named corner is also treated as
# notable, and the pipeline guarantees at least 2 notable corners per circuit by
# falling back to the most distinctive ones (slowest + fastest) if needed.
NOTABLE_CORNERS: dict[str, set[int]] = {
    "bahrain": {1, 4, 10, 13},
    "jeddah": {1, 13, 22, 27},
    "albert_park": {1, 3, 9, 11},
    "imola": {2, 4, 7, 9, 14},
    "miami": {1, 11, 17},
    "catalunya": {1, 3, 9, 10},
    "montreal": {1, 8, 10, 13},
    "red_bull_ring": {1, 3, 4, 9},
    "hungaroring": {1, 2, 4, 11},
    "zandvoort": {3, 7, 14},
    "baku": {1, 3, 8, 15},
    "marina_bay": {1, 5, 7, 14},
    "cota": {1, 11, 16, 19},
    "rodriguez": {1, 4, 12, 16},
    "vegas": {1, 5, 12, 14},
    "lusail": {1, 6, 10, 16},
    "yas_marina": {1, 5, 9, 16},
    "shanghai": {1, 6, 13, 14},
}

# ----------------------------------------------------------------------------
# Tunables
# ----------------------------------------------------------------------------
WIN_BEFORE = 300.0   # metres before the apex to include in the window
WIN_AFTER = 140.0    # metres after the apex
RADIUS_DD = 18.0     # metres each side of apex for the 3-point radius (lateral G)
APEX_SEARCH = 90.0   # search radius (m) around the official marker for true min speed
APEX_EDGE = 6.0      # an apex this close (m) to the end of its bend belongs to the next one
MARK_REACH = 15.0    # so look only this far (m) from the official marker instead
GEAR_REACH = 25.0    # metres each side of the apex to read the lowest gear from
TRACE_POINTS = 80    # downsampled points in the display trace
STEER_SCALE = 10_000  # "steer" is curvature in 1/10 km: + left, - right (a hairpin is ~700)
SHAPE_POINTS = 64    # downsampled points in the top-down corner shape (rookie mini-map)
DRS_ON = {10, 12, 14}  # FastF1 DRS channel codes that mean "open"
# FastF1 position X/Y/Z are in 1/10 m. Convert to metres for geometry.
POS_TO_M = 0.1

# Finding the bends (see _bends / _match_bends)
PATH_STEP = 2.0      # metres between points of the resampled lap path
PATH_SMOOTH = 8.0    # gaussian smoothing (m): the position feed only samples every ~5-20 m
BEND_MIN_K = 1 / 900  # curvature (1/m) that counts as turning; straighter than this is straight
BEND_GAP = 24.0      # a straighter stretch this short (m) doesn't end a bend
BEND_MIN_ANGLE = 5.0  # degrees; anything less is a wobble on a straight
SHARE_COST = 35.0    # cost (m) of two markers sharing a bend, e.g. a double-apex corner
SKIP_COST = 0.8      # cost (m) per degree of leaving a real bend without a marker
KINK_REACH = 15.0    # metres each side of a marker that sits on no bend at all

# Flip if computed corner directions come out mirrored vs reality (validate!).
FLIP_DIRECTION = False


@dataclass
class Corner:
    id: str
    circuitId: str
    number: int
    name: str | None
    trace: list[dict]
    minSpeed: int
    entrySpeed: int
    brakingDistance: int
    cornerAngle: int
    minGear: int
    gradient: float
    direction: str       # 'L' | 'R'
    sector: int          # 1, 2 or 3
    lateralG: float
    drsApproach: bool
    duration: float
    apexD: float          # metres from trace start to the apex (min-speed point)
    shape: list[dict]     # top-down x/y path (metres, centred on the apex) for the rookie mini-map
    notable: bool = False  # a "well-known" corner — weighted up in the daily pick


def _moving_avg(a: np.ndarray, k: int) -> np.ndarray:
    if k <= 1 or a.size < k:
        return a
    kernel = np.ones(k) / k
    return np.convolve(a, kernel, mode="same")


def _nearest(d: np.ndarray, target: float) -> int:
    return int(np.argmin(np.abs(d - target)))


def _sector_boundaries(lap, tel: pd.DataFrame) -> tuple[float, float]:
    """Distance (m) of the two timing-sector boundaries on this lap.

    Maps the lap's sector durations onto the telemetry's distance axis. Falls
    back to even thirds if the sector times are missing.
    """
    dist = tel["Distance"].to_numpy()
    lap_len = float(dist[-1])
    try:
        s1, s2 = lap["Sector1Time"], lap["Sector2Time"]
        if pd.isna(s1) or pd.isna(s2):
            raise ValueError
        t = (tel["Time"] - tel["Time"].iloc[0]).dt.total_seconds().to_numpy()
        d1 = float(np.interp(s1.total_seconds(), t, dist))
        d2 = float(np.interp(s1.total_seconds() + s2.total_seconds(), t, dist))
        if not (0 < d1 < d2 < lap_len):
            raise ValueError
        return d1, d2
    except Exception:
        return lap_len / 3.0, 2.0 * lap_len / 3.0


def _sector_of(apex_d: float, d1: float, d2: float) -> int:
    return 1 if apex_d <= d1 else (2 if apex_d <= d2 else 3)


def _assign_notable(circuit_id: str, corners: list[Corner]) -> None:
    """Flag the well-known corners (weighted up in the daily pick)."""
    if circuit_id in FULLY_NOTABLE:
        for c in corners:
            c.notable = True
        return
    nums = NOTABLE_CORNERS.get(circuit_id, set())
    for c in corners:
        if c.name or c.number in nums:
            c.notable = True
    # guarantee at least two notable corners: fall back to the most distinctive
    if corners and sum(c.notable for c in corners) < 2:
        slowest = min(corners, key=lambda c: c.minSpeed)
        fastest = max(corners, key=lambda c: c.entrySpeed)
        slowest.notable = True
        fastest.notable = True


@dataclass
class LapPath:
    """The lap's racing line, evenly spaced and smoothed."""
    d: np.ndarray      # metres along the lap
    x: np.ndarray
    y: np.ndarray
    theta: np.ndarray  # heading (rad, unwrapped)
    k: np.ndarray      # curvature (1/m): + is left, - is right


@dataclass
class Bend:
    """The stretch of road one numbered corner covers."""
    start: float       # metres along the lap
    end: float
    angle: float       # signed degrees turned: + is left, - is right


def _lap_path(tel: pd.DataFrame) -> LapPath:
    """Smooth path from the real position samples only.

    FastF1 fills X/Y in at every car-data sample by drawing straight lines between
    the position samples. Reading headings off those gives zero turn on each line
    and a spike at each joint, so only the measured points are used here.
    """
    if "Source" in tel.columns and (tel["Source"] == "pos").sum() > 50:
        tel = tel[tel["Source"] == "pos"]
    pts = tel[["X", "Y"]].to_numpy(dtype=float) * POS_TO_M
    dist = tel["Distance"].to_numpy(dtype=float)
    # drop repeated points, then glitches that send the car backwards for a moment
    keep = np.concatenate([[True], np.hypot(*np.diff(pts, axis=0).T) > 1.0])
    pts, dist = pts[keep], dist[keep]
    step = np.diff(pts, axis=0)
    back = np.concatenate([[False], (step[:-1] * step[1:]).sum(axis=1) < 0, [False]])
    pts, dist = pts[~back], dist[~back]

    # The samples' timing is off by up to ~10 m of travel, which would bend a straight
    # drawn against distance. Follow the path along its own length instead.
    along = np.concatenate([[0.0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
    s = np.arange(0.0, along[-1], PATH_STEP)
    smooth = PATH_SMOOTH / PATH_STEP
    x = gaussian_filter1d(CubicSpline(along, pts[:, 0])(s), smooth, mode="nearest")
    y = gaussian_filter1d(CubicSpline(along, pts[:, 1])(s), smooth, mode="nearest")
    d = np.maximum.accumulate(gaussian_filter1d(np.interp(s, along, dist), 15.0 / PATH_STEP,
                                                mode="nearest"))
    theta = np.unwrap(np.arctan2(np.gradient(y), np.gradient(x)))
    return LapPath(d, x, y, theta, np.gradient(theta, PATH_STEP))


def _bends(p: LapPath) -> list[list[int]]:
    """Every bend on the lap, as [first, last] indices: runs that turn one way."""

    def join(runs: list[list[int]]) -> list[list[int]]:
        out: list[list[int]] = []
        for r in runs:
            if (out and np.sign(p.k[out[-1][0]]) == np.sign(p.k[r[0]])
                    and p.d[r[0]] - p.d[out[-1][1]] <= BEND_GAP):
                out[-1][1] = r[1]
            else:
                out.append(list(r))
        return out

    side = np.where(np.abs(p.k) >= BEND_MIN_K, np.sign(p.k), 0)
    edges = np.concatenate([[0], np.where(np.diff(side) != 0)[0] + 1, [side.size]])
    runs = [[int(a), int(b) - 1] for a, b in zip(edges[:-1], edges[1:]) if side[a] != 0]
    turned = [r for r in join(runs)
              if abs(np.degrees(p.theta[r[1]] - p.theta[r[0]])) >= BEND_MIN_ANGLE]
    return join(turned)  # again, now the wobbles that split some bends are gone


def _match_bends(p: LapPath, marks: list[float]) -> list[Bend]:
    """The bend each official corner marker belongs to (`marks` in lap order).

    Markers and bends come in the same order, so this picks the cheapest in-order
    pairing: close to the marker, one bend each where possible, and no real bend
    left out. That is what keeps the two halves of a chicane apart. Going by the
    slowest point nearby, as this used to, gave both halves the same one.
    """
    bends = _bends(p)
    peaks = [a + int(np.abs(p.k[a:b + 1]).argmax()) for a, b in bends]

    def cost(m: float, j: int) -> float:
        a, b = bends[j]
        outside = max(p.d[a] - m, m - p.d[b], 0.0)
        return 2 * outside + 0.35 * min(abs(p.d[peaks[j]] - m), 60.0)

    turned = [abs(np.degrees(p.theta[b] - p.theta[a])) for a, b in bends]
    skip = np.cumsum([0.0] + [SKIP_COST * max(0.0, t - 25.0) for t in turned])
    n, m = len(marks), len(bends)
    total = np.full((n, m), np.inf)
    came = np.zeros((n, m), dtype=int)
    total[0] = [cost(marks[0], j) for j in range(m)]
    for i in range(1, n):
        for j in range(m):
            ways = [total[i - 1, q] + (SHARE_COST if q == j else skip[j] - skip[q + 1])
                    for q in range(j + 1)]
            came[i, j] = int(np.argmin(ways))
            total[i, j] = ways[came[i, j]] + cost(marks[i], j)
    pick = [int(total[-1].argmin())]
    for i in range(n - 1, 0, -1):
        pick.append(int(came[i, pick[-1]]))
    pick.reverse()

    def straightest(m1: float, m2: float, j: int) -> int:
        lo = max(int(np.searchsorted(p.d, m1)), bends[j][0])
        hi = min(int(np.searchsorted(p.d, m2)), bends[j][1])
        return lo + int(np.abs(p.k[lo:hi + 1]).argmin()) if hi > lo else lo

    out: list[Bend] = []
    for i, j in enumerate(pick):
        a, b = bends[j]
        # markers sharing a bend split it where it is straightest between them
        if i > 0 and pick[i - 1] == j:
            a = straightest(marks[i - 1], marks[i], j)
        if i + 1 < n and pick[i + 1] == j:
            b = straightest(marks[i], marks[i + 1], j)
        off = max(p.d[a] - marks[i], marks[i] - p.d[b], 0.0)
        if off > KINK_REACH or p.d[b] - p.d[a] < 12.0:
            # a kink too slight to be a bend: just the road around its marker
            near = np.where(np.abs(p.d - marks[i]) <= KINK_REACH)[0]
            a, b = int(near[0]), int(near[-1])
        out.append(Bend(float(p.d[a]), float(p.d[b]),
                        float(np.degrees(p.theta[b] - p.theta[a]))))
    return out


def _circumradius(p1, p2, p3) -> float:
    """Radius (m) of the circle through three points; inf if near-collinear."""
    a = float(np.hypot(p2[0] - p3[0], p2[1] - p3[1]))
    b = float(np.hypot(p1[0] - p3[0], p1[1] - p3[1]))
    c = float(np.hypot(p1[0] - p2[0], p1[1] - p2[1]))
    area2 = abs((p2[0] - p1[0]) * (p3[1] - p1[1]) - (p2[1] - p1[1]) * (p3[0] - p1[0]))
    if area2 < 1e-6:
        return float("inf")
    return a * b * c / (2.0 * area2)


def _lateral_g(x: np.ndarray, y: np.ndarray, d: np.ndarray, apex_d: float,
               v_apex_kmh: float) -> float:
    """Peak lateral g ≈ v² / R at the apex, R from a 3-point circle fit."""
    i1, i2, i3 = (_nearest(d, apex_d - RADIUS_DD), _nearest(d, apex_d),
                  _nearest(d, apex_d + RADIUS_DD))
    r = _circumradius((x[i1], y[i1]), (x[i2], y[i2]), (x[i3], y[i3]))
    if not np.isfinite(r) or r <= 0:
        return 0.0
    v = v_apex_kmh / 3.6  # m/s
    return float(np.clip(v * v / r / 9.81, 0, 5.5))


def _apex(tel: pd.DataFrame, bend: Bend, mark: float) -> float:
    """Slowest point of the corner's own bend, in metres along the lap.

    If the car is still slowing (or already speeding up) right through the bend,
    its slowest point is one end of it, next to another corner. The apex is then
    the slowest point right by the official marker.
    """
    dist = tel["Distance"].to_numpy()
    speed = tel["Speed"].to_numpy(dtype=float)
    mark = float(np.clip(mark, bend.start, bend.end))

    def slowest(reach: float) -> tuple[float, float, float]:
        lo, hi = max(bend.start, mark - reach), min(bend.end, mark + reach)
        inside = np.where((dist >= lo) & (dist <= hi))[0]
        if not inside.size:
            inside = np.array([_nearest(dist, mark)])
        return float(dist[inside[speed[inside].argmin()]]), lo, hi

    at, lo, hi = slowest(APEX_SEARCH)
    if at - lo < APEX_EDGE or hi - at < APEX_EDGE:
        at, _, _ = slowest(MARK_REACH)
    return at


def extract_corner(circuit_id: str, cid_num: int, mark: float, bend: Bend, path: LapPath,
                   tel: pd.DataFrame, sec: tuple[float, float]) -> Corner | None:
    dist = tel["Distance"].to_numpy()

    # --- Pass 1: the true apex, looking only inside this corner's own bend ---
    apex_dist = _apex(tel, bend, mark)

    # --- Pass 2: display window centred on the TRUE apex so it's always ~67% in ---
    lo, hi = apex_dist - WIN_BEFORE, apex_dist + WIN_AFTER
    mask = (dist >= lo) & (dist <= hi)
    if mask.sum() < 10:
        return None

    seg = tel.loc[mask].copy()
    d = seg["Distance"].to_numpy()
    speed = seg["Speed"].to_numpy().astype(float)
    throttle = seg["Throttle"].to_numpy().astype(float)
    brake_raw = seg["Brake"].to_numpy()
    brake = (brake_raw.astype(float) > 0).astype(int) if brake_raw.dtype != bool else brake_raw.astype(int)
    gear = seg["nGear"].to_numpy().astype(float)
    drs = seg["DRS"].to_numpy().astype(float)
    x = seg["X"].to_numpy().astype(float) * POS_TO_M
    y = seg["Y"].to_numpy().astype(float) * POS_TO_M
    z = seg["Z"].to_numpy().astype(float) * POS_TO_M
    t = (seg["Time"] - seg["Time"].iloc[0]).dt.total_seconds().to_numpy()

    # apex_dist is already the true minimum-speed point; find its index in the new window
    apex_idx_local = _nearest(d, apex_dist)

    min_speed = float(speed[apex_idx_local])
    approach = d <= apex_dist
    entry_speed = float(speed[approach].max()) if approach.any() else float(speed.max())

    # --- braking distance: first sustained brake before apex -> apex ---
    braking_distance = 0.0
    pre = np.where(approach & (brake == 1))[0]
    if pre.size:
        brake_on_dist = d[pre[0]]
        braking_distance = max(0.0, apex_dist - brake_on_dist)

    # --- min gear around the apex, not the next corner's (0 = neutral/no-signal) ---
    valid_gear = gear[(np.abs(d - apex_dist) <= GEAR_REACH) & (gear >= 1)]
    min_gear = int(valid_gear.min()) if valid_gear.size else 0

    # --- gradient over the slice (signed %), from smoothed elevation ---
    zs = _moving_avg(z, 7)
    span = d[-1] - d[0]
    gradient = float((zs[-1] - zs[0]) / span * 100.0) if span > 0 else 0.0

    angle = abs(bend.angle)
    direction = "L" if (bend.angle > 0) != FLIP_DIRECTION else "R"
    lateral_g = _lateral_g(x, y, d, apex_dist, min_speed)

    drs_approach = bool(np.isin(drs[approach], list(DRS_ON)).any())
    sector = _sector_of(apex_dist, sec[0], sec[1])

    # --- duration: braking point (or window start) through to window exit ---
    start_i = pre[0] if pre.size else 0
    duration = float(t[-1] - t[start_i])

    # --- anonymised display trace (distance normalised to 0) ---
    d0 = d - d[0]
    # apex position within the normalised trace (stored so the frontend can use it
    # directly rather than re-deriving it from the downsampled min-speed point)
    apex_d_in_trace = float(apex_dist - d[0])
    grid = np.linspace(0, d0[-1], TRACE_POINTS)
    trace = [
        {
            "d": int(round(gd)),
            "speed": int(round(np.interp(gd, d0, speed))),
            "throttle": int(round(np.interp(gd, d0, throttle))),
            "brake": 1 if np.interp(gd, d0, brake) >= 0.5 else 0,
            # F1 publishes no steering data, so this is how hard the car's path turns
            "steer": int(round(np.interp(gd + d[0], path.d, path.k) * STEER_SCALE)),
        }
        for gd in grid
    ]

    # --- top-down corner shape: the real X/Y racing line, centred on the apex ---
    # Metres, so the frontend can plot it with an equal-aspect fit (accurate shape).
    # This is the rookie difficulty's "zoomed-in image of the corner".
    sx = x - x[apex_idx_local]
    sy = y - y[apex_idx_local]
    shape_grid = np.linspace(0, d0[-1], SHAPE_POINTS)
    shape = [
        {
            "x": round(float(np.interp(gd, d0, sx)), 1),
            "y": round(float(np.interp(gd, d0, sy)), 1),
        }
        for gd in shape_grid
    ]

    return Corner(
        id=f"{circuit_id}-T{cid_num}",
        circuitId=circuit_id,
        number=int(cid_num),
        name=CORNER_NAMES.get((circuit_id, int(cid_num))),
        trace=trace,
        minSpeed=int(round(min_speed)),
        entrySpeed=int(round(entry_speed)),
        brakingDistance=int(round(braking_distance)),
        cornerAngle=int(round(min(angle, 180))),
        minGear=min_gear,
        gradient=round(gradient, 1),
        direction=direction,
        sector=sector,
        lateralG=round(lateral_g, 1),
        drsApproach=drs_approach,
        apexD=round(apex_d_in_trace, 1),
        shape=shape,
        duration=round(duration, 1),
    )


def _load(cfg: CircuitCfg):
    """The session's fastest lap, its telemetry and the official corner markers."""
    session = fastf1.get_session(cfg.year, cfg.gp, cfg.session)
    session.load(telemetry=True, laps=True, weather=False)
    lap = session.laps.pick_fastest()
    return lap, lap.get_telemetry(), session.get_circuit_info().corners


def process_circuit(circuit_id: str, cfg: CircuitCfg) -> list[Corner]:
    log.info("→ %s (%s %s %s)", circuit_id, cfg.year, cfg.gp, cfg.session)
    lap, tel, corners_df = _load(cfg)
    needed = {"Distance", "Speed", "Throttle", "Brake", "nGear", "DRS", "X", "Y", "Z", "Time"}
    missing = needed - set(tel.columns)
    if missing:
        raise RuntimeError(f"telemetry missing columns: {missing}")

    sec = _sector_boundaries(lap, tel)

    path = _lap_path(tel)
    # each official marker's place on this lap, in lap order
    rows = [(float(path.d[np.hypot(path.x - float(r["X"]) * POS_TO_M,
                                   path.y - float(r["Y"]) * POS_TO_M).argmin()]), i)
            for i, (_, r) in enumerate(corners_df.iterrows())]
    rows.sort()
    bends = dict(zip([i for _, i in rows], _match_bends(path, [m for m, _ in rows])))
    marks = {i: m for m, i in rows}

    out: list[Corner] = []
    for i, (_, row) in enumerate(corners_df.iterrows()):
        c = extract_corner(circuit_id, int(row["Number"]), marks[i], bends[i], path, tel, sec)
        if c is not None:
            out.append(c)
    _assign_notable(circuit_id, out)
    log.info("   %d corners (%d notable)", len(out), sum(c.notable for c in out))
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("ids", nargs="*", help="specific circuit ids to extract")
    ap.add_argument("--all", action="store_true", help="extract every configured circuit")
    args = ap.parse_args()

    if args.ids:
        targets = {cid: CIRCUITS[cid] for cid in args.ids if cid in CIRCUITS}
        unknown = [cid for cid in args.ids if cid not in CIRCUITS]
        if unknown:
            log.warning("unknown circuit ids ignored: %s", unknown)
    elif args.all:
        targets = dict(CIRCUITS)
    else:
        targets = {cid: c for cid, c in CIRCUITS.items() if c.seed}

    # merge with whatever is already on disk so partial runs accumulate
    corners_path = OUT_DIR / "corners.json"
    circuits_path = OUT_DIR / "circuits.json"
    corners_by_circuit: dict[str, list[dict]] = {}
    if corners_path.exists():
        for c in json.loads(corners_path.read_text()):
            corners_by_circuit.setdefault(c["circuitId"], []).append(c)

    for cid, cfg in targets.items():
        try:
            corners = process_circuit(cid, cfg)
            if corners:
                corners_by_circuit[cid] = [asdict(c) for c in corners]
        except Exception as e:  # noqa: BLE001 - one bad session shouldn't kill the run
            log.error("   FAILED %s: %s", cid, e)

    # flatten + sort
    all_corners = [c for cid in sorted(corners_by_circuit) for c in corners_by_circuit[cid]]
    circuits = [
        {
            "id": cid,
            "name": CIRCUITS[cid].name,
            "short": CIRCUITS[cid].short,
            "country": CIRCUITS[cid].country,
            "corners": len(corners_by_circuit[cid]),
        }
        for cid in sorted(corners_by_circuit)
        if cid in CIRCUITS
    ]

    corners_path.write_text(json.dumps(all_corners, separators=(",", ":")))
    circuits_path.write_text(json.dumps(circuits, indent=2))

    log.info("✓ wrote %d corners across %d circuits", len(all_corners), len(circuits))
    log.info("  %s", corners_path)
    log.info("  %s", circuits_path)

    # quick sanity table for validation
    if all_corners:
        log.info("\n  sample (validate these against reality):")
        for c in all_corners[:8]:
            log.info(
                "  %-14s S%d min=%3dkm/h brake=%3dm angle=%3d° gear=%d grad=%+.1f%% %s latG=%.1f drs=%s",
                c["id"], c["sector"], c["minSpeed"], c["brakingDistance"], c["cornerAngle"],
                c["minGear"], c["gradient"], c["direction"], c["lateralG"], c["drsApproach"],
            )
    return 0


if __name__ == "__main__":
    sys.exit(main())
