export const isApple = (userAgent: string) => /Mac|iPhone|iPad|iPod/.test(userAgent)

export const shortcutOf = (apple: boolean) =>
  apple ? { hint: '⌘K', keys: 'Meta+K' } : { hint: 'Ctrl K', keys: 'Control+K' }

// macOS binds Ctrl+K in text fields to delete to the end of the line, so on Apple only Cmd+K opens the search.
export const opensSearch = (
  event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>,
  apple: boolean,
) =>
  event.key.toLowerCase() === 'k'
  && !event.altKey
  && !event.shiftKey
  && (apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)
