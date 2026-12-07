/**
 * The Kastaem wordmark: a K mark in gold, the name in the current text colour (navy on
 * light screens, white on the splash). `mark` draws only the K, for tight spots.
 */
export function Logo({ className = '', mark = false }: { className?: string; mark?: boolean }) {
  return (
      <svg
          viewBox={mark ? '0 0 24 40' : '0 0 200 40'}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className={className}
          role="img"
          aria-label="Kastaem"
      >
        <path
            d="M5 8L5 32M5 20L18 8M5 20L18 32"
            stroke="#9C8A10"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
        />
        {!mark && (
            <text
                x="30"
                y="28"
                fontFamily="var(--font-lexend), system-ui, -apple-system, sans-serif"
                fontSize="24"
                fontWeight="700"
                fill="currentColor"
                letterSpacing="0.02em"
            >
              KASTAEM
            </text>
        )}
      </svg>
  )
}

