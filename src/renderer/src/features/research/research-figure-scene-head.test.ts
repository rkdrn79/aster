import { describe, expect, it } from 'vitest'
import {
  SCENE_HEAD_BLOCK_BYTES,
  SCENE_HEAD_MAX_BYTES,
  createSceneHeadScan,
  filesWithImagePlaceholders,
  readSceneWithoutFiles,
  sceneEndsWithFiles
} from './research-figure-scene-head'

const encoder = new TextEncoder()
// Big enough that the scene is read in blocks (over 256 KiB).
const IMAGE = `data:image/png;base64,${'A'.repeat(400_000)}`

function memoryReader(text: string) {
  const bytes = encoder.encode(text)
  const reads: { offset: number; length: number }[] = []
  return {
    bytes,
    reads,
    read: async (offset: number, length: number) => {
      reads.push({ offset, length })
      return bytes.slice(offset, offset + length)
    },
    bytesRead: () => reads.reduce((sum, read) => sum + read.length, 0)
  }
}

function scene(parts: { elements?: unknown[]; files?: unknown; after?: string; before?: string }) {
  const elements = JSON.stringify(parts.elements ?? [{ id: 'a', type: 'rectangle' }], null, 2)
  const files = JSON.stringify(
    parts.files ?? {
      img: { mimeType: 'image/png', id: 'img', dataURL: IMAGE, created: 1, lastRetrieved: 2 }
    },
    null,
    2
  )
  return `{\n  "type": "excalidraw",\n  "version": 2,\n  "source": "aster",\n${parts.before ?? ''}  "elements": ${elements},\n  "appState": {\n    "viewBackgroundColor": "#ffffff"\n  },\n  "files": ${files}${parts.after ?? ''}\n}\n`
}

function filesKeyOffset(text: string): number {
  return encoder.encode(text.slice(0, text.lastIndexOf('"files"'))).length
}

describe('createSceneHeadScan', () => {
  it('finds the top-level files key at any block boundary, including inside the key and an escape', () => {
    const text = `{"elements":[{"text":"say \\"files\\": \\\\","customData":{"files":{"x":1}}}],"name":"é\\"files","files":{"a":{"dataURL":"x"}}}`
    const bytes = encoder.encode(text)
    const expected = filesKeyOffset(text)
    for (let split = 0; split <= bytes.length; split++) {
      const scan = createSceneHeadScan()
      scan.push(bytes.subarray(0, split), 0)
      scan.push(bytes.subarray(split), split)
      expect(scan.filesKeyAt, `split at ${split}`).toBe(expected)
      expect(scan.keys).toEqual(['elements', 'name', 'files'])
      expect(scan.afterFiles).toBe('last')
    }
  })

  it('sees another key after files', () => {
    const scan = createSceneHeadScan()
    scan.push(encoder.encode('{"elements":[],"files":{},"appState":{}}'), 0)
    expect(scan.afterFiles).toBe('more')
  })

  it('finds no key when files exists only nested or in text', () => {
    const scan = createSceneHeadScan()
    scan.push(
      encoder.encode('{"elements":[{"files":{}},"\\"files\\":"],"appState":{"files":1}}'),
      0
    )
    expect(scan.filesKeyAt).toBeNull()
  })
})

describe('sceneEndsWithFiles', () => {
  it('accepts a scene whose last key is files, read back to the key or to a file record', () => {
    const text = scene({})
    const bytes = encoder.encode(text)
    const keyAt = filesKeyOffset(text)
    expect(sceneEndsWithFiles(bytes, 0, keyAt)).toBe(true)
    expect(sceneEndsWithFiles(bytes.subarray(-200), bytes.length - 200, keyAt)).toBe(true)
  })

  it('refuses a scene with a key after files', () => {
    const text = scene({ after: ',\n  "extra": {\n    "note": "x"\n  }' })
    const bytes = encoder.encode(text)
    const keyAt = filesKeyOffset(text)
    expect(sceneEndsWithFiles(bytes, 0, keyAt)).toBe(false)
    expect(sceneEndsWithFiles(bytes.subarray(-200), bytes.length - 200, keyAt)).toBe(false)
    const plain = scene({ after: ',\n  "extra": 1' })
    expect(sceneEndsWithFiles(encoder.encode(plain), 0, filesKeyOffset(plain))).toBe(false)
  })

  it('cannot tell from inside a long string and so refuses', () => {
    const text = scene({ files: { img: { id: 'img', mimeType: 'image/png', dataURL: IMAGE } } })
    const bytes = encoder.encode(text)
    expect(sceneEndsWithFiles(bytes.subarray(-100), bytes.length - 100, filesKeyOffset(text))).toBe(
      false
    )
  })
})

