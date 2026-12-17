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
    const isMobile = window.innerWidth <= 768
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
    const gltfLoader = new GLTFLoader()
    gltfLoader.load(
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
        wrapper.position.set(isMobile ? 0 : -4.55, 0.0, isMobile ? 1.6 : 0.6)
        // Size to ~70% of the viewport height, then keep it inside the column to the
        // left of the hero card: never wider than that column, and centred in it, so
        // it can never clip the screen edge or crowd the copy.
        const distToCamera = camera.position.z - wrapper.position.z
        const viewHeight = 2 * distToCamera * Math.tan((camera.fov * Math.PI) / 360)
        const viewWidth = viewHeight * camera.aspect
        const modelH = (size.y * normScale) || 1
        const modelW = (size.x * normScale) || 1
        let robotScale = (0.42 * viewHeight) / modelH
        const copyEl = document.querySelector('.hero-copy')
        const copyLeft = copyEl ? copyEl.getBoundingClientRect().left : 0
        const sideBySide = copyLeft > window.innerWidth * 0.45
        if (isMobile) {
          // On a phone the hero card takes the middle of the screen, so the robot
          // lives in the band between the site header and the top of the card:
          // sized to that gap and centred in it, never behind the copy.
          const vh = window.innerHeight || 1
          const cardTopPx = copyEl ? copyEl.getBoundingClientRect().top : vh * 0.22
          const headerPx = 76
          // Leave a margin above and below: the wave clip lifts an arm past the
          // rest pose, so the model's own box is not its full on-screen height.
          const gapPx = Math.max(76, Math.min(cardTopPx - headerPx, vh * 0.26))
          const worldPerPx = viewHeight / vh
          const robotWorldH = gapPx * worldPerPx * 0.7
          robotScale = robotWorldH / modelH
          const cardTopWorld = viewHeight / 2 - (cardTopPx / vh) * viewHeight
          wrapper.position.y = cardTopWorld + robotWorldH / 2 + 6 * worldPerPx
        } else if (sideBySide) {
          const leftWorld = -viewWidth / 2
          const cardLeftWorld = (copyLeft - window.innerWidth / 2) * (viewWidth / window.innerWidth)
          const freeWidth = cardLeftWorld - leftWorld
          // The wave and dance clips swing the arms well past the rest pose, so the
          // static bounding box understates the on-screen width; allow for that.
          robotScale = Math.min(robotScale, (freeWidth * 0.92) / (modelW * 1.6))
          wrapper.position.x = leftWorld + freeWidth * 0.56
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

        // Sequence its built-in clips: wave, dance, thumbs up, looping
        if (gltf.animations && gltf.animations.length > 0) {
          robotMixer = new THREE.AnimationMixer(model)
          const picks = ['wave', 'dance', 'thumbsup']
          const seq = picks
            .map((p) => gltf.animations.find((c) => c.name.toLowerCase().includes(p)))
            .filter(Boolean)
          if (seq.length === 0) seq.push(gltf.animations[0])
          let clipIdx = 0
          let currentAction = null
          const playNext = () => {
            const next = robotMixer.clipAction(seq[clipIdx])
            next.reset()
            next.setLoop(THREE.LoopOnce, 1)
            next.clampWhenFinished = true
            next.play()
            if (currentAction) currentAction.crossFadeTo(next, 0.35, false)
            currentAction = next
          }
          playNext()
          robotMixer.addEventListener('finished', () => {
            clipIdx = (clipIdx + 1) % seq.length
            playNext()
          })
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
