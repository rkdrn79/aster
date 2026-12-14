import { isRecord, type AgentHookHandler } from '../hook-types'
import { bashCommand } from '../tool-targets'
import { ruleMatches } from './agent-rules'
import { addLaunch, countRegisteredRuns, LAUNCH_RULE_ID, launchRecord } from './run-tracking'

/**
 * What the Stop rule `stop-with-unregistered-run` needs to know, kept in the session file.
 * PreToolUse counts a Run when the agent registers one (`run exec` records it as it starts, so
 * even an interrupted run counts). PostToolUse records a launch that actually ran, found with the
 * patterns of `launch-outside-run-exec`; a call that failed, was interrupted or never ran (denied)
 * leaves nothing behind. Never answers: it only remembers.
 */
export const runTrackerHandler: AgentHookHandler = {
  id: 'run-tracker',
  family: 'rules',
  events: ['PreToolUse', 'PostToolUse'],
  run(input, ctx) {
    const command = bashCommand(input)
    if (command === undefined) {
      return undefined
    }
    if (ctx.event === 'PreToolUse') {
      const registered = countRegisteredRuns(command)
      if (registered > 0) {
        ctx.session.registeredRuns = (ctx.session.registeredRuns ?? 0) + registered
      }
      return undefined
    }
    if (isRecord(input.tool_response) && input.tool_response.interrupted === true) {
      return undefined
    }
    const launchRule = ctx.services.rules().find((rule) => rule.id === LAUNCH_RULE_ID)
    if (launchRule && ruleMatches(launchRule, input)) {
      addLaunch(ctx.session, launchRecord(command, ctx.now()))
    }
    return undefined
  }
}
