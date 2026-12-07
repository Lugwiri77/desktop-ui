import type { Metadata } from 'next'
import { Inter, Lexend, Geist_Mono } from 'next/font/google'
import './globals.css'
import { QueryProvider } from '@/lib/query-client'
import { OfflineSyncProvider } from '@/lib/offline-sync-manager'
import { NetworkStatusIndicator } from './components/NetworkStatusIndicator'
import { OfflineQueueBadge } from './components/OfflineQueueStatus'
import { Toaster } from 'sonner'

// The same type as the website: Inter for text, Lexend for headings
const inter = Inter({ variable: '--font-inter', subsets: ['latin'], display: 'swap' })
const lexend = Lexend({ variable: '--font-lexend', subsets: ['latin'], display: 'swap' })
const mono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'], display: 'swap' })

export const metadata: Metadata = {
  title: 'Kastaem',
  description: 'Kastaem for organisations',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
      <html lang="en" className={`${inter.variable} ${lexend.variable} ${mono.variable}`}>
      <body className="bg-canvas font-sans text-ink antialiased">
      <QueryProvider>
        <OfflineSyncProvider>
          <NetworkStatusIndicator />
          <OfflineQueueBadge />
          {children}
          <Toaster position="top-right" richColors closeButton />
        </OfflineSyncProvider>
      </QueryProvider>
      </body>
      </html>
  )
}

