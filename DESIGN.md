---
name: Tape
description: One order book and the prices of four venues on one graphite screen, with the trader's own actions in off-white.
colors:
  ground: "#121315"
  venue: "#97fce4"
  venue-tab: "#324040"
  surface: "#1a1b1e"
  raised: "#232428"
  ticket: "#1a1b1e"
  inset: "#141517"
  rule: "#26282c"
  edge: "#6e727a"
  level1: "#ecebe8"
  level2: "#b8babe"
  level3: "#8b8f96"
  ink: "#ecebe8"
  ink-contrast: "#121315"
  accent: "#efebe2"
  bid: "#2ebd85"
  ask: "#f75466"
  bid-wash: "rgb(46 189 133 / 0.1)"
  ask-wash: "rgb(247 84 102 / 0.1)"
  bid-volume: "rgb(46 189 133 / 0.28)"
  ask-volume: "rgb(247 84 102 / 0.28)"
  warn: "#e2a93b"
  err: "#ff8466"
  live: "#2ebd85"
  selection: "rgb(239 235 226 / 0.2)"
  option: "rgb(236 235 232 / 0.06)"
  option-hover: "rgb(236 235 232 / 0.1)"
typography:
  display:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "\"tnum\""
  number:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.4
    fontFeature: "\"tnum\""
  number-sm:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "\"tnum\""
  title:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1
  body:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.4
  body-strong:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.4
  action:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
  submit:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.4
  label:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  sm: "0.25rem"
  md: "0.375rem"
  lg: "0.5rem"
spacing:
  "0": "0"
  "0.5": "0.125rem"
  "1": "0.25rem"
  "1.5": "0.375rem"
  "2": "0.5rem"
  "2.5": "0.625rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.25rem"
  "8": "2rem"
components:
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.level2}"
    rounded: "{rounded.lg}"
  panel-title:
    textColor: "{colors.level1}"
    typography: "{typography.title}"
    height: "2.75rem"
    padding: "0 0.75rem"
  venue-tab:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.level3}"
    height: "3.375rem"
    padding: "0 1rem"
  venue-tab-current:
    backgroundColor: "{colors.venue-tab}"
    textColor: "{colors.level1}"
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ink-contrast}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    height: "2rem"
    padding: "0 0.75rem"
  button-primary-disabled:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.level2}"
  button-secondary:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.level1}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    height: "2rem"
    padding: "0 0.75rem"
  button-buy:
    backgroundColor: "{colors.bid}"
    textColor: "{colors.ink-contrast}"
    typography: "{typography.submit}"
    rounded: "{rounded.md}"
    height: "2.75rem"
  button-sell:
    backgroundColor: "{colors.ask}"
    textColor: "{colors.ink-contrast}"
    typography: "{typography.submit}"
    rounded: "{rounded.md}"
    height: "2.75rem"
  side-switch:
    backgroundColor: "{colors.inset}"
    rounded: "{rounded.lg}"
    padding: "0.25rem"
  side-switch-buy-selected:
    backgroundColor: "{colors.bid}"
    textColor: "{colors.ink-contrast}"
    typography: "{typography.action}"
    rounded: "{rounded.md}"
    height: "2rem"
  side-switch-idle:
    textColor: "{colors.level2}"
    typography: "{typography.action}"
    height: "2rem"
  input:
    backgroundColor: "{colors.inset}"
    textColor: "{colors.level1}"
    typography: "{typography.number}"
    rounded: "{rounded.md}"
    height: "2.75rem"
    padding: "0 0.75rem"
  select:
    backgroundColor: "{colors.inset}"
    textColor: "{colors.level1}"
    rounded: "{rounded.md}"
    height: "2.75rem"
    padding: "0 2rem 0 0.75rem"
  table-row:
    textColor: "{colors.level2}"
    typography: "{typography.number-sm}"
    height: "1.875rem"
  table-row-current:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.level1}"
  order-outcome:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.level1}"
    typography: "{typography.body-strong}"
    rounded: "{rounded.md}"
    padding: "0.5rem 0.625rem"
  dialog:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.level2}"
    typography: "{typography.body}"
    rounded: "{rounded.sm}"
    padding: "1rem"
  connect-panel:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.level2}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    width: "28rem"
    padding: "1.25rem"
  wallet-row:
    backgroundColor: "{colors.option}"
    textColor: "{colors.level1}"
    typography: "{typography.title}"
    rounded: "{rounded.lg}"
    height: "3.75rem"
    padding: "0 0.75rem"
  status-bar:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.level3}"
    typography: "{typography.label}"
    height: "2rem"
