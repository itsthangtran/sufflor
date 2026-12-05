import { useLayoutEffect, useRef, useState } from 'react'
import type { Card, TraceStep } from '../../../shared/agent'
import { curve, layout } from './traceLayout'

const KIND: Record<TraceStep['kind'], string> = { subagent: 'Scout', tool: 'Tool', result: 'Result', error: 'Error', run: 'Run' }

/** the card's own branch: a node on the left, curves to each step the agent ran */
export function AgentTrace({ card }: { card: Card }) {
  const box = useRef<HTMLDivElement>(null)
  const dot = useRef<HTMLSpanElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const [links, setLinks] = useState<string[]>([])
  const rows = layout(card.trace)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      if (!dot.current || !list.current) return
      const b = el.getBoundingClientRect()
      const d = dot.current.getBoundingClientRect()
      const x1 = d.left + d.width / 2 - b.left
      const y1 = d.top + d.height / 2 - b.top
      setLinks([...list.current.children].map((li) => {
        const r = li.getBoundingClientRect()
        return curve(x1, y1, r.left - b.left, r.top + r.height / 2 - b.top)
      }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [card.trace])

  if (!card.trace.length) return <div data-testid="agent-trace" className="agent-trace-empty text-[12px] text-muted">No steps recorded</div>
  return (
    <div data-testid="agent-trace" className="agent-trace">
      <p className="agent-trace-caption text-[11px] text-muted">Steps the agent ran, from its own events</p>
      <div ref={box} className="agent-trace-grid">
        <div className="agent-trace-node">
          <span className="text-[12px]">{card.topic}</span>
          <span ref={dot} className="agent-trace-dot" />
        </div>
        <ol ref={list} className="agent-trace-steps">
          {rows.map(({ step, depth }) => (
            <li key={step.id} data-testid="agent-trace-step" data-kind={step.kind} style={{ marginInlineStart: depth * 12 }}>
              <span className="agent-trace-kind">{KIND[step.kind]}</span>
              <span className="agent-trace-label" title={step.label}>{step.label}</span>
            </li>
          ))}
        </ol>
        <svg aria-hidden="true" className="agent-trace-links">
          {links.map((d, i) => <path key={i} data-testid="agent-trace-link" d={d} />)}
        </svg>
      </div>
    </div>
  )
}
