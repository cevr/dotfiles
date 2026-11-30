#!/bin/sh
# Claude Code's state as a Program Status report (OSC 7501) to its own
# terminal, so Rex shows the session working, blocked or done in its tab
# header and session picker. Claude Code runs it on each hook event below,
# with the event's JSON on stdin; it writes one report to the controlling
# terminal (/dev/tty) and nothing else, and never fails the hook.
#
#   UserPromptSubmit, PostToolUse     working
#   PreToolUse AskUserQuestion        blocked kind=question
#   PermissionRequest                 blocked kind=permission ("Approve <tool>"),
#                                     kind=question for AskUserQuestion
#   Notification permission_prompt    blocked kind=permission
#   Notification elicitation_dialog   blocked kind=question
#   Stop                              done (a turn's result, not seen yet)
#   SessionStart                      idle
#   SessionEnd                        clear
#
# Outside a Rex pane (no TERM_PROGRAM=rex and no REX_SESSION) it writes
# nothing. The protocol:
# https://www.superlogical.com/rex/docs/build/program-status.md

input=$(cat 2>/dev/null) || input=""

[ "${TERM_PROGRAM:-}" = "rex" ] || [ -n "${REX_SESSION:-}" ] || exit 0

# The string value of a top-level JSON key whose value is a plain name.
field() {
  printf '%s' "$input" | tr -d '\n' | sed -n "s/.*\"$1\"[[:space:]]*:[[:space:]]*\"\([A-Za-z0-9_.:-]*\)\".*/\1/p"
}

b64() {
  printf '%s' "$1" | base64 | tr -d '\n'
}

event=$(field hook_event_name)
tool=$(field tool_name)
pairs=""
case "$event" in
  UserPromptSubmit | PostToolUse) pairs="state=working" ;;
  PreToolUse)
    [ "$tool" = "AskUserQuestion" ] || exit 0
    pairs="state=blocked:kind=question:msg=$(b64 "Question")"
    ;;
  PermissionRequest)
    case "$tool" in
      AskUserQuestion) pairs="state=blocked:kind=question:msg=$(b64 "Question")" ;;
      "") pairs="state=blocked:kind=permission:msg=$(b64 "Approval needed")" ;;
      *) pairs="state=blocked:kind=permission:msg=$(b64 "Approve $tool")" ;;
    esac
    ;;
  Notification)
    case "$(field notification_type)" in
      permission_prompt) pairs="state=blocked:kind=permission:msg=$(b64 "Approval needed")" ;;
      elicitation_dialog) pairs="state=blocked:kind=question:msg=$(b64 "Question")" ;;
      *) exit 0 ;;
    esac
    ;;
  Stop) pairs="state=done" ;;
  SessionStart) pairs="state=idle" ;;
  SessionEnd) printf '\033]7501;state=clear\033\\' 2>/dev/null >/dev/tty; exit 0 ;;
  *) exit 0 ;;
esac

{ printf '\033]7501;%s:app=claude-code\033\\' "$pairs" >/dev/tty; } 2>/dev/null
exit 0
