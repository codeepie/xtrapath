import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Sparkles, Check, Plus, Square, RefreshCw, Trash2, CircleHelp } from 'lucide-react'
import { parseAiReply, type AiReply, type ChatMessage } from './ai'
import { tablePoints, tableSymbols } from './data'
import type { Workspace } from './workspace'
import { MathView } from './MathView'

interface Message extends ChatMessage { id: string; suggestions?: string[]; applied?: boolean; demo?: boolean }
type Connection = 'checking' | 'ready' | 'unconfigured' | 'unavailable'

async function readConnection(): Promise<Connection> {
  try {
    const response = await fetch('/api/ai/status', { signal: AbortSignal.timeout(8000) })
    if (!response.ok) return 'unavailable'
    const data: unknown = await response.json()
    if (!data || typeof data !== 'object' || !('configured' in data) || typeof data.configured !== 'boolean') return 'unavailable'
    return data.configured ? 'ready' : 'unconfigured'
  } catch { return 'unavailable' }
}

export function ChatPanel({ workspace, onApply }: { workspace: Workspace; onApply: (expressions: string[]) => string | null; onDemoStart?: () => void }) {
  const [connection, setConnection] = useState<Connection>('checking')
  const [messages, setMessages] = useState<Message[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [setup, setSetup] = useState(false)
  const [demoActive, setDemoActive] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  const checkConnection = async () => {
    setConnection('checking')
    setConnection(await readConnection())
  }
  useEffect(() => {
    let active = true
    void readConnection().then(value => { if (active) setConnection(value) })
    return () => { active = false; controller.current?.abort() }
  }, [])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [messages, busy, error])

  const send = async (text: string) => {
    const content = text.trim()
    if (!content || busy || connection !== 'ready') return
    const user: Message = { id: crypto.randomUUID(), role: 'user', content }
    const conversation = [...(demoActive ? [] : messages), user]
    // Dismiss the phone keyboard only after the submit click has completed.
    if (window.matchMedia('(max-width: 767px)').matches) {
      input.current?.blur()
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    }
    setDemoActive(false); setMessages(conversation); setDraft(''); setError(''); setBusy(true)
    const abort = new AbortController()
    controller.current = abort
    const timeout = setTimeout(() => abort.abort('timeout'), 45000)
    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: abort.signal,
        body: JSON.stringify({
          messages: conversation.slice(-12).map(m => ({ role: m.role, content: m.suggestions?.length ? JSON.stringify({ reply: m.content, expressions: m.suggestions }) : m.content })),
          context: { expressions: workspace.expressions.map(e => ({ text: e.text, visible: e.visible })), parameters: workspace.parameters, dimension: workspace.dimension ?? '2d', ...(workspace.tables?.length ? { tables: workspace.tables.map(table => { const points = tablePoints(table); return { name: table.name, points: points.slice(0, 50), totalPoints: points.length, fit: table.fit } }) } : {}) },
        }),
      })
      const data: unknown = await response.json()
      if (!response.ok) {
        if (response.status === 503 && data && typeof data === 'object' && 'code' in data && data.code === 'AI_NOT_CONFIGURED') setConnection('unconfigured')
        throw Error(data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' ? data.error : 'The AI request failed. Please try again.')
      }
      const answer: AiReply = parseAiReply(data, workspace.parameters, workspace.expressions.map(e => e.text), tableSymbols(workspace.tables ?? []))
      setMessages(current => [...current, { id: crypto.randomUUID(), role: 'assistant', content: answer.reply, suggestions: answer.expressions }])
    } catch (reason) {
      setMessages(current => current.filter(m => m.id !== user.id))
      setDraft(content)
      setError(abort.signal.aborted ? abort.signal.reason === 'timeout' ? 'The request timed out. Your prompt is ready to retry.' : 'Request stopped. Your prompt is ready to retry.' : reason instanceof Error ? reason.message : 'Could not connect. Please try again.')
    } finally { clearTimeout(timeout); setBusy(false); controller.current = null }
  }
  const apply = (message: Message) => {
    const result = onApply(message.suggestions ?? [])
    if (result) { setError(result); return }
    setError('')
    setMessages(current => current.map(m => m.id === message.id ? { ...m, applied: true } : m))
  }

  return <section className="chat-panel" aria-label="AI graph assistant">
    <div className="chat-connection"><span className={`connection-dot ${connection}`} /><span>{connection === 'ready' ? 'AI configured · ready to chat' : connection === 'checking' ? 'Checking connection…' : connection === 'unconfigured' ? 'Connect an AI provider to start' : 'AI server unavailable'}</span><button className="icon-button" title="Check AI connection" onClick={checkConnection}><RefreshCw size={13} /></button><button className="icon-button" title="AI setup help" aria-expanded={setup} onClick={() => setSetup(!setup)}><CircleHelp size={15} /></button></div>
    <div className="chat-messages" role="log" aria-label="Chat messages" aria-live="polite">
      {(setup || connection === 'unconfigured' || connection === 'unavailable') && !demoActive && <div className="ai-setup"><strong>{connection === 'unavailable' ? 'Start the app server' : 'Connect your AI'}</strong><p>AI chat uses a server-side AI connection (<code>GEMINI_API_KEY</code> or <code>OPENAI_API_KEY</code>). Configure it on the server, then restart the app. Never paste your key into chat.</p><p>Setup instructions are in the project README. Manual mode works without AI.</p></div>}
      {demoActive && <div className="demo-banner" role="note"><Sparkles size={14} /><span><strong>Sample conversation</strong> · local preview, no AI request</span><button onClick={() => { setDemoActive(false); setMessages([]) }}>Exit preview</button></div>}
      {messages.map(message => <article key={message.id} className={`chat-message ${message.role} ${message.demo ? 'demo-message' : ''}`}><span className="message-author">{message.role === 'user' ? message.demo ? 'YOU · SAMPLE' : 'YOU' : <><Sparkles size={11} /> {message.demo ? 'XTRAGRAPH AI · SAMPLE' : 'XTRAGRAPH AI'}</>}</span><p>{message.content}</p>{!!message.suggestions?.length && <div className="suggestion-card">{message.suggestions.map((expression, i) => <div className="suggested-equation" key={i}><MathView text={expression} /><span className="raw-tex">{expression}</span></div>)}<button disabled={message.applied} onClick={() => apply(message)}>{message.applied ? <><Check size={14} /> Added to graph</> : <><Plus size={14} /> Add {message.suggestions.length === 1 ? 'to graph' : `${message.suggestions.length} expressions`}</>}</button></div>}</article>)}
      {busy && <div className="thinking" role="status"><Sparkles size={13} /><span>Thinking about your graph</span><span className="thinking-dots">•••</span></div>}
      {error && <div className="chat-error" role="alert">{error}</div>}<div ref={end} />
    </div>
    <div className="chat-composer"><div className="chat-context"><span /><button className="icon-button" title="Clear conversation" disabled={busy || !messages.length} onClick={() => { setMessages([]); setDemoActive(false); setError('') }}><Trash2 size={13} /></button></div><form onSubmit={event => { event.preventDefault(); void send(draft) }}><textarea ref={input} aria-label="Message AI assistant" placeholder={connection === 'ready' ? 'What would you like to graph?' : 'Connect AI to start a conversation…'} value={draft} maxLength={2000} rows={3} disabled={connection !== 'ready' || busy} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(draft) } }} /><div className="composer-actions"><span>Shift + Enter for a new line</span><button type="button" className="mobile-compose-done" onClick={event => { input.current?.blur(); event.currentTarget.blur() }}>Done</button>{busy ? <button type="button" className="send-message" title="Stop generating" onClick={() => controller.current?.abort()}><Square size={13} /></button> : <button className="send-message" title="Send message" disabled={!draft.trim() || connection !== 'ready'}><ArrowUp size={18} /></button>}</div></form><p className="ai-disclaimer">AI can make mistakes. Review equations before adding.<br />{demoActive ? connection === 'ready' ? 'This sample is local; your own prompts are sent to the server AI.' : 'This sample is local. Connect AI to send your own prompts.' : connection === 'ready' ? 'Prompts and graph context are sent to the server AI.' : 'Sample preview is local. Connect AI before sending prompts.'}</p></div>
  </section>
}
