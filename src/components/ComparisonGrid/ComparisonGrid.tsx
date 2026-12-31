import { Fragment, type CSSProperties } from "react";
import { enabledAttributes } from "../../game/attributes";
import type { Arrow, GuessResult } from "../../lib/compare";
import { circuitShort, cornerPrimary, cornerCode } from "../../game/data";
import { cx } from "../../lib/cx";
import styles from "./ComparisonGrid.module.css";

interface Props {
  results: GuessResult[];
  maxGuesses: number;
  showCircuitHint: boolean;
  /** index of the best guess to highlight, shown only after game over */
  bestRowIndex?: number;
}

const ARROW: Record<Exclude<Arrow, null>, string> = { up: "▲", down: "▼" };

/**
 * One row per guess. Each attribute cell is coloured by closeness (green/yellow/
 * grey) and numeric cells carry a ▲/▼ telling you which way the answer lies.
 * Columns are derived from enabledAttributes(), so the registry drives this.
 */
export function ComparisonGrid({ results, maxGuesses, showCircuitHint, bestRowIndex }: Props) {
  const attrs = enabledAttributes();
  const emptyRows = Math.max(0, maxGuesses - results.length);

  return (
    <div className={styles.scroll}>
      <div
        className={styles.grid}
        style={{ "--attr-cols": attrs.length } as CSSProperties}
      >
        {/* header */}
        <div />
        <div className={cx(styles.head, styles.cornerHead)}>Corner</div>
        {attrs.map((a) => (
          <div key={a.key} className={styles.head} title={`${a.label}${a.unit ? ` (${a.unit})` : ""}`}>
            {a.short}
          </div>
        ))}

        {/* guesses */}
        {results.map((r, ri) => (
          <Fragment key={ri}>
            <div className={cx(styles.pos, bestRowIndex === ri && styles.best)}>{ri + 1}</div>
            <div
              className={cx(
                styles.cornerCell,
                !showCircuitHint
                  ? styles.hintOff
                  : r.sameCircuit
                  ? styles.sameCircuit
                  : r.sameRegion
                  ? styles.sameRegion
                  : styles.diffCircuit,
              )}
            >
              <span className={styles.cName}>{circuitShort(r.corner.circuitId)}</span>
              <span className={styles.cTurn}>
                {cornerPrimary(r.corner)}
                {cornerCode(r.corner) && (
                  <small className={styles.cCode}>{cornerCode(r.corner)}</small>
                )}
              </span>
            </div>
            {r.cells.map((c) => (
              <div key={c.key} className={cx(styles.cell, styles[c.status])}>
                <span className={styles.val}>
                  {c.display.replace(" km/h", "")}
                  {c.display.endsWith(" km/h") && <span className={styles.wideUnit}> km/h</span>}
                </span>
                {c.arrow && <span className={styles.arrow}>{ARROW[c.arrow]}</span>}
              </div>
            ))}
          </Fragment>
        ))}

        {/* remaining slots */}
        {Array.from({ length: emptyRows }).map((_, i) => (
          <Fragment key={`e${i}`}>
            <div className={cx(styles.pos, styles.next)}>{results.length + i + 1}</div>
            <div className={cx(styles.cornerCell, styles.empty)} />
            {attrs.map((a) => (
              <div key={a.key} className={cx(styles.cell, styles.empty)} />
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
