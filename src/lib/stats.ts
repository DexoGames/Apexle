import type { Difficulty } from "../types/corner";
import { saves, type Day } from "../account/saves";

export interface Stats {
  played: number;
  wins: number;
  currentStreak: number;
  maxStreak: number;
  /** guesses-taken -> count (winning games only) */
  dist: Record<number, number>;
}

/** Works out the stats from each finished daily, on top of any older totals. */
export function statsFrom(days: Record<string, Day>, past: Stats[] = []): Stats {
  const s: Stats = { played: 0, wins: 0, currentStreak: 0, maxStreak: 0, dist: {} };
  for (const p of past) {
    s.played += p.played;
    s.wins += p.wins;
    s.currentStreak = Math.max(s.currentStreak, p.currentStreak);
    s.maxStreak = Math.max(s.maxStreak, p.maxStreak);
    for (const n in p.dist) s.dist[n] = (s.dist[n] ?? 0) + p.dist[n];
  }
  for (const puzzle of Object.keys(days).sort((a, b) => Number(a) - Number(b))) {
    const { won, guesses } = days[puzzle];
    s.played += 1;
    if (won) {
      s.wins += 1;
      s.currentStreak += 1;
      s.maxStreak = Math.max(s.maxStreak, s.currentStreak);
      s.dist[guesses] = (s.dist[guesses] ?? 0) + 1;
    } else {
      s.currentStreak = 0;
    }
  }
  return s;
}

export function readStats(difficulty: Difficulty): Stats {
  return statsFrom(saves.get<Day>(difficulty), saves.everyDevice<Stats>("past", difficulty));
}

/** Record a finished DAILY game. The first result for a puzzle is the one that counts. */
export function recordResult(
  difficulty: Difficulty,
  puzzle: number,
  won: boolean,
  guesses: number,
): void {
  if (saves.get(difficulty)[puzzle]) return;
  saves.put(difficulty, String(puzzle), { won, guesses });
}
