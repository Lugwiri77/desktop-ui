/**
 * A date field with a calendar, in the brand theme. Values are always YYYY-MM-DD.
 *
 * `onChange` gets `{ target: { name, value } }`, the same shape as an input's event, so
 * handlers written for an <input> work unchanged. (A real ChangeEvent satisfies it too.)
 *
 * Years run from minDate to maxDate when given; otherwise from 100 years back to 5 ahead,
 * so both a date of birth and an upcoming visit can be picked. (It used to stop at this
 * year, which made future dates impossible.)
 */

import React, { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import { CalendarDaysIcon, ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/16/solid'

export interface DatePickerChangeEvent {
  target: { name: string; value: string }
}

interface DatePickerProps {
  label: string
  name: string
  value: string // YYYY-MM-DD
  onChange: (e: DatePickerChangeEvent) => void
  required?: boolean
  minDate?: string // YYYY-MM-DD
  maxDate?: string // YYYY-MM-DD
  className?: string
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

const pad = (n: number) => String(n).padStart(2, '0')
const toValue = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`

/** Reads YYYY-MM-DD as a local date (new Date('2026-01-05') would be UTC midnight). */
function parse(value?: string): Date | null {
  const m = value && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null
}

export function DatePicker({ label, name, value, onChange, required = false, minDate, maxDate, className }: DatePickerProps) {
  const selected = parse(value)
  const today = new Date()
  const [open, setOpen] = useState(false)
  const [viewMonth, setViewMonth] = useState((selected ?? today).getMonth())
  const [viewYear, setViewYear] = useState((selected ?? today).getFullYear())
  const ref = useRef<HTMLDivElement>(null)

  // Show the chosen month when opened
  useEffect(() => {
    if (!open) return
    const d = parse(value) ?? new Date()
    setViewMonth(d.getMonth())
    setViewYear(d.getFullYear())
  }, [open, value])

  // Close on a click outside or Escape
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const firstYear = parse(minDate)?.getFullYear() ?? today.getFullYear() - 100
  const lastYear = parse(maxDate)?.getFullYear() ?? today.getFullYear() + 5
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => lastYear - i)

  const emit = (v: string) => onChange({ target: { name, value: v } })
  const pick = (day: number) => {
    emit(toValue(viewYear, viewMonth, day))
    setOpen(false)
  }
  const step = (by: number) => {
    const d = new Date(viewYear, viewMonth + by, 1)
    if (d.getFullYear() < firstYear || d.getFullYear() > lastYear) return
    setViewMonth(d.getMonth())
    setViewYear(d.getFullYear())
  }

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
  const leading = new Date(viewYear, viewMonth, 1).getDay()
  const todayValue = toValue(today.getFullYear(), today.getMonth(), today.getDate())

  return (
      <div ref={ref} className={clsx('relative', className)}>
        <label htmlFor={name} className="mb-2 block text-sm/6 font-medium text-ink">
          {label}
          {required && <span className="ml-0.5 text-danger">*</span>}
        </label>

        <button
            id={name}
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-haspopup="dialog"
            aria-expanded={open}
            className={clsx(
                'flex w-full items-center justify-between gap-2 rounded-lg border bg-white px-3 py-1.5 text-left text-sm/6 shadow-sm transition-colors',
                open ? 'border-primary ring-2 ring-primary/20' : 'border-zinc-950/10 hover:border-zinc-950/20',
            )}
        >
        <span className={selected ? 'text-ink' : 'text-ink-faint'}>
          {selected ? selected.toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' }) : 'Choose a date'}
        </span>
          <CalendarDaysIcon className="size-4 shrink-0 text-ink-faint" />
        </button>
        {/* Lets a surrounding <form> enforce `required` */}
        {required && <input tabIndex={-1} aria-hidden="true" className="sr-only" name={name} value={value} required readOnly />}

        {open && (
            <div role="dialog" aria-label={label} className="absolute z-50 mt-2 w-80 rounded-xl bg-white p-3 shadow-lift ring-1 ring-zinc-950/10">
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => step(-1)} className="rounded-md p-1.5 text-ink-muted hover:bg-primary-soft hover:text-primary" aria-label="Previous month">
                  <ChevronLeftIcon className="size-4" />
                </button>
                <select
                    value={viewMonth}
                    onChange={(e) => setViewMonth(Number(e.target.value))}
                    className="flex-1 rounded-md border-0 bg-transparent py-1 text-center text-sm font-semibold text-ink hover:bg-primary-soft focus:ring-2 focus:ring-primary/30"
                    aria-label="Month"
                >
                  {MONTHS.map((m, i) => (
                      <option key={m} value={i}>
                        {m}
                      </option>
                  ))}
                </select>
                <select
                    value={viewYear}
                    onChange={(e) => setViewYear(Number(e.target.value))}
                    className="rounded-md border-0 bg-transparent py-1 text-sm font-semibold text-ink hover:bg-primary-soft focus:ring-2 focus:ring-primary/30"
                    aria-label="Year"
                >
                  {years.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                  ))}
                </select>
                <button type="button" onClick={() => step(1)} className="rounded-md p-1.5 text-ink-muted hover:bg-primary-soft hover:text-primary" aria-label="Next month">
                  <ChevronRightIcon className="size-4" />
                </button>
              </div>

              <div className="mt-3 grid grid-cols-7 gap-1 text-center">
                {DAYS.map((d) => (
                    <div key={d} className="py-1 text-xs font-medium text-ink-faint">
                      {d}
                    </div>
                ))}
                {Array.from({ length: leading }, (_, i) => (
                    <div key={`blank-${i}`} />
                ))}
                {Array.from({ length: daysInMonth }, (_, i) => {
                  const day = i + 1
                  const v = toValue(viewYear, viewMonth, day)
                  const disabled = (!!minDate && v < minDate) || (!!maxDate && v > maxDate)
                  const isSelected = v === value
                  return (
                      <button
                          key={day}
                          type="button"
                          disabled={disabled}
                          onClick={() => pick(day)}
                          className={clsx(
                              'rounded-lg py-1.5 text-sm tabular-nums transition-colors',
                              isSelected
                                  ? 'bg-primary font-semibold text-white'
                                  : disabled
                                      ? 'cursor-not-allowed text-zinc-300'
                                      : v === todayValue
                                          ? 'font-semibold text-primary ring-1 ring-primary/30 hover:bg-primary-soft'
                                          : 'text-ink hover:bg-primary-soft',
                          )}
                      >
                        {day}
                      </button>
                  )
                })}
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-line-soft pt-3">
                <button
                    type="button"
                    onClick={() => {
                      emit('')
                      setOpen(false)
                    }}
                    className="rounded-md px-2 py-1 text-sm text-ink-muted hover:bg-zinc-100"
                >
                  Clear
                </button>
                <button
                    type="button"
                    disabled={(!!minDate && todayValue < minDate) || (!!maxDate && todayValue > maxDate)}
                    onClick={() => {
                      emit(todayValue)
                      setOpen(false)
                    }}
                    className="rounded-md px-2 py-1 text-sm font-medium text-primary hover:bg-primary-soft disabled:opacity-40"
                >
                  Today
                </button>
              </div>
            </div>
        )}
      </div>
  )
}

