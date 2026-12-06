export type ContextFolder = { id: string; name: string; context: string }

/**
 * The folder the meeting agent uses for a meeting: the pinned one, else the only folder of the meeting with a
 * context (the caller pins it), else the user chooses among the context folders, the meeting's own first.
 */
export function resolveAgentFolder(p: { pinned: string | null; meetingFolderIds: string[]; contextFolders: ContextFolder[] }): { folder: ContextFolder; pin: boolean } | { choose: { id: string; name: string }[] } {
  const pinned = p.contextFolders.find((f) => f.id === p.pinned)
  if (pinned) return { folder: pinned, pin: false }
  const own = p.contextFolders.filter((f) => p.meetingFolderIds.includes(f.id))
  if (own.length === 1) return { folder: own[0], pin: true }
  const others = p.contextFolders.filter((f) => !p.meetingFolderIds.includes(f.id))
  return { choose: [...own, ...others].map(({ id, name }) => ({ id, name })) }
}