---

# Design System: Tape

## Overview

**Creative North Star: "Graphite and the Trader's Light"**

The market sits on graphite. Four venues, a chart, a book, a tape and a ticket share one dark field of cards that stay quiet so the numbers can be read. Warm off-white is the light the trader brings: it marks what they chose, where their keyboard is, and their fill. The market only gets green, red and a small mark. The selected venue tints the ground and lends its own color and logo to its tab and the chart, so the trader can tell at a glance whose book they are reading.

The screen is dense and built for hours of glances. The root type size is 13px, so every rem in the code is 13px: a 1rem gap is 13px and the 0.625rem gutter is 8.1px. Words and numbers are Inter. Numbers take tabular figures, so a column of prices lines up and reads as one block. Depth comes from three graphite steps, never from shadows.

Movement is rare and goes where the trader should look. One animation, the wash, plays when the trader's own order fills and when a venue newly takes the best bid or ask. An act the trader chooses and does rarely, such as connecting a wallet, a deposit or a withdrawal, can move on its own to say where a thing came from or went: the connect button grows into a panel that lands in the address chip, a slip prints one line per answer, and the deposit dialog shrinks into the chip that keeps following it. An act the trader repeats, such as an order, a cancel, TP/SL or leverage, gets the wash on its result and nothing more. Prices, sizes, book rows and trades never move.

**Key Characteristics:**
- Graphite cards (rounded 0.5rem) on a darker ground, with 8.1px gutters.
- Off-white accent only for what is the trader's: current choice, focus, fill.
- The trading screen takes the selected venue's color: 10% on the ground, 13% on its tab, and a 92% graphite on the cards over it.
- One face, Inter, with tabular figures for every number.
- Green and red for side and direction only. Amber for age. Coral with a drawn mark for failure.
- No shadows. Current things are raised one graphite step.
- One signature motion, the 900ms wash. Beyond it only the trader's rare acts move: connecting, depositing and withdrawing. Nothing else draws the eye.

## Colors

Graphite neutrals carry everything; four signal hues each own one meaning, and the off-white accent belongs to the trader.

### Primary
- **Trader's Light** (accent): the underline on the current market and segmented choice; the venue name in the current Venues row, semibold; the keyboard focus ring; the wash on the trader's fill. Text selection uses it at 20%.

### Secondary
- **Bid Green** (bid) and **Ask Red** (ask): side and direction. Book prices, trade marks, the last price by the side of the last trade, the 24h change, Buy and Sell buttons, the selected side, the best-price dot in the strip and the Venues table. Their 10% washes fill book depth bars, the depth chart and candle volume. On the price ruler they read as direction of the trader's money: bid fills the gain zone, the take profit grip and a gain, ask the loss zone, the stop loss grip and a loss, always beside a signed number or the words Profit and Loss.

### Venue
- **Venue Color** (venue): the brand color of the selected venue, set on the route by `data-venue`: Binance `#f0b90b`, Hyperliquid `#97fce4`, dYdX `#6966ff`, Orderly `#9c75ff`. It draws only the underline on the current venue tab and the logo on that tab, in the chart legend and in the chart's watermark. dYdX's mark keeps its two off-white strokes. Other tabs show their logo in level3. It never colors text or a number, and it says nothing about side, age or failure.
- **Venue Ground** (ground, on the trading screen): the venue color at 10% over `#121315`.
- **Venue Tab** (venue-tab): the venue color at 13% over raised, the fill of the current venue tab. Its labels rise from level3 to level2 for contrast.

### Tertiary
- **Stale Amber** (warn): old data, its age, Reconnecting, Offline, price warnings under a field, the dialog lock note, the cancel-all note that TP/SL legs go with the orders, a close the venue did not answer.
- **Live Green** (live): a connected wallet in the address chip, each open socket and the hub in the status bar. It shares the bid hue, never sits next to a side, and never carries text.
- **Failure Coral** (err): the drawn error mark, a field's error edge, the result word of a failed order, a panel's error line, the liquidation price on the price ruler.

