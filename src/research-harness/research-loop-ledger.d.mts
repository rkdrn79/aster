export const LOOP_NOTE_KINDS: readonly [
  'objective',
  'hypothesis',
  'run',
  'result',
  'decision',
  'checkpoint'
]

export type LoopNoteInput = {
  experiment: string
  kind: (typeof LOOP_NOTE_KINDS)[number]
  text: string
  hypothesis?: string | null
  run?: string | null
  data?: Record<string, unknown>
}

/** Appends one hypothesis, run, result or decision entry to the Experiment's loop.jsonl. */
export function appendLoopNote(
  projectPath: string,
  input: LoopNoteInput
): Promise<{ experiment: string; ledger: string; entry: { id: string; kind: string; at: string } }>
