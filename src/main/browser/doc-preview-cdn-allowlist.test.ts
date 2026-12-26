import { describe, expect, it } from 'vitest'
import {
  DOC_PREVIEW_CDN_HOSTS,
  DOC_PREVIEW_CDN_SOURCES,
  isAllowedDocPreviewCdnRequest
} from './doc-preview-cdn-allowlist'

describe('the CDNs a previewed report may load from', () => {
  it('is exactly the fixed list, as https sources', () => {
    expect(DOC_PREVIEW_CDN_HOSTS).toEqual([
      'cdn.plot.ly',
      'cdn.jsdelivr.net',
      'unpkg.com',
      'cdnjs.cloudflare.com',
      'fonts.googleapis.com',
      'fonts.gstatic.com'
    ])
    expect(DOC_PREVIEW_CDN_SOURCES.split(' ')).toEqual(
      DOC_PREVIEW_CDN_HOSTS.map((host) => `https://${host}`)
    )
  })

  it('carries a plotly or Chart.js script, a Google Fonts stylesheet and its font', () => {
    expect(
      isAllowedDocPreviewCdnRequest('https://cdn.plot.ly/plotly-2.35.2.min.js', 'script')
    ).toBe(true)
    expect(
      isAllowedDocPreviewCdnRequest(
        'https://cdn.jsdelivr.net/npm/chart.js@4/dist/chart.umd.js',
        'script'
      )
    ).toBe(true)
    expect(
      isAllowedDocPreviewCdnRequest('https://fonts.googleapis.com/css2?family=Inter', 'stylesheet')
    ).toBe(true)
    expect(
      isAllowedDocPreviewCdnRequest('https://fonts.gstatic.com/s/inter/v1.woff2', 'font')
    ).toBe(true)
  })

  it('refuses anything else: plain http, another port, credentials, look-alike hosts', () => {
    for (const url of [
      'http://cdn.plot.ly/plotly.min.js',
      'https://cdn.plot.ly:8443/plotly.min.js',
      'https://user:pw@unpkg.com/react',
      'https://cdn.plot.ly.example.com/plotly.min.js',
      'https://evilunpkg.com/x.js',
      'https://example.com/app.js',
      'wss://cdn.jsdelivr.net/socket'
    ]) {
      expect(isAllowedDocPreviewCdnRequest(url, 'script')).toBe(false)
    }
  })

  it('refuses a listed host for anything but a script, stylesheet or font', () => {
    for (const type of ['xhr', 'image', 'ping', 'mainFrame', 'subFrame', 'webSocket', 'media']) {
      expect(isAllowedDocPreviewCdnRequest('https://unpkg.com/react', type)).toBe(false)
    }
    expect(isAllowedDocPreviewCdnRequest('https://unpkg.com/react', undefined)).toBe(false)
  })
})