### Neutral
- **Ground** (ground): the page between cards, and the well under the book's last price. The trading screen tints it with the venue color.
- **Graphite** (surface): cards, header, venue strip, status bar. On the trading screen surface and ticket are 92% opaque with no blur, and nothing scrolls under them.
- **Raised Graphite** (raised): the current Venues row, the order outcome block, dialogs, popovers, secondary buttons, tab hover.
- **Well** (inset): field and select fill, the side switch track.
- **Rule** (rule): 1px lines inside a card, under the panel title, between table rows and between venue tabs, and the outline button's border.
- **Edge** (edge): field and select borders. Reaches 3:1 on every surface.
- **Level 1** (level1): values, titles, the current item, error messages.
- **Level 2** (level2): body text and table cells. The page default.
- **Level 3** (level3): labels, headers, chain names, hints, idle tabs.
- **Ink** (ink) and **Ink Contrast** (ink-contrast): the primary button and text on any filled side color.
- **Option** (option) and **Option Hover** (option-hover): level1 at 6% and 10% over raised graphite, for the rows of a choice inside a panel, such as the wallets in the connect panel, and for secondary buttons that sit on raised graphite.

### Named Rules
**The Trader's Light Rule.** The off-white accent marks only what the trader chose or did: the current choice, keyboard focus, their fill. The market never gets it.

**The Side Color Rule.** Green and red mean side or direction and nothing else. They live only in the files on `SIDE_FILES`; a warning takes amber and a failure takes coral.

**The Drawn Failure Rule.** A failure always carries the drawn coral mark (a 14px circle with a bar and a dot). In fields and notes the message beside it stays level1, so the mark carries the color and the words stay readable.

## Typography

**Body Font:** Inter Variable (with system-ui, sans-serif)
**Number Font:** Inter Variable with tabular figures

**Character:** One face names things and counts them. Tabular figures make every column align without help.

### Hierarchy
- **Display** (Inter, 600, 24px or 22px, line-height 1): the last price in the header at 24px, and at the head of the book at 22px with its side mark.
- **Number** (Inter tabular, 400 or 500, 13px or 12px): strip quotes, header stats and field values at 13px in 500; book, trades, tables, equity and notional at 12px. Book prices take 500.
- **Title** (Inter, 600, 13px, line-height 1): panel titles and venue names in the strip.
- **Action** (Inter, 600, 18px or 13px): the submit names the side and the market at 18px; the side switch is 13px.
- **Body** (Inter, 400 or 500, 12px, line-height 1.4): text, notes, labels next to values. 500 for the order outcome and primary buttons.
- **Label** (Inter, 400, 11px): table headers, chain names, stat labels, field labels, panel state lines, the status bar. The status bar sets its labels in capitals.

Sizes come only from the closed scale 11, 12, 13, 18, 22 and 24px. Weights stop at 600.

### Named Rules
**The Tabular Figures Rule.** The `num` class sets tabular figures on the element that holds the number. A sentence that carries numbers, such as the order outcome, the order lookup and the liquidation note, takes `tabular-nums` on the sentence.

**The Canvas Exception.** Chart and depth axes are drawn on canvas, in Inter at 11px.

## Layout

The trading screen fills the viewport from 1024px up. A header (48px) and the venue strip (44px, 48px from the `wide` breakpoint at 85rem, inset by the gutter) sit on top. Under them a grid holds the panels: the chart column takes the rest of the width beside the book (18.25rem, 19.75rem from `wide`), trades (16.5rem) and the ticket (22rem). Rows are the chart (flexible), Depth (13rem) and Account (12rem, 13rem from `wide`). The ticket spans the top two rows; the Venues table sits under it beside Account. A 26px status bar closes the screen.

While the trader has no account to show, Account narrows to 14rem and an About card takes the rest of its row: what the market is, how its book is built and links to other markets. Once an account shows, Account takes the row back and About leaves the desktop screen. Below 1024px About is always the last card. Its copy has to fit the card at 1280x800 without scrolling.

