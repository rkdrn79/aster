import { describe, expect, it } from 'vitest'
import { withRuntimeUnreachableHint } from './runtime-environment-unreachable-hint'
import { withRemoteRuntimeTailscaleHint } from '../../../shared/remote-runtime-tailscale-hint'
import { PRODUCT_NAME } from '../../../shared/product-brand'

const UNREACHABLE = `Could not connect to the remote ${PRODUCT_NAME} runtime at ws://127.0.0.1:42000.`

describe('withRuntimeUnreachableHint', () => {
  it('points a WSL host at its own reconnect, never at Tailscale', () => {
    const message = withRuntimeUnreachableHint(
      { orcadDeployment: { kind: 'wsl', distro: 'Ubuntu', localPort: 42000, remotePort: 6768 } },
      UNREACHABLE,
      'ws://127.0.0.1:42000'
    )
    expect(message).not.toMatch(/tailscale/i)
    expect(message).toContain(`The ${PRODUCT_NAME} server in the WSL distro Ubuntu isn’t answering`)
  })

  it('keeps the Tailscale hint for a network server', () => {
    expect(withRuntimeUnreachableHint({}, UNREACHABLE, 'ws://203.0.113.4:6768')).toMatch(
      /tailscale/i
    )
  })

  it('leaves other failures alone', () => {
    const wsl = {
      orcadDeployment: { kind: 'wsl' as const, distro: 'Ubuntu', localPort: 1, remotePort: 2 }
    }
    expect(withRuntimeUnreachableHint(wsl, 'Unauthorized', null)).toBe('Unauthorized')
  })

  it.each([
    ['a paired server', {}],
    [
      'a legacy SSH-managed server',
      { orcadDeployment: { sshTargetId: 't', sshTargetGeneration: 1, localPort: 1, remotePort: 2 } }
    ],
    [
      'an SSH-managed server',
      {
        orcadDeployment: {
          kind: 'ssh' as const,
          sshTargetId: 't',
          sshTargetGeneration: 1,
          localPort: 1,
          remotePort: 2
        }
      }
    ]
  ])('gives %s exactly the Tailscale hint', (_name, environment) => {
    expect(withRuntimeUnreachableHint(environment, UNREACHABLE, 'ws://203.0.113.4:6768')).toBe(
      withRemoteRuntimeTailscaleHint(UNREACHABLE, 'ws://203.0.113.4:6768')
    )
  })

  it('pins the full WSL hint text', () => {
    expect(
      withRuntimeUnreachableHint(
        { orcadDeployment: { kind: 'wsl', distro: 'Debian', localPort: 1, remotePort: 2 } },
        `Timed out waiting for the remote ${PRODUCT_NAME} runtime.`,
        null
      )
    ).toBe(
      `Timed out waiting for the remote ${PRODUCT_NAME} runtime. The ${PRODUCT_NAME} server in the WSL distro Debian isn’t answering; connect it again in Settings → Remote ${PRODUCT_NAME} Servers → WSL hosts.`
    )
  })

  it('points a server reached through an SSH tunnel at the SSH connection, by its name', () => {
    const message = withRuntimeUnreachableHint(
      {
        name: 'VIP',
        connectionDependency: 'ssh-tunnel',
        orcadDeployment: {
          kind: 'ssh' as const,
          sshTargetId: 't',
          sshTargetGeneration: 1,
          localPort: 42000,
          remotePort: 6768
        }
      },
      UNREACHABLE,
      'ws://127.0.0.1:42000'
    )
    expect(message).toBe(
      `${UNREACHABLE} The SSH connection to VIP dropped (for example after sleep or a network change). ${PRODUCT_NAME} reconnects by itself; if it stays down, reconnect the host in Settings › SSH hosts.`
    )
  })

  it('gives a loopback endpoint the SSH hint and a network one Tailscale', () => {
    expect(withRuntimeUnreachableHint({ name: 'box' }, UNREACHABLE, 'ws://localhost:1')).toContain(
      'The SSH connection to box dropped'
    )
    expect(
      withRuntimeUnreachableHint({ name: 'box' }, UNREACHABLE, 'ws://203.0.113.4:6768')
    ).toContain('connect both devices to Tailscale')
  })

  it('keeps the WSL hint for a WSL distro on a loopback endpoint', () => {
    const message = withRuntimeUnreachableHint(
      {
        name: 'Ubuntu',
        orcadDeployment: { kind: 'wsl', distro: 'Ubuntu', localPort: 42000, remotePort: 6768 }
      },
      UNREACHABLE,
      'ws://127.0.0.1:42000'
    )
    expect(message).toContain('WSL distro Ubuntu')
    expect(message).not.toContain('SSH connection')
  })
})
