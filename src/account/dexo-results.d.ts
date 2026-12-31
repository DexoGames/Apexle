export interface ApexleResult {
  game: "apexle";
  difficulty: "rookie" | "pro";
  puzzle: number;
  won: boolean;
  rows: number[][];
}
export interface LyrikResult {
  game: "lyrik";
  catalogue: string;
  endless?: undefined;
  puzzle: number;
  score: number;
  songs: ({ words: number; wrong: number } | null)[];
}
export interface EndlessResult {
  game: "lyrik";
  catalogue: string;
  endless: true;
  solved: number;
  score: number;
  streak: number;
}
export type Result = ApexleResult | LyrikResult | EndlessResult;
export const SHARE: string;
export function apexlePath(r: { difficulty: string; puzzle: number; won: boolean; rows: number[][] }): string | null;
export function lyrikPath(r: Omit<LyrikResult, "game" | "endless">): string | null;
export function endlessPath(r: Omit<EndlessResult, "game" | "endless">): string | null;
export function readResult(path: string): Result | null;
export function readHash(hash: string): Result | null;
