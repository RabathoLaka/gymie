import { useEffect, useId, useRef, useState } from 'react'
import type { ExercisePlayer } from './player'
import { movementFor, type Movement } from './movements'
import './Exercise3D.css'

export { has3D } from './movements'

const data = 'https://raw.githubusercontent.com/cihataykas/talktofit-3d-exercises/80680b74a694138bb78b3e05ccd2ad7b6cb7c073/data'
type Props = {
  /** Use the canonical MP4 stem. Never pass a user-entered asset URL. */
  id: string
  female?: boolean
  onOpenChange?: (open: boolean) => void
}

export function Exercise3D({ id, female = false, onOpenChange }: Props) {
  const movement = movementFor(id)
  if (!movement) return null
  return <Launcher key={id} movement={movement} female={female} onOpenChange={onOpenChange} />
}

function Launcher({ movement, female, onOpenChange }: Omit<Props, 'id'> & { movement: Movement }) {
  const [open, setOpen] = useState(false)
  const [model, setModel] = useState(female)
  const title = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const notify = useRef(onOpenChange)
  notify.current = onOpenChange
  useEffect(() => {
    if (!open) return
    notify.current?.(true)
    return () => notify.current?.(false)
  }, [open])
  return (
    <div className="gymie3d" onClick={e => e.stopPropagation()}>
      <button type="button" aria-haspopup="dialog" className="g3-launch" onClick={() => {
        setModel(female)
        dialog.current?.showModal()
        setOpen(true)
      }}>
        <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
          <path d="M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10" />
        </svg>
        Explore in 3D
      </button>
      <dialog ref={dialog} aria-labelledby={title} onClose={() => setOpen(false)}
        onCancel={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
        <div className="g3-head">
          <div><small>3D FORM GUIDE</small><h2 id={title}>{movement.title}</h2></div>
          <button type="button" onClick={() => dialog.current?.close()}>Close</button>
        </div>
        {open && <>
          <div className="g3-row" role="group" aria-label="Reference model">
            <button type="button" aria-pressed={!model} onClick={() => setModel(false)}>Male model</button>
            <button type="button" aria-pressed={model} onClick={() => setModel(true)}>Female model</button>
          </div>
          <Viewer key={String(model)} movement={movement} female={!!model} />
        </>}
      </dialog>
    </div>
  )
}

function Viewer({ movement, female }: { movement: Movement; female: boolean }) {
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [playing, setPlaying] = useState(false)
  const [slow, setSlow] = useState(false)
  const [notice, setNotice] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const time = useRef<HTMLInputElement>(null)
  const player = useRef<ExercisePlayer | null>(null)

  useEffect(() => {
    const surface = canvas.current!
    let stopped = false
    const release = () => {
      stopped = true
      clearTimeout(timer)
      surface.removeEventListener('webglcontextlost', fail)
      player.current?.dispose()
      player.current = null
    }
    const fail = () => {
      if (stopped) return
      release()
      setState('unavailable')
    }
    const timer = window.setTimeout(fail, 25000)
    const pause = () => {
      player.current?.pause()
      setPlaying(false)
    }
    const visibility = () => { if (document.hidden) pause() }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const start = async () => {
      if (!surface.getContext('webgl2', { antialias: true, alpha: true })) return fail()
      const { ExercisePlayer, notices } = await import('./player')
      if (stopped) return
      setNotice(notices)
      const view = new ExercisePlayer(surface, {
        data, accent: 0x7544ff, background: 0xf1f4fb,
        onFrame: n => { if (time.current) time.current.value = String(n) },
      })
      player.current = view
      view.pause()
      const loaded = await view.load(movement.clip, female ? 'female' : 'male', movement.shares)
      if (stopped) return
      if (!loaded || !view.frames) return fail()
      clearTimeout(timer)
      setState('ready')
      if (!reduce.matches && !document.hidden) {
        view.play()
        setPlaying(true)
      }
    }
    surface.addEventListener('webglcontextlost', fail)
    document.addEventListener('visibilitychange', visibility)
    reduce.addEventListener('change', pause)
    void start().catch(fail)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      reduce.removeEventListener('change', pause)
      release()
    }
  }, [movement, female])

  const seek = (frame: number) => {
    player.current?.pause()
    player.current?.seek(frame)
    setPlaying(false)
  }

  return <>
    <div className="g3-stage">
      <canvas ref={canvas} role="img" aria-label={movement.title + ' 3D demonstration'} />
      {state !== 'ready' && <p role="status">{state === 'loading' ? 'Loading 3D movement…' :
        '3D is unavailable. Close this guide to keep using the video and exercise cues.'}</p>}
    </div>
    {state === 'ready' && <>
      <p>Drag to rotate. Pinch to zoom. Scrub to pause at a specific point.</p>
      <input ref={time} aria-label="Movement frame" type="range" min={0}
        max={(player.current?.frames ?? 1) - 1} defaultValue={0} onChange={e => seek(e.currentTarget.valueAsNumber)} />
      <div className="g3-row">
        <button className="g3-primary" type="button" onClick={() => {
          if (playing) player.current?.pause()
          else player.current?.play()
          setPlaying(!playing)
        }}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" aria-pressed={slow} onClick={() => {
          if (player.current) player.current.speed = slow ? 1 : 0.5
          setSlow(!slow)
        }}>Half speed</button>
      </div>
      <div className="g3-row">
        <button type="button" aria-label="Rotate left" onClick={() => player.current?.rotateView(-Math.PI/4)}>↶ Left</button>
        <button type="button" onClick={() => player.current?.resetView()}>Reset view</button>
        <button type="button" aria-label="Rotate right" onClick={() => player.current?.rotateView(Math.PI/4)}>Right ↷</button>
      </div>
      <p>Illustrative movement and muscle highlights. The guide cannot assess your form or weight.</p>
    </>}
    {notice && <details><summary>3D source and licences</summary><pre>{notice}</pre></details>}
  </>
}
