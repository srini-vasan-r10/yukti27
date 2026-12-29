# receipt

Draws the delegate's payment document as a PDF, from `public.receipt_payload()`.

- Before the payment is verified it is a **payment acknowledgement**: the amount
  submitted, "Verified: not yet", and a line saying the receipt follows. It is
  never titled a receipt at that point.
- After verification it is a **payment receipt** with Payable, Paid and Balance
  taken from the database at the moment it is drawn.
- The DOCKET line is the YK27 reference; the pass code has its own line.

Source is split for the CLI (`supabase functions deploy receipt` bundles the
directory). The deployed copy in this project is a single file built from
`pdf.ts` + `receipt.ts` + the endpoint in `handler.ts`, because the management API
takes one body; keep the three in step when changing any of them.