Every gap and padding is a step of `SPACING_STEPS`. Gutters between cards and around the grid are 0.625rem (8.1px). Panel titles are 2.75rem (36px) tall with 0.75rem side padding. Table rows are 1.875rem. Book and trade rows are 26px, and the book shows as many levels a side as fit its height.

Below 1024px the panels stack in one column with fixed heights. Below 1024px the venue strip stacks its four tabs. The header lays out on one line from 1024px, where 24h stats that do not fit drop out of view instead of wrapping, so it keeps its height when they land. Below 1024px it wraps, and the last price and the stats take a row of their own, so a longer price never moves History or Connect to another line.

The home page, which only mainnet has, is the one page outside this system: black ground, type up to 206px, and Hyperliquid's mint as its only accent. Its styles and measures live in `src/landing/landing.module.css`, so nothing in it reaches the trading screens. It shows prices of the four venues only when they were read within 0.3 seconds of each other, and it has no control that places an order. Its headings use Inter's display cut, which only this page loads. It is also the one place where the market itself moves: four rings of bars turn, come apart and lie down as the reader scrolls. Reduced motion holds the rings still and lets the page scroll as a plain page, and a browser that cannot draw them keeps a recorded picture.

History uses the same cards and gutters under its own header, with Accounts in a narrow column beside Totals and Fills and funding. Accounts stacks the address form over one block per venue, each cut by a rule. The filter bar sets Venue, Type and the period presets as pills in a well, the selected one raised with the selected underline, beside a Market select and the From and To fields.

## Elevation & Depth

Tape is flat. Depth is three graphite steps: ground under graphite cards, raised graphite for what is current or on top, and a darker well for fields. There are no drop shadows, blurs or glows; the shadow scales are reset to nothing in the theme. Four 2px inset lines mark what is current or newest.

### Shadow Vocabulary
- **Selected underline** (`box-shadow: inset 0 -2px var(--accent)`): the current market (BTC, ETH, SOL) and the checked option of a segmented control.
- **Venue underline** (`box-shadow: inset 0 -2px var(--venue)`): the current venue tab.
- **Current bar** (`box-shadow: inset 2px 0 var(--accent)`): the left edge of the current Venues row.
- **Newest bar** (`box-shadow: inset 2px 0 var(--level3)`): the left edge of the newest trade. It is level3, because the trades tape is market data, not the trader's.

### Named Rules
**The Raised Means Current Rule.** A raised fill says this is the current one or it sits above the page: the current Venues row, the order outcome, a dialog. Do not raise a thing for emphasis alone.

## Shapes

Three radii from the closed scale. Cards, the venue strip and the side switch track take the large radius (0.5rem, 6.5px). Buttons, fields, selects, search, popovers and the outcome block take the medium radius (0.375rem, 4.9px). Small inline fields and the Testnet chip take the small radius (0.25rem, 3.25px). Full rounding is refused by lint.

Inside a card, structure is drawn with 1px rule lines, never with nested boxes. Between venue tabs the cut is a 1px rule line.

## Components

### Buttons
Compact and literal. Heights follow three sizes: 1.5rem, 2rem and 2.5rem.
- **Shape:** medium radius (0.375rem).
- **Primary:** off-white ink fill with graphite text, weight 500. Disabled turns raised graphite with a rule ring and level2 text.
- **Secondary:** raised graphite with level1 text; hover lifts it with level1 at 12%. On raised graphite it takes the option fill instead, and option hover.
- **Connect:** one primary button, Connect, in the header and on History. The ticket keeps Connect wallet in its submit slot. Either one opens the connect panel.
- **Buy / Sell:** the submit at the ticket's foot, at least 2.75rem tall, filled bid or ask, graphite text. It reads Buy / Long BTC or Sell / Short BTC at 18px 600. For a limit or market order with a valid size, a 12px 500 second line states size, price and venue, such as 0.01 BTC at 77,614 on Hyperliquid. With no wallet, Connect wallet takes the same slot: primary, full width, at least 2.75rem tall.
- **Bid / Ask:** the submit of a close or a move, filled with the side of the order it sends and graphite text, 2.25rem tall and full width in its popover.
- **Chip:** small pills, 1.5rem tall, level3 text; the checked one lifts to raised with level1 text and the selected underline. They pick a share, a close type or a scope inside a popover.
- **Quiet and link:** level3 text that turns level1 on hover; a link is level1 and underlined. An action inside a sentence, such as Cancel beside an armed leg, is level1 500 with no underline.
- **Focus:** the global 2px off-white ring at a 2px offset. Rows and tabs inside a container that clips, such as book and trade rows, Venues rows, the venue strip's tabs and the title-bar tabs, draw the same ring inside, at a -2px offset.

