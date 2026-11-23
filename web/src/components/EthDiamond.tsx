export interface EthDiamondProps {
  className?: string;
  color?: string;
}

export function EthDiamond({
  className = "sayit-eth-icon",
  color = "currentColor",
}: EthDiamondProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12 2L4.5 12.2L12 16.5L19.5 12.2L12 2Z"
        fill={color}
        fillOpacity={0.95}
      />
      <path
        d="M12 18L4.5 13.7L12 22L19.5 13.7L12 18Z"
        fill={color}
        fillOpacity={0.65}
      />
    </svg>
  );
}
