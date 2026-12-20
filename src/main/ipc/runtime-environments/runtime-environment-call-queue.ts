import { RuntimeRpcCallQueuePool } from '../../../shared/runtime-rpc-call-queue'
import type { RuntimeRpcCallLaneHint } from '../../../shared/runtime-rpc-call-lanes'
import type { RuntimeRpcQueuePressureEvent } from '../../../shared/runtime-rpc-call-queue-accounting'
import { startSpan } from '../../observability/tracer'

/** One trace entry per pressure episode edge: what filled a server's queue, by method. Kinds and
 *  counts only; the server is named by the start of its id. */
function traceRuntimeCallQueuePressure(event: RuntimeRpcQueuePressureEvent): void {
  const { selector, topMethods, rejectedByMethod, ...counts } = event
  const span = startSpan('runtimeRpc.queuePressure', {
    attributes: {
      ...counts,
      selectorTag: selector.slice(0, 8),
      topMethods: topMethods.map((entry) => `${entry.method} q${entry.queued} a${entry.active}`),
      ...(rejectedByMethod
        ? { rejectedByMethod: rejectedByMethod.map((entry) => `${entry.method} ${entry.count}`) }
        : {})
    }
  })
  span.end()
}

const runtimeCallQueuePool = new RuntimeRpcCallQueuePool(
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
  { onPressure: traceRuntimeCallQueuePressure }
)

export function enqueueRuntimeCall<T>(
  selector: string,
  method: string,
  run: () => Promise<T>,
  signal?: AbortSignal,
  lane?: RuntimeRpcCallLaneHint,
  joinKey?: string | null
): Promise<T> {
  return runtimeCallQueuePool.enqueue(selector, method, run, 0, signal, {
    ...(lane ? { lane } : {}),
    joinKey
  })
}