### Side switch
- **Track:** the well fill with the large radius and 0.25rem padding.
- **Selected:** the chosen side fills bid or ask with graphite text. The other side is level2 text on the track and turns level1 on hover.

### Segmented and tabs
- Text-only options in level3. The checked one turns level1 and carries the selected underline. Used for intervals, order type, account tabs and History filters.
- Where the options head a card, as the intervals, the order types and the account tabs do, they fill the height of their row, so the underline sits on the rule under it, like the markets in the header.
- Tabs carry no padding, so the underline spans the text. The intervals and the account tabs sit 1.25rem apart, the order types 0.75rem, so Limit, Market, Scale, Trailing stop and the network note fit one row in the ticket.

### Cards / Containers
- **Corner Style:** large radius (0.5rem).
- **Background:** graphite.
- **Shadow Strategy:** none, see Elevation & Depth.
- **Border:** none outside. A rule line under the 2.625rem title row.
- **Title row:** title in level1 semibold, the panel state line beside it, controls on the right. The chart shows its intervals and the OHLC of the candle under the crosshair, or of the latest candle, in place of the title. The ticket and Account fold their title into their first row, the order types and the account tabs, and keep it as a hidden heading.
- **Read only ticket:** a venue the build sends no orders on keeps the title row and no form. Centered, Read only in 18px 600 level1, one 12px level2 line that says the venue can't be traded in Tape, and a link on the option fill to the first venue that sends orders. It never says why. Account says the venue is read only in its empty text.

### Inputs / Fields
- **Style:** well fill, 1px edge border, medium radius, 2.75rem tall in the ticket, value in Inter tabular 13px 500 level1, and the unit at the right edge in 12px level3. The label sits above in 11px level3 with a hint or a button on the right.
- **Focus:** the global off-white ring outside the border.
- **Error:** coral border, then the drawn mark and the message in level1 below. A price warning shows in amber with no mark.
- **Selects and search:** the same well, edge and radius. A select draws its own chevron in level3, never the native one.
- **Unit field:** a compact 2rem field for popovers, the value right aligned in 13px 500 and the unit inside it in 11px level3. Its name is for screen readers only, because the row label or the column says what it holds.
- **Checkbox:** a 1rem well box with an edge border and the small radius. Checked, it fills level1 and draws a graphite check.

### Panel state
- One 11px line beside the panel title. Empty is level3 (Loading…, Waiting for the venue). Old data is amber with its age (Reconnecting · 4 s old). Error is coral with the drawn mark and a Retry link. It fades in at 120ms when it changes.

### Venue strip (signature)
- Four equal tabs on one graphite card under the header, 44px tall and 48px from the `wide` breakpoint. From `wide` the card ends with a legend in 11px level3: a bid dot, an ask dot and "best across venues".
- Left: the venue name in title type, level1, followed by its 13px logo, and under it the chain in 11px level3.
- A venue the build sends no orders on swaps the chain for a Read only tag, on the current tab and on the others: 11px 500 level1 on level1 at 12%, small radius, like the header's Testnet.
- Right: Bid, Ask and Basis, each an 11px level3 label over its value in Inter tabular 13px 500. When the venue holds the best bid or ask across venues, that label starts with a dot in the side color.
- A venue that lost its feed says Reconnecting in amber with an amber dot, over its last bid, ask and basis in level3. An unlisted market shows Not shown in level3.
- The current tab is raised with the selected underline. Hover raises any tab.
- When a venue newly takes the best bid or ask, its tab plays the wash, at most once per venue every 2s, never on the first frame or when the venue just came live. While it washes, the chain and the quote labels turn level1 so they stay readable on the tint.

