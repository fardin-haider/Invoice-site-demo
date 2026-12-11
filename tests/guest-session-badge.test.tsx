import React from 'react'
import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { GuestSessionBadge } from '../src/components/GuestSessionBadge'

it.each([
  [1200, 'Guest session · 20:00'],
  [61, 'Guest session · 01:01'],
  [0, 'Guest session · 00:00'],
])('formats %i remaining seconds as %s', (seconds, expected) => {
  expect(
    renderToStaticMarkup(
      <GuestSessionBadge secondsRemaining={seconds} />,
    ),
  ).toContain(expected)
})
