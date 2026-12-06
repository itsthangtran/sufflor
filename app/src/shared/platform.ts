export type HelperKind = 'system' | 'audio' | 'mcp' | 'whisper' | 'parakeet'
/** The native helper programs packaged in resources/bin. */
export function helperFile(kind: HelperKind): string {
  return { system: 'yogurt-mac', audio: 'yogurt-audio', mcp: 'yogurt-mcp', whisper: 'whisper-server', parakeet: 'parakeet-server' }[kind]
}