### Venues table
- Table (12px, 1.875rem rows) of venue, bid, ask and basis in bps. Venue names are level1 500. The best bid and best ask carry the side color and the dot. The current venue's row is raised with the current bar and its name semibold in the accent. Rows are keyboard reachable and switch the venue.

### Order outcome
- A raised block with the medium radius under the notional, right above the submit, 12px Inter 500 in level1 with tabular figures. On a fill it plays the wash. A failed send shows the drawn mark, the result word in coral and the venue's words.

### The wash (signature motion)
- A background tint of the accent: 20% at the start, 15% at 35%, clear at 900ms, eased with `cubic-bezier(0.33, 1, 0.68, 1)`.
- It plays on the trader's fill (the outcome block and the changed position row), on a venue tab that takes the best price, on the wallet and the address chip that just connected, on the withdrawal slip and its chip when the USDC lands, and on the deposit slip and its chip when the venue credits it. Nothing else uses it. While a position row or a slip washes, its level2 and level3 text and its side word turn level1, as a venue tab's labels do, so they stay readable on the tint.
- Under reduced motion it holds a still 12% tint for 900ms and then clears. It is the only class-drawn motion not gated by `motion-safe:`, because it carries information and does not move.
- The only other animations are a 120ms fade-in for dialogs and panel state, behind `motion-safe:`, the connect flow, the withdrawal slip and the deposit dialog.

### The connect flow
Connecting a wallet is the trader's own act, done about once a session, so the screen moves to show it. It plays only in the connect panel, the address chip, the disconnect panel the chip opens and the ticket's submit slot, eased with `cubic-bezier(0.16, 1, 0.3, 1)`.
- **Open:** the panel's surface grows from the button that was clicked, by transform and radius, in 440ms, and its rows rise 6px into place 28ms apart.
- **Hover:** a faint light crosses a wallet row in 620ms, and its arrow steps right.
- **Choose:** the other rows step out, the chosen wallet's icon moves from its row into the handshake, and the panel's height follows the view.
- **Wait:** the feed's holes light one after another from Tape toward the wallet, a 960ms loop, while the clock counts tenths. It is Tape's only loop, and it stops when the wallet answers.
- **Refused:** the holes unwind toward Tape in coral, and the drawn mark pops onto the line.
- **QR:** the modules appear from the center out within 300ms, and a scan line sweeps down the code and back once, then rests at the top while Tape waits for the phone. The scan line and the light on a row are Tape's only gradients.
- **Connected:** the holes fill with the accent and the wallet's icon plays the wash. Then the panel shrinks into the address chip, the address settles left to right in about 350ms like a ticker on a print, and the chip plays the wash. The ticket's submit wipes from Connect wallet to what comes next.
- **Close:** the panel shrinks back into the button it came from in 300ms.
- Under reduced motion the panel and its views only fade, the feed holds still, nothing moves or staggers, and the chip shows the still wash.

### Dialog
- Raised graphite, rule border, small radius, 1rem padding, a 60% black backdrop. Title in 13px level1. A lock reason shows as a level1 note with an amber left rule.
- A dialog can hold a well, a column of `inset` that runs to its edge and carries a slip: beside the content in the 51rem dialog, above it in the 27rem one.

### Withdraw dialog
Moving money out is the trader's own act and rare, so the withdrawal moves too. It plays only in the Withdraw dialog and the chip beside Withdraw in Account.
- **Split:** the dialog is 50rem wide. The form sits on the left: the amount with Max, the field's rule errors, a level3 note that the wallet asks one signature with no gas and the USDC goes to the connected address, and the submit naming amount and chain. A slip sits on the right in a well of `inset`.
- **Slip:** a `surface` block with a torn top edge, half circles of the well bitten out of it. Withdrawal in title type with the nonce or `draft` in Martian Mono, then From, Via and To, then Amount, Fee and You receive, then Available before and after and the arrival time, the groups cut by a dashed `edge` rule at 60%. The terms fill in as the amount becomes valid.
- **Answers:** each answer prints one line under the terms: Waiting for your signature with a blinking accent caret, a decline, the venue's refusal with the drawn mark and its words in quotes, No answer in amber with the explorer link, Taken with its time, the countdown to the arrival, and Sent with its time and the explorer link. A new line prints left to right in eight steps over 300ms and the slip rises 1.5rem into place.
- **Taken:** once the venue takes it, the form leaves and the dialog narrows to the slip, a note that closing does not cancel, Close and, once sent, New withdrawal. The arrival countdown is the only figure here that moves while read, because it belongs to the trader.
- **Chip:** closed while pending, the dialog leaves a secondary chip before Withdraw, Withdrawing 10 USDC with the countdown in Martian Mono, that reopens it. When the USDC lands the chip reads Sent 9 USDC and plays the wash, and so does the slip.
- Under reduced motion the lines appear at once, the slip holds still and the caret stays lit.

