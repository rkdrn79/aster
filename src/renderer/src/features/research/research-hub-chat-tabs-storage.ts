/** A per-project record kept in local storage, e.g. a project's open chat tabs. */
export type SavedRecord<T> = Record<string, T>

const MAX_PROJECTS = 200

export function readSavedRecord<T>(
  storageKey: string,
  parse: (value: unknown) => SavedRecord<T>
): SavedRecord<T> {
  try {
    return parse(JSON.parse(localStorage.getItem(storageKey) ?? '{}'))
  } catch {
    return {}
  }
}

/**
 * Saves one project's entry over what storage holds now, so a project window or side that saved
 * another project since this window loaded is not wiped; returns the merged record.
 */
export function persistSavedRecord<T>(
  storageKey: string,
  parse: (value: unknown) => SavedRecord<T>,
  same: (left: T, right: T) => boolean,
  known: SavedRecord<T>,
  key: string,
  value: T
): SavedRecord<T> {
  const others = readSavedRecord(storageKey, parse)
  for (const [otherKey, ours] of Object.entries(known)) {
    // Why keep ours when equal: the same object means a mounted strip is not re-rendered needlessly.
    if (!(otherKey in others) || same(others[otherKey], ours)) {
      others[otherKey] = ours
    }
  }
  delete others[key]
  // Why last: the most recently changed project sits last and outlives eviction.
  const keys = [...Object.keys(others), key]
  const merged: SavedRecord<T> = {}
  for (const entry of keys.slice(Math.max(0, keys.length - MAX_PROJECTS))) {
    merged[entry] = entry === key ? value : others[entry]
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(merged))
  } catch {
    // Why: a full storage only means the project reopens with what it had last saved.
  }
  return merged
}
