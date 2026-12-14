import { PRODUCT_NAME } from './product-brand'
export const SKILL_INSTALL_CAPABILITY = 'skills.install.v1' as const
export const SKILL_INSTALL_RESULT_V2_CAPABILITY = 'skills.install-result.v2' as const
export const SKILL_INSTALL_CANCEL_CAPABILITY = 'skills.install-cancel.v1' as const
export const SKILL_UPLOAD_CAPABILITY = 'skills.upload.v1' as const
export const SKILL_MANAGEMENT_CAPABILITY = 'skills.manage.v1' as const
export const SKILL_BUNDLE_INSTALL_CAPABILITY = 'skills.install.bundle.v1' as const
export const SKILL_INSTALL_PROGRESS_CAPABILITY = 'skills.install-progress.v1' as const
/** Why: the install request schema is strict, so a host that predates the agent
 *  picker rejects the whole request rather than ignoring the new field. */
export const SKILL_INSTALL_PROVIDERS_CAPABILITY = 'skills.install-providers.v1' as const

export const SKILL_INSTALL_UPDATE_REQUIRED_MESSAGE = `Update ${PRODUCT_NAME} on the selected machine to install shared skills.`

/** Why capability-gated rather than Rule 1: `skills.delete` is a new RPC method,
 *  and an old host answers method-not-found, which surfaces as an unexplained
 *  failure instead of a disabled action with a reason. */
export const SKILL_DELETE_CAPABILITY = 'skills.delete.v1' as const

export const SKILL_DELETE_UPDATE_REQUIRED_MESSAGE = `Update ${PRODUCT_NAME} on the selected machine to delete skills.`

/** Why: a host advertising it installs Aster's own skills into ~/.claude/skills and ~/.agents/skills
 *  when it starts, so a page prompt may open with `/aster-<skill>`; an older host would answer that
 *  call with "unknown skill" and drop the prompt. */
export const ASTER_SKILLS_DELIVERY_CAPABILITY = 'skills.aster-delivery.v1' as const

export const SKILL_RUNTIME_CAPABILITIES = [
  SKILL_INSTALL_CAPABILITY,
  ASTER_SKILLS_DELIVERY_CAPABILITY,
  SKILL_BUNDLE_INSTALL_CAPABILITY,
  SKILL_INSTALL_CANCEL_CAPABILITY,
  SKILL_INSTALL_PROGRESS_CAPABILITY,
  SKILL_INSTALL_RESULT_V2_CAPABILITY,
  SKILL_UPLOAD_CAPABILITY,
  SKILL_MANAGEMENT_CAPABILITY,
  SKILL_INSTALL_PROVIDERS_CAPABILITY,
  SKILL_DELETE_CAPABILITY
] as const