### Deposit dialog
Moving money in is as rare as moving it out, and takes longer: the wallet sends, the source chain confirms, then the venue credits. The dialog holds the trader only while the wallet decides. After that the deposit goes on beside Deposit in Account.
- **Form:** the dialog is 51rem wide. The form sits on the left: the source chain with its balance, the amount with Max, what blocks the deposit with the drawn mark, and the submit naming amount and chain. A draft slip sits on the right in a well of `inset`, with the same torn edge as the withdrawal's: Route, Credited to, Fee, You receive, Available after, Gas, Time and what the wallet will ask. A fee that can vary reads `About` what is expected and `at most` its ceiling, never the ceiling alone.
- **Wallet:** while the wallet decides, a level1 line with the accent caret says what it is asking, once per transaction, and Escape and the backdrop stay shut. The close button still leaves, and the deposit goes on.
- **Receipt:** once the wallet sends, the dialog narrows to 27rem with the slip above: From, Via, To and Address, a dashed rule, Amount, Fee and You receive, then one printed line per answer, as in the withdrawal: Sent with the explorer link, Confirmed, the countdown to the usual credit, a late line in amber once the route's longest time has passed, a failure with the drawn mark, and Credited with the venue's record. Under it a level3 note says the deposit goes on without the dialog, then Close and keep trading and New deposit, then the last deposits.
- **Chip:** a deposit on its way leaves a secondary chip before Deposit: Depositing 250 USDC with `confirming`, the countdown, `late` or `not followed`. When the venue credits it the chip reads Credited 250 USDC and plays the wash, and so does the slip. A failed one shows the drawn mark. The chip stays until the trader opens that receipt, and several deposits share one chip that leads with the one that needs the trader most. Deposit itself always opens the form.
- **Open and close:** the dialog grows from the control that opened it in 380ms and shrinks into the chip, or into Deposit when no chip is left, in 280ms, so the trader sees where the deposit went.
- Under reduced motion the dialog only fades, the lines appear at once and the caret stays lit.

### Connect panel
- A popover under the header's wallet slot, right edges aligned, 28rem wide, on raised graphite with a rule border and the medium radius, over a 40% black backdrop. The title is 18px 600 in level1, with a drawn close.
- Under "In this browser", one row per wallet the browser announces through EIP-6963, with the wallet's own icon, its name in title type and a Detected tag in level2. Under "On your phone", a WalletConnect row, only in builds with a project id. A footer over a rule says that connecting shares the address and that nothing is signed until the trader enables trading on a venue.
- With no wallet in the browser, an option block says No wallet in this browser and links Rabby and MetaMask. WalletConnect stays.
- Above the footer, one level3 line at 11px tells a trader who signed in to Hyperliquid with email to export that wallet with Export Email Wallet, linked to Hyperliquid's docs, and import it into their wallet. It shows with or without a browser wallet.
- The wait is a handshake: the Tape mark, a feed of 16 holes, and the wallet's icon, with "Waiting for" the wallet, where to approve, and a wait clock in Inter tabular 22px 600 over "since the request". Cancel goes back to the list.
- A refusal says Connection rejected, then the drawn mark and that the wallet said no and nothing was shared. Any other error says Connection failed with the first line of the error. Other wallet and Try again sit under it.
- The WalletConnect QR shows in the same panel, dark modules on the accent inside a graphite frame, with Back and Copy link. Once the phone approves, the panel goes to the handshake.
- Connected, it says Connected over the address in display type, then shrinks into the address chip in the header.
- Escape, a click outside and Close shut it. Focus stays inside while it is open and goes back to the button that opened it, or to the address chip once connected.

