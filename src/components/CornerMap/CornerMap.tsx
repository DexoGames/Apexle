import { useMemo } from "react";
import type { ShapePoint } from "../../types/corner";
import styles from "./CornerMap.module.css";

interface Props {
  /** top-down racing line through the corner, metres, centred on the apex */
  shape: ShapePoint[];
}

// viewBox geometry — about as tall as it is wide, beside the telemetry
const W = 260;
const H = 250;
const PAD = 22;

/** Where the word "Apex" can go around the arrow (mid = the middle of the word). */
const LABEL_SPOTS = [
  { dx: 20, dy: 7, anchor: "start", midX: 43, midY: 0 },
  { dx: -20, dy: 7, anchor: "end", midX: -43, midY: 0 },
  { dx: 0, dy: -22, anchor: "middle", midX: 0, midY: -29 },
  { dx: 0, dy: 36, anchor: "middle", midX: 0, midY: 29 },
] as const;

/**
 * A zoomed-in, anonymised top-down view of the corner's racing line — the rookie
 * difficulty's extra hint. Just the shape and which way it is driven (no track
 * name, no scale), auto-fit with an equal aspect ratio so the corner geometry is faithful.
 * Hand-rolled SVG to match the telemetry chart's house style.
 */
export function CornerMap({ shape }: Props) {
  const geom = useMemo(() => {
    const xs = shape.map((p) => p.x);
    const ys = shape.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(maxX - minX, 1);
    const spanY = Math.max(maxY - minY, 1);

    // equal-aspect fit, centred in the drawing area (SVG y grows down, so flip)
    const scale = Math.min((W - 2 * PAD) / spanX, (H - 2 * PAD) / spanY);
    const offX = PAD + (W - 2 * PAD - spanX * scale) / 2;
    const offY = PAD + (H - 2 * PAD - spanY * scale) / 2;
    const px = (x: number) => offX + (x - minX) * scale;
    const py = (y: number) => offY + (maxY - y) * scale;

    const line = shape.map((p) => `${px(p.x)},${py(p.y)}`).join(" ");
    const apex = { x: px(0), y: py(0) }; // apex is the centred origin

    // the way the car is going there, from the points either side of it
    const at = shape.reduce(
      (best, p, i) =>
        Math.hypot(p.x, p.y) < Math.hypot(shape[best].x, shape[best].y) ? i : best,
      0,
    );
    const from = shape[Math.max(at - 1, 0)];
    const to = shape[Math.min(at + 1, shape.length - 1)];
    const heading = (Math.atan2(from.y - to.y, to.x - from.x) * 180) / Math.PI;

    // the name goes on whichever side of the arrow is clearest of the line
    const label = LABEL_SPOTS.map((s) => ({
      ...s,
      clear: Math.min(
        ...shape.map((p) =>
          Math.hypot((px(p.x) - apex.x - s.midX) / 2, py(p.y) - apex.y - s.midY),
        ),
      ),
    })).reduce((best, s) => (s.clear > best.clear ? s : best));

    return { line, apex, heading, label };
  }, [shape]);

  return (
    <div className={styles.wrap}>
      <div className={styles.legend}>
        <span className={styles.cap}>Corner map</span>
      </div>

      <svg
        className={styles.svg}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Zoomed-in top-down shape of the mystery corner"
      >
        {/* racing line */}
        <polyline points={geom.line} className={styles.path} />

        {/* apex, pointing the way the car is going */}
        <path
          d="M11.5 0 L-7.5 -8.5 L-4 0 L-7.5 8.5 Z"
          transform={`translate(${geom.apex.x} ${geom.apex.y}) rotate(${geom.heading})`}
          className={styles.apex}
        />
        <text
          x={geom.apex.x + geom.label.dx}
          y={geom.apex.y + geom.label.dy}
          textAnchor={geom.label.anchor}
          className={styles.apexLabel}
        >
          Apex
        </text>
      </svg>
    </div>
  );
}
