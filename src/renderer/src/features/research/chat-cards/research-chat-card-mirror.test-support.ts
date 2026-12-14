import {
  RESEARCH_MIRROR_REQUEST_SCHEMA,
  type ResearchMirrorRequest
} from '../../../../../shared/research/research-mirror'

/** The project `lora` on ALPHA asks to send its Runs to Beta, which hosts.json names with a folder. */
export function testMirrorRequest(
  overrides: Partial<ResearchMirrorRequest> = {}
): ResearchMirrorRequest {
  return {
    schema: RESEARCH_MIRROR_REQUEST_SCHEMA,
    digest: '0123456789abcdef',
    server: 'Beta',
    home: 'ALPHA',
    project: { name: 'lora', homePath: '/home/me/lora' },
    base: '/data/me/aster',
    datasets: { cifar10: '/data/shared/cifar10' },
    env: { conda: 'lora' },
    need: 'no-desktop',
    ...overrides
  }
}
