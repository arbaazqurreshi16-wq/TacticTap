/** Monochrome token styles: shape carries identity, accent only on borders. */
export const LUDO_STYLE = [
  { name: "Circle", fill: "#F5F5F5", stroke: "#0A0A0A", ring: "#F5F5F5", shape: "circle" },
  { name: "Square", fill: "#262626", stroke: "#F5F5F5", ring: "#D4D4D4", shape: "square" },
  { name: "Triangle", fill: "#F5F5F5", stroke: "#E5A93C", ring: "#E5A93C", shape: "triangle" },
  { name: "Diamond", fill: "#262626", stroke: "#2EC4B6", ring: "#2EC4B6", shape: "diamond" },
] as const;

export function TokenShape({ color, cx: x, cy: y, r }: { color: number; cx: number; cy: number; r: number }) {
  const st = LUDO_STYLE[color];
  const common = { fill: st.fill, stroke: st.stroke, strokeWidth: 3 };
  switch (st.shape) {
    case "circle":
      return <circle cx={x} cy={y} r={r} {...common} />;
    case "square":
      return <rect x={x - r * 0.85} y={y - r * 0.85} width={r * 1.7} height={r * 1.7} rx={3} {...common} />;
    case "triangle":
      return <path d={`M${x} ${y - r}L${x + r} ${y + r * 0.8}L${x - r} ${y + r * 0.8}Z`} {...common} strokeLinejoin="round" />;
    case "diamond":
      return <path d={`M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`} {...common} strokeLinejoin="round" />;
  }
}

