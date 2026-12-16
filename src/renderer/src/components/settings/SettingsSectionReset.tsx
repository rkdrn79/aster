import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useChatPaperMode } from '@/features/research/research-chat-papers-mode'
import { useReadingLanguage } from '@/features/research/research-reading-language'
import { getIntlLocale, translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { planSectionReset, sectionHasDefaults } from './settings-section-defaults'

function listText(labels: readonly string[]): string {
  return new Intl.ListFormat(getIntlLocale(), { style: 'long', type: 'conjunction' }).format(labels)
}

/**
 * "Reset to defaults" in a Settings section's header. Quiet until something in the section
 * differs from how Aster ships; then it asks, resets, and offers Undo.
 */
export function SettingsSectionReset({
  sectionId,
  title
}: {
  sectionId: string
  title: string
}): React.JSX.Element | null {
  const settings = useAppStore((state) => state.settings)
  const updateSettings = useAppStore((state) => state.updateSettings)
  const [asking, setAsking] = useState(false)
  // Why: these two live on this device, so only their own hooks re-render the button when one changes.
  useReadingLanguage()
  useChatPaperMode()
  const plan =
    settings && sectionHasDefaults(sectionId)
      ? planSectionReset(sectionId, settings, updateSettings)
      : null
  if (!plan) {
    return null
  }
  async function confirmReset(): Promise<void> {
    if (!plan) {
      return
    }
    setAsking(false)
    await plan.reset()
    const { undo } = plan
    toast.success(
      translate('settings.resetDefaults.done', '{{section}} is back to its defaults', {
        section: title
      }),
      {
        action: {
          label: translate('settings.resetDefaults.undo', 'Undo'),
          onClick: () => {
            void undo()
          }
        }
      }
    )
  }
  return (
    <>
      <Button type="button" variant="quiet" size="sm" onClick={() => setAsking(true)}>
        <RotateCcw aria-hidden />
        {translate('settings.resetDefaults.button', 'Reset to defaults')}
      </Button>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent size="compact">
          <DialogHeader>
            <DialogTitle>
              {translate('settings.resetDefaults.title', 'Reset {{section}} to defaults?', {
                section: title
              })}
            </DialogTitle>
            <DialogDescription>
              {translate(
                'settings.resetDefaults.description',
                'This puts {{items}} back to how Aster ships. Everything else in {{section}} stays as it is, and you can undo it right after.',
                { items: listText(plan.labels), section: title }
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              {translate('settings.resetDefaults.cancel', 'Cancel')}
            </Button>
            <Button onClick={() => void confirmReset()}>
              {translate('settings.resetDefaults.confirm', 'Reset')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
