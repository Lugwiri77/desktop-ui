/**
 * The building blocks every desktop screen shares, in the brand theme: page header,
 * panels, figures, tabs, notices, empty states and link cards. The same names and look as
 * the website's, so a screen reads the same in both apps.
 */

import Link from 'next/link'
import clsx from 'clsx'
import { ArrowRightIcon, CheckCircleIcon, ExclamationTriangleIcon, InformationCircleIcon, XMarkIcon } from '@heroicons/react/16/solid'

export type IconType = React.ComponentType<React.SVGProps<SVGSVGElement>>

export function PageHeader({
                               title,
                               description,
                               eyebrow,
                               actions,
                           }: {
    title: React.ReactNode
    description?: React.ReactNode
    eyebrow?: string
    actions?: React.ReactNode
}) {
    return (
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-6">
            <div className="min-w-0">
                {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
                <h1 className="font-display text-2xl font-semibold tracking-tight text-ink">{title}</h1>
                {description && <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">{description}</p>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
    )
}

export function Panel({
                          title,
                          actions,
                          children,
                          className,
                      }: {
    title?: React.ReactNode
    actions?: React.ReactNode
    children: React.ReactNode
    className?: string
}) {
    return (
        <section className={clsx('card p-6', className)}>
            {(title || actions) && (
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    {title && <h2 className="font-display text-base font-semibold text-ink">{title}</h2>}
                    {actions}
                </div>
            )}
            {children}
        </section>
    )
}

type Tone = 'default' | 'primary' | 'success' | 'warning' | 'danger'
const TONE_TEXT: Record<Tone, string> = {
    default: 'text-ink',
    primary: 'text-primary',
    success: 'text-success',
    warning: 'text-accent-text',
    danger: 'text-danger',
}
const TONE_BAR: Record<Tone, string> = {
    default: 'bg-navy-200',
    primary: 'bg-primary',
    success: 'bg-success',
    warning: 'bg-accent',
    danger: 'bg-danger',
}

export interface StatItem {
    label: string
    value: React.ReactNode
    hint?: string
    tone?: Tone
    onClick?: () => void
}

/** A row of figures. Only for real figures, never placeholders. */
export function StatGrid({ items, loading }: { items: StatItem[]; loading?: boolean }) {
    return (
        <div className={clsx('grid grid-cols-1 gap-4 sm:grid-cols-2', items.length >= 4 ? 'xl:grid-cols-4' : items.length === 3 ? 'lg:grid-cols-3' : '')}>
            {items.map((s) => {
                const body = (
                    <>
                        <span className={clsx('absolute inset-y-0 left-0 w-1', TONE_BAR[s.tone ?? 'default'])} />
                        <p className="text-sm font-medium text-ink-muted">{s.label}</p>
                        <p className={clsx('mt-2 font-display text-3xl font-semibold tracking-tight tabular-nums', TONE_TEXT[s.tone ?? 'default'])}>
                            {loading ? <span className="inline-block h-8 w-12 animate-pulse rounded bg-line-soft align-middle" /> : s.value}
                        </p>
                        {s.hint && <p className="mt-1 text-xs text-ink-faint">{s.hint}</p>}
                    </>
                )
                return s.onClick ? (
                    <button key={s.label} type="button" onClick={s.onClick} className="card relative overflow-hidden p-5 pl-6 text-left transition-shadow hover:shadow-lift">
                        {body}
                    </button>
                ) : (
                    <div key={s.label} className="card relative overflow-hidden p-5 pl-6">
                        {body}
                    </div>
                )
            })}
        </div>
    )
}

export interface TabItem<T extends string> {
    id: T
    label: string
    count?: number
}

/** Underlined tabs, with an optional count beside a label. */
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: TabItem<T>[]; value: T; onChange: (t: T) => void }) {
    return (
        <div className="border-b border-line">
            <nav className="-mb-px flex gap-6 overflow-x-auto" role="tablist">
                {tabs.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={value === t.id}
                        onClick={() => onChange(t.id)}
                        className={clsx(
                            'flex shrink-0 items-center gap-2 border-b-2 px-1 py-3 text-sm font-medium whitespace-nowrap transition-colors',
                            value === t.id ? 'border-primary text-primary' : 'border-transparent text-ink-faint hover:border-line hover:text-ink',
                        )}
                    >
                        {t.label}
                        {!!t.count && (
                            <span className={clsx('rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums', value === t.id ? 'bg-primary text-white' : 'bg-line-soft text-ink-muted')}>
                {t.count}
              </span>
                        )}
                    </button>
                ))}
            </nav>
        </div>
    )
}

