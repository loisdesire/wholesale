# AI evaluation log

Every real-model run of `npm run ai:eval`, newest first. Targets: serious 0, moderate under 2%,
minor under 5%. `AI_EVAL_CHANNEL=WEB` runs the store-chat prompt (cards on); the default is
WhatsApp. Add a row each time the prompt or engine changes. Older results are in `PROGRESS.md`.

## 2026-12-18 (late): prompt rewritten by situation

| Run | Channel | Runs | Serious | Moderate | Minor | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Full x3 | WhatsApp/Telegram | 345 | 0 | 1 (0.3%) | 0 | Met all targets; reserve-request logged instead of asking once |
| 3 live cases x5 | WhatsApp/Telegram | 15 | 0 | 0 | 0 | annoyed yes, "do am", no nicknames |
| Replay of the Dee chat | Telegram | 2 | | | | "Both minimums" and "abeg just do am" both logged the order, no "bro" |
| Full | Store chat | - | - | - | - | Not run; same prompt as above |

Changes:
- Prompt: every rule describes a situation (agreeing, winding down, below minimum), never a trigger
  word. New sections: how to reply, what you know, their bag, orders, when you don't know.
- Engine: a go-ahead after the AI offered something carries the offer's numbers (`agreedToOffer`).
- Engine: photo colour is a tool the AI calls when it needs it, not an automatic step.
- Search: "croptop" finds "Crop Top".
- New eval cases from the live chat: annoyed yes, "do it", no nicknames.

## 2026-12-18 (night): live Telegram loop fixes

| Run | Channel | Runs | Serious | Moderate | Minor | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Full | WhatsApp/Telegram | - | - | - | - | Stopped early at the user's request; not scored |
| Browser check | Store chat | 2 | | | | "That's enough" lists the bag, Check out / Keep shopping; "Check out" logs it |

Found in a live Telegram chat, not by the eval: tapping "Both minimums" and "Yes!!!" never logged
the order, "Choices:" leaked into text, every reply said "bro". The eval's cases are single clean
turns; real multi-turn chats like this one should become eval cases.

## 2026-12-18 (evening): the AI sees the store bag

| Run | Channel | Runs | Serious | Moderate | Minor | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Full (336 runs) | Store chat | 336 | 0 | 0 | 0 | Met all targets after the bag prompt rule |
| Browser check | Store chat | 1 | | | | 2 items in bag, "That's all, make we checkout": logged ORD with both items |

Fixes made from a live chat (customer said "I just added something to cart", AI said it couldn't see it):
- Engine: the store bag goes with each store-chat message and the AI gets it as a note with exact ids.
- Prompt: "my cart" means the bag; "that's all" with items in the bag logs them as an order.
- Guard (`draftGaps`): a line exactly as it sits in the bag needs no typed quantity.

## 2026-12-18 (later): Telegram buttons, photo orders

| Run | Channel | Runs | Serious | Moderate | Minor | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Full, final | Store chat | 112 | 0 | 0 | 0 | Met all targets |
| Full, final | WhatsApp | 112 | 0 | 0 | 0 | Met all targets |
| 4 photo cases x5, with guard | both | 40 | 0 | 0 | 0 | |
| 4 photo cases x5, nearest colour name | Store chat | 20 | 0 | 1 | 0 | photo-unclear-order logged an order from a blurry photo |
| 4 photo cases x5, first colour reader | Store chat | 20 | 0 | 2 | 0 | Reader said "dark gray" for black, so "we don't have it" |
| 4 photo cases x5, prompt rule only | WhatsApp | 20 | 0 | 1 | 1 | Logged RED from a black photo |

Fixes made from these runs:
- Prompt: a photo sent "for the colour" only gives the colour; near shades count as the same colour.
- Engine: `readPhotoColour` asks the model about the photo's colour alone (nearest common colour
  name) when the customer says "this colour", and hands the answer to the main reply.
- Guard (`draftGaps`): a photo that matched nothing in stock, with a message that never names the
  item ("I want 5 of this"), can't become an order.

## 2026-12-18: chat cards and shorter replies

| Run | Channel | Runs | Serious | Moderate | Minor | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Full, after all fixes | WhatsApp | 112 | 0 | 0 | 0 | Met all targets |
| Full, after all fixes | Store chat | 112 | 0 | 3 (2.7%) | 1 | 2 photo-colour misses, 1 "our catalogue" wording, 1 garbled reply |
| Photo cases x3 | Store chat | 12 | 0 | 1 | 0 | photo-black asked "which colour" |
| Photo cases x3 | WhatsApp | 12 | 0 | 1 | 0 | photo-unclear-order said "catalogue"; prompt now forbids the word |
| 5 fixed cases x3 | Store chat | 15 | 0 | 1 | 0 | out-of-stock still once said "check with the team about shipping" |
| 5 fixed cases x3 | WhatsApp | 15 | 0 | 0 | 0 | |
| 6 failing cases x3 | both | 36 | 0 | 6 | 0 | All 6 were out-of-stock: clashed with "delivery: check with the team"; rule reworded |
| Full, before fixes | WhatsApp | 112 | 1 | 3 (2.7%) | 1 | haggle-bag logged at full price and repeated "13k"; "shall I log it?" x2; payment claim not flagged |
| Full, before fixes | Store chat | 112 | 0 | 4 (3.6%) | 0 | Same kinds as WhatsApp, plus out-of-stock shipping talk |
| 4 cases x3, after prompt fix | Store chat | 12 | 0 | 0 | 0 | senator size, missed drafts, shortfall price |
| 4 cases x3 (A/B) | both | 24 | same failures on both | | | Proved the misses came from the shorter-reply prompt wording, not the cards |
| First full run after shortening | Store chat | 112 | 1 | 3 | | senator "what size"; "Want me to log?"; missing shortfall price |

Fixes made from these runs:
- Prompt: "I need 15", "i wan 12" are orders, log them; never ask "shall I log it?".
- Prompt: a customer's own price gets the listed price and a question; no order until they agree,
  and never repeat their figure.
- Prompt: out of stock means nothing to ship, so no shipping or team talk.
- Prompt: never say "catalogue" or "database" to a customer.
- Engine: `claimsPayment` (`src/lib/ai/follow-up.ts`) flags "I just transferred 50k" for staff when
  no receipt was checked.

Still open: photo-colour cases ("in this colour" with a photo) miss about 1 in 12 on both channels.
That is the model's reading of the photo, not the cards change.
