# Cloud accounts setup (Supabase)

One-time setup for invite-only accounts. About 30 minutes. Until step 6 is done, the live app keeps working exactly as before, on-device only.

Keep these private: the database password and the **secret / service_role** key. The app never needs them, and they should never be pasted into chat, the repo or GitHub.

## 1. Create the project

1. Sign up at [supabase.com](https://supabase.com) (GitHub sign-in is fine) and create an organization on the **Free** plan.
2. **New project**: name `shotgrade`, region **East US (North Virginia)**, generate a strong database password and save it in your password manager.

## 2. Create the tables and rules

1. Open **SQL Editor > New query**.
2. Paste the whole of `supabase/migrations/0001_accounts_and_rounds.sql` and click **Run**. It should finish with "Success. No rows returned".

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

1. **Gmail option**: turn on 2-Step Verification for the Gmail account, then create an app password at myaccount.google.com > Security > App passwords.
2. **Authentication > Emails > SMTP Settings**: enable custom SMTP. For Gmail: host `smtp.gmail.com`, port `465`, username = the Gmail address, password = the app password, sender name `ShotGrade`, sender email = the Gmail address.
3. **Authentication > Emails > Templates**: in both **Confirm signup** and **Magic Link**, replace the body with a message that shows the code, for example:

   ```html
   <h2>Your ShotGrade sign-in code</h2>
   <p style="font-size:28px;letter-spacing:4px"><strong>{{ .Token }}</strong></p>
   <p>Type this code into ShotGrade. It expires in 1 hour.</p>
   ```

   The app signs in with this typed code, not a link, because on iPhone a link opens Safari instead of the home-screen app.
4. **Authentication > Sign In / Providers > Email**: keep Email enabled.

## 6. Connect the app

1. **Project Settings > API Keys**: copy the **Project URL** and the **publishable** key (older projects call it `anon`).
2. In GitHub, **greinersman71/shotgrade > Settings > Secrets and variables > Actions > Variables tab > New repository variable**:
   - `SUPABASE_URL` = the Project URL
   - `SUPABASE_KEY` = the publishable key
3. **Actions > Test and deploy to GitHub Pages > Run workflow** (or merge any PR) to rebuild the app with accounts switched on.

These two values are public by design. The database rules, not the key, keep each golfer's rounds private.

## 7. Try it

Open the app, go to **Settings > Account**, enter your email, and type the code from the email. A non-allowlisted email should get "ShotGrade is invite-only".

## Free plan note

A free project pauses after a week with no activity. The app keeps working on the phone while paused; **Restore** it from the Supabase dashboard if that happens.
