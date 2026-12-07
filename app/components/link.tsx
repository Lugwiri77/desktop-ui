'use client'

/**
 * Catalyst's link, using Next's client-side navigation (instant page changes, no reload of
 * the whole app). A client component so server components can use Catalyst Button and Link:
 * Headless UI needs a real element child, which a server-rendered link isn't.
 */

import * as Headless from '@headlessui/react'
import NextLink, { type LinkProps } from 'next/link'
import React, { forwardRef } from 'react'

export const Link = forwardRef(function Link(
    props: LinkProps & React.ComponentPropsWithoutRef<'a'>,
    ref: React.ForwardedRef<HTMLAnchorElement>
) {
    return (
        <Headless.DataInteractive>
            <NextLink {...props} ref={ref} />
        </Headless.DataInteractive>
    )
})


