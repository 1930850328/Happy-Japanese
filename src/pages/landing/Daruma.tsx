import styles from '../LandingPage.module.css'

const BODY = 'M60 6c29 0 50 24 50 56 0 32-21 50-50 50S10 94 10 62C10 30 31 6 60 6z'

/**
 * The mascot. A daruma gets its first eye when you make a wish and its second
 * when the wish comes true — and it always rights itself when knocked over.
 */
export function Daruma({
  eyes = 1,
  flat = false,
  className = '',
}: {
  eyes?: 0 | 1 | 2
  flat?: boolean
  className?: string
}) {
  return (
    <svg viewBox="0 0 124 124" className={`${styles.daruma} ${className}`} aria-hidden="true">
      <g className={styles.darumaBody}>
        {!flat && <path d={BODY} transform="translate(5 5)" className={styles.darumaShadow} />}
        <path d={BODY} className={styles.darumaFill} />
        <path d="M27 86q8 15 24 21M93 86q-8 15-24 21" className={styles.darumaGold} strokeWidth="4" />
        <path d="M60 25c23 0 38 11 38 28 0 15-16 25-38 25S22 68 22 53c0-17 15-28 38-28z" className={styles.darumaFace} />
        <path d="M30 39q13-12 26-3M64 36q13-9 26 3" className={styles.darumaInk} strokeWidth="6" />
        <circle cx="43" cy="55" r="11.5" className={styles.darumaEye} />
        <circle cx="77" cy="55" r="11.5" className={styles.darumaEye} />
        <circle cx="43" cy="55" r="6.5" className={styles.darumaPupil} data-on={eyes >= 1} />
        <circle cx="77" cy="55" r="6.5" className={styles.darumaPupil} data-on={eyes >= 2} />
        <path d="M54 70q6 4 12 0" className={styles.darumaInk} strokeWidth="3.5" />
      </g>
    </svg>
  )
}
