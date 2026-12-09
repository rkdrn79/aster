import type { RuntimeRpcResponse } from '../../../shared/runtime-rpc-envelope'
import { withRuntimeUnreachableHint } from './runtime-environment-unreachable-hint'

export function withTailscaleHintForResponse<TResult>(
  response: RuntimeRpcResponse<TResult>,
  endpoint: string,
  environment: Parameters<typeof withRuntimeUnreachableHint>[0]
): RuntimeRpcResponse<TResult> {
  if (response.ok === true) {
    return response
  }
  return {
    ...response,
    error: {
      ...response.error,
      message: withRuntimeUnreachableHint(environment, response.error.message, endpoint)
    }
  }
}
