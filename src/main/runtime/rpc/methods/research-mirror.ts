import { defineMethod } from '../core'
import {
  ResearchMirrorAdmitParams,
  ResearchMirrorAdoptParams,
  ResearchMirrorPeerLaunchParams,
  ResearchMirrorPeerPreflightParams,
  ResearchMirrorPeerReadParams,
  ResearchMirrorPeerRunParams,
  ResearchMirrorPeerUploadParams,
  ResearchMirrorRevokeParams
} from '../../../../shared/rpc-contract/research-mirror-params'
import {
  admitResearchMirror,
  adoptResearchMirror,
  listResearchMirrors,
  revokeResearchMirror,
  type ResearchMirrorAdminDeps
} from '../../../research/mirror/research-mirror-admin'
import {
  researchMirrorAdminDeps,
  researchMirrorTargetDeps
} from '../../../research/mirror/research-mirror-service'
import {
  preflightMirrorRun,
  uploadMirrorRun,
  type ResearchMirrorTargetDeps
} from '../../../research/mirror/research-mirror-target'
import {
  cancelMirrorRun,
  mirrorRunStatus,
  readMirrorRun
} from '../../../research/mirror/research-mirror-target-status'
import { launchMirrorRunOnTarget } from '../../../research/mirror/research-mirror-target-launch'

/**
 * Registered project mirrors. The admin calls are the person's, from their desktop, and refuse
 * this server's own CLI. The `peer` calls are the home server's, through the person's relay; each
 * checks the caller is the server the mirror was registered for, and a mirror credential reaches
 * nothing but these (rpc-caller-scope.ts).
 */
export function createResearchMirrorMethods(deps: {
  admin: () => ResearchMirrorAdminDeps
  target: () => ResearchMirrorTargetDeps
}) {
  return [
    defineMethod({
      name: 'researchMirror.list',
      permission: 'host-admin',
      params: null,
      handler: async () => listResearchMirrors(deps.admin())
    }),
    defineMethod({
      name: 'researchMirror.admit',
      permission: 'host-admin',
      params: ResearchMirrorAdmitParams,
      handler: async (params, context) => admitResearchMirror(deps.admin(), params, context.caller)
    }),
    defineMethod({
      name: 'researchMirror.adopt',
      permission: 'host-admin',
      params: ResearchMirrorAdoptParams,
      handler: async (params, context) => adoptResearchMirror(deps.admin(), params, context.caller)
    }),
    defineMethod({
      name: 'researchMirror.revoke',
      permission: 'host-admin',
      params: ResearchMirrorRevokeParams,
      handler: async (params, context) => revokeResearchMirror(deps.admin(), params, context.caller)
    }),
    // Why workspace: a peer call starts a recorded Run inside the mirror, as `run exec` would here.
    defineMethod({
      name: 'researchMirror.peer.preflight',
      permission: 'workspace',
      params: ResearchMirrorPeerPreflightParams,
      handler: async (params, context) =>
        preflightMirrorRun(deps.target(), params, context.pairedDeviceId)
    }),
    defineMethod({
      name: 'researchMirror.peer.upload',
      permission: 'workspace',
      params: ResearchMirrorPeerUploadParams,
      handler: async (params, context) =>
        uploadMirrorRun(deps.target(), params, context.pairedDeviceId)
    }),
    defineMethod({
      name: 'researchMirror.peer.launch',
      permission: 'workspace',
      params: ResearchMirrorPeerLaunchParams,
      handler: async (params, context) =>
        launchMirrorRunOnTarget(deps.target(), params, context.pairedDeviceId)
    }),
    defineMethod({
      name: 'researchMirror.peer.status',
      permission: 'workspace',
      params: ResearchMirrorPeerRunParams,
      handler: async (params, context) =>
        mirrorRunStatus(deps.target(), params, context.pairedDeviceId)
    }),
    defineMethod({
      name: 'researchMirror.peer.read',
      permission: 'workspace',
      params: ResearchMirrorPeerReadParams,
      handler: async (params, context) =>
        readMirrorRun(deps.target(), params, context.pairedDeviceId)
    }),
    defineMethod({
      name: 'researchMirror.peer.cancel',
      permission: 'workspace',
      params: ResearchMirrorPeerRunParams,
      handler: async (params, context) =>
        cancelMirrorRun(deps.target(), params, context.pairedDeviceId)
    })
  ]
}

export const RESEARCH_MIRROR_METHODS = createResearchMirrorMethods({
  admin: researchMirrorAdminDeps,
  target: researchMirrorTargetDeps
})
