#!/bin/zsh
set -euo pipefail

# Links Aster's research skills into the user's agent skill directories, and removes the links of
# retired skills. The packages in skills/ are generated from src/research-harness (SKILL.md,
# references/ and agents/openai.yaml), so linking them gives Claude, Codex and Gemini the same set.

repo_root="${0:A:h:h:h}"
harness_source="$repo_root/src/research-harness"
packages_root="$repo_root/skills"
agents_root="$HOME/.agents/skills"
claude_root="$HOME/.claude/skills"
skill_names=(
  aster-core aster-experiment-design aster-runs aster-analysis aster-review aster-debug
  aster-writing aster-literature aster-rebuttal aster-figures aster-research-loop aster-research-adopt
  aster-orchestration aster-coding
)
retired_names=(aster-research-track aster-gpu aster-research-start aster-research-verify)

if [[ ! -f "$harness_source/cli.mjs" ]]; then
  print -u2 -- "Missing research harness in $harness_source"
  exit 1
fi
for skill_name in $skill_names; do
  if [[ ! -f "$packages_root/$skill_name/SKILL.md" ]]; then
    print -u2 -- "Missing skill package: $packages_root/$skill_name (run node config/scripts/generate-bundled-skill-guides.mjs --write)"
    exit 1
  fi
done

link_skill() {
  local link_path="$1" target="$2"
  if [[ -e "$link_path" && ! -L "$link_path" ]]; then
    print -u2 -- "Refusing to replace a skill that is not a link: $link_path"
    exit 1
  fi
  ln -sfn "$target" "$link_path"
  print -- "Linked $link_path -> $target"
}

remove_retired_link() {
  local link_path="$1"
  if [[ -L "$link_path" ]]; then
    rm "$link_path"
    print -- "Removed retired link $link_path"
  elif [[ -e "$link_path" ]]; then
    print -u2 -- "Left retired skill in place (not a link): $link_path"
  fi
}

mkdir -p "$agents_root" "$claude_root"
for skill_name in $skill_names; do
  link_skill "$agents_root/$skill_name" "$packages_root/$skill_name"
  # Why relative: mirrors how `skills add` links Claude to the shared ~/.agents copy.
  link_skill "$claude_root/$skill_name" "../../.agents/skills/$skill_name"
done
for skill_name in $retired_names; do
  remove_retired_link "$claude_root/$skill_name"
  remove_retired_link "$agents_root/$skill_name"
done
