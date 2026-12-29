# FoFocaccia Tracker

Accounting dashboard for FoFocaccia: cashier and receipts (with the ZATCA e-invoice QR), orders, expenses with bill photos, daily / monthly / yearly views, item sales, P&L and cash, balance sheet, VAT, Zakat, customers, menu pricing and break-even, recipe costs, gathering boxes, ingredients, batch shopping lists, goals and wastage. One Excel export of everything.

Everyone who signs in works on the **same live books**: a change saved on one phone appears on every other open screen within a second.

## How it is built

| File | What it is |
|------|------------|
| `index.html` | The Tracker's page: the header, the tabs and the libraries it loads |
| `booth.html` | The booth cashier's page for staff: the same script in booth mode, with no tabs, reports or export |
| `app.js` | The whole app: views, calculations, receipts, Excel export, and the booth cashier |
| `app.css` | The styles for both pages |
| `store.js` | Sign-in screen and the shared store. Talks to Supabase (login + Postgres + realtime) and gives the page a tiny document API |
| `config.js` | Your Supabase URL and public key, plus `ALLOW_SIGNUP` and the business name |
| `supabase/schema.sql` | The one table everything is stored in, its access rules and the realtime switch |
| `supabase/web-orders.sql` | The one extra rule that lets the website drop web orders into that table |
| `assets/vendor/` | supabase-js, SheetJS (Excel), jsPDF and qrcodejs, vendored so nothing loads from a CDN |
| `.github/workflows/pages.yml` | Publishes the site to GitHub Pages on every push to `main` |

No build step. With `config.js` empty the page still runs, keeping data in the browser only (the header says so).

## Set up the shared database (once, about 10 minutes)

1. Create a free project at [supabase.com](https://supabase.com) (pick a region near you, e.g. Frankfurt).
2. In the project open **SQL editor**, paste the contents of `supabase/schema.sql` and run it.
3. Open **Project settings → API** and copy the **Project URL** and the **anon public** key into `config.js`.
4. Open **Authentication → URL configuration** and set the **Site URL** to the address the tracker is served from (the GitHub Pages address below). Add it to **Redirect URLs** as well. This is where confirmation and password-reset emails send people.
5. Commit and push `config.js`. The anon key is designed to be public; the rules in `schema.sql` are what protect the data (only signed-in users can read or write, nobody else can read anything).

### Who can sign in

By default anyone who finds the page can create an account and then edit the books. To keep it to your team:

- Supabase → **Authentication → Providers → Email**: turn **Allow new users to sign up** off.
- Set `ALLOW_SIGNUP: false` in `config.js` to hide the "Create an account" button.
- Add people yourself under **Authentication → Users → Invite user**. They get an email, set a password, and sign in.

### Open access (no sign-in at all)

`OPEN_ACCESS: true` in `config.js` removes the sign-in screen: every visitor is let in as a guest (a Supabase anonymous sign-in), on the Tracker and the booth pages alike. It needs **Authentication → Sign In / Providers → Allow anonymous sign-ins** switched on in Supabase; until then the sign-in screen stays, with a note. With it on, anyone who has the address can read, change and delete everything, and sales are recorded as made by "guest". Set it to `false`, or switch anonymous sign-ins off, to bring the sign-in back.

### Private links (open without the sign-in screen)

On the sign-in screen, **Open without signing in: make a private link** asks for an account's email and password once and returns four links: till, baker's iPad, packaging iPad, and the Tracker. Setting a new password from a reset email shows the same links. A link is the page's address with a key after it (`booth.html#baker~KEY`); opening it signs that account in by itself, so it can be saved as a bookmark or on an iPad's Home Screen and never asks for a password.

The key is the account's email and password, encoded, not encrypted: whoever has a link is signed in as that account. Make the stand's links from a staff sign-in, which opens the booth only, and keep the owner's link to the owner's devices. Changing an account's password switches its links off; to cut off a device that is already signed in, delete or ban the user in Supabase → Authentication → Users. The key sits after the `#`, which browsers do not send to the server.

Email confirmation is on by default in Supabase. If you'd rather people sign in immediately after creating an account, turn **Confirm email** off on the same Email provider page.

## Web orders from the website

The FoFocaccia website hands each order to this dashboard the moment a customer taps "Send order on WhatsApp": it writes `weborders/<reference>` into the same `docs` table, and the **🌐 Web orders** tab shows it live with the items, prices, customer, delivery or pickup, date and notes. **Accept → new order** opens the normal order form prefilled (menu items matched by name, anything unknown as a custom item), so receipts, VAT and customer memory work as usual; the web order is then marked accepted with the receipt number. **Dismiss** keeps it under Handled. The WhatsApp message remains the order; this is your copy of it.

A web order can carry the customer's National Address (short address); the card shows it with a map link, and Accept copies it into the order notes. The optional lookup that turns the code into a full address for the website lives in `supabase/functions/national-address/` (needs a key from api.address.gov.sa; see the website repository's `integration/national-address/README.md`).

