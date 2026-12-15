import { pairedRuntimeConnectionFromOffer } from '../../../../shared/paired-runtime-connection'
import { parseHostAccessLink } from '../../../../shared/remote-pairing-address'
import {
  verifyRemotePairingRuntimeStatus,
  type VerifyAndAddRuntimeEnvironmentResult
} from '../../../../shared/remote-pairing-verification'
import type { RuntimeRpcResponse } from '../../../../shared/runtime-rpc-envelope'
import type { RuntimeStatus } from '../../../../shared/runtime-types'
import { translate } from '@/i18n/i18n'
import { translateHostAccessLinkError } from '@/lib/remote-pairing-copy'
import type { WebPairingOffer } from '../web-pairing'
import { WebRuntimeClient } from '../web-runtime-client'
import { isWebRuntimeUnauthorizedError } from '../web-runtime-client-error'

export type VerifiedPairingLink =
  | { ok: true; offer: WebPairingOffer; runtimeStatus: RuntimeStatus; usesSshTunnel: boolean }
  | Extract<VerifyAndAddRuntimeEnvironmentResult, { ok: false }>

/** Opens the link's server once and checks it is a compatible Aster; saves nothing. */
export async function verifyPairingLink({
  pairingCode,
  allowLoopback
}: {
  pairingCode: string
  allowLoopback?: boolean
}): Promise<VerifiedPairingLink> {
  const parsed = parseHostAccessLink(pairingCode)
  if (!parsed.ok) {
    return {
      ok: false,
      kind: 'access-link-invalid',
      message: translateHostAccessLinkError(parsed.kind)
    }
  }
  if (parsed.value.endpointKind === 'loopback' && !allowLoopback) {
    return {
      ok: false,
      kind: 'host-unreachable',
      message: translate(
        'auto.web.webPreloadApi.loopbackPairingBlocked',
        'This access link points back to this device.'
      )
    }
  }
  let client: WebRuntimeClient | null = null
  let runtimeStatus: RuntimeStatus
  try {
    client = new WebRuntimeClient(pairedRuntimeConnectionFromOffer(parsed.value.pairing))
    const response = (await client.call('status.get', undefined, {
      timeoutMs: 15_000
    })) as RuntimeRpcResponse<RuntimeStatus>
    if (!response.ok) {
      return {
        ok: false,
        kind: 'connection-interrupted',
        message: response.error.message
      }
    }
    const statusVerification = verifyRemotePairingRuntimeStatus(response.result)
    if (!statusVerification.ok) {
      return statusVerification
    }
    runtimeStatus = statusVerification.runtimeStatus
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Invalid public key')) {
      return {
        ok: false,
        kind: 'access-link-invalid',
        message: translate(
          'auto.web.webPreloadApi.remotePairingInvalidDetails',
          'This access link contains invalid connection details.'
        )
      }
    }
    if (
      isWebRuntimeUnauthorizedError(error) ||
      (error instanceof Error && error.message.startsWith('Unauthorized.'))
    ) {
      return {
        ok: false,
        kind: 'access-link-invalid',
        message: error.message
      }
    }
    return {
      ok: false,
      kind: 'host-unreachable',
      message: translate(
        'auto.web.webPreloadApi.remotePairingUnreachable',
        'Cannot reach Aster at {{endpoint}}.',
        { endpoint: parsed.value.displayEndpoint }
      )
    }
  } finally {
    client?.close()
  }
  return {
    ok: true,
    offer: parsed.value.pairing,
    runtimeStatus,
    usesSshTunnel: parsed.value.endpointKind === 'loopback' && allowLoopback === true
  }
}
