import { useEffect, useState } from "react";
import type { Difficulty } from "../types/corner";
import { saves } from "../account/saves";
import { readStats, type Stats } from "../lib/stats";

/** Live per-difficulty stats; re-reads whenever a daily game is recorded, here or on another device. */
export function useStats(difficulty: Difficulty): Stats {
  const [stats, setStats] = useState<Stats>(() => readStats(difficulty));
  useEffect(() => {
    setStats(readStats(difficulty));
    return saves.onChange(() => setStats(readStats(difficulty)));
  }, [difficulty]);
  return stats;
}
