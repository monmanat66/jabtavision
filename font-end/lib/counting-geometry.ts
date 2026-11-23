type Point = [number, number];
const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0];
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
function inside(p: Point, polygon: Point[]) {
  let result = false;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]
    )
      result = !result;
  });
  return (
    result ||
    polygon.some((a, i) => {
      const b = polygon[(i + 1) % polygon.length];
      return (
        Math.abs(cross(sub(p, a), sub(b, a))) < 1e-8 &&
        p.every(
          (v, j) =>
            v >= Math.min(a[j], b[j]) - 1e-8 &&
            v <= Math.max(a[j], b[j]) + 1e-8,
        )
      );
    })
  );
}
export function roiLineCoverage(a: Point, b: Point, polygon: Point[]) {
  if (!polygon.length) return 1;
  const r = sub(b, a),
    cuts = [0, 1];
  if (Math.hypot(...r) < 1e-8) return 0;
  polygon.forEach((c, i) => {
    const s = sub(polygon[(i + 1) % polygon.length], c),
      denominator = cross(r, s);
    if (Math.abs(denominator) < 1e-8) return;
    const t = cross(sub(c, a), s) / denominator,
      u = cross(sub(c, a), r) / denominator;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) cuts.push(t);
  });
  cuts.sort((x, y) => x - y);
  return cuts.slice(1).reduce((sum, hi, i) => {
    const lo = cuts[i],
      mid = (lo + hi) / 2;
    return (
      sum +
      (inside([a[0] + r[0] * mid, a[1] + r[1] * mid], polygon) ? hi - lo : 0)
    );
  }, 0);
}
