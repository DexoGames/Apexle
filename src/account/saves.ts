import type { Difficulty } from "../types/corner";
import type { Status } from "../game/useGame";
import { load, remove } from "../lib/storage";
import { puzzleNumber } from "../lib/rng";
import type { Stats } from "../lib/stats";
import { createSaves } from "./dexo-saves.js";

/** One finished daily, saved under its difficulty and puzzle number. */
export interface Day {
  won: boolean;
  guesses: number;
}

/** The daily being played, or just finished, for one difficulty. */
export interface Today {
  puzzle: number;
  answerId: string;
  guessIds: string[];
  status: Status;
}

const DIFFICULTIES: Difficulty[] = ["rookie", "pro", "legend"];

/**
 * Everything worth keeping: in this browser, and in the player's account when
 * they're signed in. `past` holds the totals from before days were saved one by one.
 */
export const saves = createSaves({
  app: "apexle",
  docs: [...DIFFICULTIES, "today", "past"],
  rank: {
    today: (e: Today) => e.puzzle * 100 + (e.status === "playing" ? 0 : 50) + e.guessIds.length,
  },
});

/** Brings over what older versions of the site saved. */
function moveOld() {
  const puzzle = puzzleNumber();
  for (const d of DIFFICULTIES) {
    const stats = load<Stats | null>(`stats:${d}`, null);
    if (stats) saves.put("past", saves.mine(d), stats);
    remove(`stats:${d}`);
    const today = load<Omit<Today, "puzzle"> | null>(`daily:${d}:${puzzle}`, null);
    if (today) saves.put("today", d, { puzzle, ...today });
    remove(`daily:${d}:${puzzle}`);
  }
}

moveOld();
void saves.start();
