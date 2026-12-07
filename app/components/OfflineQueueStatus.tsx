'use client'

/**
 * Changes made while offline wait in a queue and are sent when the connection returns.
 * This is the small button in the corner saying how many are waiting; it opens the list.
 *
 * The only 'use client' entry of the pair: the root layout (a server component) renders
 * this, and the dialog is imported from here, so it needs no directive of its own.
 */

import { useEffect, useState } from 'react'
import { CloudArrowUpIcon } from '@heroicons/react/16/solid'
import { getQueueStats } from '@/lib/offline-queue'
import { OfflineQueueDialog } from './OfflineQueueDialog'

/** The corner button; hidden when nothing is waiting. */
export function OfflineQueueBadge() {
  const [count, setCount] = useState(0)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const update = () => setCount(getQueueStats().total)
    update()
    window.addEventListener('queueUpdated', update)
    return () => window.removeEventListener('queueUpdated', update)
  }, [])

  if (count === 0) return null

  return (
      <>
        <button
            type="button"
            onClick={() => setOpen(true)}
            className="fixed right-4 bottom-4 z-40 flex items-center gap-2 rounded-full bg-accent-hover px-4 py-2 text-sm font-semibold text-white shadow-lift transition hover:bg-gold-800"
            title="Changes waiting to be sent"
        >
          <CloudArrowUpIcon className="size-4" />
          {count} waiting
        </button>
        <OfflineQueueDialog isOpen={open} onClose={() => setOpen(false)} />
      </>
  )
}

