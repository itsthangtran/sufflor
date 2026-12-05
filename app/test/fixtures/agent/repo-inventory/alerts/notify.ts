// Posts an alert to Slack. No retry: a failed post is logged and dropped.
import { ALERT_CHANNEL } from './lowStock'
import { log } from '../util/logger'

export async function notify(post: (channel: string, text: string) => Promise<void>, text: string): Promise<void> {
  try { await post(ALERT_CHANNEL, text) } catch (e) { log('slack post failed: ' + String(e)) }
}
