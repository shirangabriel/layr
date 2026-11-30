/**
 * Off-screen stage for render requests the canvas can't answer as it stands: another layout
 * (`layout=web`, `mobile:landscape`…) or a screen state (`state=loading`, `state=all`).
 * Mounts the screens out of view, captures them in order, then unmounts; the user's page,
 * platform, selection and state previews are untouched.
 */
import { useEffect, useRef } from 'react'
import type { RenderRequest } from '../agent-protocol/useAgentProtocol'
import type { Fidelity, TargetPlatform } from '../projects/types'
import { frameForDevice } from '../scene/devices'
import { projectScreen } from '../scene/platform-layout'
import type { MobileScreen as MobileScreenData, Scene } from '../scene/types'
import { answerRender, answerReview } from './captureScreens'
import { MobileScreen } from './MobileScreen'

type Layout = NonNullable<RenderRequest['layout']>

/** The screen as it is laid out for `layout` (or as the canvas shows it), at its canvas origin. */
function screenForLayout(screen: MobileScreenData, layout: Layout | null | undefined): MobileScreenData {
  if (!layout) return { ...screen, x: 0, y: 0 }
  const projected = { ...projectScreen(screen, layout.platform), x: 0, y: 0 }
  if (layout.platform !== 'mobile' || projected.orientation === layout.orientation) return projected
  return { ...projected, ...frameForDevice(projected.deviceId, layout.orientation), orientation: layout.orientation }
}

const noop = () => {}

/** Whether a request needs the stage (the canvas alone can't draw it). */
export const needsStage = (req: RenderRequest) =>
  req.mode === 'review' || Boolean(req.layout) || Boolean(req.items?.some((i) => i.state !== 'default'))

export function RenderStage({
  job,
  scene,
  platforms,
  activePlatform,
  fidelity,
  onDone,
}: {
  job: RenderRequest
  scene: Scene
  platforms: TargetPlatform[]
  activePlatform: TargetPlatform
  fidelity: Fidelity
  onDone: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    // Two frames: let the staged screens lay out (and measure) before capturing.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!live || !ref.current) return
        const els = [...ref.current.querySelectorAll<HTMLElement>(':scope > .render-stage-slot > .mobile-screen')]
        if (job.mode === 'review') {
          void answerReview(scene, job, els.map((el) => ({ el, screenId: el.dataset.screenId! }))).finally(onDone)
        } else void answerRender(scene, job, els).finally(onDone)
      }),
    )
    return () => {
      live = false
    }
    // One capture per job.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.requestId])

  const items = job.items ?? job.screenIds.map((screenId) => ({ screenId, state: 'default' }))
  return (
    <div ref={ref} className="render-stage" aria-hidden>
      {items.map(({ screenId, state }, i) => {
        const s = scene.screens.find((x) => x.id === screenId)
        if (!s) return null
        return (
          <div key={`${screenId}@${state}#${i}`} className="render-stage-slot">
            <MobileScreen
              screen={screenForLayout(s, job.layout)}
              scene={scene}
              selection={null}
              inspectMode={false}
              platforms={platforms}
              activePlatform={job.layout?.platform ?? activePlatform}
              fidelity={fidelity}
              forcedState={state}
              onSelectScreen={noop}
              onSelectElement={noop}
              onScreenContextMenu={noop}
              onElementContextMenu={noop}
              mutate={async () => {}}
            />
          </div>
        )
      })}
    </div>
  )
}
