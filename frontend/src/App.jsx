import { useEffect, useMemo, useState } from 'react'

const NAV = [
  { id: 'chat', label: 'Chat', icon: '◌', hint: 'Conversation' },
  { id: 'missions', label: 'Missions', icon: '⌘', hint: 'Execution graph' },
  { id: 'farm', label: 'Farm to Broker', icon: '⇢', hint: 'Plan / one task' },
  { id: 'freepool', label: 'FREEPOOL', icon: '◈', hint: 'Open capacity' },
  { id: 'workshop', label: 'Workshop', icon: '▦', hint: 'Project spaces' },
]

const PROJECTS = [
  { name: 'PEPPER', type: 'ORCHESTRATION SYSTEM', state: 'CORE WORKSPACE', accent: 'mint', description: 'Local-first mission routing, provider controls and evidence.' },
  { name: 'IRREGULAR', type: 'PRODUCT STUDIO', state: 'WORKSPACE PREVIEW', accent: 'violet', description: 'A project space reserved for the next build stream.' },
]

function Icon({ children, className = '' }) { return <span className={`icon ${className}`} aria-hidden="true">{children}</span> }

function displayValue(value) {
  if (value == null) return 'Not available'
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

function isRecord(value) { return value !== null && typeof value === 'object' && !Array.isArray(value) }
function asRecord(value) { return isRecord(value) ? value : {} }
function asArray(value) { return Array.isArray(value) ? value : [] }

function Badge({ children, tone = 'neutral' }) { return <span className={`badge badge-${tone}`}>{children}</span> }

function Status({ value }) {
  const normalized = String(value || 'UNKNOWN').toUpperCase()
  const tone = normalized.includes('AVAILABLE') || normalized === 'COMPLETED' || normalized === 'PASSED' ? 'good'
    : normalized.includes('FAILED') || normalized.includes('ESCALATION') || normalized === 'UNAVAILABLE' ? 'bad'
      : normalized.includes('QUEUED') || normalized.includes('BLOCKED') || normalized.includes('REVIEW') ? 'warn' : 'neutral'
  return <span className={`status status-${tone}`}><i />{normalized.replaceAll('_', ' ')}</span>
}

function Header({ title, eyebrow, connected, onRefresh, refreshing }) {
  return <header className="page-header">
    <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1></div>
    <div className="header-actions">
      <div className={`connection ${connected ? 'connected' : 'disconnected'}`}><span className="pulse-dot" />{connected ? 'BROKER CONNECTED' : 'BROKER OFFLINE'}</div>
      <button className="icon-button" onClick={onRefresh} disabled={refreshing} aria-label="Refresh Broker data" title="Refresh Broker data">↻</button>
      <div className="avatar-small">NH</div>
    </div>
  </header>
}

function Sidebar({ page, setPage, connected }) {
  return <aside className="sidebar">
    <div className="brand"><div className="brand-mark"><span /></div><div><div className="brand-name">NeilGPT</div><div className="brand-sub">PEPPER OPERATIONS</div></div></div>
    <div className="side-label">WORKSPACE</div>
    <nav>{NAV.map(item => <button key={item.id} className={`nav-item ${page === item.id ? 'active' : ''}`} onClick={() => setPage(item.id)}>
      <Icon>{item.icon}</Icon><span className="nav-copy"><strong>{item.label}</strong><small>{item.hint}</small></span>{page === item.id && <span className="nav-active" />}
    </button>)}</nav>
    <div className="sidebar-spacer" />
    <div className="rene-card">
      <div className="rene-orbit"><div className="rene-core">R</div><i /><b /></div>
      <div className="rene-overline">PRESENCE SYSTEM</div><strong>Renei</strong><p>Avatar and state layer reserved for a future phase.</p>
      <Badge>NOT ACTIVE</Badge>
    </div>
    <div className="sidebar-bottom"><span className={`mini-led ${connected ? 'on' : ''}`} />{connected ? 'Local Broker link' : 'Waiting for Broker'}<span className="version">PHASE 02</span></div>
  </aside>
}

function ExecutionStrip({ demo = false, provider, model, cost = 'LOCAL', validation = 'NOT RUN', review = 'NOT RUN', usage = 'NOT AVAILABLE' }) {
  return <div className="execution-strip">
    <div className="exec-provider"><span className={`provider-glyph ${cost.toLowerCase()}`}>✳</span><span><b>{provider || 'No provider'}</b><small>{model || 'Execution not performed'}</small></span></div>
    <Badge tone={cost === 'LOCAL' ? 'mint' : cost === 'FREE' ? 'blue' : 'amber'}>{cost}</Badge>
    <div className="exec-metric"><small>TOKEN USAGE</small><b>{usage}</b></div>
    <div className="exec-metric"><small>COST / CODEX EQUIVALENT</small><b>NOT AVAILABLE</b></div>
    <div className="exec-state"><small>VALIDATION</small><Status value={validation} /></div>
    <div className="exec-state"><small>REVIEW</small><Status value={review} /></div>
    {demo && <Badge tone="amber">DEMO</Badge>}
  </div>
}

function ChatPage({ providers, connected, submitChat }) {
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [progress, setProgress] = useState('IDLE')
  const [error, setError] = useState('')
  async function send(event) {
    event.preventDefault()
    const prompt = draft.trim()
    if (!prompt || sending || !connected) return
    setMessages(current => [...current, { role: 'user', text: prompt }])
    setDraft(''); setSending(true); setError(''); setProgress('REQUESTING_BROKER')
    try {
      const response = await submitChat(prompt, setProgress)
      const text = response.output || `Broker returned ${response.final_status || 'a result without text output'}. ${response.admission?.reason || response.escalation?.reason || ''}`.trim()
      setMessages(current => [...current, { role: 'assistant', text, response }])
    } catch (failure) { setError(failure.message || 'Broker chat request failed; no fallback provider was used.') }
    finally { setSending(false); setProgress('IDLE') }
  }
  return <div className="chat-layout">
    <section className="chat-main panel">
      <div className="chat-topline"><div><Badge tone="mint">PEPPER BROKER CHAT</Badge><span className="subtle"> · explicit request · no direct provider access</span></div><button className="quiet-button" onClick={() => setMessages([])} disabled={sending}>＋ New chat</button></div>
      <div className="thread-meta"><span className="thread-orb">✳</span><div><strong>Operations briefing</strong><small>NeilGPT → PEPPER Broker · cloud not authorized</small></div><span className="thread-date">TODAY</span></div>
      <div className="messages">
        {!messages.length && <div className="chat-welcome"><span className="thread-orb">✳</span><h2>Ask PEPPER.</h2><p>Your prompt uses Broker’s existing <code>run(Task)</code> API. Broker controls routing, validation, review and escalation. Token-by-token streaming is not available.</p></div>}
        {messages.map((message, index) => <div key={index} className={`message-row ${message.role}`}>
          <div className={`message-avatar ${message.role}`}>{message.role === 'assistant' ? 'N' : 'NH'}</div>
          <div className="message-body"><div className="message-byline"><strong>{message.role === 'assistant' ? 'NeilGPT · Broker result' : 'You'}</strong>{message.response && <Status value={message.response.final_status} />}</div>
            <div className="message-bubble">{message.text}</div>
            {message.response && !message.escalationDismissed && (message.response.escalation || ['PAID_APPROVAL_REQUIRED', 'FREE_CLOUD_REQUIRED', 'ESCALATION_RECOMMENDED'].includes(message.response.final_status)) && <div className="approval-card"><b>ESCALATION REQUEST</b><p>{message.response.escalation?.reason || message.response.final_status}</p><small>Approval or resource override is unavailable here. Broker approval gates remain authoritative; NeilGPT will not authorize scarce or paid execution.</small><div><button disabled>APPROVE ONCE · UNAVAILABLE</button><button disabled>KEEP LOCAL / FREE · UNAVAILABLE</button><button onClick={() => setMessages(current => current.map((item, messageIndex) => messageIndex === index ? { ...item, escalationDismissed: true } : item))}>DISMISS CARD · NO BROKER CHANGE</button></div></div>}
            {message.response && <>
              <ExecutionStrip
                provider={message.response.provider_id}
                model={message.response.model_id}
                cost={message.response.cost_class || 'UNKNOWN'}
                validation={message.response.validation_state}
                review={message.response.review?.status || 'NOT_PERFORMED'}
                usage={message.response.token_usage
                  ? `${message.response.token_usage.prompt_tokens ?? '—'} in / ${message.response.token_usage.completion_tokens ?? '—'} out`
                  : 'NOT AVAILABLE'}
              />
              <details className="chat-trace">
                <summary>BROKER TRACE · {message.response.request_id || 'RUN ID UNAVAILABLE'}</summary>
                <div className="trace-section">
                  <b>Routing</b>
                  {(message.response.routing || []).map((route, routeIndex) => (
                    <div key={routeIndex}>
                      <p>{route.reason || 'Broker route recorded'}</p>
                      <div>Candidates: {(route.candidates || []).join(', ') || 'none'}</div>
                      <div>Selected: {route.selected || 'none'}</div>
                      {(route.exclusions || []).map((item, i) => <p key={i}>{item.provider_id}: {item.reason}</p>)}
                    </div>
                  ))}
                  <b>Artifact mode</b><div>{message.response.artifact_mode || 'Not applicable / not recorded'}</div>
                  <b>Validation</b>
                  {(message.response.validation || []).map((item, i) => <div key={i}>{item.validator}: {item.status} {item.reason || ''}</div>)}
                  <b>Review</b><pre>{JSON.stringify(message.response.review || { status: 'NOT_PERFORMED' }, null, 2)}</pre>
                  <b>Escalation</b><pre>{JSON.stringify(message.response.escalation || null, null, 2)}</pre>
                  <b>Provenance</b><pre>{JSON.stringify(message.response.provenance, null, 2)}</pre>
                  <b>Cost / Codex equivalent</b><div>NOT AVAILABLE</div>
                </div>
              </details>
            </>}
          </div>
        </div>)}
        {sending && <div className="chat-progress" role="status"><span className="pulse-dot" /> Broker operation: {progress.replaceAll('_', ' ')}</div>}
      </div>
      {error && <div className="api-alert" role="alert">{error}</div>}
      <form className="composer" onSubmit={send}><button className="composer-plus" type="button" disabled>＋</button><input className="composer-input" value={draft} onChange={event => setDraft(event.target.value)} disabled={!connected || sending} placeholder={connected ? 'Message PEPPER Broker…' : 'BROKER DISCONNECTED · sending disabled'} aria-label="Message PEPPER Broker" /><button className="send-button" type="submit" disabled={!connected || sending || !draft.trim()} aria-label="Submit to Broker">{sending ? '…' : '↑'}</button></form>
      <div className="composer-foot"><span>{connected ? 'Explicit submit → Broker run(Task) · allow_cloud=false' : 'BROKER DISCONNECTED · execution disabled'}</span><span>NO DIRECT PROVIDER ACCESS</span></div>
    </section>
    <aside className="chat-rail">
      <div className="rail-heading"><div><div className="eyebrow">SYSTEM SNAPSHOT</div><h3>Broker pulse</h3></div><span className={`pulse-dot ${connected ? '' : 'off'}`} /></div>
      <div className="pulse-card"><div className="pulse-number">{providers.filter(p => p.availability_state === 'AVAILABLE' && p.enabled).length.toString().padStart(2, '0')}</div><div><strong>Resources available</strong><small>Structural discovery · no inference</small></div></div>
      <div className="rail-section"><div className="rail-title">LOCAL RESOURCES <span>{providers.filter(p => p.cost_class === 'LOCAL').length}</span></div>
        {providers.filter(p => p.cost_class === 'LOCAL').slice(0, 4).map(provider => <div className="resource-line" key={provider.provider_id}><span className="resource-symbol">◈</span><span className="resource-name"><b>{provider.provider_id}</b><small>{provider.model_id}</small></span><Status value={provider.availability_state} /></div>)}
        {!providers.some(p => p.cost_class === 'LOCAL') && <div className="empty-inline">Provider inventory appears when Broker is connected.</div>}
      </div>
      <div className="rail-note"><span>ⓘ</span><p>Availability means structurally discoverable. It does not guarantee a task will complete.</p></div>
    </aside>
  </div>
}

function MissionPage({ missions, onSelect, connected, runTask, resumeMission, running, operationMessage }) {
  const [selectedId, setSelectedId] = useState(missions[0]?.mission_id || '')
  const [filter, setFilter] = useState('ALL')
  const [confirmTask, setConfirmTask] = useState(null)
  const [resumeConfirmation, setResumeConfirmation] = useState(false)
  const [typedMissionId, setTypedMissionId] = useState('')
  useEffect(() => { if (!missions.some(m => m.mission_id === selectedId)) setSelectedId(missions[0]?.mission_id || '') }, [missions, selectedId])
  const selected = missions.find(m => m.mission_id === selectedId)
  const tasks = selected?.tasks || []
  const visible = tasks.filter(t => filter === 'ALL' || t.status === filter)
  return <div className="missions-view">
    <div className="summary-cards">
      <div className="summary-card"><small>MISSIONS</small><strong>{missions.length.toString().padStart(2, '0')}</strong><span>Persisted in Broker</span></div>
      <div className="summary-card"><small>ACTIVE TASKS</small><strong>{tasks.filter(t => ['QUEUED', 'RUNNING', 'RESUMABLE'].includes(t.status)).length.toString().padStart(2, '0')}</strong><span>Current selected mission</span></div>
      <div className="summary-card"><small>COMPLETED</small><strong>{tasks.filter(t => t.status === 'COMPLETED').length.toString().padStart(2, '0')}</strong><span>Broker-reported state</span></div>
      <div className="summary-card"><small>OPERATOR MODE</small><strong className="small-value">CONTROLLED</strong><span>Explicit Broker actions</span></div>
    </div>
    <div className="mission-grid">
      <section className="panel mission-list-panel">
        <div className="panel-heading"><div><div className="eyebrow">PERSISTED WORK</div><h2>Missions</h2></div><Badge tone="blue">LIVE BROKER</Badge></div>
        {missions.length ? missions.map(m => <button key={m.mission_id} className={`mission-choice ${selectedId === m.mission_id ? 'selected' : ''}`} onClick={() => setSelectedId(m.mission_id)}>
          <span className="mission-icon">⌘</span><span className="mission-choice-copy"><b>{m.objective || m.mission_id}</b><small>{m.mission_id}</small></span><Status value={m.status} />
        </button>) : <div className="empty-state"><div>⌘</div><b>No persisted missions found</b><span>Mission state is read from Broker's local store.</span></div>}
        <div className="readonly-callout"><span>◉</span><div><b>Broker remains authoritative</b><small>Run one task, reasoned retry and resume use native Broker mission APIs. Stop remains unavailable because Broker exposes no suitable API.</small></div></div>
      </section>
      <section className="panel mission-detail-panel">
        {selected ? <>
          <div className="panel-heading mission-detail-heading"><div><div className="eyebrow">MISSION DAG · {selected.task_count} TASKS</div><h2>{selected.objective || 'Mission details'}</h2><div className="mono-sub">{selected.mission_id}</div></div><Status value={selected.status} /></div>
          <div className="mission-toolbar"><div className="filter-tabs">{['ALL', 'QUEUED', 'COMPLETED', 'BLOCKED', 'ESCALATION_REQUIRED'].map(value => <button key={value} className={filter === value ? 'current' : ''} onClick={() => setFilter(value)}>{value.replaceAll('_', ' ')}</button>)}</div><div className="mission-actions"><button className="run-one-button" disabled={!connected || running || selected.farm_workflow} onClick={() => setResumeConfirmation(true)} title={selected.farm_workflow ? 'Farm missions advance one task at a time from FARM TO BROKER' : ''}>{selected.farm_workflow ? 'FARM · ONE TASK ONLY' : 'RESUME MISSION'}</button><button disabled title="Broker exposes no safe task-stop operation">STOP · UNAVAILABLE</button></div></div>
          {operationMessage && <div className="operation-message" role="status">{operationMessage}</div>}
          <div className="dag-list">{visible.map((task, index) => <div className="dag-task" role="button" tabIndex={0} key={task.task_id} onClick={() => onSelect(task)} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) onSelect(task) }}>
            <div className="dag-track"><span className={`dag-node ${task.status === 'COMPLETED' ? 'done' : ''}`}>{task.status === 'COMPLETED' ? '✓' : String(index + 1).padStart(2, '0')}</span>{index < visible.length - 1 && <i />}</div>
            <div className="dag-task-main"><div className="dag-task-title"><b>{task.id}</b><Status value={task.status} /></div><p>{task.title}</p><div className="dag-meta"><span>{task.kind}</span>{task.depends_on.length > 0 && <span>DEPENDS ON {task.depends_on.join(', ')}</span>}{task.coding_target?.path && <span className="path-chip">⌁ {task.coding_target.path}</span>}</div></div>
            <div className="dag-provider">{task.selected_provider ? <><b>{task.selected_provider}</b><small>{task.selected_model}</small></> : <span>Not routed</span>}<small>GEN {task.provenance.generation}</small></div><span className="chevron">›</span>
            <span className="dag-run-action" onClick={event => { event.stopPropagation(); setConfirmTask(task) }}><button disabled={!connected || running || (selected.farm_workflow && farmTaskUnavailable(task, selected.tasks))} aria-label={`Run one task ${task.id}`} title={selected.farm_workflow && farmTaskUnavailable(task, selected.tasks) ? 'Task is not ready: it must be queued with all prerequisites completed; Broker rechecks final eligibility.' : selected.farm_workflow ? 'Explicitly request only this task through Broker Level 1 with cloud disabled.' : undefined}>{selected.farm_workflow ? 'USE FARM' : 'RUN ONE TASK'}</button></span>
          </div>)}</div>
        </> : <div className="empty-state"><div>⌘</div><b>Select a mission</b><span>Live task state and provenance will appear here.</span></div>}
      </section>
    </div>
    {confirmTask && <div className="confirm-backdrop" role="presentation"><section className="confirm-card" role="dialog" aria-modal="true" aria-labelledby="run-confirm-title"><div className="eyebrow">BROKER CONTROL · EXACTLY ONE TASK</div><h2 id="run-confirm-title">Run one task?</h2><dl><dt>Mission</dt><dd>{selected?.mission_id}</dd><dt>Task</dt><dd>{confirmTask.id} · {confirmTask.title}</dd><dt>Target</dt><dd>{confirmTask.coding_target?.path || 'No coding target declared'}</dd><dt>Current state</dt><dd>{confirmTask.status}; dependencies: {confirmTask.depends_on.join(', ') || 'none'}</dd><dt>Recorded selection</dt><dd>{confirmTask.selected_provider ? `${confirmTask.selected_provider} / ${confirmTask.selected_model} · ${confirmTask.cost_class || 'class unknown'}` : 'No persisted execution selection'}</dd><dt>Last routing candidates</dt><dd>{confirmTask.trace?.routing?.candidate_resources?.length ? confirmTask.trace.routing.candidate_resources.map(resource => `${resource.provider_id} / ${resource.model_id} (${resource.cost_class})`).join('; ') : 'Not recorded; Broker will determine at execution'}</dd><dt>Scarce/paid possibility</dt><dd>{confirmTask.trace?.routing?.candidate_resources?.length ? (confirmTask.trace.routing.candidate_resources.some(resource => !['LOCAL', 'FREE'].includes(resource.cost_class)) ? 'A restricted class appears among recorded candidates; Broker gates apply and NeilGPT cannot approve it.' : 'No restricted class in recorded candidates; final admission remains Broker-authoritative.') : 'Unknown from persisted routing evidence; Broker gates remain authoritative.'}</dd><dt>Approval boundary</dt><dd>Last routing data is informational and may be stale. Broker decides final routing. NeilGPT grants no scarce/paid approval; cloud is not authorized.</dd></dl><label className="confirm-check"><input type="checkbox" id="run-confirm-check" /> I explicitly request Broker to run only this task; Broker retains all admission and approval gates.</label><div className="confirm-actions"><button onClick={() => setConfirmTask(null)}>CANCEL</button><button className="run-one-button" onClick={async () => { const check = document.getElementById('run-confirm-check'); if (!check?.checked) return; const task = confirmTask; setConfirmTask(null); await runTask(selected.mission_id, task.id) }} disabled={!connected || running}>RUN ONE TASK</button></div></section></div>}
    {resumeConfirmation && <div className="confirm-backdrop"><section className="confirm-card" role="dialog" aria-modal="true" aria-labelledby="resume-confirm-title"><div className="eyebrow">MISSION-WIDE CONTROL</div><h2 id="resume-confirm-title">Resume mission?</h2><p className="danger-note">Resume may execute multiple newly eligible tasks in one Broker operation. This is not equivalent to RUN ONE TASK.</p><dl><dt>Mission</dt><dd>{selected?.mission_id}</dd><dt>Scope</dt><dd>Broker may continue all eligible mission work under its normal policy.</dd><dt>Cloud authorization</dt><dd>NeilGPT does not grant cloud authorization; Broker gates remain in force.</dd></dl><label className="resume-confirm-label">Type the exact mission ID to confirm<input value={typedMissionId} onChange={event => setTypedMissionId(event.target.value)} /></label><div className="confirm-actions"><button onClick={() => { setResumeConfirmation(false); setTypedMissionId('') }}>CANCEL</button><button className="run-one-button" disabled={!connected || running || typedMissionId !== selected?.mission_id} onClick={async () => { const mid = selected.mission_id; setResumeConfirmation(false); setTypedMissionId(''); await resumeMission(mid) }}>RESUME MISSION</button></div></section></div>}
  </div>
}

