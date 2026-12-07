import clsx from 'clsx'
import { CheckCircleIcon, XCircleIcon } from '@heroicons/react/16/solid'
import { calculatePasswordStrength, getPasswordFeedback } from '@/lib/password-generator'

/** How strong a password is, and which requirements it still misses. */
export function PasswordStrengthIndicator({ password, showRequirements = true }: { password: string; showRequirements?: boolean }) {
  if (!password) return null

  const strength = calculatePasswordStrength(password)
  const feedback = getPasswordFeedback(password)
  // The library's colour names, mapped onto the theme
  const bar =
      { red: 'bg-danger', orange: 'bg-burgundy-400', yellow: 'bg-accent', blue: 'bg-navy-500', green: 'bg-success' }[strength.color as string] ?? 'bg-zinc-400'
  const text =
      { red: 'text-danger', orange: 'text-burgundy-500', yellow: 'text-accent-text', blue: 'text-primary', green: 'text-success' }[strength.color as string] ??
      'text-ink-muted'

  const requirements: [boolean, string][] = [
    [strength.requirements.length, '12 or more characters'],
    [strength.requirements.uppercase, 'A capital letter'],
    [strength.requirements.lowercase, 'A small letter'],
    [strength.requirements.number, 'A number'],
    [strength.requirements.special, 'A symbol (!@#…)'],
    [strength.requirements.notCommon, 'Not a common password'],
  ]

  return (
      <div className="space-y-3">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-sm">
            <span className="text-ink-muted">Strength</span>
            <span className={clsx('font-medium', text)}>{strength.feedback}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-line-soft">
            <div className={clsx('h-full rounded-full transition-all duration-300', bar)} style={{ width: `${strength.percentage}%` }} />
          </div>
        </div>

        {showRequirements && (
            <ul className="grid grid-cols-2 gap-1.5">
              {requirements.map(([met, label]) => (
                  <li key={label} className={clsx('flex items-center gap-1.5 text-xs', met ? 'text-success' : 'text-ink-faint')}>
                    {met ? <CheckCircleIcon className="size-4 shrink-0" /> : <XCircleIcon className="size-4 shrink-0 text-zinc-300" />}
                    {label}
                  </li>
              ))}
            </ul>
        )}

        {feedback.length > 0 && (
            <ul className="space-y-0.5 rounded-lg bg-canvas p-3 text-xs text-ink-muted ring-1 ring-line-soft">
              {feedback.map((f) => (
                  <li key={f}>{f}</li>
              ))}
            </ul>
        )}
      </div>
  )
}


