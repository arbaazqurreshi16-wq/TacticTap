/** Original minimal geometric chess pieces drawn in a 100×100 box. */
export type PieceType = "p" | "n" | "b" | "r" | "q" | "k";

const BASE = "M24 86h52v-8H24z";

const SHAPES: Record<PieceType, string> = {
  p: `${BASE}M32 78h36l-6-20H38zM50 24a12 12 0 1 1 0 24a12 12 0 1 1 0-24zM38 56h24v-6H38z`,
  r: `${BASE}M30 78h40l-4-36H34zM28 42h44V22h-9v8h-8v-8h-10v8h-8v-8h-9z`,
  n: `${BASE}M30 78h42c0-20-4-34-10-44l-6-14-6 8-14 10-8 14 6 6 12-6 6 4-14 14z`,
  b: `${BASE}M32 78h36l-6-14H38zM50 16a5 5 0 1 1 0 10a5 5 0 1 1 0-10zM50 26c12 8 16 18 14 28-1 6-6 10-14 10s-13-4-14-10c-2-10 2-20 14-28zM47 36h6v14h-6z`,
  q: `${BASE}M30 78h40l-4-12H34zM32 66h36l8-38-14 16-12-26-12 26-14-16zM24 22a5 5 0 1 1 0 .1zM76 22a5 5 0 1 1 0 .1zM50 12a5 5 0 1 1 0 .1z`,
  k: `${BASE}M30 78h40l-4-12H34zM32 66h36c6-12 10-22 4-30-6-6-16-2-22 6-6-8-16-12-22-6-6 8-2 18 4 30zM47 8h6v8h8v6h-8v10h-6V22h-8v-6h8z`,
};

export function PieceSvg({ type, color, x = 0, y = 0, size = 100 }: { type: PieceType; color: "w" | "b"; x?: number; y?: number; size?: number }) {
  const fill = color === "w" ? "#F5F5F5" : "#0A0A0A";
  const stroke = color === "w" ? "#0A0A0A" : "#8A8A8A";
  return (
    <g transform={`translate(${x} ${y}) scale(${size / 100})`}>
      <path d={SHAPES[type]} fill={fill} stroke={stroke} strokeWidth={3.2} strokeLinejoin="round" fillRule="nonzero" />
      {type === "n" && <circle cx="54" cy="36" r="3" fill={stroke} />}
      {type === "b" && <path d="M47 36h6v14h-6z" fill={stroke} />}
    </g>
  );
}

export function PieceIcon({ type, color, className }: { type: PieceType; color: "w" | "b"; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className}>
      <PieceSvg type={type} color={color} />
    </svg>
  );
}

export const PIECE_VALUE: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