const NOTICE = {
    info: { box: 'bg-primary-soft text-navy-800 ring-primary/10', icon: InformationCircleIcon },
    attention: { box: 'bg-accent-soft text-accent-text ring-accent/20', icon: ExclamationTriangleIcon },
    error: { box: 'bg-danger-soft text-danger-text ring-danger/15', icon: ExclamationTriangleIcon },
    success: { box: 'bg-success-soft text-success ring-success/15', icon: CheckCircleIcon },
}

export function Notice({
                           tone = 'info',
                           children,
                           onDismiss,
                           className,
                       }: {
    tone?: keyof typeof NOTICE
    children: React.ReactNode
    onDismiss?: () => void
    className?: string
}) {
    const { box, icon: Icon } = NOTICE[tone]
    return (
        <div className={clsx('flex items-start gap-2.5 rounded-xl p-4 text-sm ring-1', box, className)} role={tone === 'error' ? 'alert' : undefined}>
            <Icon className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0 flex-1">{children}</div>
            {onDismiss && (
                <button type="button" onClick={onDismiss} aria-label="Dismiss" className="-m-1 rounded p-1 opacity-70 hover:opacity-100">
                    <XMarkIcon className="size-4" />
                </button>
            )}
        </div>
    )
}

export function EmptyState({ icon: Icon, title, text, action }: { icon?: IconType; title: string; text?: React.ReactNode; action?: React.ReactNode }) {
    return (
        <div className="flex flex-col items-center px-6 py-10 text-center">
            {Icon && (
                <span className="flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary ring-1 ring-primary/10">
          <Icon className="size-6" />
        </span>
            )}
            <p className="mt-4 font-medium text-ink">{title}</p>
            {text && <p className="mt-1 max-w-md text-sm text-ink-muted">{text}</p>}
            {action && <div className="mt-5">{action}</div>}
        </div>
    )
}

/** A card that opens another screen. */
export function LinkCard({ href, title, text, icon: Icon }: { href: string; title: string; text: string; icon?: IconType }) {
    return (
        <Link href={href} className="card group flex items-start gap-4 p-5 transition-shadow hover:shadow-lift">
            {Icon && (
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary ring-1 ring-primary/10 transition-colors group-hover:bg-primary group-hover:text-white">
          <Icon className="size-5" />
        </span>
            )}
            <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">{title}</p>
                <p className="mt-0.5 text-sm text-ink-muted">{text}</p>
            </div>
            <ArrowRightIcon className="mt-1 size-4 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
        </Link>
    )
}

/**
 * A screen whose server side isn't built yet: says what it will do instead of showing
 * invented figures or buttons that do nothing.
 */
export function ComingSoon({
                               icon: Icon,
                               title,
                               text,
                               planned,
                               action,
                           }: {
    icon: IconType
    title: string
    text: React.ReactNode
    planned: string[]
    action?: React.ReactNode
}) {
    return (
        <section className="card mx-auto max-w-2xl p-8 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-text ring-1 ring-accent/20">
                <Icon className="size-6" />
            </span>
            <p className="eyebrow mt-5">Coming to Kastaem</p>
            <h2 className="mt-1 font-display text-xl font-semibold text-ink">{title}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">{text}</p>
            <ul className="mx-auto mt-6 max-w-md space-y-2 text-left text-sm text-ink">
                {planned.map((p) => (
                    <li key={p} className="flex items-start gap-2.5">
                        <CheckCircleIcon className="mt-0.5 size-4 shrink-0 text-accent" />
                        {p}
                    </li>
                ))}
            </ul>
            {action && <div className="mt-7 flex flex-wrap justify-center gap-3">{action}</div>}
        </section>
    )
}

export function FullPageSpinner() {
    return (
        <div className="flex min-h-dvh items-center justify-center bg-canvas">
            <span className="size-8 animate-spin rounded-full border-4 border-primary border-t-transparent" aria-label="Loading" />
        </div>
    )
}

/** Rows of grey bars while a list loads. */
export function LoadingRows({ rows = 3 }: { rows?: number }) {
    return (
        <div className="animate-pulse space-y-4" aria-label="Loading">
            {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="space-y-2">
                    <div className="h-3 w-1/3 rounded bg-line" />
                    <div className="h-3 w-2/3 rounded bg-line-soft" />
                </div>
            ))}
        </div>
    )
}

