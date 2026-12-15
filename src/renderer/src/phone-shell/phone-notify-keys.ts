/** A VAPID public key (base64url) as the bytes `pushManager.subscribe` takes. */
export function base64urlBytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

/** Whether a subscription's application server key is this base64url key. */
export function sameKey(existing: ArrayBuffer | null, publicKey: string): boolean {
  if (!existing) {
    return false
  }
  const expected = base64urlBytes(publicKey)
  const actual = new Uint8Array(existing)
  return (
    actual.length === expected.length && actual.every((byte, index) => byte === expected[index])
  )
}