### Position popovers
- TP/SL, Close and Move in an Account row, and Close all and Cancel all in the account bar, open a popover above their trigger, 28rem wide, on raised graphite with a rule border, the medium radius and a caret pointing at the trigger. It shifts to stay inside the viewport. The title is 13px 600 in level1, such as BTC Long 0.25000 · PnL +191.38, with a drawn close. Escape and a click outside close it and focus goes back to the trigger, which stays lifted while its popover is open.
- **Price ruler:** an SVG band, lower prices on the left, over a 6px well track. Under the track sit Entry, Now and Liq. in 11px, in two lanes so labels never collide; Now is level1 500 with a 1.5px line, Liq. is err and points off the edge with an arrow when it falls outside the range. Resting orders are small squares in their side color, armed legs a level2 bar with their price. Each handle is a grip in its color under a surface chip that names it and its price over its outcome in the gain or loss color. An unset handle is dashed and reads drag or click. Handles are sliders: arrows move five ticks, Shift fifty, and a release near an edge widens the range.
- **TP/SL:** a row per leg with its price and its return on margin, linked, then Profit or Loss and Armed X · Cancel or Not set. A note says each leg closes the whole position, or on venues whose legs carry a size, the size held now. The submit is primary and names what changes.
- **Close:** size with 25%, 50%, 75% and All, then Market, Limit and, where the venue rests a reduce-only close, Mid. One line states slippage or how the order rests, what is kept and the estimated PnL. The submit is filled ask for a long and bid for a short and names size and price.
- **Move:** one handle from the order's price, price and size fields, Cancel order, and a line that says how the venue moves it. The submit takes the order's side.
- **Close all and Cancel all:** chips for the scope, one row per position or order, dimmed when out of scope, and the primary submit with the count. Close all then reports each position: Filled with size, price and PnL, or the drawn mark, Refused in coral and the venue's words in quotes on their own lines, and offers to try the refused ones again.

### Navigation
- The header is graphite: the lockup and the Testnet chip, the market links (level3, level1 with the selected underline when current), market search with a ⌘K (Ctrl K off Apple) hint that focuses it, except while a dialog is open, and that hides once the field has text, the ticker with the last price at 24px, then History in 12px 500 level1 and the wallet on the right. The wallet is Connect, or the network select and the address chip, which starts with a `live` square. The chip opens a small panel in the connect panel's style, 20rem wide, that asks Disconnect this wallet? over the wallet and its address, with Stay connected and Disconnect. While wagmi restores the last session after a reload, the slot holds Connect hidden, so a connected trader never sees it flash.

## Do's and Don'ts

### Do:
- **Do** put `num` on every element that holds a number, and only on that element.
- **Do** keep sentences that carry numbers in Inter with tabular figures.
- **Do** mark the current thing by raising it one graphite step, plus the 2px accent underline on tabs.
- **Do** pair every failure with the drawn coral mark, and keep the message in level1 beside it.
- **Do** show old data in amber with its age, and keep it readable.
- **Do** give side a word or a mark besides its color.
- **Do** take color, type size, weight, radius, z-index, duration and animation from the tokens in `src/styles.css`, and spacing from `SPACING_STEPS`.
- **Do** keep the global focus ring: 2px off-white at a 2px offset, drawn inside rows and tabs whose container clips it.

### Don't:
- **Don't** use the accent for market data or for emphasis. It is the trader's.
- **Don't** use green or red for a warning, an error or decoration.
- **Don't** animate prices, sizes, book rows, trades or charts. A change in the market gets a direction mark only.
- **Don't** move anything the trader should not be looking at. Motion of its own belongs to a rare act the trader chose, and says where a thing came from or went. A frequent act gets the wash on its result, and the wash plays only for the trader's fill, a venue taking the best price, a wallet that just connected, and a withdrawal or a deposit that arrived.
- **Don't** add drop shadows, glows or blur. Depth is the graphite steps.
- **Don't** use full rounding or radii outside sm, md and lg.
- **Don't** tint the screen by PnL or add confetti, streaks, badges or trade counters.
