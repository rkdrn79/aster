import {
  AGENT_HOOK_EVENT_FAMILIES,
  AGENT_HOOK_EVENTS,
  AGENT_HOOK_FAMILIES
} from '../../shared/agent-hook-runtime-events'
import {
  POSIX_HOOK_STDIN_DRAIN_COMMAND,
  POSIX_HOOK_STDIN_READER
} from '../agent-hooks/hook-stdin-contract'

/** `~/.orca/agent-hooks/aster-agent-hook.sh` plus the bundle it starts, beside the status hook. */
export const AGENT_HOOK_SCRIPT_BASE_NAME = 'aster-agent-hook'
export const AGENT_HOOK_SCRIPT_FILE_NAME = `${AGENT_HOOK_SCRIPT_BASE_NAME}.sh`
export const AGENT_HOOK_BUNDLE_FILE_NAME = `${AGENT_HOOK_SCRIPT_BASE_NAME}.cjs`

/** Set by Aster in every pane and Claude launch it starts: the Node (or Electron) to run hooks on. */
export const AGENT_HOOK_NODE_ENV = 'ASTER_AGENT_HOOK_NODE'
export const AGENT_HOOK_NODE_IS_ELECTRON_ENV = 'ASTER_AGENT_HOOK_NODE_IS_ELECTRON'

function familyCases(): string {
  return AGENT_HOOK_EVENTS.map(
    (event) => `  ${event}) want='${AGENT_HOOK_EVENT_FAMILIES[event].join(' ')}' ;;`
  ).join('\n')
}

/**
 * The managed entry for every agent-hook event. POSIX sh, so a host needs no Node to stay
 * neutral: outside an Aster session, with the event's families switched off, or with no runtime
 * it drains stdin and answers as if the hook were absent. Otherwise it execs the bundle on the
 * runtime Aster named (`ASTER_AGENT_HOOK_NODE`, Electron run as Node on the desktop), else `node`.
 * PostToolUse with a short result and no Read, Bash, Grep or file edit in it never starts Node (a
 * loose match: a false hit only costs one Node start; edits and Codex's shell and patch calls carry
 * skill reference triggers).
 */
export function getAgentHookWrapperScript(): string {
  return `#!/bin/sh
# Aster agent hook runtime for Claude. Fails open: on any doubt it answers as if it were not there.
event=\${1-}
neutral='{}'
[ "$event" = PreCompact ] && neutral=''
pass() {
  ${POSIX_HOOK_STDIN_DRAIN_COMMAND}
  [ -n "$neutral" ] && printf '%s\\n' "$neutral"
  exit 0
}
[ -n "\${ORCA_PANE_KEY-}\${ORCA_AGENT_SESSION_ID-}\${ORCA_TERMINAL_HANDLE-}" ] || pass
# Devin, Grok and Cursor import .claude hooks; their output contracts differ from Claude's.
[ -n "\${DEVIN_PROJECT_DIR-}\${GROK_HOOK_EVENT-}" ] && pass
[ -n "\${CURSOR_VERSION-}" ] && [ -n "\${CURSOR_PROJECT_DIR-}" ] && pass
case $event in
${familyCases()}
  *) pass ;;
esac
families=",\${ASTER_AGENT_HOOKS-${AGENT_HOOK_FAMILIES.join(',')}},"
on=
for family in $want; do
  case $families in *",$family,"*) on=1 ;; esac
done
[ -n "$on" ] || pass
entry="\${HOME-}/.orca/agent-hooks/${AGENT_HOOK_BUNDLE_FILE_NAME}"
[ -r "$entry" ] || pass
runtime=\${${AGENT_HOOK_NODE_ENV}-}
if [ -z "$runtime" ] || [ ! -x "$runtime" ]; then
  runtime=$(command -v node 2>/dev/null) || pass
  [ -n "$runtime" ] || pass
  electron=
else
  electron=\${${AGENT_HOOK_NODE_IS_ELECTRON_ENV}-}
fi
payload=$(${POSIX_HOOK_STDIN_READER})
if [ "$event" = PostToolUse ]; then
  case $payload in
    *'"Read"'*|*'"Bash"'*|*'"Grep"'*|*'"Edit"'*|*'"Write"'*|*'"MultiEdit"'*|*'"shell"'*|*'"apply_patch"'*) ;;
    *) [ \${#payload} -gt 4096 ] || { printf '{}\\n'; exit 0; } ;;
  esac
fi
unset NODE_OPTIONS NODE_REPL_EXTERNAL_MODULE
if [ "$electron" = 1 ]; then
  printf '%s' "$payload" | ELECTRON_RUN_AS_NODE=1 "$runtime" "$entry" "$event" 2>/dev/null
else
  printf '%s' "$payload" | "$runtime" "$entry" "$event" 2>/dev/null
fi
[ $? -eq 0 ] || { [ -n "$neutral" ] && printf '%s\\n' "$neutral"; }
exit 0
`
}
