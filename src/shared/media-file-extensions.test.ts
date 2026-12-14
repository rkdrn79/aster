import { describe, expect, it } from 'vitest'
import { isPlayableVideoPath, mediaElementForPath } from './media-file-extensions'

describe('mediaElementForPath', () => {
  it.each([
    ['results/demo.mp4', 'video'],
    ['/abs/Demo.MOV', 'video'],
    ['clip.webm', 'video'],
    ['clip.m4v', 'video'],
    ['file:///Users/me/run%201/out.mp4', 'video'],
    ['https://example.com/a/b.mp4?token=1', 'video'],
    ['https://example.com/a/b.webm#t=30', 'video'],
    ['./clip.mp4#t=5', 'video'],
    ['voice.mp3', 'audio'],
    ['take.wav', 'audio'],
    ['loss.png', 'img'],
    ['photo.JPEG', 'img'],
    ['anim.gif', 'img'],
    ['plot.webp', 'img']
  ])('%s plays in %s', (address, tag) => {
    expect(mediaElementForPath(address)).toBe(tag)
  })

  it.each([
    'notes.txt',
    'paper.pdf',
    'diagram.svg',
    'mp4',
    'archive.mp4.zip',
    'https://example.com/watch?v=abc.mp4',
    'https://example.com/page.html#clip.mp4',
    '',
    'folder.mp4/'
  ])('%s has no media element', (address) => {
    expect(mediaElementForPath(address)).toBeNull()
  })

  it('selects <video> only for video files', () => {
    expect(isPlayableVideoPath('a.mp4')).toBe(true)
    expect(isPlayableVideoPath('a.mp3')).toBe(false)
    expect(isPlayableVideoPath('a.png')).toBe(false)
    expect(isPlayableVideoPath('a.txt')).toBe(false)
  })
})
