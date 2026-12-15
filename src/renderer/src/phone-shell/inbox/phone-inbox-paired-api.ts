import { callPairedHost, listPairedHosts } from '@/web/web-paired-hosts'
import type { PhoneInboxHostApi } from './phone-inbox-host-api'

/** The phone's real servers: each paired server over its own connection. */
export const pairedPhoneInboxHostApi: PhoneInboxHostApi = {
  hosts: () => listPairedHosts().map(({ id, name, active }) => ({ id, name, active })),
  call: (hostId, method, params, options) => callPairedHost(hostId, method, params, options)
}
