// Turns a finished daily into a short piece of a link and back, with nothing in it that gives the
// puzzle away. The share server and the games all use this file: `npm run build` copies it to them.

export const SHARE = "https://share.dexo.games";

/** How close each part of an Apexle guess was: the circuit, then the 6 things compared. */
const COLUMNS = 7;
const LAPS = 6;
export const DIFFICULTIES = { rookie: "Rookie", pro: "Pro" };
export const CATALOGUES = { "the-beatles": "The Beatles", musicals: "Musicals", abba: "ABBA", "indie-revival": "Indie Revival" };

/**
 * `rows`: one per guess, each a list of 0 (far), 1 (close) or 2 (exact).
 * Null if Apexle has changed shape since the pictures were drawn, so it can share a plain link.
 */
export function apexlePath({ difficulty, puzzle, won, rows }) {
  if (!(difficulty in DIFFICULTIES) || rows.some((r) => r.length !== COLUMNS)) return null;
  const guesses = rows.map((r) => parseInt(r.join(""), 3).toString(36).padStart(3, "0")).join("");
  return `apexle/${difficulty}/${puzzle}-${won ? rows.length : "x"}-${guesses}`;
}

/** `songs`: how many words each took and the wrong guesses before it, or null if it was missed. */
export function lyrikPath({ catalogue, puzzle, score, songs }) {
  if (!(catalogue in CATALOGUES)) return null;
  const each = songs.map((s) => (s ? ((s.words - 3) * 3 + s.wrong).toString(36) : "x")).join("");
  return `lyrik/${catalogue}/${puzzle}-${score}-${each}`;
}

export function endlessPath({ catalogue, solved, score, streak }) {
  if (!(catalogue in CATALOGUES)) return null;
  return `lyrik/${catalogue}/endless-${Math.min(solved, 999)}-${score}-${streak}`;
}

/** Anyone can type a link, so whatever doesn't add up is null. */
export function readResult(path) {
  const [game, kind, code, ...rest] = path.split("/");
  if (rest.length || !code) return null;
  if (game === "apexle" && Object.hasOwn(DIFFICULTIES, kind)) return readApexle(kind, code);
  if (game === "lyrik" && Object.hasOwn(CATALOGUES, kind)) return readLyrik(kind, code);
  return null;
}

function readApexle(difficulty, code) {
  const [, puzzle, tries, guesses] = code.match(/^([1-9]\d{0,4})-([1-6x])-((?:[0-9a-z]{3}){1,6})$/) ?? [];
  if (!puzzle) return null;
  const rows = guesses.match(/.{3}/g).map((g) => [...parseInt(g, 36).toString(3).padStart(COLUMNS, "0")].map(Number));
  if (rows.some((r) => r.length !== COLUMNS) || rows.length !== (tries === "x" ? LAPS : Number(tries))) return null;
  return { game: "apexle", difficulty, puzzle: Number(puzzle), won: tries !== "x", rows };
}

function readLyrik(catalogue, code) {
  const [, solved, points, streak] = code.match(/^endless-(\d{1,3})-(\d{1,6})-(\d{1,4})$/) ?? [];
  if (solved) return { game: "lyrik", catalogue, endless: true, solved: Number(solved), score: Number(points), streak: Number(streak) };
  const [, puzzle, score, each] = code.match(/^([1-9]\d{0,4})-(\d{1,3})-([0-9a-ex]{5})$/) ?? [];
  if (!puzzle || Number(score) > 500) return null;
  const songs = [...each].map((c) => {
    if (c === "x") return null;
    const n = parseInt(c, 36);
    return { words: Math.floor(n / 3) + 3, wrong: n % 3 };
  });
  return { game: "lyrik", catalogue, puzzle: Number(puzzle), score: Number(score), songs };
}

/** The part after the # when a shared link opens the game itself, or null. */
export const readHash = (hash) => (hash.startsWith("#shared/") ? readResult(hash.slice(8)) : null);
