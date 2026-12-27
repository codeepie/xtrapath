import { useMemo, useState } from 'react'
import { Activity, Plus, Table2, X } from 'lucide-react'
import { cellNumber, fitTypes, maxRows, maxTables, parseCsv, regress, tablePoints, type DataTable, type FitType } from './data'
import { colors, type Workspace } from './workspace'

interface Props {
  tables: DataTable[]
  edit: (update: (workspace: Workspace) => Workspace, group?: string) => void
  onAddEquation: (text: string, color: string) => void
  canAddEquation: boolean
}
export function TablePanel({ tables, edit, onAddEquation, canAddEquation }: Props) {
  const update = (id: string, change: (table: DataTable) => DataTable, group?: string) => edit(w => ({ ...w, tables: (w.tables ?? []).map(table => table.id === id ? change(table) : table) }), group)
  return <section className="data-panel" aria-label="Data tables">
    <div className="data-heading"><span><Table2 size={15} /> Data & regression</span><button className="icon-button" title="Add data table" disabled={tables.length >= maxTables} onClick={() => edit(w => ({ ...w, tables: [...(w.tables ?? []), { id: crypto.randomUUID(), name: `Table ${tables.length + 1}`, color: colors[(tables.length + 2) % colors.length], visible: true, fit: 'none', rows: [{ x: '0', y: '1' }, { x: '1', y: '3' }, { x: '2', y: '5' }] }] }))}><Plus size={17} /></button></div>
    {!tables.length && <p className="math-muted">Plot points, import two-column CSV, and fit a curve.</p>}
    {tables.map((table, index) => <TableEditor key={table.id} table={table} number={index + 1} onChange={(change, group) => update(table.id, change, group)} onRemove={() => edit(w => ({ ...w, tables: (w.tables ?? []).filter(t => t.id !== table.id) }))} onAddEquation={onAddEquation} canAddEquation={canAddEquation} />)}
  </section>
}

function TableEditor({ table, number, onChange, onRemove, onAddEquation, canAddEquation }: {
  table: DataTable; number: number; onChange: (change: (table: DataTable) => DataTable, group?: string) => void
  onRemove: () => void; onAddEquation: Props['onAddEquation']; canAddEquation: boolean
}) {
  const [csv, setCsv] = useState(''), [error, setError] = useState('')
  const points = useMemo(() => tablePoints(table), [table])
  const result = useMemo(() => { try { return { fit: regress(points, table.fit), error: '' } } catch (e) { return { fit: null, error: e instanceof Error ? e.message : 'Cannot fit these points.' } } }, [points, table.fit])
  const importRows = (text: string) => {
    try { const rows = parseCsv(text); onChange(t => ({ ...t, rows })); setCsv(''); setError('') } catch (e) { setError(e instanceof Error ? e.message : 'Invalid CSV.') }
  }
  return <details className="data-table" open>
    <summary>{table.name || `Table ${number}`}<span>{points.length} points</span></summary>
    <div className="table-toolbar"><button className="table-visibility" aria-label={`${table.visible ? 'Hide' : 'Show'} table ${number}`} aria-pressed={table.visible} style={{ color: table.color }} onClick={() => onChange(t => ({ ...t, visible: !t.visible }))}><Activity size={17} /></button><input aria-label={`Table name ${number}`} value={table.name} maxLength={80} onChange={e => onChange(t => ({ ...t, name: e.target.value }), `table-name:${table.id}`)} /><button className="icon-button" title={`Delete table ${number}`} onClick={onRemove}><X size={16} /></button></div>
    <div className="table-scroll"><table><thead><tr><th scope="col">x_{number}</th><th scope="col">y_{number}</th><th scope="col"><span className="visually-hidden">Remove row</span></th></tr></thead><tbody>{table.rows.map((row, index) => <tr key={index}>{(['x', 'y'] as const).map(axis => <td key={axis}><input aria-label={`Table ${number} ${axis} row ${index + 1}`} inputMode="decimal" value={row[axis]} maxLength={32} aria-invalid={!!row[axis].trim() && cellNumber(row[axis]) === null} onChange={e => onChange(t => ({ ...t, rows: t.rows.map((r, i) => i === index ? { ...r, [axis]: e.target.value } : r) }), `table:${table.id}:${index}:${axis}`)} /></td>)}<td><button className="icon-button" title={`Remove row ${index + 1} from table ${number}`} onClick={() => onChange(t => ({ ...t, rows: t.rows.filter((_, i) => i !== index) }))}><X size={13} /></button></td></tr>)}</tbody></table></div>
    <div className="table-row-actions"><button onClick={() => onChange(t => ({ ...t, rows: [...t.rows, { x: '', y: '' }] }))} disabled={table.rows.length >= maxRows}><Plus size={13} /> Add row</button><span>{points.length}/{table.rows.length} valid pairs</span></div>
    <p className="math-muted">Use x_{number} and y_{number} as lists: mean(y_{number}), (x_{number}, y_{number}). Incomplete/invalid pairs are excluded.</p>
    <label className="fit-select">Regression<select aria-label={`Regression for table ${number}`} value={table.fit} onChange={e => onChange(t => ({ ...t, fit: e.target.value as FitType }))}>{fitTypes.map(type => <option key={type} value={type}>{type === 'none' ? 'No fit' : `${type[0].toUpperCase()}${type.slice(1)}`}</option>)}</select></label>
    {result.error && <p role="alert" className="math-error">{result.error}</p>}
    {result.fit && <div className="regression-result"><output aria-label={`Regression result for table ${number}`}>R² = {result.fit.rSquared === null ? 'undefined (constant y)' : Number(result.fit.rSquared.toPrecision(7))}<br /><span>{result.fit.equation}</span></output><button disabled={!canAddEquation} onClick={() => onAddEquation(result.fit!.equation, table.color)}>Add fit equation</button><p className="math-muted">Least-squares fit; R² is measured on the original y values. Exponential/power fits use log-transformed least squares.</p></div>}
    <details className="csv-import"><summary>Import CSV / paste data</summary><textarea aria-label={`CSV data for table ${number}`} rows={4} placeholder={'x,y\n0,1\n1,3\n2,5'} maxLength={65536} value={csv} onChange={e => setCsv(e.target.value)} /><button onClick={() => importRows(csv)}>Replace rows with CSV</button><label className="csv-file">Choose CSV file<input aria-label={`CSV file for table ${number}`} type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values,text/plain" onChange={async e => {
      const file = e.target.files?.[0]; e.target.value = ''
      if (!file) return
      if (file.size > 65536) { setError('CSV must be smaller than 64 KB.'); return }
      try { importRows(await file.text()) } catch { setError('Could not read this file.') }
    }} /></label></details>
    {error && <p role="alert" className="math-error">{error}</p>}
  </details>
}
