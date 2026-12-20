// What Codex's app-server answered Aster's branch calls, recorded from codex-cli 0.177.0 and
// 0.179.0 (darwin-arm64, a throwaway CODEX_HOME, never signed in) on 2026-12-21: a paginated chat
// thread of three turns, forked through its second by a second, short-lived app-server while the
// chat's own still held it. Paths, model names and the source thread's id are neutral stand-ins;
// shapes and keys are as recorded. Both versions take the same `ThreadForkParams`; 0.179 renamed
// the turns page's item type and added `itemsRevision`, which Aster does not read.

export const SOURCE_THREAD_ID = '019b0000-aaaa-7000-8000-0000000000aa'
export const KEPT_TURN_ID = '019b0000-0000-7000-8000-000000000002'

export const RECORDED_CODEX_FORK = {
  '0.177.0': {
    initialize: {
      userAgent: 'orca_desktop/0.177.0 (Mac OS 15.7.3; arm64) unknown (orca_desktop; 0.0.0)',
      codexHome: '/home/researcher/.codex',
      platformFamily: 'unix',
      platformOs: 'macos'
    },
    forkId: '01a29462-6224-7e72-b12d-d2c0e1130f47',
    fork: {
      thread: {
        id: '01a29462-6224-7e72-b12d-d2c0e1130f47',
        environments: [
          {
            environmentId: 'local',
            cwd: '/home/researcher/project',
            runtimeWorkspaceRoots: ['/home/researcher/project']
          }
        ],
        extra: null,
        sessionId: '01a29462-6224-7e72-b12d-d2c0e1130f47',
        forkedFromId: '019b0000-aaaa-7000-8000-0000000000aa',
        attachedToThreadId: null,
        parentThreadId: null,
        preview: 'first question',
        ephemeral: false,
        section: null,
        sectionEnteredAt: null,
        projectId: null,
        historyMode: 'paginated',
        modelProvider: 'openai',
        model: 'gpt-5',
        reasoningEffort: null,
        createdAt: 1797785805,
        updatedAt: 1797785805,
        recencyAt: 1797785805,
        status: {
          type: 'idle'
        },
        path: '/home/researcher/.codex/sessions/2026/12/21/rollout-2026-12-21T01-56-45-01a29462-6224-7e72-b12d-d2c0e1130f47.jsonl',
        cwd: '/home/researcher/project',
        cliVersion: '0.177.0',
        originator: 'orca_desktop',
        source: 'vscode',
        canAcceptDirectInput: true,
        threadSource: null,
        agentNickname: null,
        agentRole: null,
        gitInfo: null,
        name: null,
        daybreakEnabled: null,
        daybreakProgramPropagationEnrolled: false,
        turns: []
      },
      model: 'gpt-5',
      modelProvider: 'openai',
      serviceTier: null,
      disabledPluginIds: [],
      cwd: '/home/researcher/project',
      runtimeWorkspaceRoots: ['/home/researcher/project'],
      instructionSources: [],
      approvalPolicy: 'on-request',
      approvalsReviewer: 'user',
      sandbox: {
        type: 'readOnly',
        networkAccess: false
      },
      activePermissionProfile: {
        id: ':read-only',
        extends: null
      },
      reasoningEffort: null,
      multiAgentMode: 'explicitRequestOnly'
    },
    turnsList: {
      data: [
        {
          id: '019b0000-0000-7000-8000-000000000002',
          clientTurnId: null,
          rootTurnId: null,
          items: [
            {
              type: 'userMessage',
              id: 'item-3',
              clientId: null,
              content: [
                {
                  type: 'text',
                  text: 'second question',
                  text_elements: []
                }
              ],
              startedAtMs: null,
              completedAtMs: null
            },
            {
              type: 'agentMessage',
              moderation: null,
              id: 'item-4',
              text: 'second answer',
              phase: null,
              memoryCitation: null,
              delivery: null,
              questions: null,
              startedAtMs: null,
              completedAtMs: null
            }
          ],
          itemsView: 'summary',
          status: 'completed',
          error: null,
          startedAt: null,
          completedAt: null,
          durationMs: null,
          metadata: null
        }
      ],
      nextCursor: '{"turnId":"019b0000-0000-7000-8000-000000000002","includeAnchor":false}',
      backwardsCursor: '{"turnId":"019b0000-0000-7000-8000-000000000002","includeAnchor":true}'
    },
    errors: {
      unknownTurn: {
        code: -32600,
        message: "lastTurnId 'not-a-turn' was not found in the source thread"
      },
      missingThread: {
        code: -32600,
        message: 'no rollout found for thread id 019b0000-ffff-7000-8000-0000000000ff'
      }
    }
  },
  '0.179.0': {
    initialize: {
      userAgent: 'orca_desktop/0.179.0 (Mac OS 15.7.3; arm64) unknown (orca_desktop; 0.0.0)',
      codexHome: '/home/researcher/.codex',
      platformFamily: 'unix',
      platformOs: 'macos'
    },
    forkId: '01a29462-6abb-7b51-8b61-42482f0e03e5',
    fork: {
      thread: {
        id: '01a29462-6abb-7b51-8b61-42482f0e03e5',
        environments: [
          {
            environmentId: 'local',
            cwd: '/home/researcher/project',
            runtimeWorkspaceRoots: ['/home/researcher/project']
          }
        ],
        extra: null,
        sessionId: '01a29462-6abb-7b51-8b61-42482f0e03e5',
        forkedFromId: '019b0000-aaaa-7000-8000-0000000000aa',
        attachedToThreadId: null,
        parentThreadId: null,
        preview: 'first question',
        ephemeral: false,
        section: null,
        sectionEnteredAt: null,
        projectId: null,
        historyMode: 'paginated',
        modelProvider: 'openai',
        model: 'gpt-5',
        reasoningEffort: null,
        createdAt: 1797785807,
        updatedAt: 1797785807,
        recencyAt: 1797785807,
        status: {
          type: 'idle'
        },
        path: '/home/researcher/.codex/sessions/2026/12/21/rollout-2026-12-21T01-56-47-01a29462-6abb-7b51-8b61-42482f0e03e5.jsonl',
        cwd: '/home/researcher/project',
        cliVersion: '0.179.0',
        originator: 'orca_desktop',
        source: 'vscode',
        canAcceptDirectInput: true,
        threadSource: null,
        agentNickname: null,
        agentRole: null,
        gitInfo: null,
        name: null,
        daybreakEnabled: null,
        daybreakProgramPropagationEnrolled: false,
        turns: []
      },
      model: 'gpt-5',
      modelProvider: 'openai',
      serviceTier: null,
      disabledPluginIds: [],
      cwd: '/home/researcher/project',
      runtimeWorkspaceRoots: ['/home/researcher/project'],
      instructionSources: [],
      approvalPolicy: 'on-request',
      approvalsReviewer: 'user',
      sandbox: {
        type: 'readOnly',
        networkAccess: false
      },
      activePermissionProfile: {
        id: ':read-only',
        extends: null
      },
      reasoningEffort: null,
      multiAgentMode: 'explicitRequestOnly'
    },
    turnsList: {
      data: [
        {
          id: '019b0000-0000-7000-8000-000000000002',
          clientTurnId: null,
          rootTurnId: null,
          items: [
            {
              type: 'userMessage',
              id: 'item-3',
              clientId: null,
              content: [
                {
                  type: 'text',
                  text: 'second question',
                  text_elements: []
                }
              ],
              startedAtMs: null,
              completedAtMs: null
            },
            {
              type: 'agentMessage',
              moderation: null,
              id: 'item-4',
              text: 'second answer',
              phase: null,
              memoryCitation: null,
              delivery: null,
              questions: null,
              startedAtMs: null,
              completedAtMs: null
            }
          ],
          itemsView: 'summary',
          status: 'completed',
          error: null,
          startedAt: null,
          completedAt: null,
          durationMs: null,
          metadata: null
        }
      ],
      itemsRevision: null,
      nextCursor: '{"turnId":"019b0000-0000-7000-8000-000000000002","includeAnchor":false}',
      backwardsCursor: '{"turnId":"019b0000-0000-7000-8000-000000000002","includeAnchor":true}'
    },
    errors: {
      unknownTurn: {
        code: -32600,
        message: "lastTurnId 'not-a-turn' was not found in the source thread"
      },
      missingThread: {
        code: -32600,
        message: 'no rollout found for thread id 019b0000-ffff-7000-8000-0000000000ff'
      }
    }
  }
} as const