describe('readSceneWithoutFiles', () => {
  it('reads one block and the tail, and keeps every element with no images', async () => {
    const text = scene({
      elements: [
        { id: 'page', type: 'frame', customData: { asterPage: { title: 'Method' } } },
        { id: 'pic', type: 'image', fileId: 'img' }
      ]
    })
    const reader = memoryReader(text)
    const light = await readSceneWithoutFiles(reader.read, reader.bytes.length)
    expect(light).not.toBeNull()
    const parsed = JSON.parse(light ?? '')
    expect(parsed.elements).toEqual(JSON.parse(text).elements)
    expect(parsed.appState).toEqual({ viewBackgroundColor: '#ffffff' })
    expect(parsed.files).toEqual({})
    expect(reader.reads).toHaveLength(2)
    expect(reader.bytesRead()).toBeLessThan(SCENE_HEAD_BLOCK_BYTES + 16 * 1024)
  })

  it('ignores files in element text and escaped quotes', async () => {
    const text = scene({
      elements: [
        { id: 't', type: 'text', text: 'the "files": {} key \\ and "files"' },
        { id: 'n', type: 'rectangle', customData: { files: { x: 1 } } }
      ]
    })
    const reader = memoryReader(text)
    const light = await readSceneWithoutFiles(reader.read, reader.bytes.length)
    expect(JSON.parse(light ?? '').elements).toEqual(JSON.parse(text).elements)
  })

  it('finds a key split across two blocks', async () => {
    const pad = (length: number) =>
      scene({ elements: [{ id: 'a', type: 'text', text: 'x'.repeat(length) }] })
    // Shift the key so its quote sits three bytes before the first block ends.
    const length = 2000 + SCENE_HEAD_BLOCK_BYTES - 3 - filesKeyOffset(pad(2000))
    const text = pad(length)
    expect(filesKeyOffset(text)).toBe(SCENE_HEAD_BLOCK_BYTES - 3)
    const reader = memoryReader(text)
    const light = await readSceneWithoutFiles(reader.read, reader.bytes.length)
    expect(JSON.parse(light ?? '').elements[0].text).toHaveLength(length)
    expect(reader.reads.filter((read) => read.offset < SCENE_HEAD_BLOCK_BYTES * 2)).toHaveLength(2)
    expect(reader.reads).toHaveLength(3)
  })

  it('reads small scenes whole', async () => {
    const text = scene({ files: {} })
    const reader = memoryReader(text)
    expect(await readSceneWithoutFiles(reader.read, reader.bytes.length)).toBeNull()
    expect(reader.reads).toHaveLength(0)
  })

  it('falls back without a top-level files key, stopping at the cap', async () => {
    const text = `{"type":"excalidraw","elements":[{"id":"a","type":"text","text":"${'x'.repeat(3 * 1024 * 1024)}"}]}`
    const reader = memoryReader(text)
    expect(await readSceneWithoutFiles(reader.read, reader.bytes.length)).toBeNull()
    const head = reader.reads.filter((read) => read.offset < SCENE_HEAD_MAX_BYTES)
    expect(head.reduce((sum, read) => sum + read.length, 0)).toBeLessThanOrEqual(
      SCENE_HEAD_MAX_BYTES + 8 * 1024
    )
  })

  it('falls back when another key follows files', async () => {
    const near = scene({ files: {}, after: '', before: `  "pad": "${'x'.repeat(300_000)}",\n` })
    const nearAfter = near.replace(/"files": \{\}\n\}\n$/, '"files": {},\n  "late": 1\n}\n')
    const reader = memoryReader(nearAfter)
    expect(await readSceneWithoutFiles(reader.read, reader.bytes.length)).toBeNull()

    const far = scene({ after: ',\n  "appState2": {\n    "zoom": 1\n  }' })
    const farReader = memoryReader(far)
    expect(await readSceneWithoutFiles(farReader.read, farReader.bytes.length)).toBeNull()
  })

  it('falls back when elements come after files', async () => {
    const text = `{"type":"excalidraw","files":{"img":{"id":"img","dataURL":"${IMAGE}","created":1}},"elements":[]}`
    const reader = memoryReader(text)
    expect(await readSceneWithoutFiles(reader.read, reader.bytes.length)).toBeNull()
  })

  it('falls back when the text before files does not parse, or the file shrank', async () => {
    const broken = scene({}).replace('"version": 2', '"version": 2,,')
    const reader = memoryReader(broken)
    expect(await readSceneWithoutFiles(reader.read, reader.bytes.length)).toBeNull()

    const text = scene({})
    const shrunk = memoryReader(text)
    expect(await readSceneWithoutFiles(shrunk.read, shrunk.bytes.length + 10)).toBeNull()
  })
})

describe('filesWithImagePlaceholders', () => {
  it('fills only the images whose file is missing, with an SVG box', () => {
    const kept = { id: 'kept', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA' }
    const files = filesWithImagePlaceholders(
      [
        { type: 'image', fileId: 'kept' },
        { type: 'image', fileId: 'gone' },
        { type: 'image', fileId: null },
        { type: 'rectangle' }
      ],
      { kept }
    )
    expect(Object.keys(files).sort()).toEqual(['gone', 'kept'])
    expect(files.kept).toBe(kept)
    expect(files.gone).toMatchObject({ id: 'gone', mimeType: 'image/svg+xml' })
    expect(files.gone).toMatchObject({ dataURL: expect.stringMatching(/^data:image\/svg\+xml/) })
  })
})
