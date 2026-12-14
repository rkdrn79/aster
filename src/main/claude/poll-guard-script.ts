import { CLI_NAME } from '../../shared/product-brand'
import { quotePosixShell } from '../../shared/shell-argument-quoting'
import { POSIX_HOOK_STDIN_READER } from '../agent-hooks/hook-stdin-contract'

/** `~/.orca/agent-hooks/claude-poll-guard.sh`: a separate managed script beside the status hook. */
export const CLAUDE_POLL_GUARD_SCRIPT_BASE_NAME = 'claude-poll-guard'
export const CLAUDE_POLL_GUARD_SCRIPT_FILE_NAME = `${CLAUDE_POLL_GUARD_SCRIPT_BASE_NAME}.sh`

/** The comment that lets one command through, e.g. a status read while debugging a failure. */
export const CLAUDE_POLL_GUARD_ESCAPE = '# aster: allow-wait'

/**
 * PreToolUse guard for Bash in Aster-launched Claude sessions. Polling a job (sleep, watch,
 * tail -f, repeated squeue/sacct/tail -n) costs one model call per poll, and every call re-reads
 * the whole conversation; `research watch` costs one call when the job ends. POSIX sh plus awk, no
 * Node. Measured on macOS: a plain command 4.6 ms in all (+0.2 ms over `sh -c cat`), one that
 * mentions a wait or a status tool ~11 ms (date, awk). Fails open: any doubt prints `{}`.
 *
 * Scope: only when Aster launched the session (a pane key, a structured session id or a terminal
 * handle in the env) and `ASTER_POLL_GUARD` is not `0`; Aster sets that from a user setting.
 * `ASTER_POLL_GUARD_STATE` overrides the repeat-counter file (tests).
 */
