import { useEffect, useMemo, useState } from 'react'

const NAV = [
  { id: 'chat', label: 'Chat', icon: '◌', hint: 'Conversation' },
  { id: 'missions', label: 'Missions', icon: '⌘', hint: 'Execution graph' },
  { id: 'freepool', label: 'Freepool', icon: '◈', hint: 'Open capacity' },
  { id: 'workshop', label: 'Workshop', icon: '▦', hint: 'Project spaces' },
]

const DEMO_MESSAGES = [
  { role: 'assistant', time: '10:42', text: 'Good morning, Neil. PEPPER is connected in read-only mode. Your Broker missions and local resource health are available in the operations views.' },
  { role: 'user', time: '10:43', text: 'Show me what is ready to move.' },
  { role: 'assistant', time: '10:43', text: 'This conversation is a visual demo for Phase 1. Chat execution is intentionally disabled; nothing has been sent to a model.' },
]

const PROJECTS = [
  { name: 'PEPPER', type: 'ORCHESTRATION SYSTEM', state: 'CORE WORKSPACE', accent: 'mint', description: 'Local-first mission routing, provider controls and evidence.' },
  { name: 'IRREGULAR', type: 'PRODUCT STUDIO', state: 'WORKSPACE PREVIEW', accent: 'violet', description: 'A project space reserved for the next build stream.' },
]

function Icon({ children, className = '' }) { return <span className={`icon ${className}`} aria-hidden="true">{children}</span> }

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
    <div className="sidebar-bottom"><span className={`mini-led ${connected ? 'on' : ''}`} />{connected ? 'Local Broker link' : 'Waiting for Broker'}<span className="version">PHASE 01</span></div>
  </aside>
}

function ExecutionStrip({ demo = false, provider, model, cost = 'LOCAL', validation = 'NOT RUN', review = 'NOT RUN' }) {
  return <div className="execution-strip">
    <div className="exec-provider"><span className={`provider-glyph ${cost.toLowerCase()}`}>✳</span><span><b>{provider || 'No provider'}</b><small>{model || 'Execution not performed'}</small></span></div>
    <Badge tone={cost === 'LOCAL' ? 'mint' : cost === 'FREE' ? 'blue' : 'amber'}>{cost}</Badge>
    <div className="exec-metric"><small>USAGE</small><b>—</b></div>
    <div className="exec-metric"><small>VALUE OFFSET</small><b>—</b></div>
    <div className="exec-state"><small>VALIDATION</small><Status value={validation} /></div>
    <div className="exec-state"><small>REVIEW</small><Status value={review} /></div>
    {demo && <Badge tone="amber">DEMO</Badge>}
  </div>
}