function farmTaskUnavailable(task, tasks) {
  const byId = new Map(asArray(tasks).filter(isRecord).map(candidate => [candidate.id, candidate]))
  const dependencies = asArray(task?.depends_on)
  const prerequisitesIncomplete = !dependencies.every(id => {
    const prerequisite = byId.get(id)
    return prerequisite?.status === 'COMPLETED' &&
      !['RETIRED', 'SUPERSEDED'].includes(prerequisite.provenance?.lifecycle)
  })
  return !isRecord(task) || task.status !== 'QUEUED' || prerequisitesIncomplete || task.validation_state === 'FAILED' ||
    ['UNAVAILABLE', 'DISAGREEMENT'].includes(task.review_state) ||
    task.provenance?.lifecycle === 'RETIRED' || task.provenance?.lifecycle === 'SUPERSEDED'
}

function FarmPage({ missions, connected, workspaceRoot, createFarm, runTask, running, operationMessage, onSelectTask }) {
  const farms = missions.filter(mission => mission.farm_workflow)
  const [missionId, setMissionId] = useState('')
  const [objective, setObjective] = useState('')
  const [workspace, setWorkspace] = useState('')
  const [constraints, setConstraints] = useState('')
  const [acceptance, setAcceptance] = useState('')
  const [confirmTask, setConfirmTask] = useState(null)
  useEffect(() => {
    if (!farms.some(mission => mission.mission_id === missionId)) setMissionId(farms[0]?.mission_id || '')
  }, [farms, missionId])
  const selected = farms.find(mission => mission.mission_id === missionId)
  async function submit(event) {
    event.preventDefault()
    if (!objective.trim() || !connected || running) return
    const mission = await createFarm({ objective: objective.trim(), workspace: workspace.trim() || null,
      constraints: constraints.trim(), acceptance_criteria: acceptance.trim() })
    if (mission?.mission_id) { setMissionId(mission.mission_id); setObjective('') }
  }
  return <div className="farm-view">
    <section className="farm-banner panel"><div><div className="eyebrow">OPERATOR WORKFLOW · BROKER AUTHORITY</div><h2>Farm to Broker</h2><p>Submit a bounded work brief. Broker creates and owns the persisted plan; execution remains off until you explicitly request one local task.</p></div><div className="farm-level"><Badge tone="mint">LEVEL 0 · PLAN ONLY</Badge><span>DEFAULT</span></div></section>
    <div className="farm-grid">
      <form className="panel farm-form" onSubmit={submit}>
        <div className="panel-heading"><div><div className="eyebrow">NEW BROKER MISSION</div><h2>Work brief</h2></div><Badge tone={connected ? 'mint' : 'amber'}>{connected ? 'BROKER LINKED' : 'OFFLINE'}</Badge></div>
        <label>Objective<textarea required maxLength={8000} value={objective} onChange={event => setObjective(event.target.value)} placeholder="Describe the outcome and boundaries. No shell commands." /></label>
        <label>Workspace · optional<input value={workspace} onChange={event => setWorkspace(event.target.value)} placeholder={workspaceRoot || 'Broker-configured workspace only'} /></label>
        <label>Constraints · optional<textarea maxLength={4000} value={constraints} onChange={event => setConstraints(event.target.value)} placeholder="Restrictions, non-goals, or required operating limits" /></label>
        <label>Acceptance criteria · optional<textarea maxLength={4000} value={acceptance} onChange={event => setAcceptance(event.target.value)} placeholder="Observable conditions for a satisfactory result" /></label>
        <div className="farm-note"><b>Planning limitation</b><span>Broker currently supplies its native deterministic rule-template plan. NeilGPT does not decompose, invent coding targets, select resources, or promise objective-specific task boundaries.</span></div>
        <button className="farm-submit" disabled={!connected || running || !objective.trim()}>{running ? 'WAITING FOR BROKER…' : 'CREATE PLAN · NO EXECUTION'}</button>
        {operationMessage && <div className="operation-message" role="status">{operationMessage}</div>}
      </form>
      <section className="panel farm-levels">
        <div className="eyebrow">EXECUTION AUTHORITY</div><h2>Choose deliberately</h2>
        <div className="level-row active"><Badge tone="mint">LEVEL 0</Badge><div><b>Plan only</b><small>Default. Mission creation does not run tasks.</small></div><Status value="ACTIVE" /></div>
        <div className="level-row"><Badge tone="blue">LEVEL 1</Badge><div><b>Controlled local · one task</b><small>Explicit per-task action through Broker with cloud disabled.</small></div><Status value="OPERATOR ACTION" /></div>
        <div className="level-row disabled"><Badge>LEVEL 2</Badge><div><b>Local + FREE</b><small>Unavailable until Broker exposes safe FREE authorization.</small></div><Status value="DISABLED" /></div>
        <div className="level-row disabled"><Badge tone="amber">LEVEL 3</Badge><div><b>Escalation / restricted</b><small>Unavailable; no paid/scarce approval capability is exposed here.</small></div><Status value="DISABLED" /></div>
        <div className="farm-stop">No “continue all eligible work” action is offered. Each next task requires a fresh operator decision.</div>
      </section>
    </div>
    {farms.length > 0 && <section className="panel farm-plan">
      <div className="panel-heading"><div><div className="eyebrow">PERSISTED BROKER PLAN</div><h2>Inspect before execution</h2></div><select aria-label="Select Farm mission" value={selected?.mission_id || ''} onChange={event => setMissionId(event.target.value)}>{farms.map(mission => <option key={mission.mission_id} value={mission.mission_id}>{mission.objective} · {mission.mission_id.slice(0, 8)}</option>)}</select></div>
      {selected && <><div className="farm-mission-head"><div><b>{selected.objective}</b><small>{selected.mission_id} · {selected.planning_source || 'planning source unavailable'} · {selected.status}</small></div><Badge tone="blue">{selected.task_count} BROKER TASKS</Badge></div>
        <div className="farm-task-list">{selected.tasks.map((task, index) => <article className="farm-task" key={task.task_id}>
          <div className="farm-task-index">{String(index + 1).padStart(2, '0')}</div><div className="farm-task-main"><div className="farm-task-title"><b>{task.id}</b><Status value={task.status} /></div><p>{task.description}</p>
            <div className="farm-task-meta"><span>{task.kind} · {task.expected_complexity}</span><span>Needs: {task.required_capabilities.join(', ') || 'Broker classification'}</span><span>Depends: {task.depends_on.join(', ') || 'none'}</span><span>Validate: {task.validators.map(v => v.type || v).join(', ') || 'Broker defaults'}</span><span>Review: {task.review_requirement}</span>{task.coding_target && <span>Target: {task.coding_target.path} · base {task.coding_target.base_sha256 || 'not recorded'}</span>}</div>
            <div className="farm-task-evidence"><Status value={task.validation_state} /><Status value={task.review_state} /><Status value={task.escalation_state} /><span>{task.attempt_count} attempts</span><span>{task.selected_provider ? `${task.selected_provider} / ${task.selected_model || 'model unavailable'} · ${task.cost_class || 'class unknown'}` : 'Resource class not proposed until Broker routing'}</span><span>Provenance: {task.provenance.result_reference || 'no run yet'}</span>{task.stopping_reason && <span>Stop: {task.stopping_reason}</span>}</div>
            {task.artifact && <div className="farm-artifact"><b>{task.artifact.state === 'ARTIFACT_READY_APPLICATION_REQUIRED' ? 'ARTIFACT READY — APPLICATION REQUIRED' : 'ARTIFACT NOT VALIDATED / REJECTED'}</b><span>{task.artifact.files.map(file => file.path).join(', ')}</span><small>Base SHA: {task.artifact.files.map(file => file.base_sha256 || 'not recorded').join(', ')} · Artifact SHA: {task.artifact.artifact_sha256 || 'not recorded'} · Diff SHA: {task.artifact.diff_sha256 || 'not recorded'}</small><small>Validation {task.artifact.validation_state} · review {task.artifact.review_state}. NeilGPT cannot apply this artifact.</small></div>}
            {task.execution_failure && <div className="farm-stop"><b>Execution failure · {task.execution_failure.code || task.final_status || 'Failure recorded'}</b><span>{task.execution_failure.message || 'Broker recorded a failure without a message.'} · final run status: {task.final_status || 'not recorded'}</span></div>}
            {(task.status === 'ESCALATION_REQUIRED' || task.validation_state === 'FAILED' || task.review_state === 'DISAGREEMENT' || task.review_state === 'UNAVAILABLE') && <div className="farm-stop"><b>Broker stopped for operator attention</b><span>Task status: {task.status}; validation: {task.validation_state}; review: {task.review_state}; escalation: {task.escalation_state}. These are separate persisted gates; inspect the result and trace below.</span></div>}
          </div>
          <div className="farm-task-actions"><button className="farm-inspect" onClick={() => onSelectTask(task)}>INSPECT RESULT / TRACE</button><button className="farm-run" disabled={!connected || running || farmTaskUnavailable(task, selected.tasks)} onClick={() => setConfirmTask(task)} title="Only queued tasks with completed prerequisites are offered here; Broker rechecks all execution eligibility">RUN ONE · LEVEL 1</button></div>
        </article>)}</div>
      </>}
    </section>}
    {confirmTask && selected && <div className="confirm-backdrop"><section className="confirm-card" role="dialog" aria-modal="true" aria-labelledby="farm-run-title"><div className="eyebrow">LEVEL 1 · BROKER CONTROLLED</div><h2 id="farm-run-title">Run exactly one task?</h2><p className="danger-note">This sends one explicit task request to Broker with cloud disabled. Broker still decides dependency, coding-target, routing, validation and review eligibility. No sibling or dependent is automatically requested by NeilGPT.</p><dl><dt>Mission</dt><dd>{selected.mission_id}</dd><dt>Task</dt><dd>{confirmTask.id} · {confirmTask.title}</dd><dt>Dependencies</dt><dd>{confirmTask.depends_on.join(', ') || 'none'}</dd><dt>Target authority</dt><dd>{confirmTask.coding_target?.path || 'Not declared'}</dd><dt>Cloud</dt><dd>Disabled by NeilGPT adapter; Broker gates remain authoritative.</dd></dl><label className="confirm-check"><input type="checkbox" id="farm-level1-check" /> I explicitly authorize this one LEVEL 1 task.</label><div className="confirm-actions"><button onClick={() => setConfirmTask(null)}>CANCEL</button><button className="run-one-button" disabled={!connected || running} onClick={async () => { if (!document.getElementById('farm-level1-check')?.checked) return; const task = confirmTask; setConfirmTask(null); await runTask(selected.mission_id, task.id, true) }}>RUN ONE TASK</button></div></section></div>}
  </div>
}

