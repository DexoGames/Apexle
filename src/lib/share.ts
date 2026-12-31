import type { Difficulty } from "../types/corner";
import { DIFFICULTY_CONFIG } from "../types/corner";
import type { GuessResult, CellStatus } from "./compare";
import { SHARE, apexlePath } from "../account/dexo-results.js";

const EMOJI: Record<CellStatus, string> = {
  exact: "🟩",
  close: "🟨",
  far: "⬛",
};

const CLOSENESS: CellStatus[] = ["far", "close", "exact"];
const trackOf = (r: GuessResult): CellStatus => (r.sameCircuit ? "exact" : r.sameRegion ? "close" : "far");

/** A link that shows this result wherever it's pasted. Colours only, so it gives nothing away. */
function resultLink(results: GuessResult[], difficulty: Difficulty, puzzle: number, won: boolean): string {
  const rows = results.map((r) => [trackOf(r), ...r.cells.map((c) => c.status)].map((s) => CLOSENESS.indexOf(s)));
  const path = apexlePath({ difficulty, puzzle, won, rows });
  return path ? `${SHARE}/${path}` : "https://apexle.dexo.games";
}

/** Wordle-style shareable result: one emoji row per guess, colours only. */
export function buildShare(
  results: GuessResult[],
  difficulty: Difficulty,
  puzzleNumber: number,
  won: boolean,
): string {
  const cfg = DIFFICULTY_CONFIG[difficulty];
  const score = won ? `${results.length}/${cfg.guesses}` : `X/${cfg.guesses}`;
  const grid = results
    .map((r) => {
      const track = cfg.showCircuitHint
        ? EMOJI[trackOf(r)]
        : "";
      return track + "|" + r.cells.map((c) => EMOJI[c.status]).join("");
    })
    .join("\n");
  return `Apexle #${puzzleNumber} ${cfg.label} ${score}\n${grid}\n${resultLink(results, difficulty, puzzleNumber, won)}`;
}

/** The share sheet on phones, the clipboard everywhere else. */
export async function shareText(text: string): Promise<"shared" | "copied" | "failed"> {
  if (typeof navigator.share === "function" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    try {
      await navigator.share({ text });
      return "shared";
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return "shared"; // they closed it
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}