function ChatPage({ providers, connected }) {
  const active = providers.find(p => p.availability_state === 'AVAILABLE' && p.enabled)
  return <div className="chat-layout">
    <section className="chat-main panel">
      <div className="chat-topline"><div><Badge tone="amber">DEMO TRANSCRIPT</Badge><span className="subtle"> · example only · no model call</span></div><button className="quiet-button" disabled>＋ New chat</button></div>
      <div className="thread-meta"><span className="thread-orb">✳</span><div><strong>Operations briefing</strong><small>NeilGPT visual preview</small></div><span className="thread-date">TODAY</span></div>
      <div className="messages">
        {DEMO_MESSAGES.map((message, index) => <div key={index} className={`message-row ${message.role}`}>
          <div className={`message-avatar ${message.role}`}>{message.role === 'assistant' ? 'N' : 'NH'}</div>
          <div className="message-body"><div className="message-byline"><strong>{message.role === 'assistant' ? 'NeilGPT' : 'You'}</strong><time>{message.time}</time>{message.role === 'assistant' && <Badge tone="amber">DEMO</Badge>}</div>
            <div className="message-bubble">{message.text}</div>
            {index === 2 && <ExecutionStrip demo provider={active?.provider_id} model={active?.model_id} cost={active?.cost_class || 'LOCAL'} />}
          </div>
        </div>)}
      </div>
      <div className="chat-disabled"><span>PHASE 1 · READ ONLY</span><p>Broker-backed chat execution will be enabled only through an explicit, reviewed Broker action.</p></div>
      <div className="composer"><button className="composer-plus" disabled>＋</button><div className="composer-placeholder">Chat execution is disabled in Phase 1</div><button className="send-button" disabled aria-label="Send">↑</button></div>
      <div className="composer-foot"><span>Nothing is sent to a provider from this screen.</span><span>LOCAL-FIRST · BROKER CONTROLLED</span></div>
    </section>
    <aside className="chat-rail">
      <div className="rail-heading"><div><div className="eyebrow">SYSTEM SNAPSHOT</div><h3>Broker pulse</h3></div><span className={`pulse-dot ${connected ? '' : 'off'}`} /></div>
      <div className="pulse-card"><div className="pulse-number">{providers.filter(p => p.availability_state === 'AVAILABLE' && p.enabled).length.toString().padStart(2, '0')}</div><div><strong>Resources available</strong><small>Structural discovery · no inference</small></div></div>
      <div className="rail-section"><div className="rail-title">LOCAL RESOURCES <span>{providers.filter(p => p.cost_class === 'LOCAL').length}</span></div>
        {providers.filter(p => p.cost_class === 'LOCAL').slice(0, 4).map(provider => <div className="resource-line" key={provider.provider_id}><span className="resource-symbol">◈</span><span className="resource-name"><b>{provider.provider_id}</b><small>{provider.model_id}</small></span><Status value={provider.availability_state} /></div>)}
        {!providers.some(p => p.cost_class === 'LOCAL') && <div className="empty-inline">Provider inventory appears when Broker is connected.</div>}
      </div>
      <div className="rail-note"><span>ⓘ</span><p>Availability means structurally discoverable. It does not guarantee a task will complete.</p></div>
      <div className="rene-slot"><div className="rene-mini">R</div><div><small>RENEI STATE SLOT</small><b>Reserved for future presence</b></div><span>◌</span></div>
    </aside>
  </div>
}

