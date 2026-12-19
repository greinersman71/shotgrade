# Cloud accounts setup (Supabase)

One-time setup for invite-only accounts. About 30 minutes. Until step 6 is done, the live app keeps working exactly as before, on-device only.

Keep these private: the database password and the **secret / service_role** key. The app never needs them, and they should never be pasted into chat, the repo or GitHub.

## 1. Create the project

1. Sign up at [supabase.com](https://supabase.com) (GitHub sign-in is fine) and create an organization on the **Free** plan.
2. **New project**: name `shotgrade`, region **East US (North Virginia)**, generate a strong database password and save it in your password manager.

## 2. Create the tables and rules

1. Open **SQL Editor > New query**.
2. Paste the whole of `supabase/migrations/0001_accounts_and_rounds.sql` and click **Run**. It should finish with "Success. No rows returned".
3. Do the same for each later file in `supabase/migrations/`, in number order (`0002_course_sync.sql`, `0003_explicit_grants.sql`, `0004_admin_members.sql`, `0005_course_cache.sql`, `0006_invite_emails.sql`, `0007_display_names.sql`, ...). See "Database updates" below.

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

1. **Gmail option**: turn on 2-Step Verification for the Gmail account, then create an app password at myaccount.google.com > Security > App passwords. Make sure you actually finish creating it and copy the 16-character password: the SMTP password is this app password, never the normal Gmail password.
2. **Authentication > Emails > SMTP Settings**: enable custom SMTP. For Gmail: host `smtp.gmail.com`, port `465`, username = the Gmail address, password = the app password, sender name `ShotGrade`, sender email = the Gmail address.
3. **Authentication > Emails > Templates**: in both **Confirm signup** and **Magic Link**, replace the body with a message that shows the code, for example:

   ```html
   <h2>Your ShotGrade sign-in code</h2>
   <p style="font-size:28px;letter-spacing:4px"><strong>{{ .Token }}</strong></p>
   <p>Type this code into ShotGrade. It expires in 1 hour.</p>
   ```

   The app signs in with this typed code, not a link, because on iPhone a link opens Safari instead of the home-screen app.
   Both templates matter: a golfer's very first sign-in gets **Confirm signup**, and later sign-ins get **Magic Link**.
4. **Authentication > Sign In / Providers > Email**: keep Email enabled. The code length here (often 6 or 8 digits) is fine either way: the app accepts 6 to 10 digits.
5. **Authentication > URL Configuration > Site URL**: set it to `https://greinersman71.github.io/shotgrade/` (it starts as `localhost`, which would put a broken link in any email that has one).

## 6. Connect the app

1. **Project Settings > API Keys**: copy the **Project URL** and the **publishable** key (older projects call it `anon`).
2. In GitHub, **greinersman71/shotgrade > Settings > Secrets and variables > Actions > Variables tab > New repository variable**:
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_KEY` = the publishable key
3. **Actions > Test and deploy to GitHub Pages > Run workflow** (or merge any PR) to rebuild the app with accounts switched on.

These two values are public by design. The database rules, not the key, keep each golfer's rounds private.

## 7. Try it

Open the app, go to **Settings > Account**, enter your email, and type the code from the email. A non-allowlisted email should get "ShotGrade is invite-only".

The first emails from a new Gmail sender usually land in **Spam**. Mark one "Not spam", and tell invited buddies to check Spam for their code.

## 8. Course search (keeps the GolfCourseAPI key on the server)

Course search runs in a small Supabase **Edge Function** called `course-lookup`. The GolfCourseAPI key is stored only as a Supabase secret: it is never in the app, the repo, GitHub or anyone's phone. Only signed-in golfers can use it, and every answer is saved in the database and shared, so the free plan's 35 lookups a day go a long way.

1. **Run the cache table:** **SQL Editor > New query**, paste the whole of `supabase/migrations/0005_course_cache.sql`, click **Run**.
2. **Save the key as a secret:** left sidebar **Edge Functions > Secrets**. Under *Add new secrets*, Key = `GOLFCOURSE_API_KEY`, Value = your GolfCourseAPI key (golfcourseapi.com > your account). Click **Save**.
3. **Create the function:** **Edge Functions > Functions > Deploy a new function > Via Editor**.
   - Name it exactly `course-lookup`.
   - Delete the sample code, then paste the whole of [`supabase/functions/course-lookup/index.ts`](../supabase/functions/course-lookup/index.ts) (open it on GitHub and use the **Raw** or **Copy** button).
   - Click **Deploy function**.
   - In the function's **Details**, turn **Verify JWT with legacy secret** off, as the dashboard recommends. The function checks the golfer's sign-in itself (against the project's signing keys) and turns away anyone who isn't signed in.
4. **Try it:** in the app (signed in), **New round > Find a course**, search for a course. The first search spends a lookup; the same search again, from any golfer, is answered from the database.

If you later change the function file in the repo, open **Edge Functions > course-lookup > Code**, paste the new version and deploy again. To change the key, edit the secret; no redeploy needed.

Signed-out golfers can still pick saved courses or add one by hand.

## Inviting a buddy

In the app: **Settings > Account > Invite golfers**, enter their email and tap **Add invite**, then **Copy** or **Share** the invite text and send it to them. Only admins (allowlist rows with `is_admin = true`) see that button.

The same thing by SQL: `insert into public.allowlist (email) values ('buddy@example.com');` (lower case).

## Database updates

When a pull request adds a new file to `supabase/migrations/`, run that file in the SQL editor **before merging the pull request**, so the deployed app never calls a database function that doesn't exist yet. Each file runs once.

## Free plan note

A free project pauses after a week with no activity. The app keeps working on the phone while paused; **Restore** it from the Supabase dashboard if that happens.
