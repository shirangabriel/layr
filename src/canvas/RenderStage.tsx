/**
 * Off-screen stage for render requests that ask for a layout the canvas isn't showing
 * (`layout=web`, `mobile:landscape`…). Mounts the screens in that layout out of view,
 * captures them, then unmounts; the user's page, platform and selection are untouched.
 */
import { useEffect, useRef } from 'react'
import type { RenderRequest } from '../agent-protocol/useAgentProtocol'
import type { Fidelity, TargetPlatform } from '../projects/types'
import { frameForDevice } from '../scene/devices'
import { projectScreen } from '../scene/platform-layout'
import type { MobileScreen as MobileScreenData, Scene } from '../scene/types'
import { answerRender } from './captureScreens'
import { MobileScreen } from './MobileScreen'

type Layout = NonNullable<RenderRequest['layout']>

/** The screen as it is laid out for `layout`, at its canvas origin. */
function screenForLayout(screen: MobileScreenData, layout: Layout): MobileScreenData {
  const projected = { ...projectScreen(screen, layout.platform), x: 0, y: 0 }
  if (layout.platform !== 'mobile' || projected.orientation === layout.orientation) return projected
  return { ...projected, ...frameForDevice(projected.deviceId, layout.orientation), orientation: layout.orientation }
}

const noop = () => {}

export function RenderStage({
  job,
  scene,
  platforms,
  fidelity,
  onDone,
}: {
  job: RenderRequest & { layout: Layout }
  scene: Scene
  platforms: TargetPlatform[]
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
        void answerRender(scene, job, ref.current).finally(onDone)
      }),
    )
    return () => {
      live = false
    }
    // One capture per job.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.requestId])

  const screens = job.screenIds
    .map((id) => scene.screens.find((s) => s.id === id))
    .filter((s): s is MobileScreenData => !!s)
  return (
    <div ref={ref} className="render-stage" aria-hidden>
      {screens.map((s) => (
        <div key={s.id} className="render-stage-slot">
          <MobileScreen
            screen={screenForLayout(s, job.layout)}
            scene={scene}
            selection={null}
            inspectMode={false}
            platforms={platforms}
            activePlatform={job.layout.platform}
            fidelity={fidelity}
            onSelectScreen={noop}
            onSelectElement={noop}
            onScreenContextMenu={noop}
            onElementContextMenu={noop}
            mutate={async () => {}}
          />
        </div>
      ))}
    </div>
  )
}
