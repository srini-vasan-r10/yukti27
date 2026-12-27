/**
 * YUKTI '27 — Razorpay checkout.
 *
 * The browser never sees the key secret. It asks the razorpay-order edge
 * function to create the order (the function recomputes the amount from the
 * docket's line items), opens Razorpay Checkout with the public key_id, and
 * sends the signed result back to the same function, which verifies the
 * signature and marks the docket paid.
 *
 * Without VITE_RAZORPAY_KEY_ID the site stays in manual mode: the docket is
 * saved as Pending Payment, and the delegate pays by UPI QR, then uploads the
 * screenshot with the UTR for a committee member to verify.
 */
import { SUPABASE_URL } from './supabaseConfig'

const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/razorpay-order`

export const loadRazorpayScript = () => {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.Razorpay) {
      resolve(true)
      return
    }
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.async = true
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

export const isRazorpayConfigured = () => {
  const key = import.meta.env.VITE_RAZORPAY_KEY_ID
  return Boolean(key && key.trim() !== '' && key !== 'rzp_test_placeholder')
}

const callFunction = async (body) => {
  const res = await fetch(FUNCTION_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  let data = {}
  try {
    data = await res.json()
  } catch {
    data = {}
  }
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Payment service said ${res.status}`)
  }
  return data
}

/** Creates the Razorpay order for a saved docket. */
export const createOrder = (regId) => callFunction({ action: 'create', reg_id: regId })

/** Verifies the signature server side and marks the docket paid. */
export const verifyPayment = ({ regId, orderId, paymentId, signature }) =>
  callFunction({
    action: 'verify',
    reg_id: regId,
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: signature,
  })

/**
 * Opens Razorpay Checkout for an order created by createOrder().
 * Resolves with the signed payment result, or null if the delegate closed it.
 */
export const openRazorpayCheckout = async ({ order, description, onSuccess, onDismiss }) => {
  const loaded = await loadRazorpayScript()
  if (!loaded) throw new Error('The Razorpay checkout script did not load. Check the connection and try again.')

  return new Promise((resolve, reject) => {
    const checkout = new window.Razorpay({
      key: order.key_id,
      amount: order.amount,
      currency: order.currency || 'INR',
      order_id: order.order_id,
      name: 'YUKTI \u201927',
      description,
      prefill: order.prefill || {},
      theme: { color: '#C59B3C' },
      handler: (response) => {
        if (onSuccess) onSuccess(response)
        resolve(response)
      },
      modal: {
        ondismiss: () => {
          if (onDismiss) onDismiss()
          resolve(null)
        },
      },
    })
    checkout.on('payment.failed', (response) => {
      reject(new Error(response?.error?.description || 'The payment did not go through.'))
    })
    checkout.open()
  })
}
