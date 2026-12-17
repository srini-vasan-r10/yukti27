import { useEffect, useRef, useState } from 'react'

/**
 * YUKTI '27 — the phone loading screen.
 *
 * On a phone the hero has no room for the 3D robot, so the robot gets its
 * moment here instead: it animates above a progress bar while the page and the
 * engine arrive, then the screen lifts and the hero is there.
 *
 * The bar is tied to real work, not a timer:
 *   0.06  the screen is on
 *   0.20  the 3D engine module has loaded
 *   0.20–0.80  the robot model downloading, by bytes received
 *   0.80–1.00  the rest of the page (images, fonts) finishing
 * A floor keeps it from stalling visibly, and the screen never stays longer
 * than MAX_MS even if something is slow.
 *
 * Desktop never sees it: the component renders nothing above 768px.
 */
const MIN_MS = 900
const MAX_MS = 4000
const MODEL_URL = '/animated-robot.glb'

export default function PhoneRobotLoader() {
  const [isPhone] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 768)
  const [progress, setProgress] = useState(0.06)
  const [done, setDone] = useState(false)
  const canvasRef = useRef(null)
  const state = useRef({ model: 0, page: 0, engine: 0 })

  useEffect(() => {
    if (!isPhone) return undefined
    const started = performance.now()
    let cancelled = false
    let renderer = null
    let raf = 0
    let mixer = null
    let clock = null

    const startedAt = started
    const compute = () => {
      const { engine, model, page } = state.current
      const byWork = 0.06 + 0.14 * engine + 0.6 * model + 0.2 * page
      // Floor: never let the bar sit still while we wait on something we cannot
      // measure, and never overtake real work by more than a little.
      const elapsed = performance.now() - startedAt
      const floor = Math.min(0.94, 0.06 + 0.88 * (elapsed / MIN_MS))
      return Math.min(1, Math.max(byWork, Math.min(floor, byWork + 0.25)))
    }

    const paint = () => {
      if (cancelled) return
      setProgress(compute())
    }

    const maybeFinish = () => {
      if (cancelled) return
      const elapsed = performance.now() - startedAt
      const workDone = state.current.engine > 0 && state.current.model >= 1 && state.current.page >= 1
      if ((workDone && elapsed >= MIN_MS) || elapsed >= MAX_MS) {
        setProgress(1)
        setTimeout(() => {
          if (!cancelled) setDone(true)
        }, 220)
      }
    }

    const onLoad = () => {
      state.current.page = 1
      paint()
      maybeFinish()
    }
    if (document.readyState === 'complete') onLoad()
    else window.addEventListener('load', onLoad, { once: true })

    // ── the robot itself, the same model and clips as the desktop hero ──
    ;(async () => {
      try {
        const THREE = await import('three')
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
        if (cancelled) return
        state.current.engine = 1
        paint()

        const canvas = canvasRef.current
        if (!canvas) return
        renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
        const size = 168
        renderer.setSize(size, size, false)
        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
        camera.position.set(0, 0.2, 5.2)

        scene.add(new THREE.AmbientLight(0xffffff, 0.55))
        const key = new THREE.DirectionalLight(0xffe3a3, 2.1)
        key.position.set(3, 4, 5)
        scene.add(key)
        const rim = new THREE.PointLight(0x9b6bff, 18, 12, 2)
        rim.position.set(-3, -1, 3)
        scene.add(rim)

        const gltf = await new Promise((resolve, reject) => {
          new GLTFLoader().load(
            MODEL_URL,
            resolve,
            (ev) => {
              if (ev && ev.lengthComputable && ev.total > 0) {
                state.current.model = Math.min(1, ev.loaded / ev.total)
                paint()
              }
            },
            reject,
          )
        })
        if (cancelled) return
        state.current.model = 1
        paint()

        const model = gltf.scene
        const box = new THREE.Box3().setFromObject(model)
        const dims = new THREE.Vector3()
        const centre = new THREE.Vector3()
        box.getSize(dims)
        box.getCenter(centre)
        const maxDim = Math.max(dims.x, dims.y, dims.z) || 1
        model.scale.setScalar(2.5 / maxDim)
        model.position.sub(centre.multiplyScalar(2.5 / maxDim))
        model.rotation.y = 0.42
        scene.add(model)

        if (gltf.animations && gltf.animations.length) {
          mixer = new THREE.AnimationMixer(model)
          const picks = ['wave', 'dance', 'thumbsup']
          picks
            .map((p) => gltf.animations.find((c) => c.name.toLowerCase().includes(p)))
            .filter(Boolean)
            .forEach((clip) => mixer.clipAction(clip).play())
        }
        clock = new THREE.Clock()
        const loop = () => {
          if (cancelled) return
          const dt = clock.getDelta()
          if (mixer) mixer.update(dt)
          renderer.render(scene, camera)
          raf = requestAnimationFrame(loop)
        }
        loop()
        maybeFinish()
      } catch (err) {
        // No engine or no model: the bar still finishes on page load and the
        // hero is not held back.
        state.current.engine = 1
        state.current.model = 1
        paint()
        maybeFinish()
      }
    })()

    const tick = setInterval(() => {
      paint()
      maybeFinish()
    }, 120)

    return () => {
      cancelled = true
      clearInterval(tick)
      window.removeEventListener('load', onLoad)
      cancelAnimationFrame(raf)
      if (renderer) renderer.dispose()
    }
  }, [isPhone])

  if (!isPhone || done) return null

  return (
    <div className={`phone-loader${progress >= 1 ? ' is-full' : ''}`} aria-live="polite" aria-label="Loading YUKTI '27">
      <div className="phone-loader-inner">
        <canvas ref={canvasRef} className="phone-loader-robot" width="168" height="168" aria-hidden="true" />
        <div className="phone-loader-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(progress * 100)}>
          <span style={{ width: `${Math.max(4, Math.round(progress * 100))}%` }} />
        </div>
        <span className="phone-loader-label">LOADING YUKTI ’27</span>
      </div>
    </div>
  )
}
