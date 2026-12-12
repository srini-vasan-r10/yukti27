/**
 * YUKTI '27 — the camera behind the gate desk.
 *
 * Chrome on Android can decode a QR itself through BarcodeDetector, so the
 * common phone at the gate does no work in JavaScript at all. Everywhere else
 * (Firefox, Safari, an older Chrome, a laptop) the same frames go through jsQR,
 * which is loaded only when it is actually needed.
 *
 * The hook owns the stream and nothing else: it hands the decoded text up and
 * leaves what to do with it to the desk.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

const FRAME_MS = 160
const SAME_CODE_MS = 2500

export default function useQrScanner({ onCode, onError } = {}) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const timerRef = useRef(null)
  const decoderRef = useRef(null)
  const pausedRef = useRef(false)
  const lastHitRef = useRef({ value: '', at: 0 })
  const onCodeRef = useRef(onCode)
  const onErrorRef = useRef(onError)

  const [status, setStatus] = useState('idle') // idle | starting | running | stopped | denied | unsupported
  const [engine, setEngine] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    onCodeRef.current = onCode
    onErrorRef.current = onError
  }, [onCode, onError])

  const stop = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    const stream = streamRef.current
    if (stream) {
      stream.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      try {
        videoRef.current.srcObject = null
      } catch {
        /* already gone */
      }
    }
    setStatus((current) => (current === 'denied' || current === 'unsupported' ? current : 'stopped'))
  }, [])

  useEffect(() => () => stop(), [stop])

  const buildDecoder = useCallback(async () => {
    try {
      if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
        const formats = await window.BarcodeDetector.getSupportedFormats()
        if (Array.isArray(formats) && formats.includes('qr_code')) {
          return { kind: 'native', detector: new window.BarcodeDetector({ formats: ['qr_code'] }) }
        }
      }
    } catch {
      /* fall through to jsQR */
    }
    try {
      const module = await import('jsqr')
      const jsQR = module.default || module
      if (typeof jsQR === 'function') return { kind: 'jsqr', jsQR }
    } catch {
      /* reported below */
    }
    return null
  }, [])

  const hit = useCallback((raw) => {
    const value = String(raw || '').trim()
    if (!value || pausedRef.current) return
    const now = Date.now()
    if (lastHitRef.current.value === value && now - lastHitRef.current.at < SAME_CODE_MS) return
    lastHitRef.current = { value, at: now }
    if (onCodeRef.current) onCodeRef.current(value)
  }, [])

  const readFrame = useCallback(async (video) => {
    const decoder = decoderRef.current
    if (!decoder || !video || video.readyState < 2) return
    if (decoder.kind === 'native') {
      const found = await decoder.detector.detect(video)
      if (found && found.length) hit(found[0].rawValue)
      return
    }
    const canvas = canvasRef.current
    const width = video.videoWidth
    const height = video.videoHeight
    if (!canvas || !width || !height) return
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(video, 0, 0, width, height)
    const frame = ctx.getImageData(0, 0, width, height)
    const found = decoder.jsQR(frame.data, width, height, { inversionAttempts: 'dontInvert' })
    if (found && found.data) hit(found.data)
  }, [hit])

  const start = useCallback(async () => {
    if (status === 'starting' || status === 'running') return
    setMessage('')
    setStatus('starting')

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus('unsupported')
      setMessage('This browser has no camera access. Type the code from the pass instead.')
      if (onErrorRef.current) onErrorRef.current('no camera in this browser')
      return
    }

    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      })
    } catch (err) {
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')
      setStatus(denied ? 'denied' : 'unsupported')
      setMessage(
        denied
          ? 'The camera is blocked. Allow the camera for this site in the browser, then try again — or type the code from the pass.'
          : 'No camera answered. Type the code from the pass instead.',
      )
      if (onErrorRef.current) onErrorRef.current(denied ? 'camera blocked' : 'camera unavailable')
      return
    }

    const decoder = await buildDecoder()
    if (!decoder) {
      stream.getTracks().forEach((track) => track.stop())
      setStatus('unsupported')
      setMessage('This browser cannot read a QR. Type the code from the pass instead.')
      return
    }
    decoderRef.current = decoder
    setEngine(decoder.kind === 'native' ? 'browser decoder' : 'jsQR')

    streamRef.current = stream
    const video = videoRef.current
    if (!video) return
    video.srcObject = stream
    try {
      await video.play()
    } catch {
      /* autoplay is muted, so this is rare; the frames still arrive */
    }

    pausedRef.current = false
    setStatus('running')
    if (timerRef.current) clearInterval(timerRef.current)
    timerRef.current = setInterval(() => {
      readFrame(videoRef.current).catch(() => {})
    }, FRAME_MS)
  }, [buildDecoder, readFrame, status])

  const pause = useCallback(() => {
    pausedRef.current = true
  }, [])

  const resume = useCallback(() => {
    lastHitRef.current = { value: '', at: 0 }
    pausedRef.current = false
  }, [])

  return { videoRef, canvasRef, status, engine, message, start, stop, pause, resume }
}
