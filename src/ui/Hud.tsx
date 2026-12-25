import { Map as MapIcon, RotateCcw, RotateCw } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { GameEngine } from '../game/GameEngine'
import { BuildToolbar } from './BuildToolbar'
import { FilePanel } from './FilePanel'
import { toggleFullScreen } from './fullScreen'
import { HomeScreenDialog } from './HomeScreenDialog'
import { MapDialog } from './MapDialog'
import { MiniPanel, Sight } from './MiniPanels'
import { PlanBar } from './PlanBar'
import { SailPanel } from './SailPanel'
import { SidePanel } from './SidePanel'
import type { Side } from './SidePanel'
import { StatusBar } from './StatusBar'
import { EventsDialog, LiveEvent, SummaryDialog } from './EventsDialog'
import { ResortsDialog } from './ResortsDialog'
import { TrophyDialog } from './TrophyDialog'
import type { WindowName } from './windows'
import { SwingPanel } from './SwingPanel'
import { COMPACT, useMediaQuery } from './useMediaQuery'

const round = 'panel grid size-11 place-items-center hover:bg-parchment'

/** Keeps clear of the notch and the home bar. */
const safeArea = {
  paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
  paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
  paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
  paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
}

export function Hud({ engine }: { engine: GameEngine }) {
  const view = useSyncExternalStore(engine.subscribe, engine.getView)
  const compact = useMediaQuery(COMPACT)
  // Kept here so the same panel is open again after a round of golf or a sail.
  const [side, setSide] = useState<Side>(compact ? null : 'office')
  const building = !view.play && !view.sail && !view.mini
  // Small screens show a panel or the tools, not both.
  const covered = building && compact && (side !== null || view.selected !== null)
  const [window, setWindow] = useState<WindowName | null>(null)
  const close = () => setWindow(null)
  const { summary } = engine.economy.state.events
  const message = view.verdict || view.sail?.message || view.mini?.message || (view.play || view.mini ? null : view.notice?.text)
  const bottom = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'f' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement)) void toggleFullScreen()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // Tell the camera how much of the view the bottom panel hides.
  useEffect(() => {
    const element = bottom.current
    if (!element) return
    // The view holds still while a building is being placed, so the spot stays under the pointer.
    const observer = new ResizeObserver(() => {
      if (!engine.getView().plan) engine.renderer.setBottomInset(element.offsetHeight)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [engine])

  return (
    <>
      {view.mini?.kind === 'hunt' && !view.mini.result && <Sight engine={engine} />}
      <div style={safeArea} className="pointer-events-none absolute inset-0 flex flex-col justify-between gap-3 [&_.panel]:pointer-events-auto">
        <div className="flex items-start justify-between gap-3 compact:flex-col compact:gap-2 short:!flex-row">
          <div className="flex flex-col items-start gap-3 compact:w-full compact:gap-2 short:!w-auto">
            <StatusBar engine={engine} view={view} onOpen={building ? setWindow : null} />
            {building && !compact && <FilePanel engine={engine} view={view} onOpen={setWindow} />}
          </div>
          {building && (
            <div className="flex items-start justify-between gap-2 compact:w-full short:!w-auto short:flex-1">
              {compact && <FilePanel engine={engine} view={view} onOpen={setWindow} />}
              <SidePanel engine={engine} view={view} side={side} setSide={setSide} onOpen={setWindow} />
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-3 compact:gap-2">
          {building && !covered && <LiveEvent engine={engine} />}
          <div role="status" className="min-h-10 short:min-h-0">
            {message && (
              <p className={`rounded-3xl px-5 py-2 text-center font-medium text-cream compact:text-sm ${view.sail?.aground ? 'bg-flag text-xl' : 'bg-pine'}`}>
                {message}
              </p>
            )}
          </div>
          <div className="flex w-full items-end justify-center gap-3 compact:flex-col compact:gap-2.5 short:!flex-row">
            <div ref={bottom} className="flex w-full max-w-max min-w-0 justify-center has-[[aria-label$='_controls']]:max-w-3xl has-[[aria-label$='_controls']]:flex-1 compact:order-2 compact:self-center short:!order-none">
              {view.play ? <SwingPanel engine={engine} play={view.play} /> : view.sail ? <SailPanel engine={engine} sail={view.sail} /> : view.mini ? <MiniPanel engine={engine} mini={view.mini} /> : (
                <div className={`flex max-w-full flex-col items-center gap-2.5 ${covered ? 'hidden' : ''}`}>
                  {view.plan && <PlanBar engine={engine} plan={view.plan} />}
                  {/* The question takes the place of the tools, which keep their open tab. */}
                  <div className={`max-w-full ${view.plan ? 'hidden' : ''}`}><BuildToolbar engine={engine} view={view} /></div>
                </div>
              )}
            </div>
            <div className={`flex flex-col gap-2.5 compact:flex-row short:!flex-col ${covered || view.mini || (view.play && !view.play.overhead) ? 'hidden' : ''}`}>
              {building && (
                <button type="button" className={round} title="Map" aria-label="Map" onClick={() => setWindow('map')}>
                  <MapIcon size={20} />
                </button>
              )}
              <button type="button" className={round} title="Rotate view left (Q)" aria-label="Rotate view left" onClick={() => engine.rotateCamera(1)}>
                <RotateCw size={20} />
              </button>
              <button type="button" className={round} title="Rotate view right (E)" aria-label="Rotate view right" onClick={() => engine.rotateCamera(-1)}>
                <RotateCcw size={20} />
              </button>
            </div>
          </div>
        </div>
      </div>
      {view.card && (
        <div className="scorecard pointer-events-none absolute top-1/4 left-1/2 panel !bg-gold px-8 py-4 text-center" role="status">
          <p className="text-3xl font-bold">{view.card.title}</p>
          <p className="font-medium">{view.card.detail}</p>
        </div>
      )}
      {building && window === 'trophies' && <TrophyDialog engine={engine} view={view} onClose={close} />}
      {building && window === 'map' && <MapDialog engine={engine} onClose={close} />}
      {building && window === 'events' && <EventsDialog engine={engine} view={view} onClose={close} />}
      {building && (window === 'resorts' || view.welcome) && <ResortsDialog engine={engine} view={view} onClose={close} />}
      {building && window === 'homescreen' && !view.welcome && <HomeScreenDialog onClose={close} />}
      {building && window === null && !view.welcome && summary && <SummaryDialog summary={summary} onClose={() => engine.dismissSummary()} />}
    </>
  )
}
