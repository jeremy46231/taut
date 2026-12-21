import { opt, TautPlugin } from '$taut'
import {
  broadcastWarningKey,
  guardBroadcast,
  overrideId,
  restrictedAccess,
  restrictionKey,
} from './support/restrictedChannelWarning'

type RoadblockProps = {
  channelId?: string
  roadblockMessage?: React.ReactNode
  allowWrap?: boolean
}

export default class RestrictedChannelWarning extends TautPlugin<
  typeof RestrictedChannelWarning
> {
  static readonly id = 'RestrictedChannelWarning'
  static readonly pluginName = 'Restricted Channel Warning'
  static readonly description =
    'Warn admins before posting or sending a thread reply to an admins-only channel'
  static readonly authors = ['izie', 'jeremy'] as const
  static readonly category = 'messageBox'
  static readonly defaultConfig = {
    enabled: true,
    rememberPostAnyway: opt(
      false,
      'Keep Post anyway choices across restarts for the same account and channel rules. Broadcasts still ask first.',
      { label: 'Remember Post anyway' }
    ),
  }

  private ignored = new Map<string, string>()
  // Legacy overrides did not include the account. Do not silently reuse them.
  private saved = this.config.rememberPostAnyway
    ? this.api.storage.store<Record<string, string>>('post-anyway-v2', {})
    : undefined

  start(): void {
    this.saved?.subscribe(() => this.api.redux.refresh())
    this.api.redux.patchState((state) => {
      const access = (id: string) =>
        this.access(id, state, state.bootData?.user_id)
      return {
        ...state,
        readOnlyChannels: state.readOnlyChannels
          ? this.api.redux.mapEntries<{ isReadOnly?: boolean }>(
              state.readOnlyChannels,
              (id, entry) => {
                const next = access(id)
                return next ? { ...entry, isReadOnly: next.readOnly } : entry
              }
            )
          : state.readOnlyChannels,
        threadOnlyChannels: state.threadOnlyChannels
          ? this.api.redux.mapEntries<{ isThreadOnly?: boolean }>(
              state.threadOnlyChannels,
              (id, entry) => {
                const next = access(id)
                return next
                  ? { ...entry, isThreadOnly: next.threadOnly }
                  : entry
              }
            )
          : state.threadOnlyChannels,
      }
    })

    this.api.patchComponent<RoadblockProps>(
      'MessageInputRoadblock',
      (Original) => (props) => {
        const { channelId } = props
        if (!channelId || !this.access(channelId))
          return <Original {...props} />
        return (
          <Original
            {...props}
            allowWrap
            roadblockMessage={
              <span className="taut-restricted-channel">
                <span>{props.roadblockMessage}</span>
                <this.api.elements.Button
                  size="small"
                  type="outline"
                  onClick={() => this.ignore(channelId)}
                >
                  Post anyway
                </this.api.elements.Button>
              </span>
            }
          />
        )
      }
    )
    this.api.setStyle(`
      .taut-restricted-channel {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        gap: 4px 8px;
      }
    `)

    this.api.redux.patchThunk(
      'prepareAndSendMessage',
      guardBroadcast(
        (id) => {
          const state = this.api.redux.getRawState()
          return broadcastWarningKey(
            state?.channels?.[id],
            state?.bootData?.user_id,
            this.nativeAccess(id, state)
          )
        },
        () =>
          this.api.modal.confirm({
            title: 'Send this reply to the channel?',
            body: 'Posting in this channel is restricted. This reply will appear in both the thread and the channel.',
            confirmText: 'Send to channel',
            cancelText: 'Keep editing',
          }),
        this.api.signal
      )
    )
  }

  private nativeAccess(id: string, state = this.api.redux.getRawState()) {
    return {
      readOnly: !!state?.readOnlyChannels?.[id]?.isReadOnly,
      threadOnly: !!state?.threadOnlyChannels?.[id]?.isThreadOnly,
    }
  }

  private access(
    id: string,
    state = this.api.redux.getRawState(),
    userId = state?.bootData?.user_id
  ) {
    const key = userId ? overrideId(id, userId) : undefined
    return restrictedAccess(
      state?.channels?.[id],
      userId,
      this.nativeAccess(id, state),
      key ? (this.ignored.get(key) ?? this.saved?.get()?.[key]) : undefined
    )
  }

  private ignore(id: string): void {
    const state = this.api.redux.getRawState()
    const userId = state?.bootData?.user_id
    if (!userId || !this.access(id, state, userId)) return
    const key = overrideId(id, userId)
    const value = restrictionKey(state?.channels?.[id], userId)
    this.ignored.set(key, value)
    this.api.redux.refresh()
    this.saved
      ?.update((stored) => ({ ...stored, [key]: value }))
      .catch((err) => this.log('Could not save Post anyway override', err))
  }
}
