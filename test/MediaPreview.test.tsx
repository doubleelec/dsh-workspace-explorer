// @vitest-environment jsdom
/** MediaPreview/ZoomOverlay: media element selection, zoom, error probe. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import React from 'react'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

import { MediaPreview, ZoomableImage } from '../src/client/MediaPreview'
import { ZoomOverlay } from '../src/client/ZoomOverlay'

beforeEach(() => { vi.spyOn(window, 'open').mockImplementation(() => null) })
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('MediaPreview', () => {
  it('returns null for non-media files', () => {
    const { container } = render(React.createElement(MediaPreview, { root: '/ws', rel: 'a.txt', name: 'a.txt' }))
    expect(container.firstChild).toBeNull()
  })

  it('renders img for image files and opens zoom on click', () => {
    render(React.createElement(MediaPreview, { root: '/ws', rel: 'img.png', name: 'img.png' }))
    const img = screen.getByRole('img')
    expect(img).toBeTruthy()
    fireEvent.click(img)
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('ctrl-click opens raw in new tab instead of zoom', () => {
    render(React.createElement(ZoomableImage, { src: '/x.png', alt: 'x.png' }))
    fireEvent.click(screen.getByRole('img'), { ctrlKey: true })
    expect(window.open).toHaveBeenCalledWith('/x.png', '_blank', 'noopener')
    expect(document.querySelector('[role="dialog"]')).toBeNull()
  })

  it('broken image falls back to name note', () => {
    render(React.createElement(ZoomableImage, { src: '/bad.png', alt: 'bad.png' }))
    fireEvent.error(screen.getByRole('img'))
    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.getByText('bad.png')).toBeTruthy()
  })

  it('renders video for video files with error probe', () => {
    const { container } = render(React.createElement(MediaPreview, { root: '/ws', rel: 'v.mp4', name: 'v.mp4' }))
    const video = container.querySelector('video')
    expect(video).toBeTruthy()
    fireEvent.error(video as HTMLElement)
    expect(document.body.textContent).toContain('media.error')
  })

  it('renders pdf iframe', () => {
    const { container } = render(React.createElement(MediaPreview, { root: '/ws', rel: 'd.pdf', name: 'd.pdf' }))
    expect(container.querySelector('iframe')).toBeTruthy()
  })

  it('renders audio', () => {
    const { container } = render(React.createElement(MediaPreview, { root: '/ws', rel: 'a.mp3', name: 'a.mp3' }))
    expect(container.querySelector('audio')).toBeTruthy()
  })
})

describe('ZoomOverlay', () => {
  it('closes on click and Escape', () => {
    const onClose = vi.fn()
    render(React.createElement(ZoomOverlay, { onClose, children: React.createElement('div', null, 'body') }))
    fireEvent.click(document.querySelector('[role="dialog"]') as HTMLElement)
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
