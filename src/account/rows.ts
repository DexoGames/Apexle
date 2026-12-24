import { DIFFICULTIES, DIFFICULTY_CONFIG, type Difficulty } from "../types/corner";
import { statsFrom, readStats } from "../lib/stats";
import type { Friend } from "./dexo-account.js";
import { saves, type Day } from "./saves";
import { loadAccount } from "./useAccount";
import styles from "./Account.module.css";

const COLOUR: Record<Difficulty, string> = { rookie: "#ff5a36", pro: "#1c9a63", legend: "#e8b923" };

function make(tag: string, className: string, text = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

function row(d: Difficulty, win: number, loss: number, draw = 0) {
  const el = make("div", styles.row);
  el.style.setProperty("--tone", COLOUR[d]);
  const bar = make("div", styles.bar);
  for (const [part, n] of [["win", win], ["draw", draw], ["loss", loss]] as const) {
    const piece = make("i", styles[part]);
    piece.style.flexGrow = String(n);
    bar.append(piece);
  }
  const count = `${win} won, ${loss} lost` + (draw ? `, ${draw} drawn` : "");
  el.append(make("span", "", DIFFICULTY_CONFIG[d].label), make("span", styles.count, count), bar);
  return el;
}

/** The account panel's part for this site: how each difficulty is going. */
export function fillRecord(box: HTMLElement) {
  for (const d of DIFFICULTIES) {
    const s = readStats(d);
    if (s.played) box.append(row(d, s.wins, s.played - s.wins));
  }
}

/** A friend's result comes from their browser, so it's checked before use. */
export function toDay(raw: unknown): Day {
  const { won, guesses } = (raw ?? {}) as Partial<Day>;
  const n = Math.round(Number(guesses));
  return { won: won === true, guesses: n >= 1 && n <= 6 ? n : 6 };
}

/** Lower is better; missing it altogether is worst. */
export const golf = (day: Day) => (day.won ? day.guesses : 7);

/** A friend's page: the dailies we've both finished, then their own record. */
export async function fillFriend(friend: Friend, box: HTMLElement) {
  try {
    const { rpc } = await loadAccount();
    const theirs = await rpc<Record<string, Record<string, unknown>>>("daily_against", {
      friend: friend.id,
      app_name: "apexle",
    });
    const against: HTMLElement[] = [];
    const record: HTMLElement[] = [];
    for (const d of DIFFICULTIES) {
      const mine = saves.get<Day>(d);
      const days = Object.fromEntries(Object.entries(theirs[d] ?? {}).map(([k, v]) => [k, toDay(v)]));
      const gaps = Object.keys(days).filter((k) => mine[k]).map((k) => golf(days[k]) - golf(mine[k]));
      const count = (test: (gap: number) => boolean) => gaps.filter(test).length;
      if (gaps.length) against.push(row(d, count((g) => g > 0), count((g) => g < 0), count((g) => g === 0)));
      const s = statsFrom(days);
      if (s.played) record.push(row(d, s.wins, s.played - s.wins));
    }
    if (!record.length) return box.append(make("p", styles.none, "No dailies finished yet"));
    if (against.length) box.append(make("h3", styles.heading, "You against them"), ...against);
    box.append(make("h3", styles.heading, "Their record"), ...record);
  } catch {
    box.append(make("p", styles.none, "Couldn't load their dailies"));
  }
}