Setup, once: run `supabase/web-orders.sql` in Supabase → SQL editor. It adds one rule: anonymous visitors (the website, using the public key) may *insert* a row whose path starts with `weborders/FF-`, a small JSON object, and nothing else. They cannot read, change or delete anything. Remove the rule to switch the hand-off off.

## Publish it

Push to `main` and the workflow in `.github/workflows/pages.yml` deploys the site. Turn Pages on once under **Settings → Pages → Source: GitHub Actions**. The address is `https://<your-user>.github.io/fofocaccia-tracker/`. Pages on a private repository needs a paid GitHub plan; on a public one it is free, and nothing sensitive lives in the repository (the data is in Supabase, behind the sign-in).

Receipt links sent to customers (`#v~…`) carry the whole receipt inside the link, so they open without signing in.

## Run it locally

```bash
python3 -m http.server 8080   # then open http://localhost:8080
```

Sign-in needs the page to be served over http(s), not opened as a file, because the Supabase client stores the session for the page's origin.

## Backups

Settings → **Copy backup JSON** copies everything; **Import backup** restores it. The Excel button in the header downloads a workbook with every sheet. In Supabase, **Database → Backups** keeps daily backups on paid plans; on the free plan use the JSON backup now and then.

## Saudi VAT / ZATCA behaviour

