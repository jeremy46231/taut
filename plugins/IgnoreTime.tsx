// Makes Slack not copy that stupid little timestamp

import { TautPlugin } from '$taut'

export default class IgnoreTime extends TautPlugin<typeof IgnoreTime> {
  static readonly id = 'IgnoreTime'
  static readonly pluginName = 'Ignore Time'
  static readonly description =
    'Makes Slack not copy that stupid little timestamp'
  static readonly authors = ['izie'] as const
  static readonly category = 'messages'
  static readonly defaultConfig = {
    enabled: false,
  }

  start() {
    this.api.setStyle(`
      .taut-ignore-time {
        display: contents;
      }

      .taut-ignore-time,
      .c-timestamp__label {
        -webkit-user-select: none;
        user-select: none;
      }
    `)

    // Slack's formatted copy skips this wrapper even when the selection spans it.
    this.api.patchComponent('Timestamp', (Original) => (props) => (
      <span className="taut-ignore-time" data-stringify-ignore="">
        <Original {...props} />
      </span>
    ))
  }
}
