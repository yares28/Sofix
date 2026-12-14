# Plan · Price alerts on Telegram

Requested 13 Dec 2026, built 14 Dec 2026. Canvas: https://claude.ai/artifact/4XdiLsZeUrok4vzdNC1mCe (private).
Live since 14 Dec 2026: the app, the clock and its bot. The chat itself is connected from the page ("Switching it on").

## The owner's words

- "have the app refetch the last price of players i chose and when its under a certain price it tells me"
- "Lets do the telegram. Show me where is going to be and how its going to look on a canva"
- "Okay build this and tell me how to connect to telegram"
- "I tried connecting it but it opens the page and expects me to have the app in my pc, i don't want to install it because i have it in my phone"

## Contract

- A **watch** is one player's Limited card, in-season or classic, and a price. Up to 100 at once.
- What is compared is the **cheapest card on sale now** (a manager's listing or Sorare's own, in euros), not the last sale: a sale
  is over, a listing can still be bought.
- Checked **every 5 minutes** whether Sofix is open or not. One message when a card goes under the price, another only when it drops
  further. Back above the price, or off sale, it is armed again. A check that cannot read a price says nothing and keeps the last one.
- The message has the real card, its price, the owner's price, what that card usually sells at (the middle sale of 30 days), and two
  buttons: **Open on Sorare** and **Open in Sofix**.
- Nothing is ever bought, offered or written on Sorare.

## Where it is

- **A player's page**: the bell beside his price opens "Tell me under": his sales of 30 days with the price as a line to drag, how many
  sold under it and when the last one did. Once watched, a moved price saves by itself.
- **Prices → Watching** (`/prices?show=watching`): each watched card stands above or below the line of its price; those under it come first.
- **Connect Telegram** sits there until the messages can arrive.

## How it works

| Piece | Where |
|---|---|
| The check, the messages, the wait for Start | `clock/src/prices.js` (the Cloudflare clock, every minute) |
| The owner's list, block `price_watch` | written by `frontend/app/api/price-watch/route.ts` to Neon, then R2 |
| What the clock saw, block `price_watch_state` | written only by the clock, R2 only (`R2_ONLY` in `backend/app/services/r2.py`) |
| A player's sales for the panel | `frontend/app/api/price-watch/sales/[slug]/route.ts`, Sorare's public API, kept 5 minutes |
| Rules shared by the pages | `frontend/lib/priceWatch.ts` |

Connecting: the page makes a one-time code and saves it. A computer shows `t.me/<bot>?start=<code>` as a QR code for the phone to scan, so
Telegram need not be on it; a phone opens that link itself. The clock waits for that exact Start, for up
to an hour. A code scanned before Connect was pressed again still works, and a Start without a code is answered with what to do, never
connected. The chat's number and the bot's token never reach the browser or a log.

Cost: nothing. No Vercel call and no Neon read per check; 10 players fit one question to Sorare (12 is the most a question without a
key may cost), and each player's usual price is read once a day.

## Switching it on

1. In Telegram, open **@BotFather**, send `/newbot`, give it a name and a username ending in `bot`. It answers with a token.
2. From the repo root: `npx wrangler@4.149.0 secret put TELEGRAM_TOKEN --config clock/wrangler.toml`, and paste the token when asked.
3. `npx wrangler@4.149.0 deploy --config clock/wrangler.toml`, and push the app.
4. Within 5 minutes Prices → Watching offers **Connect Telegram**: press it, scan the code with the phone (on the phone the chat opens by itself), then **Start** in the chat.

## Evidence

- 13 Dec 2026, the clock's own code against Sorare's public API: 11 players read in under a second, no errors; Lamine Yamal in-season and
  classic with a usual sale each. His panel read 162 sales in half a second.
- Tests: `clock/test/prices.test.js`, `frontend/lib/priceWatch.test.ts`, `frontend/app/api/price-watch/route.test.ts`,
  `frontend/e2e/price-watch.e2e.ts` (desktop, phone, dark, a finger on the chart).
- 14 Dec 2026: the QR code decoded from screenshots of both pages, light and dark, to the exact link. Its corner squares are square because
  the decoder read no code with rounded ones.
- **Proven 14 Dec:** the owner scanned the code, pressed Start and got the bot's "Connected" message. **Not proven yet:** a real price
  alert; it comes with the first watched card that goes under its price.
