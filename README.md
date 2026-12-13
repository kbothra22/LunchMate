# LunchMate

Homely vegetarian and vegan lunches for students. A website, a mobile web app for students and a
dashboard for the kitchen. All dishes, people, prices and allergens are made up.

## What's here

| Folder | Contents |
|---|---|
| `docs/` | The website, student app (`app/`) and signed-in website (`web/`). GitHub Pages serves this folder |
| `data/` | Made-up datasets: `customers.csv`, `orders.csv`, `kitchen.csv` (what was made, wasted, spent and sold) |
| `supabase/` | `schema.sql` (tables, security, rules), `menu.sql` (starting menu), `demo-data.sql` and `demo-history.sql` (optional) |
| `docs/images/` | Dish photos from Wikimedia Commons, credited in `docs/credits.html`. Name new ones after the dish id and add the id to `docs/js/photos.js` |
| `scripts/` | Rewrite the starting menu and the made-up datasets |

Nothing in this folder is secret.

## Try it on your computer

From this folder:

```bash
python3 -m http.server 8766 --directory docs
```

Then open <http://localhost:8766>. With nothing configured it runs in **demo mode**: no passwords,
and changes are saved only in your browser.

| Demo login | Shows |
|---|---|
| `asha@example.com` | Student with 6 past orders, so Feedback is open |
| `ben@example.com` | Weekly subscriber with 2 weeks in a row, so Feedback is open |
| `chloe@example.com` | Student with 3 orders, so Feedback is still locked |
| `kitchen@example.com` | Kitchen dashboard |

The demo friends group has the code `LUNCH123`.

## Phone notifications

1. Run `supabase/notifications.sql` in the SQL Editor (after `update-2.sql`).
2. Under **Edge Functions**, create a function named `send-push` (**Via Editor**) and paste in
   `supabase/functions/send-push/index.ts`.
3. Turn JWT verification off for that function.
4. Under **Edge Function Secrets**, add `VAPID_PRIVATE_KEY`. It is the private half of the key whose public
   half is in `docs/js/config.js`. Never put it in GitHub.
5. On a phone, open the app (iPhone: add it to the Home Screen first) and tap **Turn on**.

Students hear when an order is confirmed, ready, delivered or cancelled by a closure, when a friend joins
their group and when the kitchen answers feedback. The kitchen hears about new orders, cancellations and
new feedback. Logging out turns notifications off on that phone.

## What students and the kitchen can do

- **My profile** (optional, private to the student): weekly budget, food preferences, allergens to be warned
  about, favourite cuisines and the usual size, time and place. Budgets warn; they never block.
- **Order again** on any past order.
- **Order status**: the kitchen sets Preparing, Ready, then Collected or Delivered.
- **Closed days**: the kitchen blocks holidays. One-off orders for the day are cancelled, and weekly plans pay
  a fifth less for each closed day.

## Vendors

LunchMate is a marketplace: local home cooks, cafés and caterers cook, and students collect on campus.

- **Apply:** `partners.html`, then **Apply to sell**. A new vendor waits until the LunchMate team approves them.
- **Vendor dashboard:** cook list with a label per bag, their dishes (every ingredient required), earnings after
  the 15% commission, portion ratings, cooking days and daily limit.
- **Team dashboard** (the account with role `kitchen`): approve or pause vendors, see drop-offs, plan weekly menus.
- **Setup:** run `supabase/update-3.sql` once, after `notifications.sql`. It adds four made-up sample vendors.
- **Demo vendor login:** sign up with **I sell food**, don't send the application, then run `supabase/vendor-demo.sql`.
- **Allergies:** run `supabase/update-5.sql` once. Students can then choose to share allergies with whoever cooks their order.

Vendor names, ingredients and protein figures in the sample data are invented. Check a real vendor's registration,
hygiene rating and labels before approving them.

## The rules

| | Rule |
|---|---|
| Sizes | Serves 1, serves 1-2 (1.5 times the price), serves 2-3 (2.2 times) |
| One-off meals and boxes | Order or cancel by the end of the day before. Monday to Friday, up to 2 weeks ahead |
| Weekly plan | Choose or cancel by the end of the day 3 days before the week starts (Friday for a Monday). £22.50 for serves 1 |
| Renewal | A subscription adds each new week once that week's last day to choose has passed |
| Handover | Free collection at one campus pickup point, 12:00 to 14:00 |
| Friends group | 5% off for 3-4 people, 10% for 5 or more. Each person pays for their own |
| Feedback | Opens after 5 one-off orders or 2 weekly orders in a row. Orders count once they cannot be cancelled. Each piece is due one month after it is sent |

Dates are UK time. The database enforces these in `supabase/schema.sql`; `docs/js/rules.js` holds a
copy for the screens and demo mode. Change both together.

## 1. Connect Supabase

1. Create a free project at <https://supabase.com>.
2. Open **SQL Editor**, paste all of `supabase/schema.sql` and press **Run**.
3. In a new query, paste all of `supabase/menu.sql` and press **Run**.
   Then do the same with `supabase/update-2.sql` (profiles, order status and closed days).
4. From the project's **API settings**, copy the **Project URL** and the **anon / publishable** key
   into `docs/js/config.js`.

The anon key is meant to be public. The **service_role / secret** key and your database password
must never go into any file here.

To let students sign up without a confirmation email, open **Authentication → Sign In / Providers →
Email**, turn **Confirm email** off and save. This is for the prototype only.

### Optional: load the sample data

To fill the dashboard with 100 made-up customers, their orders and feedback, run all of
`supabase/demo-data.sql` once in the SQL Editor, after the two scripts above. The customers have no
password, so nobody can sign in as them. Remove them before real students join:

```sql
delete from auth.users where email ~ '^customer[0-9]{3}@example\.com$';
```

## 2. Publish on GitHub Pages

1. On GitHub, create a new **public** repository called `LunchMate`, with no README.
2. Upload everything in this folder (drag it onto the repository's upload page, or push it with git).
3. In the repository: **Settings → Pages → Deploy from a branch**, choose `main` and `/docs`, then Save.
4. In Supabase, under **Authentication → URL Configuration**, set the **Site URL** to
   `https://kbothra22.github.io/LunchMate/app/index.html`.

| Link | Address |
|---|---|
| Website | `https://kbothra22.github.io/LunchMate/` |
| App | `https://kbothra22.github.io/LunchMate/app/` |

## 3. Make the kitchen account

Everyone who signs up is a student. Sign up once in the app with the email the kitchen will use,
then run this in the SQL Editor with that email:

```sql
update public.accounts set role = 'kitchen'
where id = (select id from auth.users where email = 'kitchen@yourdomain.com');
```

Log out and in again to see the dashboard.

## Before real people use it

- Check every ingredient and allergen with whoever cooks. The ones here are invented.
- Register the food business with the local council and follow UK allergen labelling rules.
- Replace the demo checkout with a payment provider such as Stripe. No card details are handled today.
- Turn **Confirm email** back on and connect an email-sending service (custom SMTP).
- Add a privacy notice and a way to delete an account. You will be holding names and addresses (UK GDPR).

## Not in this version

Real payments, reminders or emails, password reset, closed days such as bank holidays, and editing a
dish's name or ingredients after it is added (take it off sale and add a new one).

Weekly menus are loaded for a year ahead. The kitchen can change any of the next 8 weeks.
