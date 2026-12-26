import { cloud } from './cloud'

/** Longest message the send-feedback Edge Function accepts. */
export const MAX_FEEDBACK = 2000

/** Calls the send-feedback Edge Function (status 0 when unreachable). */
export type FeedbackInvoke = (body: { message: string }) => Promise<{ status: number }>

const invokeFeedback: FeedbackInvoke = async (body) => {
  if (!cloud) throw new Error("Accounts aren't switched on in this version yet.")
  const { error } = await cloud.functions.invoke('send-feedback', { body })
  if (!error) return { status: 200 }
  const ctx = (error as { context?: unknown }).context
  if (!(ctx instanceof Response)) return { status: 0 }
  return { status: ctx.status }
}

/** What to tell the golfer when their feedback didn't go. The message stays in the box. */
export function feedbackError(status: number): string {
  if (status === 0) return 'No connection. Try again when you have signal.'
  if (status === 401) return 'Your sign-in has expired. Sign out, sign in again, then try again.'
  if (status === 404 || status === 503) return "Feedback isn't set up yet. Try again later."
  if (status === 429) return "That's the limit for today. Try again tomorrow."
  return `Your feedback didn't send (${status}). Try again in a few minutes.`
}

/** Send the golfer's message to ShotGrade. The inbox address lives only on the server. */
export async function sendFeedback(message: string, invoke: FeedbackInvoke = invokeFeedback): Promise<void> {
  const r = await invoke({ message: message.trim() })
  if (r.status !== 200) throw new Error(feedbackError(r.status))
}