- VAT is charged only on orders dated on or after **Settings → VAT applies from** (the date on the VAT certificate). Earlier orders and quarters carry no VAT and need no return.
- The delivery fee carries VAT (KSA treats a seller's delivery charge as part of the supply). Switch it off under Settings → Business & VAT if your accountant advises otherwise.
- Receipts are bilingual **simplified tax invoices** with the seller's VAT and CR numbers, address, date and time, a Code128 barcode and the ZATCA phase-1 QR. Add a buyer VAT number on the order to issue a full **tax invoice**.
- Issued invoices are locked. To cancel or correct one, open its receipt and press **Issue credit note**: a numbered `CN-…` note reverses it in full, then record a corrected order.
- Records must be kept for 6 years. The dashboard warns when no backup has been taken for 30 days; Copy backup JSON and the Excel export both count as a backup.

### Days and replies (website hand-off, continued)

The Web orders tab has a **Days** editor: mark a day closed or set the slots left, and the website shows it next to its date picker and refuses closed days. It is one document, `public/days`, which the website reads with the public key once the `website may read the days` policy in `supabase/web-orders.sql` has been run. Each web order card also has **Reply on WhatsApp**, which opens the customer's chat with the confirmation written out (items, day, delivery or pickup, total), and **Copy reply** for customers who left no number.

### A sale without VAT

The cashier and the order form have a **No VAT on this sale** switch. A sale marked this way carries no VAT at all: the prices are charged as entered, the delivery fee is untaxed, the receipt is a plain receipt rather than a tax invoice, and the sale adds nothing to the VAT owed to ZATCA or to the quarterly return. Use it for sales that are outside the VAT net; the switch is locked once the receipt is numbered, like everything else on an issued receipt.

### Leaving the VAT register

Set **VAT registration ended on** (Settings → Business & VAT) to the first day without VAT. Sales and expenses before that day keep their VAT, so past invoices, the VAT return helper and the ZATCA figures stay as filed; from that day on every receipt is a plain receipt with no VAT line, no VAT number and no QR code, the "No VAT on this sale" switch disappears because it has nothing left to do, and no further quarterly returns are listed. Do not switch "VAT registered" to No for a business that was registered: that would strip VAT from the past as well.

### Bill agent: receipts from a message

At the top of the **🧾 Cashier** tab, paste a WhatsApp chat or type an order the way you would text it, in English or Arabic ("Sara 0551234567: 2 za'atar and 1 cinnamon for tomorrow, delivery, paid by transfer"), and press **Read message** (or Ctrl + Enter). The agent finds every order in the message and shows one card per bill:

- the customer, marked **Existing customer** when they are already in the Tracker (matched by name or phone, in either script) or **New customer**;
- the items matched to the menu and priced from it, the day (it understands "tomorrow", "Thursday", "بكرة"), the time, delivery or pickup, the occasion and a note for the receipt;
- **Paid into**: the account when the message says how they paid, otherwise **Not paid yet**, which records the order as owed and prints "Payment due" on the receipt;
- **Check before issuing**: anything the agent had to guess, such as an item that is not on the menu or a missing price.

**Issue receipt** numbers it and records it through the same path as a hand-typed Cashier sale, so VAT, the receipt layout, customer memory and the next receipt number all behave the same. A new customer is added to Customers at that moment. **Open receipt** then gives the PDF, PNG, customer link and WhatsApp message. **Edit in Cashier** moves a bill into the sale form to change anything first; **Discard** drops it. Turn on **Issue receipts straight away when nothing is unclear** and bills with no questions are issued the moment they are read; bills with a question always wait for you. Issued receipts are locked as before: to undo one, issue a credit note from it.

The agent never writes to the books by itself: it only reads the message and returns the bills, and the dashboard issues them. It needs the shared database (it is not available in browser-only mode).

**Setup, once (about 10 minutes):**

1. Create a Claude API key at https://platform.claude.com (Settings → API keys) and add some credit.
2. In Supabase → **Edge Functions → Secrets**, add `ANTHROPIC_API_KEY` with that key, and `BILL_AGENT_ALLOWED_EMAILS` with the sign-in emails allowed to use the agent, comma-separated (strongly recommended while sign-up is open: without it, anyone who signs in can spend the key's credit).
3. Deploy the function, either with the Supabase CLI:
   ```bash
   supabase login
   supabase link --project-ref zzczkxxpwdijnqfkuerk
   supabase functions deploy bill-agent --no-verify-jwt
   ```
   or in Supabase → **Edge Functions → Deploy a new function → Via editor**: name it `bill-agent`, paste `supabase/functions/bill-agent/index.ts`, and turn **Verify JWT** off before deploying. (`--no-verify-jwt` is deliberate: the function checks the caller against Supabase Auth itself, which also works with the new publishable keys.)

Until those steps are done, **Read message** explains which one is missing.

**What it sends and what it costs.** Each Read sends the message, the menu (names and prices), the payment account names and the customer list (names and phones, so it can recognise regulars) to Anthropic's Claude API, model `claude-opus-5-5` at low effort. One message is one request; a typical order costs a few US cents, rising slowly as the customer list grows. If Claude declines a message, the request is retried once on Anthropic's recommended fallback model; if that also declines, the dashboard says so and you enter that one by hand. Optional secrets: `BILL_AGENT_MODEL` to use another Claude model, `BILL_AGENT_ALLOWED_ORIGINS` to limit which sites may call it.

### Freelance licence instead of a CR

FoFocaccia now operates under a Freelance document (وثيقة العمل الحر) from the Ministry of Human Resources and Social Development rather than a commercial registration. In Settings → Receipts, put the document code (`FL-794143816`) in the licence number field and the receipt prints "Freelance Licence · وثيقة العمل الحر" instead of "CR No."; put the registered name from the document in the registered-name field; set the licence expiry (4 August 2027) and the dashboard reminds you to renew from 60 days before. Clear the VAT number field once the VAT registration has ended. The live settings are yours to change in the dashboard; the defaults in the code only apply to a fresh install.


### Booth: a cashier page for staff

The booth cashier is a page of its own, `booth.html`, next to the Tracker (if the Tracker is at `https://you.github.io/Fofocaccia/`, the booth is at `https://you.github.io/Fofocaccia/booth.html`). Staff open that address on the stand's tablet or phone and sign in; they never open the Tracker. The page is a quick till. Every order starts with two choices, **3 Slices** or **Whole focaccia**; the order, its total, the way the customer paid (cash, card, transfer) and **Charge** stay at the side of every screen. Each sale is numbered and saved in the Tracker's books as a normal order (pickup, paid, tagged with the stand's name, with the time and the cashier's sign-in), so it lands in Orders, Daily and the reports like any other. With cash, type or tap the amount received and the screen shows the change.

**3 Slices** records what was sold: the cashier taps the three flavours, the dip that comes with them and, if the customer wants one, an extra dip. The saved order keeps them on its lines (`slices`, `dip`, and a separate *Extra Dip* line that names the dip), so the Tracker's Orders tab and the booth's Today screen show which flavours and dips sold. **Whole focaccia** is the Tracker's menu with pictures: tap an item to add it.

After a sale the screen shows a QR code that opens the customer's receipt on their phone, and a box to send the same receipt link on WhatsApp. **Arabic.** The **عربي** button at the top of the booth turns the whole till to Arabic, right to left; **English** turns it back. The choice is kept on that device, so two tills can differ. Flavours, dips, menu items and section headings show the Arabic names listed in Settings → Booth, one per line as `English = عربي`; a name with no line there shows as the menu writes it. Sales are always saved under the menu's own names, so the Tracker, its reports and the customer's receipt are the same whichever language the cashier used.

**Customer's name.** The order panel has a *Name* box. What the cashier types there is saved on the sale (`customer`) and shows in large letters on the baker's ticket, in the Orders list, on the review page and on the receipt, so the order can be called out by name. It is optional: a sale without a name still goes through. Editing a sale can correct the name. A name taken at the booth is not added to the Tracker's Customers list.

**Three stations.** The till takes the order; the same page opened with `#baker` is the baker's screen and with `#packaging` the packager's. A new sale rings on both. The baker ticks **Done · to packaging** (saved on the sale as `baked`), which moves the ticket to the packager's **Ready to pack** list with a second, higher ring and the customer's name in large letters to call out. The packager ticks **Handed to customer** (`handed`). Each station can undo its own tick, and the packager can hand over an order the baker forgot to tick. The till's header counts what is with the baker and what is ready to pack.

**Owner overview** (a tab in the Tracker, not on the booth page). It opens on **The floor**, a full-screen control room (also at `index.html#owner`): a strip that says whether everything is on time or which order has waited over ten minutes; the day's takings as a line against one day's share of the costs; a dial for the time from till to customer; and **The line**, where every order is a chip that travels Till → Baker → Packaging → Customer as it is ticked, with a ring for the minutes it has waited. Below are sales by the hour, what is selling, a feed of what just happened, and the whole event against its costs with a bar for each day. Tapping a chip, a station, the strip or a day opens it. The cost figures and the full tables are folded away at the bottom. The till's **Whole focaccia** screen has a button for every focaccia: the menu's Focaccia items, plus the menu item behind each flavour sold by the slice even where the menu files it under a hidden section or under Other. The sweet focaccias (Cinnamon & Vanilla Glaze, Dark Chocolate & Citrus, Double Chocolate Crumble, Triple Berry Brie) always show together under **Sorella's**. Any other focaccia without a visible family shows under **More focaccias**; give one a Range in Items and it moves to that family. The owner screen's **The money** section puts revenue, cost, profit and break-even side by side, **Day by day** (each day against its own share of the costs) and as a **Running total** (revenue so far against costs so far, with the break-even line). A day's cost is every cost in Your figures spread evenly over the days at the booth. Beside the ways to pay, the till has **Gift**: the order is saved at SAR 0 with a receipt number and still goes to the baker and packaging with a Gift mark. Its worth at menu price is kept as a discount, so the books show it under discounts; the Orders screen, the closing and the owner screen list gifts apart from the sales. On the baker's screen each ticket has two ticks: **Done · to packaging**, and **Handed to customer** for an order the baker gives out directly. Every screen reads its data afresh when it wakes, comes back online or reconnects, so a tablet or phone that slept does not show old orders. Booth sales against the booth's costs: focaccias made × cost per focaccia, employees per day × days, rent, booth cost and other costs, all entered on that page and kept in `settings.booth.overview`. It shows profit or loss, the sales needed to break even (also as sets of 3 Slices and per day), sales day by day with each day's register closing, and which flavours, dips and whole focaccias sold. Bread is counted for every focaccia made, because slices and extra dips carry no recipe cost in the books.

**Closing the register.** Orders has a **Close the register** button for the day on show. The closing screen gives the day's sales and totals by payment method, warns about orders not yet handed over, and asks for the cash at the start of the day and the cash counted; it works out what should be in the drawer (start + cash sales) and the difference. Closing saves one row for the day in `closings` with those figures, an optional note, and who closed it and when. While a day is closed the till takes no new sale and that day's sales cannot be edited, deleted or restored at the booth; orders can still be ticked as handed over. **Reopen the register** (asked twice) lifts this and is recorded as well; the day is then closed again. Staff and owner can both close and reopen. A closing needs the internet and waits for any sale still saving. The owner sees every closing under Settings → Booth → Register closings in the Tracker. The next day starts open by itself, with the last start-of-day cash filled in.

**Orders** (top of every screen) lists the booth sales of a day, today first with arrows to earlier days, with totals by payment method for counting the till and counts of the slices, dips and extra dips sold. Tap a sale to review it. From there anyone signed in at the booth, staff or owner, can show its receipt code again, **edit** it or **delete** it.

- *Edit* puts the sale back on the till: change the lines or the way it was paid, then **Save changes**. The receipt keeps its number, date and time; the row records who changed it and when (`edited`).
- *Delete* asks first. The row is not removed: it is marked with who deleted it and when (`deleted`), drops out of every total and report in the Tracker, and stays in the booth's list as deleted, where **Restore** brings it back. Its receipt number is never reused. The Tracker's Orders tab says how many booth sales are deleted.
- A sale the owner already cancelled with a credit note cannot be changed at the booth.

**No VAT at the booth.** A booth sale is charged at the menu price and saved as a sale without VAT (`noVat`), whatever the Tracker's VAT setting says, so the till shows no VAT lines and the receipt is a plain one. An older booth sale that was issued with VAT stays as issued and stays locked: the owner corrects it with a credit note from Orders in the Tracker.

**Baker** (top of every screen, with the number waiting; or open `booth.html#baker` directly, which is the link to keep on the baker's iPad) is the screen for the person cutting. It rings a bell for every new order and for every order the cashier changes; ticking an order off is silent. A browser only lets a page make sound after a tap, so the bell is switched on with one tap on the gold bar, and needs that one tap again after the page is reloaded (any tap on the screen does it). The choice is kept per device, so the cashier's iPad can stay silent. While the screen is open it asks the device to stay lit. The iPad's own volume and silent mode still apply. The screen shows every sale of today that the customer does not have yet, oldest first, as large tickets with the receipt number, how long it has waited, each slice with its picture, the dip, any extra dip and whole loaves. **Handed to customer** ticks the order off: the row records who ticked it and when (`handed`), and it moves to *Handed over* below, where **Undo** puts it back. Sales arrive by themselves, so the cashier's device and a second device at the cutting board show the same list. A sale can also be ticked or unticked from its review page, and the Orders list marks each sale as waiting or handed over. Ticking changes no totals.

If the internet drops, the sale is kept on that device, the screen says so, and it is sent again by itself until it is saved. Keep the page open on that device until the notice clears.

**Settings → Booth** holds the stand's name, the 3 Slices set-up (its price, the price of an extra dip, and the lists of flavours, dips and extra dips, one per line) and any items sold only at the booth (by default *Extra Dip* at 5 SAR, for a dip sold on its own); those sit after the normal menu on the Whole focaccia screen. The same panel has a list of what the stand does **not** sell: menu items or whole sections named there (by default the *Bambino's* section and the Eid gathering box) stay in the Tracker but are left off the booth. **Settings → Booth staff** lists the sign-in emails of cashiers. Anyone listed is kept out of the Tracker: if they sign in there they are sent straight to the booth page, so they see no tabs, no reports and no Excel export. Each cashier needs their own sign-in first (Create an account on the booth page's sign-in screen, or an invite from Supabase → Authentication → Users). The list lives in its own document, `config/staff`.

This is a screen lock. The database rules in `supabase/schema.sql` still let any signed-in account read and write every document, so list only people you would trust with a till, and keep sign-ups closed (see "Who can sign in") once your team has accounts.
