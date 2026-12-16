import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { recallMemory } from './research-memory-recall.mjs'
import { editMemory } from './research-memory-store.mjs'
import { buildResearchStateBrief } from './research-state-brief.mjs'
import { harness, ok, propose, T0, withProject } from './research-memory-fixtures.mjs'

test('recall ranks pins, then the active Experiment, then relevance, and lists what is over budget', async () => {
  await withProject(async (project) => {
    const make = async (input) => (await propose(project, input)).record
    const plain = await make({
      type: 'lesson',
      summary: 'Eval batch size 64 avoids out of memory on the validation split'
    })
    const relevant = await make({
      type: 'lesson',
      summary: 'Warmup of 500 steps stabilizes bf16 training at high learning rate',
      tags: ['warmup']
    })
    const inExperiment = await make({
      type: 'dead-end',
      summary: 'Cosine restarts did not help r8',
      scope: 'experiment:lora-rank'
    })
    const otherExperiment = await make({
      type: 'dead-end',
      summary: 'Mixing code data hurt math accuracy',
      scope: 'experiment:data-mix'
    })
    const pinned = await make({
      type: 'server-fact',
      summary: 'Node gpu-a has 8 GPUs and 2 TB scratch',
      scope: 'server:gpu-a'
    })
    await editMemory(project, { id: pinned.id, pinned: true }, { now: T0 })
    const pack = await recallMemory(project, {
      query: 'why does bf16 training need warmup at a high learning rate',
      activeExperiments: ['lora-rank'],
      now: T0
    })
    assert.deepEqual(
      pack.items.map((item) => item.id),
      [pinned.id, inExperiment.id, relevant.id, otherExperiment.id, plain.id]
    )
    assert.deepEqual(
      pack.items.map((item) => item.tier),
      [0, 1, 2, 2, 2]
    )
    assert.ok(pack.items[2].score > pack.items[3].score)

    const tight = await recallMemory(project, {
      query: 'bf16 warmup',
      activeExperiments: ['lora-rank'],
      budget: pack.items[0].tokens + pack.items[1].tokens + 1,
      now: T0
    })
    assert.deepEqual(
      tight.items.map((item) => item.id),
      [pinned.id, inExperiment.id]
    )
    assert.deepEqual(
      tight.omitted.map((item) => item.id).sort(),
      [otherExperiment.id, plain.id, relevant.id].sort()
    )
    assert.match(tight.omittedLine, /Omitted for space \(3\)/u)
    assert.ok(tight.tokens <= tight.budget)
  })
})

test('a strong match needs several shared terms, and shown items can be left out', async () => {
  await withProject(async (project) => {
    const a = (
      await propose(project, {
        type: 'lesson',
        summary: 'Warmup of 500 steps stabilizes bf16 training at high learning rate'
      })
    ).record
    await propose(project, {
      type: 'lesson',
      summary: 'Eval batch size 64 avoids out of memory on the validation split'
    })
    await propose(project, {
      type: 'lesson',
      summary: 'Tokenizer padding side must be left for batched generation'
    })
    const strong = await recallMemory(project, {
      query: 'bf16 training diverges, is warmup needed with a high learning rate?',
      strong: true,
      limit: 2,
      now: T0
    })
    assert.deepEqual(
      strong.items.map((item) => item.id),
      [a.id]
    )
    const weak = await recallMemory(project, { query: 'what is for lunch', strong: true, now: T0 })
    assert.equal(weak.items.length, 0)
    const hidden = await recallMemory(project, {
      query: 'bf16 training warmup high learning rate',
      strong: true,
      exclude: [a.id],
      now: T0
    })
    assert.equal(hidden.items.length, 0)
  })
})

test('the state brief carries a Memory section inside its size, and none without memory', async () => {
  await withProject(async (project) => {
    const empty = await buildResearchStateBrief(project, { lastUserRequest: 'bf16 warmup?' })
    assert.doesNotMatch(empty.markdown, /## Memory/u)
    assert.equal(empty.json.memory, null)
    await propose(project, {
      type: 'lesson',
      summary: 'Warmup of 500 steps stabilizes bf16 training at high learning rate'
    })
    await propose(project, { type: 'decision', summary: 'Use seeds 0-2 for every LoRA comparison' })
    const brief = await buildResearchStateBrief(project, {
      lastUserRequest: 'bf16 warmup?',
      maxChars: 4000,
      // Why: the memories are reviewed at T0, so a real clock makes them stale two weeks later.
      now: T0
    })
    assert.match(brief.markdown, /## Memory\n.*\n- lesson · project: Warmup of 500 steps/u)
    assert.match(brief.markdown, /Waiting for the person's review, not recalled yet: 1 candidate/u)
    assert.deepEqual(brief.json.memory.ids, ['mem-1'])
    assert.ok(brief.json.chars <= 4000)
    const without = await buildResearchStateBrief(project, { memory: false })
    assert.doesNotMatch(without.markdown, /## Memory/u)
  })
})

test('the CLI proposes, and approving needs the person or their quoted word inside an agent', async () => {
  await withProject(async (project) => {
    const proposed = JSON.parse(
      (
        await ok(
          [
            'memory',
            'propose',
            '--type',
            'decision',
            '--summary',
            'Use seeds 0-2 for every LoRA comparison',
            '--json'
          ],
          { cwd: project }
        )
      ).stdout
    )
    assert.equal(proposed.outcome, 'pending')
    const agent = { env: { CLAUDECODE: '1' } }
    const refused = await harness(['memory', 'approve', '--id', 'mem-1', '--json'], {
      cwd: project,
      ...agent
    })
    assert.equal(refused.code, 1)
    assert.equal(JSON.parse(refused.stdout).error.code, 'not_allowed')
    const said = await harness(
      ['memory', 'approve', '--id', 'mem-1', '--user-said', 'yes, remember the seeds', '--json'],
      { cwd: project, ...agent }
    )
    assert.equal(said.code, 0, said.stderr)
    const record = JSON.parse(
      await readFile(path.join(project, '.aster', 'memory', 'records', 'mem-1.json'), 'utf8')
    )
    assert.equal(record.decision.userWords, 'yes, remember the seeds')
    const bad = await harness(['memory', 'reject', '--id', 'mem-2', '--reason', 'nope', '--json'], {
      cwd: project
    })
    assert.equal(bad.code, 1)
    const text = (
      await ok(['memory', 'recall', '--query', 'seeds lora comparison'], { cwd: project })
    ).stdout
    assert.match(text, /decision · project: Use seeds 0-2/u)
    await mkdir(path.join(project, '.aster', 'memory', 'history'), { recursive: true })
  })
})
