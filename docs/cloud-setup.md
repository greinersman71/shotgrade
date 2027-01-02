# Cloud accounts setup (Supabase)

One-time setup for invite-only accounts. About 30 minutes. Until step 6 is done, the app works on-device only, with no sign-in.

Keep these private: the database password and the **secret / service_role** key. The app never needs them, and they should never be pasted into chat, the repo or GitHub.

## 1. Create the project

1. Sign up at [supabase.com](https://supabase.com) (GitHub sign-in is fine) and create an organization on the **Free** plan.
2. **New project**: name `shotgrade`, region **East US (North Virginia)**, generate a strong database password and save it in your password manager.

## 2. Create the tables and rules

1. Open **SQL Editor > New query**.
2. Paste the whole of `supabase/migrations/0001_accounts_and_rounds.sql` and click **Run**. It should finish with "Success. No rows returned".
3. Do the same for each later file in `supabase/migrations/`, in number order (`0002_course_sync.sql`, `0003_explicit_grants.sql`, `0004_admin_members.sql`, `0005_course_cache.sql`, `0006_invite_emails.sql`, `0007_display_names.sql`, `0008_friends.sql`, `0009_course_cache_grants.sql`, `0010_round_groups.sql`, `0011_matches.sql`, `0012_stroke_play.sql`, `0013_delete_account.sql`, `0014_practice.sql`, `0016_drill_scores.sql`, `0017_sign_in_and_match_privacy.sql`, `0018_erase_deleted_rounds.sql`, `0019_free_accounts.sql`, `0020_drill_swaps.sql`, ...). See "Database updates" below.

## 3. Add yourself (and later, buddies) to the allowlist

In the SQL editor, run (with your own email, lower case):

```sql
insert into public.allowlist (email, is_admin) values ('you@example.com', true);
```

Buddies later: `insert into public.allowlist (email) values ('buddy@example.com');`

## 4. Turn on the invite-only check

**Authentication > Hooks > Add hook > Before User Created**, type **Postgres**, schema `public`, function `hook_before_user_created`. Save.

## 5. Email: sender and sign-in code

Supabase's built-in email only reaches project team members and is limited to 2 per hour, so connect your own sender.

1. **Sender (Resend, set up 2026-12-23)**: ShotGrade sends from its own domain, `shotgradegolf.com` (bought at Cloudflare, auto-renew on), through [Resend](https://resend.com) (free: 3,000 emails a month, 100 a day). In Resend the sending domain is `mail.shotgradegolf.com`, verified with Resend's DKIM and SPF records (added by Resend's Cloudflare Auto configure, all **DNS only**), plus a `_dmarc` TXT record `v=DMARC1; p=none;` on the main domain in Cloudflare. This is what keeps sign-in codes out of Spam. The old Gmail sender is no longer used.
2. **Authentication > Emails > SMTP Settings**: custom SMTP on. Sender email `codes@mail.shotgradegolf.com`, sender name `ShotGradeGolf`, host `smtp.resend.com`, port `587` (465 also works), username `resend`, password = a Resend API key with Sending access limited to `mail.shotgradegolf.com` (Resend > API Keys; it's shown only once, so make a new one if it's lost).
3. **Authentication > Emails > Templates**: in both **Confirm signup** and **Magic Link**, replace the body with a message that shows the code, for example:

   ```html
   <h2>Your ShotGrade sign-in code</h2>
   <p style="font-size:28px;letter-spacing:4px"><strong>{{ .Token }}</strong></p>
   <p>Type this code into ShotGrade. It expires in 1 hour.</p>
   ```

   The app signs in with this typed code, not a link, because on iPhone a link opens Safari instead of the home-screen app.
   Both templates matter: a golfer's very first sign-in gets **Confirm signup**, and later sign-ins get **Magic Link**.
4. **Authentication > Sign In / Providers > Email**: keep Email enabled. The code length here (often 6 or 8 digits) is fine either way: the app accepts 6 to 10 digits.
5. **Authentication > URL Configuration > Site URL**: set it to `https://shotgradegolf.com/` (the app's address; before the custom domain it was `https://greinersman71.github.io/shotgrade/`). It starts as `localhost`, which would put a broken link in any email that has one. Add the same address under **Redirect URLs**.

## 6. Connect the app

1. **Project Settings > API Keys**: copy the **Project URL** and the **publishable** key (older projects call it `anon`).
2. In GitHub, **greinersman71/shotgrade > Settings > Secrets and variables > Actions > Variables tab > New repository variable**:
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_KEY` = the publishable key
3. **Actions > Test and deploy to GitHub Pages > Run workflow** (or merge any PR) to rebuild the app with accounts switched on.

These two values are public by design. The database rules, not the key, keep each golfer's rounds private.

## 7. Try it

Open the app, tap **Sign In**, enter your email, and type the code from the email. A non-allowlisted email should get "ShotGrade is invite-only".

Codes should land in the inbox. If one goes missing, Resend > **Emails** shows whether it was sent and what the receiving server said.

## 8. Course search (keeps the GolfCourseAPI key on the server)

Course search runs in a small Supabase **Edge Function** called `course-lookup`. The GolfCourseAPI key is stored only as a Supabase secret: it is never in the app, the repo, GitHub or anyone's phone. Only signed-in golfers can use it, and every answer is saved in the database and shared, so the free plan's 35 lookups a day go a long way.

1. **Run the cache table:** **SQL Editor > New query**, paste the whole of `supabase/migrations/0005_course_cache.sql`, click **Run**. Then do the same with `0009_course_cache_grants.sql`, which lets the function use the table.
2. **Save the key as a secret:** left sidebar **Edge Functions > Secrets**. Under *Add new secrets*, Key = `GOLFCOURSE_API_KEY`, Value = your GolfCourseAPI key (golfcourseapi.com > your account). Click **Save**.
3. **Create the function:** **Edge Functions > Functions > Deploy a new function > Via Editor**.
   - Name it exactly `course-lookup`.
   - Delete the sample code, then paste the whole of [`supabase/functions/course-lookup/index.ts`](../supabase/functions/course-lookup/index.ts) (open it on GitHub and use the **Raw** or **Copy** button).
   - Click **Deploy function**.
   - In the function's **Details**, turn **Verify JWT with legacy secret** off, as the dashboard recommends. The function checks the golfer's sign-in itself (against the project's signing keys) and turns away anyone who isn't signed in.
4. **Try it:** in the app (signed in), **New round > Find a course**, search for a course. The first search spends a lookup; the same search again, from any golfer, is answered from the database.

If you later change the function file in the repo, open **Edge Functions > course-lookup > Code**, paste the new version and deploy again. To change the key, edit the secret; no redeploy needed.

Signed-out golfers can still pick saved courses or add one by hand.

## 9. Invite emails (Send invite in the app)

Tapping **Send Invite** on the Golfers screen runs a small Edge Function called `invite-golfer`. It checks that you're an admin, adds the email to the allowlist, and sends Supabase's **Invite user** email through the ShotGrade sender (step 5). No new secrets are needed.

1. **Run the database update:** **SQL Editor > New query**, paste the whole of `supabase/migrations/0006_invite_emails.sql`, click **Run**. (Sending an invite creates the golfer's account before they sign in, so this keeps them under "Waiting to Sign Up" until they type their first code.)
2. **Create the function:** **Edge Functions > Functions > Deploy a new function > Via Editor**.
   - Name it exactly `invite-golfer`.
   - Delete the sample code, then paste the whole of [`supabase/functions/invite-golfer/index.ts`](../supabase/functions/invite-golfer/index.ts).
   - Click **Deploy function**, then in its **Details** turn **Verify JWT with legacy secret** off, the same as `course-lookup`. The function checks your sign-in and admin status itself.
3. **Brand the email:** **Authentication > Emails > Templates > Invite user**.
   - Subject: `You're invited to ShotGrade`
   - Body: delete what's there and paste the whole of [`supabase/templates/invite.html`](../supabase/templates/invite.html). Click **Save**.
   - Its **Get Started** button opens the Site URL (step 5.5), so that must be the Pages URL.
4. **Try it:** invite a second email address of your own, check that the email arrives, then sign in with that address in the app (**Sign In**, typed code). It should move to **Signed Up**. Remove it afterwards if you like.

How it fits with sign-in: the Invite email links to the app, not to a one-time sign-in link, because on iPhone a link opens Safari instead of the home-screen app. The golfer signs in the usual way and gets a code by the **Confirm signup** email.

Limits: Supabase sends at most about 30 emails an hour through your own sender (Authentication > Rate Limits), and Resend's free plan allows 100 a day. If one doesn't go, the app says so and shows the ready-to-send text instead.

## 10. Delete My Account (Settings > Account)

App stores require that golfers can delete their account from inside the app. **Delete My Account** runs a small Edge Function called `delete-account`. It takes the golfer off the allowlist, then deletes their Supabase Auth user; every ShotGrade table is linked to the profile with `on delete cascade`, so all of their rounds, courses, friends, index snapshot and live games go with it. Admins can't delete themselves in the app.

1. **Run the database update:** **SQL Editor > New query**, paste the whole of `supabase/migrations/0013_delete_account.sql`, click **Run**.
2. **Create the function:** **Edge Functions > Functions > Deploy a new function > Via Editor**.
   - Name it exactly `delete-account`.
   - Delete the sample code, then paste the whole of [`supabase/functions/delete-account/index.ts`](../supabase/functions/delete-account/index.ts).
   - Click **Deploy function**, then in its **Details** turn **Verify JWT with legacy secret** off, the same as the other two. The function checks your sign-in itself and can only ever delete the signed-in golfer.
3. **Try it:** invite a spare email of your own, sign in with it on a phone or browser, play or import a round, then **Settings > Account > Delete My Account > Delete Forever**. It should vanish from **Invite Golfers**, and `select count(*) from public.rounds where owner_id = '<that id>'` should be 0.

## 11. The app's own address (shotgradegolf.com)

The app is still hosted on GitHub Pages, but served at `https://shotgradegolf.com/`. The app uses relative paths (`base: './'` in `vite.config.ts`) and builds its links from the address it's opened at, so no code depends on the address.

1. **Cloudflare > shotgradegolf.com > DNS > Records**, add two records, both **DNS only** (grey cloud, so GitHub can issue the HTTPS certificate):
   - `CNAME`, name `@`, target `greinersman71.github.io`
   - `CNAME`, name `www`, target `greinersman71.github.io`
2. **GitHub > greinersman71/shotgrade > Settings > Pages > Custom domain**: enter `shotgradegolf.com`, **Save**, wait for the DNS check to pass, then tick **Enforce HTTPS** (the certificate can take up to an hour). GitHub then redirects `www.shotgradegolf.com` and the old `greinersman71.github.io/shotgrade/` address to `shotgradegolf.com`.
3. **Supabase > Authentication > URL Configuration**: Site URL `https://shotgradegolf.com/` (the Invite email's buttons use it), and add it to Redirect URLs.
4. Optional but recommended: **GitHub > your profile Settings > Pages > Add a domain** and add the TXT record it shows in Cloudflare. That verifies you own the domain, so no other GitHub account can claim it.

Moving address: each browser keeps rounds, sign-in and the home-screen icon per address, so golfers sign in again at the new address (their backed-up rounds download) and add the new address to their home screen. Rounds that never synced, or that belong to golfers who never signed in, stay behind at the old address: before switching, have everyone open the app and check that Settings > Account says **Backed up**, or export rounds from their reports.

## 12. Send Feedback (Settings > Send Feedback)

Signed-in golfers write a message in the app, and a small Edge Function called `send-feedback` emails it through Resend. The inbox address is stored only as a Supabase secret, so it is never in the app, this public repo or anything the function sends back. Each golfer can send 5 messages in 24 hours, and all golfers together 40, so feedback can't use up the 100 emails a day that sign-in codes also need.

1. **Run the database update:** **SQL Editor > New query**, paste the whole of `supabase/migrations/0015_feedback.sql`, click **Run**.
2. **Make a Resend key:** Resend > **API Keys > Create API Key**. Name `ShotGrade feedback`, Permission **Sending access**, Domain `mail.shotgradegolf.com`. Copy it; Resend shows it only once.
3. **Save two secrets:** Supabase > **Edge Functions > Secrets**:
   - `RESEND_API_KEY` = the key you just copied
   - `FEEDBACK_TO` = the inbox that should get feedback (don't write it in this repo)
4. **Create the function:** **Edge Functions > Functions > Deploy a new function > Via Editor**.
   - Name it exactly `send-feedback`.
   - Delete the sample code, then paste the whole of [`supabase/functions/send-feedback/index.ts`](../supabase/functions/send-feedback/index.ts).
   - Click **Deploy function**, then in its **Details** turn **Verify JWT with legacy secret** off, the same as the others. The function checks the golfer's sign-in itself.
5. **Try it:** in the app (signed in), **Settings > Send Feedback**. If it doesn't arrive, the function's **Logs** and Resend > **Emails** say why.

Hitting **Reply** on a feedback email writes to the golfer from that inbox, so that golfer then sees its address. To change where feedback goes, edit `FEEDBACK_TO`; no redeploy needed.

## 13. Privacy policy and its contact address

The policy lives in `src/ui/Privacy.tsx` and opens at `https://shotgradegolf.com/#/privacy`, signed in or not. It describes what the app really does, so change it in the same pull request as anything that changes what is stored, who can see it, or which outside services are used.

It gives `privacy@shotgradegolf.com` as the contact. That address only forwards, using Cloudflare Email Routing (free), so the real inbox stays hidden:

1. **Cloudflare > Email Service > Email Routing** for `shotgradegolf.com`: turn it on and let it add its DNS records. The `mail.shotgradegolf.com` records that Resend uses must stay as they are.
2. Add the ShotGrade inbox as a **destination address**, then click the link in the email Cloudflare sends there. Don't write that address in this repo.
3. **Routing Rules > Create routing rule**: `privacy` at `shotgradegolf.com`, action **Send to an email**, destination the inbox.
4. **Try it** from a different email account, then request a sign-in code to check that ShotGrade's own emails still arrive.

As with feedback, hitting **Reply** shows the inbox's address to that one person. If the address starts getting spam, disable the rule and pick a new address in `src/ui/Privacy.tsx`.

## 14. Free accounts and the Golfers screen

1. **Run the database update** (before merging): paste `supabase/migrations/0019_free_accounts.sql` into the SQL editor and click **Run**.
2. **Update the invite email** (after merging): paste the whole of `supabase/templates/invite.html` into **Authentication > Emails > Templates > Invite user** again. New golfers now sign in from the welcome page, not Settings.

In the app, **Settings > Golfers** lists every golfer, with a search and a **Free** switch for each. Only admins see it, and the database refuses the change from anyone else. The same thing by SQL: `update public.profiles set is_free = true where email = 'buddy@example.com';`

## 15. The card link (sign up by scanning a ShotGrade card)

1. **Run the database update** (before merging): paste `supabase/migrations/0022_card_link.sql` into the SQL editor and click **Run**.
2. After merging, in the app: **Settings > Golfers > Card Link > Make the Card Link**, then **Copy Link**. That link goes in the card's QR code. Never write it in this repo, which is public.
3. **Try it** before printing: open the link on a phone that isn't signed in, and sign up with a spare email.

Anyone who scans the card can sign up with their email and the emailed code. Everyone else still needs an invite. The switch turns the link off and on again. **Replace Link** makes a new one and ends the old one for good, so cards already printed stop working. All cards together can add 25 new emails in 24 hours, so a link that gets passed around can't use up the daily email allowance; change `card_daily_limit()` to raise it. Golfers who join this way get regular accounts, not free ones, and show **From a card** on the Golfers list.

## Inviting a buddy

In the app: **Settings > Golfers > Invite a Golfer**, enter their email, turn on **Free** if they should never pay, and tap **Send Invite**. If it isn't in their inbox, have them check Spam. **Add and Send It Myself** adds them without an email and shows the invite text to send by Messages. Under **Waiting to Sign Up**, each invite has **Email again**, **Send by text** and **Remove**. Only admins (allowlist rows with `is_admin = true`) see the Golfers screen.

The same thing by SQL: `insert into public.allowlist (email) values ('buddy@example.com');` (lower case). That adds them but sends no email.

## Database updates

When a pull request adds a new file to `supabase/migrations/`, run that file in the SQL editor **before merging the pull request**, so the deployed app never calls a database function that doesn't exist yet. Each file runs once.

## Free plan note

A free project pauses after a week with no activity. The app keeps working on the phone while paused; **Restore** it from the Supabase dashboard if that happens.
