import type { TraceStep } from '../../../shared/agent'

/** steps as a tree, depth-first in event order; OMP can send a child before its parent, so this links by id, not by order */
export function layout(steps: TraceStep[]): { step: TraceStep; depth: number }[] {
  const ids = new Set(steps.map((s) => s.id))
  const children = new Map<string, TraceStep[]>()
  const roots: TraceStep[] = []
  for (const s of steps) {
    if (s.parentId && ids.has(s.parentId) && s.parentId !== s.id) children.set(s.parentId, [...(children.get(s.parentId) ?? []), s])
    else roots.push(s)
  }
  const out: { step: TraceStep; depth: number }[] = []
  const seen = new Set<TraceStep>()
  const walk = (s: TraceStep, depth: number) => {
    if (seen.has(s)) return
    seen.add(s)
    out.push({ step: s, depth })
    for (const c of children.get(s.id) ?? []) walk(c, depth + 1)
  }
  for (const r of roots) walk(r, 0)
  return out
}

const r = (n: number) => Math.round(n * 10) / 10

export function curve(x1: number, y1: number, x2: number, y2: number): string {
  const mx = r((x1 + x2) / 2)
  return `M ${r(x1)} ${r(y1)} C ${mx} ${r(y1)}, ${mx} ${r(y2)}, ${r(x2)} ${r(y2)}`
}