export function getClaudePollGuardScript(cliName: string = CLI_NAME): string {
  return `#!/bin/sh
# Aster poll guard (PreToolUse, Bash). Steers an Aster-launched Claude away from waiting on jobs by
# sleeping or polling: every poll re-reads the whole conversation. Fails open: on any doubt it
# prints {} and the command runs as usual. Escape hatch: the comment \`# aster: allow-wait\`.
payload=$(${POSIX_HOOK_STDIN_READER})
allow() {
  printf '{}\\n'
  exit 0
}
[ "$ASTER_POLL_GUARD" = "0" ] && allow
[ -n "$ORCA_PANE_KEY$ORCA_AGENT_SESSION_ID$ORCA_TERMINAL_HANDLE" ] || allow
case $payload in
  *'# aster: allow-wait'*) allow ;;
  *sleep*|*watch*|*tail*|*squeue*|*sacct*|*scontrol*|*nvidia-smi*) ;;
  *) allow ;;
esac
now=$(date +%s 2>/dev/null) || allow
state=$ASTER_POLL_GUARD_STATE
if [ -z "$state" ]; then
  cache=$XDG_CACHE_HOME
  [ -n "$cache" ] || cache=$HOME/.cache
  [ -n "$HOME$XDG_CACHE_HOME" ] || cache=/tmp
  state=$cache/aster/poll-guard.tsv
fi
mkdir -p "$(dirname "$state")" 2>/dev/null
tmp=$state.$$
decision=$(printf '%s' "$payload" | awk -v now="$now" -v state="$state" -v tmp="$tmp" -v cli=${quotePosixShell(cliName)} '
function jvalue(src, key,    p, i, n, c, out) {
  p = index(src, "\\"" key "\\"")
  if (!p) return ""
  i = p + length(key) + 2
  n = length(src)
  while (i <= n && index(" \\t\\r\\n:", substr(src, i, 1))) i++
  if (substr(src, i, 1) != "\\"") return ""
  out = ""
  for (i++; i <= n && i < p + 40000; i++) {
    c = substr(src, i, 1)
    if (c == "\\\\") {
      i++
      c = substr(src, i, 1)
      if (c == "n" || c == "r") out = out "\\n"
      else if (c == "t") out = out " "
      else if (c == "u") { out = out "?"; i += 4 }
      else out = out c
    } else if (c == "\\"") {
      return out
    } else {
      out = out c
    }
  }
  return out
}
# Heredoc bodies are file contents, not commands.
function strip_heredocs(text,    lines, n, k, out, delim, line, rest, t) {
  n = split(text, lines, "\\n")
  out = ""
  delim = ""
  for (k = 1; k <= n; k++) {
    line = lines[k]
    if (delim != "") {
      t = line
      gsub(/^[ \\t]+|[ \\t]+$/, "", t)
      if (t == delim) delim = ""
      continue
    }
    out = out line "\\n"
    if (match(line, /<<-?[ \\t]*["'"'"'\\\\]?[A-Za-z_][A-Za-z0-9_]*/) && substr(line, RSTART + 2, 1) != "<" && (RSTART == 1 || substr(line, RSTART - 1, 1) != "<")) {
      rest = substr(line, RSTART + 2, RLENGTH - 2)
      gsub(/^-|[ \\t"'"'"'\\\\]/, "", rest)
      delim = rest
    }
  }
  return out
}
function seconds(arg,    unit, value) {
  gsub(/["'"'"']/, "", arg)
  if (arg == "infinity" || arg == "inf") return 1000000
  if (!match(arg, /^[0-9]*\\.?[0-9]+[smhd]?$/)) return 0
  unit = substr(arg, length(arg), 1)
  value = arg + 0
  if (unit == "m") return value * 60
  if (unit == "h") return value * 3600
  if (unit == "d") return value * 86400
  return value
}
function logish(arg) {
  return arg ~ /(\\.log|\\.out|\\.err)(\\.[0-9]+)?$/ || arg ~ /(^|\\/)logs?\\// || arg ~ /slurm-/
}
function jobid_from(words, n,    k) {
  for (k = 1; k <= n; k++) {
    if ((words[k] == "-j" || words[k] == "--jobs" || words[k] == "--job" || words[k] == "job") && words[k + 1] ~ /^[0-9]+(_[0-9]+)?$/) return words[k + 1]
    if (words[k] ~ /^(-j|--jobs?=)[0-9]+(_[0-9]+)?$/) { sub(/^(-j|--jobs?=)/, "", words[k]); return words[k] }
  }
  return ""
}
# One simple command: drop wrappers, then classify the command word.
function classify(segment,    words, n, k, w, cmd, timed, total, found, follow, file, rest, m) {
  n = split(segment, words, /[ \\t]+/)
  k = 1
  timed = 0
  while (k <= n) {
    w = words[k]
    gsub(/^["'"'"']+|["'"'"']+$/, "", w)
    words[k] = w
    if (w == "") { k++; continue }
    if (w ~ /^[A-Za-z_][A-Za-z0-9_]*=/) { k++; continue }
    if (w == "while" || w == "until" || w == "for") { loop = 1; k++; continue }
    if (w == "do" || w == "then" || w == "else" || w == "elif" || w == "if" || w == "!" || w == "time" || w == "nohup" || w == "exec" || w == "command" || w == "builtin" || w == "sudo" || w == "env" || w == "nice") { k++; continue }
    if (w == "timeout") {
      timed = 1
      k++
      while (k <= n && words[k] ~ /^-/) { if (words[k] == "-s" || words[k] == "-k") k++; k++ }
      k++
      continue
    }
    if (w == "ssh") {
      k++
      while (k <= n && words[k] ~ /^-/) { if (words[k] ~ /^-[opiJlFEbcDLRWS]$/) k++; k++ }
      k++
      continue
    }
    break
  }
  if (k > n) return
  cmd = words[k]
  sub(/.*\\//, "", cmd)
  if (cmd == "sleep") {
    sleeps_any = 1
    for (m = k + 1; m <= n; m++) slept += seconds(words[m])
    return
  }
  if (cmd == "watch") { blocking = "watch"; return }
  if (cmd == "squeue" || cmd == "sacct" || cmd == "nvidia-smi") {
    status = 1
    if (job == "") job = jobid_from(words, n)
    return
  }
  if (cmd == "scontrol") {
    rest = " " segment " "
    if (rest ~ /[ \\t]show[ \\t]+jobs?[ \\t]/ || rest ~ /[ \\t]show[ \\t]+jobs?$/) {
      status = 1
      if (job == "") job = jobid_from(words, n)
    }
    return
  }
  if (cmd == "tail") {
    follow = 0
    file = 0
    for (m = k + 1; m <= n; m++) {
      w = words[m]
      gsub(/^["'"'"']+|["'"'"']+$/, "", w)
      if (w ~ /^--follow/ || (w ~ /^-[A-Za-z]*[fF][A-Za-z0-9]*$/ && w !~ /^-[nc][0-9]/)) follow = 1
      else if (w ~ /^-/ || w ~ /^\\+?[0-9]+$/) continue
      else if (logish(w)) file = 1
    }
    if (follow && !timed) blocking = "tail -f"
    if (file || follow) status = 1
  }
}
{ src = src $0 "\\n" }
END {
  cmd = strip_heredocs(jvalue(src, "command"))
  if (cmd == "" || index(cmd, "# aster: allow-wait")) { print "{}"; exit 0 }
  session = jvalue(src, "session_id")
  loop = 0; slept = 0; sleeps_any = 0; blocking = ""; status = 0; job = ""
  gsub(/\\$\\(|\`|&&|\\|\\||[;|&(){}\\n]/, "\\n", cmd)
  nseg = split(cmd, segments, "\\n")
  for (s = 1; s <= nseg; s++) classify(segments[s])
  if (job == "") job = "<job-id>"
  watch_job = "\`" cli " research watch --job " job " --on exit\` (plain SLURM job; add --server <name> for another host)"
  watch_run = "\`" cli " research watch --run <exp>/<run> --on exit\` (harness Run)"
  tail_text = ", then end your turn. Aster wakes you with the result. Do not start heartbeat or sleep loops."
  reason = ""
  if (blocking == "" && slept >= 60) blocking = "sleep"
  if (blocking == "" && loop && sleeps_any) blocking = "sleep loop"
  if (blocking != "") {
    reason = "Aster: do not wait with " blocking "; every poll re-reads this whole conversation. Create a watch with " watch_job " or " watch_run tail_text
  } else if (status && session != "") {
    recent = 0
    kept = 0
    while ((getline line < state) > 0) {
      split(line, f, "\\t")
      if (f[2] + 0 > now - 600 && kept < 500) {
        keep[++kept] = line
        if (f[1] == session) recent++
      }
    }
    close(state)
    if (recent >= 2) {
      reason = "Aster: this is a 3rd job/log status check within 10 min; each re-reads this whole conversation. Create a watch with " watch_job " or " watch_run tail_text " The comment # aster: allow-wait is only for a one-off check while debugging, never for waiting. If a message says watch delivery failed, or the user says nothing happened, check \`" cli " research watch list\` and the job state once, then continue."
    } else {
      for (k = 1; k <= kept; k++) print keep[k] > tmp
      print session "\\t" now > tmp
      close(tmp)
    }
  }
  if (reason == "") { print "{}"; exit 0 }
  gsub(/["\\\\]/, "", reason)
  printf "{\\"hookSpecificOutput\\":{\\"hookEventName\\":\\"PreToolUse\\",\\"permissionDecision\\":\\"deny\\",\\"permissionDecisionReason\\":\\"%s\\"}}\\n", reason
}' 2>/dev/null)
[ -f "$tmp" ] && { mv -f "$tmp" "$state" 2>/dev/null || rm -f "$tmp" 2>/dev/null; }
case $decision in
  '{'*) printf '%s\\n' "$decision" ;;
  *) printf '{}\\n' ;;
esac
exit 0
`
}
