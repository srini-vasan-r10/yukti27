/**
 * YUKTI '27 — the persistent 3D backdrop behind every page.
 *
 * Kept out of the app bundle on purpose: three.js and the GLB models are only
 * ever fetched by a desktop browser, and only after the page has painted (see
 * the caller in App.jsx). A phone downloads none of it.
 *
 * THREE and GLTFLoader are passed in by the caller's dynamic import, so this
 * module never pulls them into the entry chunk.
 */
import { CHRISTMAS_EDITION } from '../utils/edition'

export default function initThreeScene({ THREE, GLTFLoader, canvas }) {
  let renderer, scene, camera, core, group, particles, stars = []
  let mouseX = 0, mouseY = 0
  let scrollYCurrent = window.scrollY, lastScrollY = window.scrollY
  let scrollVelocity = 0, targetVelocity = 0

  const handleScroll = () => {
    scrollYCurrent = window.scrollY
    const delta = scrollYCurrent - lastScrollY
    targetVelocity = delta * 0.04
    lastScrollY = scrollYCurrent

  }
  window.addEventListener('scroll', handleScroll, { passive: true })

  const handleMouseMove = (e) => {
    mouseX = (e.clientX / window.innerWidth - 0.5) * 2
    mouseY = (e.clientY / window.innerHeight - 0.5) * 2
  }
  window.addEventListener('pointermove', handleMouseMove, { passive: true })

  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: window.innerWidth > 700,
      powerPreference: 'high-performance',
    })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8))
    renderer.setSize(window.innerWidth, window.innerHeight, false)
    renderer.setClearColor(0x000000, 0)

    scene = new THREE.Scene()
    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100)
    const isMobile = window.innerWidth <= 820
    camera.position.set(0, 0, isMobile ? 14 : 11)

    // Strict Royal Purple & Brilliant Metallic Gold Materials (Zero Blue Tones)
    const deepGoldMat = new THREE.MeshStandardMaterial({
      color: 0xC59B3C, // Deep Gold #C59B3C
      metalness: 0.92,
      roughness: 0.16,
      emissive: 0x4D1D64, // Medium Purple Shading #4D1D64
      emissiveIntensity: 0.4,
    })
    const brightGoldMat = new THREE.MeshStandardMaterial({
      color: 0xF5D77F, // Golden Yellow Highlights #F5D77F
      metalness: 0.88,
      roughness: 0.18,
      emissive: 0xC59B3C,
      emissiveIntensity: 0.45,
    })
    const royalPurpleMat = new THREE.MeshStandardMaterial({
      color: 0x4D1D64, // Royal Medium Purple #4D1D64
      metalness: 0.85,
      roughness: 0.25,
      emissive: 0x1F0E2C, // Deep Purple #1F0E2C
      emissiveIntensity: 0.55,
    })
    const sparkWireMat = new THREE.MeshBasicMaterial({
      color: 0xFFF2A6, // Bright Spark #FFF2A6
      wireframe: true,
      transparent: true,
      opacity: 0.65,
    })

    // -- ANIMATED QUATERNIUS ROBOT (CC0) - floats left of the hero card, astronauts stay behind --
    let robotMixer = null
    // Set once the model is in: steps the robot's walk. Declared out here so the
    // render loop can call it without knowing anything about the clips.
    let walkStep = null
    // The mascot is out of the home hero (27 Dec 2026). The star field and the
    // core stay as the page's backdrop, and the model is never fetched.
    const HERO_ROBOT = false
    const gltfLoader = new GLTFLoader()
    if (HERO_ROBOT) gltfLoader.load(
      '/animated-robot.glb',
      (gltf) => {
        const model = gltf.scene
        // Normalize scale and re-center the model on its own origin
        const box = new THREE.Box3().setFromObject(model)
        const size = new THREE.Vector3()
        const center = new THREE.Vector3()
        box.getSize(size)
        box.getCenter(center)
        const maxDim = Math.max(size.x, size.y, size.z) || 1
        const normScale = 2.3 / maxDim
        model.scale.setScalar(normScale)
        model.position.sub(center.multiplyScalar(normScale))

        const wrapper = new THREE.Group()
        wrapper.add(model)
        wrapper.position.set(-4.55, 0.0, 0.6)
        // Size to ~70% of the viewport height, then keep it inside the column to the
        // left of the hero card: never wider than that column, and centred in it, so
        // it can never clip the screen edge or crowd the copy.
        const distToCamera = camera.position.z - wrapper.position.z
        const viewHeight = 2 * distToCamera * Math.tan((camera.fov * Math.PI) / 360)
        const viewWidth = viewHeight * camera.aspect
        const modelH = (size.y * normScale) || 1
        const modelW = (size.x * normScale) || 1
        let robotScale = (0.6 * viewHeight) / modelH
        const copyEl = document.querySelector('.hero-copy')
        const copyRect = copyEl ? copyEl.getBoundingClientRect() : null
        const copyLeft = copyRect ? copyRect.left : 0
        const vhPx = window.innerHeight || 900
        // Any real column to the left of the card is enough to fit him into: at
        // 45% a narrower desktop-mode phone got no column and he was clipped.
        const sideBySide = copyLeft > window.innerWidth * 0.26
        if (sideBySide) {
          const leftWorld = -viewWidth / 2
          const cardLeftWorld = (copyLeft - window.innerWidth / 2) * (viewWidth / window.innerWidth)
          const freeWidth = cardLeftWorld - leftWorld
          // The wave and dance clips swing the arms well past the rest pose, so the
          // static bounding box understates the on-screen width; allow for that.
          const ARM_SWING = 1.6
          const MARGIN = 0.22
          robotScale = Math.min(robotScale, (freeWidth * 0.92) / (modelW * ARM_SWING))
          // Centre him in the column, then pull him back inside if an outstretched
          // arm would still cross the screen edge or the card edge.
          const halfSpan = (modelW * robotScale * ARM_SWING) / 2
          const minX = leftWorld + halfSpan + MARGIN
          const maxX = cardLeftWorld - halfSpan - MARGIN
          const centreX = leftWorld + freeWidth * 0.56
          wrapper.position.x = minX <= maxX ? Math.min(Math.max(centreX, minX), maxX) : (leftWorld + cardLeftWorld) / 2
          // He wants the mascot standing at the foot of the hero, across the
          // bottom area: as large as the column allows, with his feet on the
          // hero's bottom edge, instead of a small figure squeezed into the space
          // above the clock. The floor sits a little above the hero's edge so the
          // feet are not swallowed by the dissolve that closes the hero.
          const heroEl = document.querySelector('.hero')
          const heroRect = heroEl ? heroEl.getBoundingClientRect() : null
          // He stands above the clock card in the same left column: his feet sit
          // on that card's top edge, so nothing overlaps and the whole figure is
          // inside the fold. About 60% of the viewport height, and never taller
          // than the room above the clock, so the head is not cropped either.
          const clockEl = document.querySelector('.hero-countdown')
          const clockRect = clockEl ? clockEl.getBoundingClientRect() : null
          const cueEl = document.querySelector('.scroll-cue')
          const cueRect = cueEl ? cueEl.getBoundingClientRect() : null
          const heroBottom = heroRect ? heroRect.bottom : vhPx
          const aboveClock = clockRect && clockRect.height > 0 ? clockRect.top - 18 : heroBottom - 64
          const aboveCue = cueRect && cueRect.height > 0 ? cueRect.top - 16 : heroBottom
          const floorPx = Math.min(aboveClock, aboveCue)
          const headroomPx = Math.max(180, floorPx - (heroRect ? heroRect.top : 0) - 20)
          const targetWorldH = Math.min(0.6 * viewHeight, (headroomPx * viewHeight) / vhPx)
          robotScale = Math.min(robotScale, targetWorldH / modelH)
          const modelWorldH = modelH * robotScale
          wrapper.position.y = (0.5 - floorPx / vhPx) * viewHeight + modelWorldH / 2
        }
        wrapper.scale.setScalar(robotScale)
        wrapper.rotation.y = 0.5
        scene.add(wrapper)

        // Dedicated hero light: a soft warm-gold spotlight trained on the robot
        // plus a faint golden glow hugging it. Fixed, like the robot itself.
        const robotSpot = new THREE.SpotLight(0xFFE3A3, 110, 25, Math.PI / 7, 0.6, 1.4)
        robotSpot.position.set(isMobile ? 0.4 : -1.6, isMobile ? wrapper.position.y + 2.6 : 4.2, 6.2)
        robotSpot.target = wrapper
        scene.add(robotSpot)

        const robotGlow = new THREE.PointLight(0xF5D77F, 14, 7, 1.6)
        robotGlow.position.set(isMobile ? -0.9 : -4.2, isMobile ? wrapper.position.y + 0.2 : 1.1, isMobile ? 2.4 : 2.1)
        scene.add(robotGlow)

        // ── the floor light ────────────────────────────────────
        // A warm uplight at the robot's feet rather than a painted disc: a flat
        // glow texture banded into visible rings on a dark page and read as a
        // spotlight, so the light is real and has no edges to give it away.
        const feetY = wrapper.position.y - (modelH * robotScale) / 2
        const floorLight = new THREE.PointLight(0xF5D77F, 9, 6, 2)
        floorLight.position.set(wrapper.position.x, feetY - 0.25, wrapper.position.z + 1.4)
        scene.add(floorLight)

        // ── the Christmas hat ──────────────────────────────────
        // Parented to the head bone, so it sits on the robot's head and travels
        // with it through every clip. Sized from the robot's own height rather
        // than from the head bone's box (a skinned bone's box is the bind pose
        // and reads far too small on this model), and its world rotation and
        // scale are cancelled so the hat stands upright instead of inheriting
        // whatever the bone's axes happen to be.
        if (CHRISTMAS_EDITION) {
          const head = model.getObjectByName('Head')
          if (head) {
            wrapper.updateWorldMatrix(true, true)
            const bodyBox = new THREE.Box3().setFromObject(wrapper)
            const H = bodyBox.max.y - bodyBox.min.y
            const headW = H * 0.27
            const brimR = headW * 0.66
            const brimH = H * 0.035
            const coneH = H * 0.25
            const ballR = H * 0.048

            const red = new THREE.MeshStandardMaterial({
              color: 0xc62828, roughness: 0.62, metalness: 0.04, emissive: 0x420707, emissiveIntensity: 0.6,
            })
            const fur = new THREE.MeshStandardMaterial({
              color: 0xf7f1e3, roughness: 0.85, metalness: 0, emissive: 0x2a2620, emissiveIntensity: 0.35,
            })

            const hat = new THREE.Group()
            const brim = new THREE.Mesh(new THREE.CylinderGeometry(brimR, brimR, brimH, 30, 1, false), fur)
            brim.position.y = brimH * 0.5
            hat.add(brim)

            const cone = new THREE.Mesh(new THREE.CylinderGeometry(brimR * 0.07, brimR * 0.86, coneH, 30, 1, false), red)
            cone.position.y = brimH + coneH * 0.5
            hat.add(cone)

            const ball = new THREE.Mesh(new THREE.SphereGeometry(ballR, 18, 14), fur)
            ball.position.set(0, brimH + coneH + ballR * 0.35, 0)
            hat.add(ball)

            // A small lean gives it life without pushing the brim off the head.
            hat.rotation.z = 0.09

            const headPos = new THREE.Vector3()
            head.getWorldPosition(headPos)
            const seat = new THREE.Vector3(headPos.x, bodyBox.max.y - H * 0.03, headPos.z)
            head.worldToLocal(seat)
            hat.position.copy(seat)

            const headQuat = new THREE.Quaternion()
            head.getWorldQuaternion(headQuat)
            hat.quaternion.copy(headQuat.invert())

            const headScale = new THREE.Vector3()
            head.getWorldScale(headScale)
            hat.scale.setScalar(1 / (headScale.x || 1))

            head.add(hat)
          }
        }

        // ── the robot's entrance ───────────────────────────────
        // It stands where it is and cycles through its own clips: a wave, then a
        // thumbs-up, over and over. There is no walking and no travel: the walk
        // clip and the camera dolly that went with it are gone.
        if (gltf.animations && gltf.animations.length > 0) {
          robotMixer = new THREE.AnimationMixer(model)
          const findClip = (needle) => gltf.animations.find((c) => c.name.toLowerCase().includes(needle))
          const walkClip = null
          const idleClip = findClip('idle') || findClip('standing')
          // Every clip the model has, in an order that reads as a character
          // doing things rather than a shuffle: settle, greet, show off, react,
          // goof around, then bow out and start again. Walking and WalkJump are
          // deliberately absent.
          const featureClips = ['idle', 'wave', 'thumbsup', 'yes', 'no', 'punch', 'jump', 'dance', 'sitting', 'standing', 'death']
            .map(findClip)
            .filter(Boolean)

          const homeX = wrapper.position.x
          const homeRotY = wrapper.rotation.y
          // The walk is desktop only. On a phone the robot stays where it is and
          // plays the wave / dance / thumbs-up it always did.
          const travel = 1.35
          const speed = 0.72
          const legTime = travel / speed
          const pauseTime = 0.7

          let currentAction = null
          const play = (clip, loop, fade = 0.28) => {
            if (!clip) return null
            const action = robotMixer.clipAction(clip)
            action.reset()
            action.setLoop(loop, loop === THREE.LoopOnce ? 1 : Infinity)
            action.play()
            if (currentAction && currentAction !== action) currentAction.crossFadeTo(action, fade, false)
            currentAction = action
            return action
          }

          const walkLoop = walkClip ? play(walkClip, THREE.LoopRepeat) : null
          const idleLoop = idleClip ? robotMixer.clipAction(idleClip) : null
          if (idleLoop) {
            idleLoop.setLoop(THREE.LoopRepeat, Infinity)
            idleLoop.play()
            idleLoop.setEffectiveWeight(0)
          }

          let phase = 'features'
          let elapsed = 0
          let featureIdx = 0
          let featureTimer = 0

          const nextFeature = () => {
            if (!featureClips.length) return
            const clip = featureClips[featureIdx % featureClips.length]
            featureIdx += 1
            featureTimer = 0
            const a = play(clip, THREE.LoopOnce)
            if (a) a.clampWhenFinished = true
          }

          nextFeature()

          // Camera dolly: it moves in as the robot walks toward the viewer and
          // back out as it returns, so the robot reads as approaching rather than
          // growing. Eased at both ends, and it lands exactly on the start value.
          const baseZ = camera.position.z
          const zoomDepth = 1.3
          const ease = (p) => p * p * (3 - 2 * p)

          walkStep = (dt) => {
            let targetZ = baseZ
            if (phase === 'out') targetZ = baseZ - zoomDepth * ease(Math.min(1, elapsed / legTime))
            else if (phase === 'turn') targetZ = baseZ - zoomDepth
            else if (phase === 'back') targetZ = baseZ - zoomDepth * ease(Math.max(0, 1 - elapsed / legTime))
            if (!isMobile) {
              camera.position.z += (targetZ - camera.position.z) * Math.min(dt * 3.2, 0.12)
              // land exactly on the starting framing rather than a hair off it
              if (phase === 'features' && Math.abs(camera.position.z - baseZ) < 0.006) camera.position.z = baseZ
            }

            if (floorLight) {
              floorLight.position.x = wrapper.position.x
              const away = Math.min(1, Math.abs(wrapper.position.x - homeX) / travel)
              floorLight.intensity = 9 - 4 * away
            }

            if (phase === 'out' || phase === 'back') {
              elapsed += dt
              const t = Math.min(1, elapsed / legTime)
              wrapper.position.x = phase === 'out' ? homeX + travel * t : homeX + travel * (1 - t)
              if (t >= 1) {
                elapsed = 0
                if (phase === 'out') {
                  phase = 'turn'
                  wrapper.rotation.y = homeRotY + Math.PI
                  if (walkLoop) walkLoop.setEffectiveWeight(0)
                  if (idleLoop) idleLoop.setEffectiveWeight(1)
                } else {
                  phase = 'features'
                  wrapper.position.x = homeX
                  wrapper.rotation.y = homeRotY
                  if (walkLoop) walkLoop.setEffectiveWeight(0)
                  if (idleLoop) idleLoop.setEffectiveWeight(1)
                  nextFeature()
                }
              }
              return
            }
            if (phase === 'turn') {
              elapsed += dt
              if (elapsed >= pauseTime) {
                elapsed = 0
                phase = 'back'
                if (idleLoop) idleLoop.setEffectiveWeight(0)
                if (walkLoop) {
                  walkLoop.setEffectiveWeight(1)
                  walkLoop.reset()
                  walkLoop.play()
                }
              }
              return
            }
            featureTimer += dt
            const len = currentAction ? currentAction.getClip().duration : 0
            if (len && featureTimer >= len) nextFeature()
          }
        }

        // Fully fixed: no float, drift, tilt or rotation - upright, front-facing,
        // only the built-in animation clips play

      },
      undefined,
      (err) => {
        console.warn('Could not load /animated-robot.glb, keeping astronauts only:', err)
      }
    )

    // Star Field (Golden and Purple Stardust)
    const starCount = 1400
    const pos = new Float32Array(starCount * 3)
    for (let i = 0; i < starCount; i++) {
      const r = 5 + Math.random() * 20
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      pos[i * 3 + 2] = r * Math.cos(phi) - 3
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    particles = new THREE.Points(
      sg,
      new THREE.PointsMaterial({ color: 0xFFF2A6, size: 0.024, transparent: true, opacity: 0.8, sizeAttenuation: true })
    )
    scene.add(particles)

    // Lighting: Warm Gold & Royal Purple Radiance
    scene.add(new THREE.AmbientLight(0x27113A, 2.2))
    const keyLight = new THREE.PointLight(0xFFF2A6, 50, 45)
    keyLight.position.set(5, 5, 8)
    scene.add(keyLight)

    const rimLight = new THREE.PointLight(0xF5D77F, 40, 40)
    rimLight.position.set(-6, -4, 5)
    scene.add(rimLight)

    const violetLight = new THREE.PointLight(0x4D1D64, 45, 40)
    violetLight.position.set(0, -6, 4)
    scene.add(violetLight)

    // ── Legibility guard ───────────────────────────────────────
    // This canvas is a fixed backdrop that sits behind every section, so without
    // this a bright gold robot would show through the copy further down the page
    // and swallow the headings. The scene is full strength inside the hero and
    // eases down to a faint glow as the hero scrolls out, so no text ever loses
    // contrast. Measured at 1440x900 and 1920x1080 across every home section.
    const canvasEl = renderer.domElement
    let heroHeight = window.innerHeight
    const measureHero = () => {
      const heroEl = document.querySelector('.hero')
      heroHeight = heroEl ? heroEl.offsetHeight : window.innerHeight
    }
    measureHero()
    let appliedFade = -1

    const handleResize = () => {
      renderer.setSize(window.innerWidth, window.innerHeight, false)
      camera.aspect = window.innerWidth / window.innerHeight
      camera.updateProjectionMatrix()
      measureHero()
    }
    window.addEventListener('resize', handleResize)

    let animId

    const render = (t) => {
      animId = requestAnimationFrame(render)

      scrollVelocity += (targetVelocity - scrollVelocity) * 0.15
      targetVelocity *= 0.88

      const rotMultiplier = 1 + Math.abs(scrollVelocity * 2.5)

      // 1 inside the hero, easing to 0.06 once the hero has scrolled away.
      const fadeT = Math.min(1, Math.max(0, (scrollYCurrent - heroHeight * 0.3) / (heroHeight * 0.45)))
      const fade = 1 - 0.94 * fadeT
      if (Math.abs(fade - appliedFade) > 0.004) {
        canvasEl.style.opacity = fade.toFixed(3)
        appliedFade = fade
      }

      camera.position.x += (mouseX * 0.35 - camera.position.x) * 0.04
      camera.position.y += (-mouseY * 0.25 - camera.position.y) * 0.04
      camera.lookAt(0, 0, 0)

      if (robotMixer) robotMixer.update(0.016 * rotMultiplier)
      if (walkStep) walkStep(0.016 * rotMultiplier)

      particles.rotation.y += 0.0006 * rotMultiplier
      renderer.render(scene, camera)
    }
    render(0)

    return () => {
      cancelAnimationFrame(animId)
      window.removeEventListener('scroll', handleScroll)
      window.removeEventListener('pointermove', handleMouseMove)
      window.removeEventListener('resize', handleResize)
      renderer.dispose()
    }
  } catch (err) {
    console.warn('3D initialization failed:', err)
  }

  return undefined
}
