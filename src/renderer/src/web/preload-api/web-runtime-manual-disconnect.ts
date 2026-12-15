import type { RuntimeRpcResponse } from '../../../../shared/runtime-rpc-envelope'
import { translate } from '@/i18n/i18n'
import type { StoredWebRuntimeEnvironment } from '../web-runtime-environment'

/** Servers the person disconnected by hand; calls to them answer `runtime_manually_disconnected`. */
export const manuallyDisconnectedEnvironmentIds = new Set<string>()

export function manuallyDisconnectedResponse(
  environment: StoredWebRuntimeEnvironment
): RuntimeRpcResponse<never> {
  return {
    id: 'runtime.manualDisconnect',
    ok: false,
    error: {
      code: 'runtime_manually_disconnected',
      message: translate(
        'auto.web.webPreloadApi.runtimeEnvironmentManuallyDisconnected',
        'Runtime environment is manually disconnected.'
      )
    },
    _meta: { runtimeId: environment.runtimeId }
  }
}
