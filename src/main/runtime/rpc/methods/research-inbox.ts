import { defineMethod } from '../core'
import {
  ResearchInboxDismissParams,
  ResearchInboxListParams
} from '../../../../shared/rpc-contract/research-inbox-params'
import { researchAttention } from '../../../research/attention/research-attention'
import { requireResearchPerson } from '../../../research/research-person-caller'

// Why workspace: a paired client already reads these records one method at a time; the inbox is
// the same reads in one answer. Dismissing is the person's, like every decision, so this host's
// own CLI (where agents run) is refused (research-person-caller.ts).
export const RESEARCH_INBOX_METHODS = [
  defineMethod({
    name: 'researchInbox.list',
    permission: 'workspace',
    params: ResearchInboxListParams,
    handler: (params, { runtime }) => researchAttention().list(runtime, params.worktree)
  }),
  defineMethod({
    name: 'researchInbox.dismiss',
    permission: 'workspace',
    params: ResearchInboxDismissParams,
    handler: (params, { runtime, caller }) => {
      requireResearchPerson(caller)
      return researchAttention().dismiss(runtime, params)
    }
  })
]