function MissionDrawer({ task, onClose, onRetry, connected, running }) {
  const [retryOpen, setRetryOpen] = useState(false)
  const [retryReason, setRetryReason] = useState('')
  const [retryTaskConfirmation, setRetryTaskConfirmation] = useState('')
  if (!task) return null
  const retryEligible = ['FAILED', 'ESCALATION_REQUIRED'].includes(task.status)
  const provenance = asRecord(task.provenance)
  const rawTrace = task.trace
  const trace = asRecord(rawTrace)
  const traceResult = asRecord(trace.result)
  const routing = asRecord(trace.routing)
  const attempts = asArray(traceResult.attempts).filter(isRecord)
  const validationRecords = asArray(traceResult.validation).filter(isRecord)
  const routingCandidates = asArray(routing.candidates)
  const routingExclusions = asArray(routing.exclusions).filter(isRecord)
  const codingTarget = asRecord(task.coding_target)
  const traceWarnings = []
  if (!isRecord(rawTrace)) traceWarnings.push(rawTrace == null ? 'Broker did not provide persisted trace details.' : 'The persisted trace payload has an unexpected format.')
  else {
    if (trace.result != null && !isRecord(trace.result)) traceWarnings.push('Result trace has an unexpected format.')
    if (trace.routing != null && !isRecord(trace.routing)) traceWarnings.push('Routing trace has an unexpected format.')
    if (traceResult.attempts != null && !Array.isArray(traceResult.attempts)) traceWarnings.push('Attempt trace is malformed.')
    if (traceResult.validation != null && !Array.isArray(traceResult.validation)) traceWarnings.push('Validation trace is malformed.')
    if (routing.candidates != null && !Array.isArray(routing.candidates)) traceWarnings.push('Routing candidates are malformed.')
    if (routing.exclusions != null && !Array.isArray(routing.exclusions)) traceWarnings.push('Routing exclusions are malformed.')
  }
  const lastUsage = asRecord(asRecord(attempts.at(-1)?.metadata).execution_telemetry).usage
  return <div className="drawer-backdrop" onClick={onClose}><aside className="task-drawer" onClick={event => event.stopPropagation()}>
    <div className="drawer-head"><div><div className="eyebrow">BROKER TRACE</div><h2>{task.id}</h2></div><button className="icon-button" onClick={onClose}>×</button></div>
    <p className="drawer-description">{task.description}</p>
    <div className="drawer-status"><Status value={task.status} /><Badge>{displayValue(task.kind)}</Badge><Badge>GEN {provenance.generation ?? '—'}</Badge></div>
    <div className="drawer-actions"><button disabled={!connected || running || !retryEligible} onClick={() => setRetryOpen(true)}>RETRY · BROKER CONTROLLED</button><small>{retryEligible ? 'Explicit retry only. Broker records the reason and applies normal descendant invalidation; retry does not execute this task.' : 'Retry is offered only for Broker FAILED or ESCALATION_REQUIRED tasks.'}</small></div>
    <ExecutionStrip provider={task.selected_provider} model={task.selected_model} cost={task.cost_class || 'UNKNOWN'} validation={task.validation_state} review={task.review_state} usage={lastUsage && (lastUsage.prompt_tokens != null || lastUsage.completion_tokens != null) ? `${lastUsage.prompt_tokens ?? '—'} in / ${lastUsage.completion_tokens ?? '—'} out` : 'NOT AVAILABLE'} />
    <TraceSection title="Persisted task result"><div className="trace-row"><span>Task status</span><Status value={task.status} /></div><div className="trace-row"><span>Run final status</span><Status value={task.final_status} /></div><div className="trace-row"><span>Provider / model / cost class</span><code>{task.selected_provider || 'Not available'} / {task.selected_model || 'Not available'} / {task.cost_class || 'Not available'}</code></div>{task.execution_failure && <div className="farm-stop"><b>{task.execution_failure.code || 'Execution failure'}</b><span>{task.execution_failure.message || 'Failure message unavailable'}</span></div>}<pre className="result-output">{task.result_output == null ? 'Persisted output unavailable.' : task.result_output}</pre></TraceSection>
    {traceWarnings.length > 0 && <div className="farm-stop" role="status"><b>Broker trace incomplete</b><span>{traceWarnings.join(' ')} Available task state and evidence remain visible; missing fields are not inferred.</span></div>}
    <TraceSection title="Routing candidates"><div className="trace-selected">Selected: <b>{displayValue(routing.selected || task.selected_provider || 'None recorded')}</b></div><p>{displayValue(routing.reason || 'No persisted routing decision.')}</p>{routingCandidates.map((candidate, index) => <div className="trace-row" key={`${displayValue(candidate)}-${index}`}><span>{displayValue(candidate)}</span><Badge tone="mint">CANDIDATE</Badge></div>)}{routingExclusions.map((item, i) => <div className="trace-exclusion" key={i}><b>{displayValue(item.provider_id)}</b><span>{displayValue(item.reason)}</span></div>)}</TraceSection>
    {task.coding_target && <TraceSection title="Authoritative coding target"><div className="trace-row"><span>Path</span><code>{displayValue(codingTarget.path)}</code></div><div className="trace-row"><span>Symbols</span><code>{asArray(codingTarget.symbols).map(displayValue).join(', ') || '—'}</code></div><div className="trace-hash">BASE SHA · {displayValue(codingTarget.base_sha256 || 'Not recorded')}</div></TraceSection>}
    <TraceSection title="Execution & budgets"><div className="trace-row"><span>Provider / model</span><code>{displayValue(task.selected_provider || '—')} / {displayValue(task.selected_model || '—')}</code></div><div className="trace-row"><span>Attempts</span><code>{task.attempt_count ?? '—'}</code></div><div className="trace-row"><span>Artifact mode</span><code>{displayValue(asRecord(traceResult.coding_context).artifact_mode || '—')}</code></div><div className="trace-row"><span>Estimated input</span><code>{displayValue(asRecord(traceResult.coding_context).estimated_input ?? '—')}</code></div></TraceSection>
    <TraceSection title="Broker outcome"><div className="trace-row"><span>Result</span><code>{displayValue(traceResult.final_status)}</code></div><div className="trace-row"><span>Classification</span><code>{displayValue(asRecord(traceResult.classification).class || asRecord(traceResult.classification).code || traceResult.classification)}</code></div><div className="trace-row"><span>Admission</span><code>{displayValue(asRecord(traceResult.admission).classification || asRecord(traceResult.admission).status || traceResult.admission)}</code></div></TraceSection>
    <TraceSection title="Attempt evidence">{attempts.map((attempt, index) => { const metadata = asRecord(attempt.metadata); const telemetry = asRecord(metadata.execution_telemetry); const usage = asRecord(telemetry.usage); return <div className="attempt-card" key={`${attempt.attempt_id ?? index}-${index}`}><div><b>Attempt {attempt.attempt_id ?? index + 1} · {displayValue(attempt.role || 'worker')}</b><Status value={attempt.status} /></div><small>{displayValue(attempt.provider_id || 'Provider unavailable')} / {displayValue(attempt.model_id || 'Model unavailable')} · {displayValue(attempt.cost_class || 'cost class unavailable')} · {displayValue(attempt.runtime_class || 'runtime class unavailable')} · {attempt.duration_seconds == null ? 'duration unavailable' : `${Number(attempt.duration_seconds).toFixed(1)}s`}</small><small>Output budget: {metadata.max_tokens ?? '—'} · Thinking: {displayValue(metadata.thinking_mode || 'not recorded')} · Timeout: {metadata.timeout_seconds ?? '—'}</small><small>Phase: {displayValue(telemetry.last_phase || 'not recorded')} · Tokens: {usage.prompt_tokens ?? '—'} in / {usage.completion_tokens ?? '—'} out · Total: {usage.total_tokens ?? '—'}</small><small>{attempt.truncation_retry ? `Broker truncation recovery${attempt.retry_of != null ? ` · retry_of attempt ${attempt.retry_of}` : ''}` : 'Initial / non-truncation retry attempt'}{attempt.error_code && ` · ${displayValue(attempt.error_code)}: ${displayValue(attempt.error_message || 'message unavailable')}`}</small></div> })}{!attempts.length && <small>No detailed persisted run attempts available.</small>}</TraceSection>
    <TraceSection title="Validation · deterministic checks"><div className="trace-row"><span>Validation</span><Status value={task.validation_state} /></div>{validationRecords.map((v, i) => <div className="trace-row" key={i}><span>{displayValue(v.validator)}</span><span><Status value={v.status} /> {displayValue(v.reason || v.code || '')}</span></div>)}<p>Passing validation means the recorded checks passed; it does not establish semantic correctness, independent review, or approval.</p></TraceSection>
    <TraceSection title="Independent review"><div className="trace-row"><span>Review</span><Status value={task.review_state} /></div><pre>{JSON.stringify(traceResult.review || { status: task.review_state || 'NOT_PERFORMED' }, null, 2)}</pre><p>Review is an independent state. NOT PERFORMED does not imply approval.</p><div className="trace-row"><span>Escalation</span><Status value={task.escalation_state} /></div></TraceSection>
    {task.escalation_state && task.escalation_state !== 'NONE' && <TraceSection title="Approval / escalation"><div className="approval-card"><b>ESCALATION REQUEST</b><p>{displayValue(asRecord(traceResult.classification).class || asRecord(traceResult.classification).code || traceResult.classification || task.escalation_state)}</p><small>Approval remains disabled: Broker exposes no explicit safe approve-once API. This interface will not authorize scarce or paid execution.</small><div><button disabled>APPROVE ONCE · UNAVAILABLE</button><button disabled>KEEP LOCAL / FREE · UNAVAILABLE</button><button onClick={onClose}>CANCEL / CLOSE</button></div></div></TraceSection>}
    <TraceSection title="Provenance"><div className="trace-row"><span>Mission / task</span><code>{displayValue(task.parent_mission || 'See mission header')} / {displayValue(task.task_id)}</code></div><div className="trace-row"><span>Run ID</span><code>{displayValue(provenance.run_id || '—')}</code></div><div className="trace-row"><span>Result</span><code>{displayValue(provenance.result_reference || '—')}</code></div><div className="trace-hash">SHA-256 · {displayValue(provenance.result_sha256 || 'Not recorded')}</div>{traceResult.git_commit && <div className="trace-row"><span>Git commit</span><code>{displayValue(traceResult.git_commit)}</code></div>}</TraceSection>
    </aside>{retryOpen && <div className="confirm-backdrop" role="presentation" onClick={event => event.stopPropagation()}><section className="confirm-card" role="dialog" aria-modal="true" aria-labelledby="retry-confirm-title" onClick={event => event.stopPropagation()}><div className="eyebrow">EXPLICIT REGENERATION · BROKER CONTROLLED</div><h2 id="retry-confirm-title">Retry task?</h2><p className="danger-note">Broker retry may increment this task's generation and invalidate dependent work. Completed descendants or decomposed-parent state follow Broker semantics. This only queues work; it does not execute the task or descendants. Choose RUN ONE separately if execution is desired.</p><dl><dt>Fully qualified task</dt><dd>{task.task_id}</dd><dt>Current status</dt><dd>{task.status}</dd></dl><label className="resume-confirm-label">Document why this task should be retried<textarea value={retryReason} onChange={event => setRetryReason(event.target.value)} /></label><label className="resume-confirm-label">Type fully-qualified Broker task ID to confirm<input value={retryTaskConfirmation} onChange={event => setRetryTaskConfirmation(event.target.value)} /></label><div className="confirm-actions"><button onClick={() => setRetryOpen(false)}>CANCEL</button><button className="run-one-button" disabled={!connected || running || !retryReason.trim() || retryTaskConfirmation !== task.task_id} onClick={async () => { const reason = retryReason.trim(); setRetryOpen(false); const refreshed = await onRetry(task.parent_mission, task.id, reason); if (refreshed) onClose() }}>RETRY VIA BROKER</button></div></section></div>}</div>
}

function TraceSection({ title, children }) { return <section className="trace-section"><h3>{title}</h3>{children}</section> }

function FreepoolPage({ data }) {
  const [capability, setCapability] = useState('ALL')
  const providers = data?.providers || []
  const filtered = providers.filter(p => capability === 'ALL' || p.capabilities.includes(capability))
  const capabilities = [...new Set(providers.flatMap(p => p.capabilities))].sort()
  const counts = data?.counts || {}
  return <div className="freepool-view">
    <div className="freepool-hero"><div><Badge tone="mint">LOCAL-FIRST CAPACITY</Badge><h2>Open capability.<br /><em>On your terms.</em></h2><p>Broker-reported resource discovery and capacity. Census enrichment is explicitly separated as research/demo data.</p></div><div className="hero-graphic"><div className="hero-ring ring-one" /><div className="hero-ring ring-two" /><div className="hero-center">◈</div><span>FREEPOOL<br />CENSUS</span></div></div>
    <div className="summary-cards freepool-stats"><div className="summary-card"><small>PROVIDERS</small><strong>{counts.providers ?? '—'}</strong><span>Live registry</span></div><div className="summary-card"><small>MODELS / ENDPOINTS</small><strong>{counts.models ?? '—'}</strong><span>Configured resources</span></div><div className="summary-card"><small>AVAILABLE NOW</small><strong>{counts.available ?? '—'}</strong><span>Structural health only</span></div><div className="summary-card"><small>RESTRICTED</small><strong>{counts.restricted ?? '—'}</strong><span>Disabled or gated</span></div></div>
    <div className="pool-content-grid"><section className="panel pool-table-panel"><div className="panel-heading"><div><div className="eyebrow">RESOURCE CENSUS</div><h2>Provider inventory</h2></div><div className="select-wrap"><label htmlFor="capability-filter">CAPABILITY</label><select id="capability-filter" value={capability} onChange={e => setCapability(e.target.value)}><option value="ALL">All capabilities</option>{capabilities.map(c => <option key={c}>{c}</option>)}</select></div></div><div className="table-scroll"><table><thead><tr><th>RESOURCE</th><th>CLASS</th><th>CAPABILITIES</th><th>HEALTH / QUOTA</th></tr></thead><tbody>{filtered.map(p => <tr key={p.provider_id}><td><div className="table-resource"><span className={`provider-glyph ${p.cost_class.toLowerCase()}`}>✳</span><span><b>{p.provider_id}</b><small>{p.model_id}</small></span></div></td><td><Badge tone={p.cost_class === 'LOCAL' ? 'mint' : p.cost_class === 'FREE' ? 'blue' : 'amber'}>{p.cost_class}</Badge></td><td><div className="capability-list">{p.capabilities.slice(0, 3).map(c => <span key={c}>{c}</span>)}</div></td><td><Status value={p.availability_state} /><small className="quota-text">{p.budget?.remaining == null ? 'Quota unknown' : `${p.budget.remaining}% remaining`} · {p.budget?.mode || 'UNKNOWN'}</small></td></tr>)}</tbody></table></div>{!filtered.length && <div className="empty-inline">No resources match this capability.</div>}</section>
      <aside className="pool-side"><div className="panel census-card"><div className="census-stamp">DEMO / MOCK</div><div className="eyebrow">CENSUS ENRICHMENT</div><h3>Value beyond the registry</h3><p>Provider counts, reset windows, model families and Codex-equivalent value are still being researched. No placeholder is presented as live Broker data.</p><div className="demo-metric"><span>Credits avoided</span><b>Not measured</b></div><div className="demo-metric"><span>Reset / quota metadata</span><b>Research pending</b></div></div><div className="class-legend"><div className="eyebrow">RESOURCE CLASSES</div><div><Badge tone="mint">LOCAL</Badge><span>Runs on this machine</span></div><div><Badge tone="blue">FREE</Badge><span>Explicitly free remote tier</span></div><div><Badge tone="amber">SCARCE / PAID</Badge><span>Approval gated / restricted</span></div></div></aside></div>
  </div>
}

function WorkshopPage() {
  return <div className="workshop-view"><div className="workshop-banner"><div className="workshop-mark">⌘</div><div><div className="eyebrow">PROJECT SPACES · PREVIEW</div><h2>Build with context.</h2><p>Workshop remains a lightweight project shell. No workspace discovery or project mutation is active.</p></div><Badge tone="amber">DEMO CATALOG</Badge></div><div className="project-grid">{PROJECTS.map(project => <article className="project-card" key={project.name}><div className={`project-cover ${project.accent}`}><span className="cover-grid" /><span className="project-initial">{project.name.slice(0, 1)}</span><Badge>{project.state}</Badge></div><div className="project-info"><div className="eyebrow">{project.type}</div><h3>{project.name}</h3><p>{project.description}</p><div className="project-footer"><span>Workspace card · demo</span><button disabled>OPEN SPACE <b>↗</b></button></div></div></article>)}</div><div className="workshop-foot"><span>LOCAL WORKSPACES</span><i /><span>PROJECT MUTATION DISABLED</span><i /><span>PHASE 2 SHELL</span></div></div>
}

export default function App() {
  const [page, setPage] = useState('chat')
  const [providers, setProviders] = useState([])
  const [missions, setMissions] = useState([])
  const [freepool, setFreepool] = useState(null)
  const [connected, setConnected] = useState(false)
  const [workspaceRoot, setWorkspaceRoot] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [selectedTask, setSelectedTask] = useState(null)
  const [operationMessage, setOperationMessage] = useState('')
  const [running, setRunning] = useState(false)

  async function refresh() {
    setRefreshing(true)
    try {
      const [healthResponse, providerResponse, missionResponse, freepoolResponse] = await Promise.all([
        fetch('/api/health'), fetch('/api/providers'), fetch('/api/missions'), fetch('/api/freepool'),
      ])
      if (![healthResponse, providerResponse, missionResponse, freepoolResponse].every(response => response.ok)) throw new Error('Broker API unavailable')
      const [health, providerData, missionData, freepoolData] = await Promise.all([
        healthResponse.json(), providerResponse.json(), missionResponse.json(), freepoolResponse.json(),
      ])
      setConnected(health.status === 'ok')
      setWorkspaceRoot(health.workspace_root || '')
      setProviders(providerData.providers || [])
      setMissions(missionData.missions || [])
      setFreepool(freepoolData)
      setError('')
    } catch {
      setConnected(false)
      setError('Could not read PEPPER Broker. Start the local API and refresh.')
    } finally { setRefreshing(false) }
  }

  useEffect(() => { refresh() }, [])

  async function brokerOperation(path, payload) {
    setRunning(true)
    setOperationMessage('Broker accepted the explicit request; waiting for its operation result…')
    let returnedMission = null
    try {
      const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      if (!response.ok) throw new Error((await response.json()).detail || 'Broker request rejected')
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const frames = buffer.split('\n\n')
        buffer = frames.pop() || ''
        for (const frame of frames) {
          const dataLine = frame.split('\n').find(line => line.startsWith('data: '))
          if (!dataLine) continue
          const event = JSON.parse(dataLine.slice(6))
          if (event.state === 'BROKER_OPERATION_FAILED') setOperationMessage(`Broker operation failed (${event.error}); refresh state and inspect Broker Trace.`)
          else if (event.state === 'BROKER_RETURNED') {
            setMissions(current => [event.mission, ...current.filter(item => item.mission_id !== event.mission.mission_id)])
            returnedMission = event.mission
            setOperationMessage('Broker returned its persisted mission state. Review status and trace before another action.')
          } else setOperationMessage(event.state.replaceAll('_', ' '))
        }
      }
      await refresh()
      return returnedMission
    } catch (operationError) {
      setOperationMessage(operationError.message || 'Broker disconnected; execution state may need refreshing.')
      if (operationError instanceof TypeError) setConnected(false)
    } finally { setRunning(false) }
  }

  async function brokerChat(prompt, onProgress) {
    try {
      const response = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt }) })
      if (!response.ok) throw new Error((await response.json()).detail || 'Broker rejected the chat request')
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const frames = buffer.split('\n\n')
        buffer = frames.pop() || ''
        for (const frame of frames) {
          const dataLine = frame.split('\n').find(line => line.startsWith('data: '))
          if (!dataLine) continue
          const event = JSON.parse(dataLine.slice(6))
          onProgress(event.state)
          if (event.state === 'BROKER_OPERATION_FAILED') throw new Error(`Broker operation failed (${event.error})`)
          if (event.state === 'BROKER_RETURNED') return event.response
        }
      }
      throw new Error('Broker stream ended without a result; refresh Broker evidence before resubmitting.')
    } catch (chatError) {
      if (chatError instanceof TypeError) setConnected(false)
      throw chatError
    }
  }

  function runTask(missionId, taskId, level1 = false) {
    const mission = missions.find(item => item.mission_id === missionId)
    return brokerOperation(`/api/missions/${encodeURIComponent(missionId)}/tasks/${encodeURIComponent(taskId)}/run`, { confirmed: true, ...((level1 || mission?.farm_workflow) ? { execution_level: 'LEVEL_1' } : {}) })
  }

  function createFarm(payload) { return brokerOperation('/api/farm', payload) }

  function resumeMission(missionId) {
    return brokerOperation(`/api/missions/${encodeURIComponent(missionId)}/resume`, { confirmation: missionId })
  }

  function retryTask(missionId, taskId, reason) {
    return brokerOperation(`/api/missions/${encodeURIComponent(missionId)}/tasks/${encodeURIComponent(taskId)}/retry`, { reason })
  }

  const pageInfo = useMemo(() => ({
    chat: ['OPERATOR CONSOLE / 01', 'Chat'],
    missions: ['EXECUTION OVERSIGHT / 02', 'Missions'],
    farm: ['OPERATOR WORKFLOW / 05', 'Farm to Broker'],
    freepool: ['CAPACITY INTELLIGENCE / 03', 'FREEPOOL'],
    workshop: ['PROJECT SPACES / 04', 'Workshop'],
  }[page]), [page])

  function showPage(next) { setSelectedTask(null); setPage(next) }

  return <div className="app-shell">
    <Sidebar page={page} setPage={showPage} connected={connected} />
    <main className="main-area">
      <Header title={pageInfo[1]} eyebrow={pageInfo[0]} connected={connected} onRefresh={refresh} refreshing={refreshing} />
      <div className="page-body">
        {error && <div className="api-alert"><span>!</span>{error}<button onClick={refresh}>RETRY</button></div>}
        {page === 'chat' && <ChatPage providers={providers} connected={connected} submitChat={brokerChat} />}
        {page === 'missions' && <MissionPage missions={missions} onSelect={setSelectedTask} connected={connected} runTask={runTask} resumeMission={resumeMission} running={running} operationMessage={operationMessage} />}
        {page === 'farm' && <FarmPage missions={missions} connected={connected} workspaceRoot={workspaceRoot} createFarm={createFarm} runTask={runTask} running={running} operationMessage={operationMessage} onSelectTask={setSelectedTask} />}
        {page === 'freepool' && <FreepoolPage data={freepool} />}
        {page === 'workshop' && <WorkshopPage />}
      </div>
      <footer className="footer-line"><span>NEILGPT <b>0.2</b></span><i /><span>PEPPER BROKER AUTHORITY</span><i /><span>CONTROLLED OPERATOR PHASE</span><span className="footer-right">LOCAL-FIRST BY DESIGN</span></footer>
    </main>
    {selectedTask && (page === 'missions' || page === 'farm') && <MissionDrawer task={selectedTask} onClose={() => setSelectedTask(null)} onRetry={retryTask} connected={connected} running={running} />}
  </div>
}
