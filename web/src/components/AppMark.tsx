// Original geometry for ms365-e5-renew: keepalive pulse wave framed by open renewal arcs.
const ARC_TOP =
  "M41.03,64.81A107.5,107.5 0 0 1 214.97,64.81A11.5,11.5 0 0 1 196.36,78.33A84.5,84.5 0 0 0 59.64,78.33A11.5,11.5 0 0 1 41.03,64.81Z";
const ARC_BOTTOM =
  "M214.97,191.19A107.5,107.5 0 0 1 41.03,191.19A11.5,11.5 0 0 1 59.64,177.67A84.5,84.5 0 0 0 196.36,177.67A11.5,11.5 0 0 1 214.97,191.19Z";
const PULSE_WAVE =
  "M22,115.5L67.16,115.5L95.47,71.26A12.5,12.5 0 0 1 117.44,72.97L152.05,151.61L171.47,121.26A12.5,12.5 0 0 1 182,115.5L234,115.5A12.5,12.5 0 0 1 234,140.5L188.84,140.5L160.53,184.74A12.5,12.5 0 0 1 138.56,183.03L103.95,104.39L84.53,134.74A12.5,12.5 0 0 1 74,140.5L22,140.5A12.5,12.5 0 0 1 22,115.5Z";

interface AppMarkProps {
  size?: number;
  className?: string;
}

/** Single-color inline brand mark (Pulse Ring) inheriting text color via currentColor. */
export function AppMark({ size = 20, className }: AppMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d={ARC_TOP} />
      <path d={ARC_BOTTOM} />
      <path d={PULSE_WAVE} />
    </svg>
  );
}
