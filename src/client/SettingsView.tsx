import styles from './panel.module.css'
import pkg from '../../package.json'
import { tr } from './i18n'
import * as store from './store'

const C = (k: string): string => styles[k] ?? k

export function SwitchRow(props: { label: string; caption?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={C('dshwe-setrow')}>
      <div className={C('dshwe-setinfo')}>
        <div className={C('dshwe-setlabel')}>{props.label}</div>
        {props.caption ? <div className={C('dshwe-setcap')}>{props.caption}</div> : null}
      </div>
      <button type="button" role="switch" aria-checked={props.checked} className={C('dshwe-switch')}
        onClick={() => props.onChange(!props.checked)} aria-label={props.label} />
    </div>
  )
}

export function SelectRow(props: { label: string; caption?: string; value: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void }) {
  return (
    <div className={C('dshwe-setrow')}>
      <div className={C('dshwe-setinfo')}>
        <div className={C('dshwe-setlabel')}>{props.label}</div>
        {props.caption ? <div className={C('dshwe-setcap')}>{props.caption}</div> : null}
      </div>
      <select className={C('dshwe-setselect')} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}

export function SettingsView(props: {
  onChange?: (patch: Partial<store.WsCfg>) => void
  onReset?: () => void
}) {
  const c = store.useCfg()
  const setCfg = props.onChange ?? ((patch: Partial<store.WsCfg>): void => { store.setCfg(patch) })
  const resetCfg = props.onReset ?? ((): void => { store.resetCfg() })
  const refOpts = [
    { value: 'relative', label: tr('settings.refStyle.rel') },
    { value: 'absolute', label: tr('settings.refStyle.abs') },
  ]
  // 版本号取自 package.json(构建时打进 bundle,DSH 加载的代码版本即显示的版本)
  const version = (pkg as { version?: string }).version ?? '?'
  return (
    <div className={C('dshwe-set')}>
      <div className={C('dshwe-star-section')}>
        <div className={C('dshwe-star-row')}>
          <div className={C('dshwe-star-info')}>
            <div className={C('dshwe-star-label')}>{tr('star.ask')}</div>
          </div>
          <a className={C('dshwe-star-link')}
            href="https://github.com/doubleelec/dsh-file-pop"
            target="_blank" rel="noreferrer">
            {tr('star.cta')}
          </a>
        </div>
      </div>
      <div className={C('dshwe-setsec')}>{tr('settings.general')}</div>
      <SwitchRow label={tr('settings.hideNoise')} caption={tr('settings.hideNoise.desc')} checked={c.hideNoise} onChange={(v) => setCfg({ hideNoise: v })} />
      <SwitchRow label={tr('settings.showSize')} checked={c.showSize} onChange={(v) => setCfg({ showSize: v })} />
      <SelectRow label={tr('settings.refStyle')} value={c.refStyle} options={refOpts} onChange={(v) => setCfg({ refStyle: v as 'relative' | 'absolute' })} />
      <div className={C('dshwe-setsec')}>{tr('settings.open')}</div>
      <SwitchRow label={tr('settings.takeover')} caption={tr('settings.takeover.desc')} checked={c.takeover} onChange={(v) => setCfg({ takeover: v })} />
      <SwitchRow label={tr('settings.autoRefresh')} caption={tr('settings.autoRefresh.desc')} checked={c.autoRefresh} onChange={(v) => setCfg({ autoRefresh: v })} />
      <div className={C('dshwe-setfoot')}>
        <button type="button" className={C('dshwe-prevbtn')} onClick={resetCfg}>{tr('settings.restore')}</button>
      </div>
      <div className={C('dshwe-setnote')}>{tr('settings.note')}</div>
      <div className={C('dshwe-setnote')}>{tr('settings.version', { ver: version })}</div>
    </div>
  )
}
