import { create } from 'zustand'

/** Whether the Servers sheet is open; the header menu opens it, anything can. */
export const usePhoneServersSheet = create<{
  open: boolean
  setOpen: (open: boolean) => void
}>((set) => ({ open: false, setOpen: (open) => set({ open }) }))

export function openPhoneServersSheet(): void {
  usePhoneServersSheet.getState().setOpen(true)
}
