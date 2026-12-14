import {
  researchMirrorAdmitParamsSchema,
  researchMirrorAdoptParamsSchema,
  researchMirrorLaunchParamsSchema,
  researchMirrorPreflightParamsSchema,
  researchMirrorReadParamsSchema,
  researchMirrorRevokeParamsSchema,
  researchMirrorRunParamsSchema,
  researchMirrorUploadParamsSchema
} from '../research/research-mirror'

/**
 * `researchMirror.*`: registered project mirrors (Runs on another server, phase 2). The admin
 * calls come from the person's desktop; the `peer` calls come from the home orcad through the
 * person's relay, with a credential that reaches nothing else.
 */
export const ResearchMirrorAdmitParams = researchMirrorAdmitParamsSchema
export const ResearchMirrorAdoptParams = researchMirrorAdoptParamsSchema
export const ResearchMirrorRevokeParams = researchMirrorRevokeParamsSchema
export const ResearchMirrorPeerPreflightParams = researchMirrorPreflightParamsSchema
export const ResearchMirrorPeerUploadParams = researchMirrorUploadParamsSchema
export const ResearchMirrorPeerLaunchParams = researchMirrorLaunchParamsSchema
export const ResearchMirrorPeerRunParams = researchMirrorRunParamsSchema
export const ResearchMirrorPeerReadParams = researchMirrorReadParamsSchema