function MissionPage({ missions, onSelect }) {
  const [selectedId, setSelectedId] = useState(missions[0]?.mission_id || '')
  const [filter, setFilter] = useState('ALL')
  useEffect(() => { if (!missions.some(m => m.mission_id === selectedId)) setSelectedId(missions[0]?.mission_id || '') }, [missions, selectedId])
  const selected = missions.find(m => m.mission_id === selectedId)
  const tasks = selected?.tasks || []
  const visible = tasks.filter(t => filter === 'ALL' || t.status === filter)
  return <div className="missions-view">
    <div className="summary-cards">
      <div className="summary-card"><small>MISSIONS</small><strong>{missions.length.toString().padStart(2, '0')}</strong><span>Persisted in Broker</span></div>
      <div className="summary-card"><small>ACTIVE TASKS</small><strong>{tasks.filter(t => ['QUEUED', 'RUNNING', 'RESUMABLE'].includes(t.status)).length.toString().padStart(2, '0')}</strong><span>Current selected mission</span></div>
      <div className="summary-card"><small>COMPLETED</small><strong>{tasks.filter(t => t.status === 'COMPLETED').length.toString().padStart(2, '0')}</strong><span>Broker-reported state</span></div>
      <div className="summary-card"><small>OPERATOR MODE</small><strong className="small-value">READ ONLY</strong><span>Controls shown, not wired</span></div>
    </div>
    <div className="mission-grid">
      <section className="panel mission-list-panel">
        <div className="panel-heading"><div><div className="eyebrow">PERSISTED WORK</div><h2>Missions</h2></div><Badge tone="blue">LIVE BROKER</Badge></div>
        {missions.length ? missions.map(m => <button key={m.mission_id} className={`mission-choice ${selectedId === m.mission_id ? 'selected' : ''}`} onClick={() => setSelectedId(m.mission_id)}>
          <span className="mission-icon">⌘</span><span className="mission-choice-copy"><b>{m.objective || m.mission_id}</b><small>{m.mission_id}</small></span><Status value={m.status} />
        </button>) : <div className="empty-state"><div>⌘</div><b>No persisted missions found</b><span>Mission state is read from Broker's local store.</span></div>}
        <div className="readonly-callout"><span>◉</span><div><b>Operator actions are disabled</b><small>Run, resume, retry and stop controls are visual placeholders in this phase.</small></div></div>
      </section>
      <section className="panel mission-detail-panel">
        {selected ? <>
          <div className="panel-heading mission-detail-heading"><div><div className="eyebrow">MISSION DAG · {selected.task_count} TASKS</div><h2>{selected.objective || 'Mission details'}</h2><div className="mono-sub">{selected.mission_id}</div></div><Status value={selected.status} /></div>
          <div className="mission-toolbar"><div className="filter-tabs">{['ALL', 'QUEUED', 'COMPLETED', 'BLOCKED', 'ESCALATION_REQUIRED'].map(value => <button key={value} className={filter === value ? 'current' : ''} onClick={() => setFilter(value)}>{value.replaceAll('_', ' ')}</button>)}</div><div className="disabled-controls"><button disabled title="Read-only phase">RUN TASK</button><button disabled>RESUME</button><button disabled>RETRY</button><button disabled>STOP</button></div></div>
          <div className="dag-list">{visible.map((task, index) => <button className="dag-task" key={task.task_id} onClick={() => onSelect(task)}>
            <div className="dag-track"><span className={`dag-node ${task.status === 'COMPLETED' ? 'done' : ''}`}>{task.status === 'COMPLETED' ? '✓' : String(index + 1).padStart(2, '0')}</span>{index < visible.length - 1 && <i />}</div>
            <div className="dag-task-main"><div className="dag-task-title"><b>{task.id}</b><Status value={task.status} /></div><p>{task.title}</p><div className="dag-meta"><span>{task.kind}</span>{task.depends_on.length > 0 && <span>DEPENDS ON {task.depends_on.join(', ')}</span>}{task.coding_target?.path && <span className="path-chip">⌁ {task.coding_target.path}</span>}</div></div>
            <div className="dag-provider">{task.selected_provider ? <><b>{task.selected_provider}</b><small>{task.selected_model}</small></> : <span>Not routed</span>}<small>GEN {task.provenance.generation}</small></div><span className="chevron">›</span>
          </button>)}</div>
        </> : <div className="empty-state"><div>⌘</div><b>Select a mission</b><span>Live task state and provenance will appear here.</span></div>}
      </section>
    </div>
  </div>
}

function MissionDrawer({ task, onClose }) {
  if (!task) return null
  return <div className="drawer-backdrop" onClick={onClose}><aside className="task-drawer" onClick={event => event.stopPropagation()}>
    <div className="drawer-head"><div><div className="eyebrow">BROKER TRACE · READ ONLY</div><h2>{task.id}</h2></div><button className="icon-button" onClick={onClose}>×</button></div>
    <p className="drawer-description">{task.description}</p>
    <div className="drawer-status"><Status value={task.status} /><Badge>{task.kind}</Badge><Badge>GEN {task.provenance.generation}</Badge></div>
    <TraceSection title="Routing candidates"><div className="trace-selected">Selected: <b>{task.trace?.routing?.selected || task.selected_provider || 'None recorded'}</b></div><p>{task.trace?.routing?.reason || 'No persisted routing decision.'}</p>{(task.trace?.routing?.candidates || []).map(candidate => <div className="trace-row" key={candidate}><span>{candidate}</span><Badge tone="mint">CANDIDATE</Badge></div>)}{(task.trace?.routing?.exclusions || []).map((item, i) => <div className="trace-exclusion" key={i}><b>{item.provider_id}</b><span>{item.reason}</span></div>)}</TraceSection>
    {task.coding_target && <TraceSection title="Authoritative coding target"><div className="trace-row"><span>Path</span><code>{task.coding_target.path}</code></div><div className="trace-row"><span>Symbols</span><code>{task.coding_target.symbols.join(', ') || '—'}</code></div><div className="trace-hash">BASE SHA · {task.coding_target.base_sha256 || 'Not recorded'}</div></TraceSection>}
    <TraceSection title="Execution & budgets"><div className="trace-row"><span>Provider / model</span><code>{task.selected_provider || '—'} / {task.selected_model || '—'}</code></div><div className="trace-row"><span>Attempts</span><code>{task.attempt_count}</code></div><div className="trace-row"><span>Artifact mode</span><code>{task.trace?.result?.coding_context?.artifact_mode || '—'}</code></div><div className="trace-row"><span>Estimated input</span><code>{task.trace?.result?.coding_context?.estimated_input ?? '—'}</code></div></TraceSection>
    <TraceSection title="Validation & review"><div className="trace-row"><span>Validation</span><Status value={task.validation_state} /></div>{(task.trace?.result?.validation || []).map((v, i) => <div className="trace-row" key={i}><span>{v.validator}</span><Status value={v.status} /></div>)}<div className="trace-row"><span>Review</span><Status value={task.review_state} /></div><div className="trace-row"><span>Escalation</span><Status value={task.escalation_state} /></div></TraceSection>
    <TraceSection title="Provenance"><div className="trace-row"><span>Run ID</span><code>{task.provenance.run_id || '—'}</code></div><div className="trace-row"><span>Result</span><code>{task.provenance.result_reference || '—'}</code></div><div className="trace-hash">SHA-256 · {task.provenance.result_sha256 || 'Not recorded'}</div>{task.trace?.result?.git_commit && <div className="trace-row"><span>Git commit</span><code>{task.trace.result.git_commit}</code></div>}</TraceSection>
  </aside></div>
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
  return <div className="workshop-view"><div className="workshop-banner"><div className="workshop-mark">⌘</div><div><div className="eyebrow">PROJECT SPACES · PREVIEW</div><h2>Build with context.</h2><p>Project workspaces are a shell in Phase 1. No workspace discovery or project mutation is active.</p></div><Badge tone="amber">DEMO CATALOG</Badge></div><div className="project-grid">{PROJECTS.map(project => <article className="project-card" key={project.name}><div className={`project-cover ${project.accent}`}><span className="cover-grid" /><span className="project-initial">{project.name.slice(0, 1)}</span><Badge>{project.state}</Badge></div><div className="project-info"><div className="eyebrow">{project.type}</div><h3>{project.name}</h3><p>{project.description}</p><div className="project-footer"><span>Workspace card · demo</span><button disabled>OPEN SPACE <b>↗</b></button></div></div></article>)}</div><div className="workshop-foot"><span>LOCAL WORKSPACES</span><i /><span>PROJECT MUTATION DISABLED</span><i /><span>PHASE 1 SHELL</span></div></div>
}

export default function App() {
  const [page, setPage] = useState('chat')
  const [providers, setProviders] = useState([])
  const [missions, setMissions] = useState([])
  const [freepool, setFreepool] = useState(null)
  const [connected, setConnected] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [selectedTask, setSelectedTask] = useState(null)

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

  const pageInfo = useMemo(() => ({
    chat: ['OPERATOR CONSOLE / 01', 'Chat'],
    missions: ['EXECUTION OVERSIGHT / 02', 'Missions'],
    freepool: ['CAPACITY INTELLIGENCE / 03', 'Freepool'],
    workshop: ['PROJECT SPACES / 04', 'Workshop'],
  }[page]), [page])

  function showPage(next) { setSelectedTask(null); setPage(next) }

  return <div className="app-shell">
    <Sidebar page={page} setPage={showPage} connected={connected} />
    <main className="main-area">
      <Header title={pageInfo[1]} eyebrow={pageInfo[0]} connected={connected} onRefresh={refresh} refreshing={refreshing} />
      <div className="page-body">
        {error && <div className="api-alert"><span>!</span>{error}<button onClick={refresh}>RETRY</button></div>}
        {page === 'chat' && <ChatPage providers={providers} connected={connected} />}
        {page === 'missions' && <MissionPage missions={missions} onSelect={setSelectedTask} />}
        {page === 'freepool' && <FreepoolPage data={freepool} />}
        {page === 'workshop' && <WorkshopPage />}
      </div>
      <footer className="footer-line"><span>NEILGPT <b>0.1</b></span><i /><span>PEPPER BROKER AUTHORITY</span><i /><span>READ-ONLY PHASE</span><span className="footer-right">LOCAL-FIRST BY DESIGN</span></footer>
    </main>
    {selectedTask && page === 'missions' && <MissionDrawer task={selectedTask} onClose={() => setSelectedTask(null)} />}
  </div>
}
