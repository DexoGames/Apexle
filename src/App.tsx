import { useEffect, useState } from "react";
import { DIFFICULTY_CONFIG } from "./types/corner";
import { useGame } from "./game/useGame";
import { bestScore } from "./lib/compare";
import { HAS_DATA } from "./game/data";
import { load, save } from "./lib/storage";
import { cx } from "./lib/cx";

import { Header } from "./components/Header/Header";
import { Footer } from "./components/Footer/Footer";
import { TelemetryChart } from "./components/TelemetryChart/TelemetryChart";
import { CornerMap } from "./components/CornerMap/CornerMap";
import { GuessInput } from "./components/GuessInput/GuessInput";
import { ComparisonGrid } from "./components/ComparisonGrid/ComparisonGrid";
import { DifficultyToggle } from "./components/DifficultyToggle/DifficultyToggle";
import { ResultShare } from "./components/ResultShare/ResultShare";
import { StatsModal } from "./components/StatsModal/StatsModal";
import { HowToPlayModal } from "./components/HowToPlayModal/HowToPlayModal";
import { SharedResult } from "./components/SharedResult/SharedResult";
import { useSharedResult } from "./components/SharedResult/useSharedResult";

import styles from "./App.module.css";

export function App() {
  const game = useGame();
  const cfg = DIFFICULTY_CONFIG[game.difficulty];

  const score = bestScore(game.results);
  const bestRowIndex =
    game.status !== "playing" && !game.results.some((r) => r.correct)
      ? game.results.reduce(
          (best, r, i) => (r.greenCount > game.results[best].greenCount ? i : best),
          0,
        )
      : undefined;

  const [showStats, setShowStats] = useState(false);
  const [showHowTo, setShowHowTo] = useState(() => !load("seen:howto", false));

  // somebody else's result, from a link: shown first, on their difficulty
  const [shared, closeShared] = useSharedResult();
  const { setDifficulty } = game;
  useEffect(() => {
    if (shared) setDifficulty(shared.difficulty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shared]);

  // drive the difficulty-tinted accent colour via a root attribute (see globals.css)
  useEffect(() => {
    document.documentElement.dataset.difficulty = game.difficulty;
  }, [game.difficulty]);

  const closeHowTo = () => {
    setShowHowTo(false);
    save("seen:howto", true);
  };

  // surface the stats modal shortly after a daily game finishes
  useEffect(() => {
    if (game.isDaily && game.status !== "playing") {
      const t = setTimeout(() => setShowStats(true), 1100);
      return () => clearTimeout(t);
    }
  }, [game.status, game.isDaily]);

  if (!HAS_DATA) {
    return (
      <>
        <Header onHowTo={() => setShowHowTo(true)} onStats={() => setShowStats(true)} />
        <main className={styles.main}>
          <p className={styles.noData}>
            No telemetry bundled yet — run the data pipeline (see <code>data-pipeline/</code>).
          </p>
        </main>
        <Footer />
      </>
    );
  }

  const playing = game.status === "playing";
  const showMap =
    cfg.showCornerMap && !!game.answer.shape && game.answer.shape.length > 1;

  return (
    <>
      <Header onHowTo={() => setShowHowTo(true)} onStats={() => setShowStats(true)}>
        <button
          className={cx(styles.tab, game.isDaily && styles.tabActive)}
          aria-pressed={game.isDaily}
          onClick={game.startDaily}
        >
          Daily
        </button>
        <button
          className={cx(styles.tab, !game.isDaily && styles.tabActive)}
          aria-pressed={!game.isDaily}
          onClick={game.startPractice}
        >
          Practice
        </button>
      </Header>

      <main>
        <section className={styles.hero}>
        <div className={styles.intro}>
          <h1 className={styles.title}>
            <span>Guess the</span> <span>corner</span>
          </h1>
          <div className={styles.modeRow}>
            <span className={styles.kicker}>
              {game.isDaily ? `Daily #${game.puzzleNumber}` : "Practice"}
            </span>
            <DifficultyToggle value={game.difficulty} onChange={game.setDifficulty} />
          </div>
        </div>

        <div className={styles.frame}>
        <div className={cx(styles.puzzle, showMap && styles.puzzleSplit)}>
          <div className={styles.telemetryCell}>
            <TelemetryChart
              trace={game.answer.trace}
              channels={cfg.channels}
              direction={game.answer.direction}
              apexD={game.answer.apexD}
            />
          </div>
          {showMap && (
            <div className={styles.mapCell}>
              <CornerMap shape={game.answer.shape!} />
            </div>
          )}
        </div>
        </div>

        <div className={styles.guessArea}>
          <GuessInput
            onGuess={game.submitGuess}
            guessedIds={game.guessedIds}
            disabled={!playing}
          />
        </div>
        </section>

        <div className="kerb" />
        <section className={cx(styles.guesses, "paper")}>
          <div className={styles.guessesHead}>
            <h2>Your guesses</h2>
            <span className={styles.lap}>
              Lap {Math.min(game.results.length + (playing ? 1 : 0), game.maxGuesses)}
              <small>/{game.maxGuesses}</small>
            </span>
          </div>
          <ComparisonGrid
            results={game.results}
            maxGuesses={game.maxGuesses}
            showCircuitHint={cfg.showCircuitHint}
            bestRowIndex={bestRowIndex}
          />
        </section>

        {!playing && (
          <ResultShare
            status={game.status === "won" ? "won" : "lost"}
            answer={game.answer}
            results={game.results}
            difficulty={game.difficulty}
            puzzleNumber={game.puzzleNumber}
            isDaily={game.isDaily}
            onPractice={() => {
              game.startPractice();
              scrollTo({ top: 0 }); // back up to the new corner
            }}
            bestGreens={score.greens}
            totalAttrs={score.total}
          />
        )}
      </main>

      <Footer />

      {shared && <SharedResult result={shared} onClose={closeShared} />}
      {showHowTo && !shared && <HowToPlayModal onClose={closeHowTo} />}
      {showStats && !shared && (
        <StatsModal
          difficulty={game.difficulty}
          onClose={() => setShowStats(false)}
          result={
            game.status !== "playing"
              ? {
                  status: game.status === "won" ? "won" : "lost",
                  answer: game.answer,
                  results: game.results,
                  puzzleNumber: game.puzzleNumber,
                  isDaily: game.isDaily,
                  bestGreens: score.greens,
                  totalAttrs: score.total,
                }
              : undefined
          }
        />
      )}
    </>
  );
}
