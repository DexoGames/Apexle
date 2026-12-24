import { DIFFICULTY_CONFIG, type Difficulty } from "../types/corner";
import { cx } from "../lib/cx";
import { golf, toDay } from "./rows";
import { useFriendsToday } from "./useAccount";
import type { Day } from "./saves";
import styles from "./Account.module.css";

interface Props {
  difficulty: Difficulty;
  puzzle: number;
  mine: Day;
}

/** Everyone's guesses on the same daily, best first. Only shown once yours is finished. */
export function FriendsToday({ difficulty, puzzle, mine }: Props) {
  const today = useFriendsToday("apexle", difficulty, String(puzzle));
  if (!today) return null;
  const max = DIFFICULTY_CONFIG[difficulty].guesses;
  const everyone = [
    { id: "me", name: "You", src: today.src, day: mine },
    ...today.friends.map(({ result, ...f }) => ({ ...f, day: toDay(result) })),
  ].sort((a, b) => golf(a.day) - golf(b.day));

  return (
    <ol className={styles.today} aria-label="Friends today">
      {everyone.map(({ id, name, src, day }) => (
        <li key={id} className={cx(id === "me" && styles.me)}>
          <img src={src} alt="" />
          <span className={styles.name}>{name}</span>
          <span className={styles.pips} aria-hidden>
            {Array.from({ length: max }, (_, i) => (
              <i key={i} className={cx(i < day.guesses && (day.won && i === day.guesses - 1 ? styles.hit : styles.miss))} />
            ))}
          </span>
          <b>{`${day.won ? day.guesses : "X"}/${max}`}</b>
        </li>
      ))}
    </ol>
  );
}
