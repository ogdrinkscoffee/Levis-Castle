export interface RookEmblemProps {
  readonly className?: string;
}

export function RookEmblem({className = 'h-7 w-7'}: RookEmblemProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="2" width="32" height="32" rx="8" fill="#2A2420" stroke="#C89B4B" strokeWidth="1.5" />
      <path
        d="M10.5 10.5H13.5V13H16.5V10.5H19.5V13H22.5V10.5H25.5V15.5L23.5 17.5V24.5L25.5 26.5V28H10.5V26.5L12.5 24.5V17.5L10.5 15.5V10.5Z"
        fill="#C89B4B"
      />
      <path
        d="M13 17.5H23M12.5 24.5H23.5"
        stroke="#211D1A"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
      <rect x="16.5" y="19.2" width="3" height="3.6" rx="1.5" fill="#211D1A" />
    </svg>
  );
}
