import type { ApexleResult } from "../../account/dexo-results.js";
import { DIFFICULTY_CONFIG } from "../../types/corner";
import { cx } from "../../lib/cx";
import { Button } from "../Button/Button";
import { Modal } from "../Modal/Modal";
import styles from "./SharedResult.module.css";

const TILES = [styles.far, styles.close, styles.exact];

/** How somebody else did, from the link they shared. */
export function SharedResult({ result, onClose }: { result: ApexleResult; onClose: () => void }) {
  const cfg = DIFFICULTY_CONFIG[result.difficulty];
  const laps = Array.from({ length: cfg.guesses }, (_, i) => result.rows[i]);
  return (
    <Modal title={`${cfg.label} #${result.puzzle}`} onClose={onClose}>
      <div className={styles.score}>
        {result.won ? result.rows.length : "X"}
        <small>/{cfg.guesses}</small>
      </div>
      <div
        className={styles.grid}
        role="img"
        aria-label={result.won ? `Solved in ${result.rows.length} of ${cfg.guesses} guesses` : "Not solved"}
      >
        {laps.flatMap((row, lap) =>
          Array.from({ length: result.rows[0].length }, (_, i) => (
            <i key={`${lap}-${i}`} className={cx("wonk", row && TILES[row[i]])} />
          )),
        )}
      </div>
      <Button className={styles.play} onClick={onClose}>
        Play today&apos;s corner
      </Button>
    </Modal>
  );
}
