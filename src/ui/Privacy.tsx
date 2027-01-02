import { TopBar } from './NewRound'

/** Public address of the policy (…/#/privacy). Works signed out, so app stores and emails can link to it. */
export const PRIVACY_HASH = '#/privacy'

/** Change this whenever the policy's meaning changes, and tell golfers first (see Changes to This Policy). */
const EFFECTIVE = 'January 2, 2027'

/** The public contact address, which forwards to the ShotGrade inbox. Never put the inbox's own address here. */
const PRIVACY_EMAIL = 'privacy@shotgradegolf.com'

/**
 * The privacy policy. It describes what the code really does, so update it in the same pull request as any
 * change to what ShotGrade stores, who can see it, or which outside services it uses.
 */
export function Privacy({ onBack }: { onBack: () => void }) {
  return (
    <div className="page index-guide">
      <TopBar title="" onBack={onBack} />
      <h1 className="howto-title">Privacy Policy</h1>
      <p className="muted small">Effective {EFFECTIVE}</p>

      <p className="callout small">
        <strong>The short version.</strong> ShotGrade keeps your golf data so it can show you your golf. There are no ads
        and no tracking, and we don't sell your information. Friends see only what you choose to share, plus the rounds you
        play in a live game with them. You can delete your account and its data in the app at any time.
      </p>

      <p className="small">
        This policy covers the ShotGrade app at shotgradegolf.com and the emails it sends. "We" means ShotGrade, an
        independent app based in the United States.
      </p>

      <h2>If You Don't Sign In</h2>
      <p className="small">
        You can read the welcome page, sample round, How-To Guide and this policy without an account. Grading rounds needs one.
        Any rounds you graded before you signed in stay in your browser on that device, and we don't receive them unless you
        sign in and choose to upload them. Clearing your browser's data erases them.
      </p>

      <h2>What We Collect When You Sign In</h2>
      <ul className="small">
        <li>
          <strong>Account:</strong> your email address, the name you choose to add, and when you were invited and joined, with
          any note the person who invited you added, whether you signed up from a ShotGrade card, and whether we've made your account free. There's no password; we email you a
          code.
        </li>
        <li>
          <strong>Your golf:</strong> rounds (date, course, tees, scores, shot grades, miss reasons, when each shot was
          entered, and any weather or notes you add), your saved courses, and your ShotGrade Index.
        </li>
        <li>
          <strong>Your practice:</strong> practice plans, when you practiced, and any drill scores you log.
        </li>
        <li>
          <strong>Who you play with:</strong> your friends, what you share with each of them, live games, and the name, index
          and tees of each golfer in your group. If you add a guest, please use only a name they'd be fine with.
        </li>
        <li>
          <strong>Feedback:</strong> what you write in Send Feedback, with your name and email so we can reply.
        </li>
        <li>
          <strong>Technical records:</strong> the services that run ShotGrade log basics such as your IP address, browser type
          and sign-in times, to keep it secure and working.
        </li>
      </ul>
      <p className="small">
        We don't ask for your location, contacts, photos or payment details. A course search uses the name you type, not where
        you are.
      </p>

      <h2>How We Use It</h2>
      <p className="small">
        To sign you in, back up your rounds and sync them between your devices, work out your reports, Trends, Practice and
        ShotGrade Index, run the friends and live games you choose to use, answer you, and keep ShotGrade secure and working.
        That's all. We don't use it for advertising.
      </p>

      <h2>What Other Golfers Can See</h2>
      <ul className="small">
        <li>
          <strong>Friends</strong> see your name, your email, and the level you pick for each of them: Index Only, Index
          Rounds or All Rounds. All Rounds includes everything in a finished round: shot grades, notes and who you played
          with. You can lower the level or remove a friend at any time.
        </li>
        <li>
          <strong>Golfers in your live game</strong> see your name (or the first part of your email if you haven't added a
          name), index, tees, strokes and hole scores, and that round's grades and notes. They can still see that round if you
          stop being friends.
        </li>
        <li>
          <strong>Someone who types your email</strong> to add you as a friend learns that you have an account, and sees your
          name. If one of you invited the other to ShotGrade, you can see each other's name and email as a suggested friend.
        </li>
        <li>
          <strong>Your practice</strong> is never shown to other golfers.
        </li>
      </ul>
      <p className="small">
        ShotGrade's admins see a list of golfers: each one's email, name, invite note, when they joined, how many rounds they
        have, when they last synced and whether their account is free. The people who run ShotGrade can also reach the database itself, and use that access only to run,
        fix and protect the app or to help you.
      </p>

      <h2>Services We Rely On</h2>
      <p className="small">We share information only with the services that make ShotGrade work:</p>
      <ul className="small">
        <li>
          <strong>Supabase</strong> stores accounts and synced data, and handles sign-in.
        </li>
        <li>
          <strong>GitHub</strong> hosts the app, and logs the IP address of anyone who opens it.
        </li>
        <li>
          <strong>Resend</strong> delivers our emails: sign-in codes, invites and your feedback.
        </li>
        <li>
          <strong>Google</strong> and <strong>Cloudflare</strong> handle the email you send us.
        </li>
        <li>
          <strong>GolfCourseAPI</strong> answers course searches. It gets the course name you typed, never who you are. We
          keep the answers to reuse, without a record of who searched.
        </li>
      </ul>
      <p className="small">
        Otherwise we'd share information only if the law requires it, to protect someone's safety, or if ShotGrade changes
        hands, in which case this policy would still cover it and we'd tell you first. We don't sell your information or
        share it for advertising.
      </p>

      <h2>On Your Device</h2>
      <p className="small">
        ShotGrade saves your rounds, settings and sign-in in your browser's storage so it works without a signal. It doesn't
        use advertising or tracking cookies, and no one tracks you across other sites through ShotGrade. Because we don't do
        that tracking, Do Not Track signals don't change anything. Signing out leaves your rounds on the device, so be careful
        on a phone you share.
      </p>

      <h2>How Long We Keep It</h2>
      <p className="small">
        We keep your account and its data until you delete it. Deleting a round erases its scores, grades and notes from our
        database for good the next time the app syncs. An empty marker with no golf in it stays, so your other devices know to
        remove the round too, and hole scores you sent to a live game stay with that game. A single drill score you
        delete is hidden rather than erased until you delete your account or ask us to erase it. Unused invites, and emails typed in from a ShotGrade card but never used to sign in, stay until we remove them. Resend keeps the emails it delivers for about 30 days. Feedback stays
        in our inbox until we delete it.
      </p>

      <h2>Your Choices</h2>
      <ul className="small">
        <li>
          <strong>See or download it:</strong> your rounds are all in the app, and you can export each one from its report. Ask
          us if you'd like a copy of everything.
        </li>
        <li>
          <strong>Correct it:</strong> edit your rounds, or change your name in Settings › Account. Ask us to change your
          email.
        </li>
        <li>
          <strong>Delete it:</strong> Settings › Account › Delete My Account permanently removes your sign-in, rounds, courses,
          practice, friends and shared index, and the live games you started.
        </li>
      </ul>
      <p className="small">
        A few things outlast a deleted account: your name, index and tees in rounds and live games that belong to golfers you
        played with, feedback you already sent, and the short-lived email records and logs described above. If we keep
        database backups, your data drops out of them within 30 days. Ask us if you want your name taken out of anything left.
      </p>
      <p className="small">
        These choices are for everyone, wherever you live. Depending on your local law you may have other rights, such as
        objecting to how your information is used or complaining to a privacy regulator. We'll never treat you differently for
        using them.
      </p>

      <h2>Security and Where It's Stored</h2>
      <p className="small">
        Data travels over an encrypted connection, and database rules limit each golfer to their own data and what others share
        with them. No system is perfectly secure, but if a breach affected your information, we'd tell you as the law
        requires. ShotGrade is run from the United States, so your information is handled there and wherever the services above
        operate.
      </p>

      <h2>Children</h2>
      <p className="small">
        ShotGrade isn't meant for children under 13, and we don't knowingly collect their information. If you think a child has
        an account, tell us and we'll delete it.
      </p>

      <h2>Changes to This Policy</h2>
      <p className="small">
        If we change it, we'll update the date at the top. If a change matters to how your information is used, we'll tell
        signed-in golfers in the app or by email before it takes effect.
      </p>

      <h2>Contact Us</h2>
      <p className="small">
        Questions or requests? Email <a className="text-link" href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>, or if you're signed in, use
        Settings › Send Feedback.
      </p>
    </div>
  )
}
