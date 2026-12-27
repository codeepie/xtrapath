import { memo, useMemo } from 'react'
import { mathToLatex, renderLatex } from './latex.ts'

export interface MathViewProps {
  text?: string
  latex?: string
  displayMode?: boolean
  className?: string
  onClick?: () => void
}

/**
 * React component for rendering formatted LaTeX mathematical equations with KaTeX.
 */
export const MathView = memo(function MathView({ text, latex, displayMode = false, className = '', onClick }: MathViewProps) {
  const renderedHtml = useMemo(() => {
    const mathCode = latex !== undefined ? latex : text ? mathToLatex(text) : ''
    if (!mathCode) return ''
    return renderLatex(mathCode, displayMode)
  }, [text, latex, displayMode])

  if (!renderedHtml) return null

  return (
    <span
      className={`math-rendered-view ${className}`}
      dangerouslySetInnerHTML={{ __html: renderedHtml }}
      onClick={onClick}
    />
  )
})

