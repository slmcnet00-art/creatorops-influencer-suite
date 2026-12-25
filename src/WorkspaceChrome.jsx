import { CloudCheck, CloudOff, ExternalLink, LoaderCircle, Plus, Target, TriangleAlert } from 'lucide-react'
import './workspaceChrome.css'

const SYNC_CHIPS = {
  cloud: ['ok', CloudCheck],
  connecting: ['info', LoaderCircle],
  saving: ['info', LoaderCircle],
  local: ['type', CloudOff],
  error: ['danger', TriangleAlert],
  conflict: ['danger', TriangleAlert],
  auth: ['warn', TriangleAlert],
}
const MODE_LABELS = { influencer: '인플루언서 협업', owned: '자체 제작', hybrid: '협업 + 자체 제작' }

// The one place where the working brand and campaign are chosen. Every screen reads these.
export function WorkspaceTopBar({ brands = [], brand, onBrand, onAddBrand, campaigns = [], campaign, onCampaign, syncStatus }) {
  const [tone, Icon] = SYNC_CHIPS[syncStatus?.mode] || SYNC_CHIPS.local
  const hasBrand = brands.some((item) => String(item.id) === String(brand?.id))
  return <div className="wc-topbar" aria-label="작업 범위">
    <label className="wc-context"><span className="wc-context-avatar" aria-hidden="true">{(brand?.name || '?').slice(0, 1)}</span><span className="wc-context-label">브랜드</span>
      <select aria-label="브랜드" value={hasBrand ? brand.id : ''} onChange={(event) => onBrand(event.target.value)}>
        {!hasBrand && <option value="">브랜드 없음</option>}
        {brands.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    {onAddBrand && <button type="button" className="wc-icon-button" title="브랜드 추가" aria-label="브랜드 추가" onClick={onAddBrand}><Plus size={15}/></button>}
    <label className="wc-context"><Target size={16} aria-hidden="true"/><span className="wc-context-label">캠페인</span>
      <select aria-label="캠페인" value={campaign?.id ?? ''} disabled={!campaigns.length} onChange={(event) => onCampaign(event.target.value)}>
        {!campaign && <option value="">{campaigns.length ? '캠페인 선택' : '캠페인 없음'}</option>}
        {campaigns.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>
    {campaign && <span className="wc-chip wc-chip-type">{MODE_LABELS[campaign.executionMode || 'influencer']}</span>}
    <span className="wc-spacer"/>
    {syncStatus && <span className={`wc-chip wc-chip-${tone}`} role={tone === 'danger' ? 'alert' : 'status'} title={syncStatus.detail || ''}><Icon size={14} aria-hidden="true"/>{syncStatus.label}</span>}
  </div>
}

// Tabs that tie the screens of one job together. A tab with `href` opens another site and says so.
export function SectionTabs({ label, tabs = [], active, onSelect }) {
  return <nav className="wc-tabs" aria-label={label}>
    {tabs.map((tab) => tab.href
      ? <a key={tab.id} className="wc-tab" href={tab.href} target="_blank" rel="noreferrer" title={tab.title}>{tab.label}<ExternalLink size={12} aria-label="새 창"/></a>
      : <button key={tab.id} type="button" className="wc-tab" aria-current={active === tab.id ? 'page' : undefined} disabled={tab.disabled} title={tab.title} onClick={() => onSelect(tab.id)}>
          {tab.icon}{tab.label}{tab.count != null && <span className="wc-tab-count">{tab.count}</span>}
        </button>)}
  </nav>
}

export function NavGroup({ children }) {
  return <p className="wc-nav-group">{children}</p>
}
