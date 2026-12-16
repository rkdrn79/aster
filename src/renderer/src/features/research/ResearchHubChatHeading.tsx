/**
 * The hub's one header row: whose project, then the open chats as tabs and "+", then the shown
 * chat's own controls (branches, its menu). The agent and model that used to sit in a chip here
 * are in the shown tab's tooltip; the composer's model picker changes the model.
 */
export function ResearchHubChatHeading({
  projectName,
  tabs,
  actions
}: {
  projectName: string
  tabs: React.ReactNode
  actions: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3" data-research-hub-heading="">
      <h1
        className="max-w-[25%] shrink-0 truncate text-sm font-normal text-muted-foreground"
        title={projectName}
      >
        {projectName}
      </h1>
      <span aria-hidden className="h-4 w-px shrink-0 bg-border" />
      {tabs}
      <div className="ml-auto flex shrink-0 items-center gap-1">{actions}</div>
    </div>
  )
}
