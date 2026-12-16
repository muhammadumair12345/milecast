import type { Road } from "../planner/model";
export function sections(r: Road) {
  return r.marks.slice(1).map((b, i) => {
    const a = r.marks[i];
    return {
      level: Math.max(a.level, b.level),
      line: [a.position, ...r.path.slice(a.index + 1, b.index + 1), b.position],
      start: Date.parse(a.eta),
      end: Date.parse(b.eta),
    };
  });
}
export function trace(r: Road) {
  const segments = sections(r).map((s) => {
    const lengths = [0];
    for (let i = 1; i < s.line.length; i++) {
      const [lat, lon] = s.line[i],
        prev = s.line[i - 1];
      lengths.push(
        lengths[i - 1] +
          Math.hypot(
            lat - prev[0],
            (lon - prev[1]) * Math.cos((lat * Math.PI) / 180),
          ),
      );
    }
    return { ...s, lengths };
  });
  return (hour: number): [number, number] => {
    const now = segments[0].start + hour * 3600000;
    const seg = segments.find((s) => now < s.end);
    if (!seg) return r.path[r.path.length - 1];
    const distance =
      (seg.lengths[seg.lengths.length - 1] * (now - seg.start)) /
      (seg.end - seg.start);
    const i = seg.lengths.findIndex((d) => d > distance);
    if (i < 1) return seg.line[0];
    const t =
      (distance - seg.lengths[i - 1]) / (seg.lengths[i] - seg.lengths[i - 1]);
    const [a, b] = seg.line[i - 1],
      [c, d] = seg.line[i];
    return [a + (c - a) * t, b + (d - b) * t];
  };
}

export function advance(hour: number, elapsedMs: number) {
  return Math.min(48, hour + Math.max(0, elapsedMs) / 1000);
}
