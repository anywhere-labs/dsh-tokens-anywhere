/**
 * The plugin's own volatile configuration: where the account page shows besides Settings, how it shows money, and what
 * the account writes into DSH's local files. Read live and saved through the configuration editor into the active
 * Profile's patch, as the official default model selection is; a change never reloads the plugin, so a sign-in in
 * progress carries on.
 */
import type { Context, Volatile } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/cordis-plugin-loader'
import type {} from '@deepseek-ai/dsh-client-connection'
import type {} from '@deepseek-ai/dsh-config-editor'
import { ANYWHERE_ACCOUNT_ROUTES, type AnywherePlacementState } from '../account.ts'
import { AnywhereError, anywhereProblem } from './tokens-client.ts'

const NO_STORE = { 'cache-control': 'no-store' }

/** The plugin's Config references. */
export interface SettingsConfig {
  /** Absent until explicitly set or auto-enabled on sign-in. */
  readonly sidebar: Volatile<boolean | undefined>
  readonly conversation: Volatile<boolean>
  readonly storeKey: Volatile<boolean>
  readonly writeModels: Volatile<boolean>
  readonly geminiNative: Volatile<boolean>
  /** Absent while the page follows the account's own setting. */
  readonly localCurrency: Volatile<boolean | undefined>
}

export type SettingName = keyof SettingsConfig

export class AnywhereSettings {
  private saves: Promise<unknown> = Promise.resolve()

  /**
   * @param owner - the plugin's own context, whose Loader entry the configuration belongs to.
   * @param config - its Config references.
   */
  constructor(private readonly owner: Context, private readonly config: SettingsConfig) {}

  get<N extends SettingName>(name: N): ReturnType<SettingsConfig[N]['get']> {
    return this.config[name].get() as ReturnType<SettingsConfig[N]['get']>
  }

  /** Whether a configuration editor can save a change. */
  get writable(): boolean {
    return this.owner.fiber.entry !== undefined && this.owner.get('configEditor') !== undefined
  }

  placement(signedIn = false): AnywherePlacementState {
    const rawSidebar = this.get('sidebar')
    const sidebarPreference = rawSidebar === undefined ? 'auto' : rawSidebar ? 'shown' : 'hidden'
    return {
      sidebar: rawSidebar ?? signedIn,
      conversation: this.get('conversation'),
      writable: this.writable,
      sidebarPreference,
    }
  }

  /** Save a change; saves commit in the order they came. */
  async save(change: Partial<Record<SettingName, boolean>>): Promise<void> {
    const entry = this.owner.fiber.entry
    const editor = this.owner.get('configEditor')
    if (entry === undefined || editor === undefined) throw new AnywhereError('failed')
    const saved = this.saves.then(() => editor.edit(entry, current => ({ ...current, ...change })))
    this.saves = saved.catch(() => {})
    await saved
  }

  /** Auto-enable the left sidebar entry only while its preference is unset (`undefined`), never overriding explicit `false`. */
  async autoEnableSidebar(): Promise<boolean> {
    if (this.get('sidebar') !== undefined || !this.writable) return false
    const entry = this.owner.fiber.entry
    const editor = this.owner.get('configEditor')
    if (entry === undefined || editor === undefined) return false
    let enabled = false
    const saved = this.saves.then(async () => {
      if (this.get('sidebar') !== undefined) return
      let changed = false
      await editor.edit(entry, (current) => {
        if (typeof current?.sidebar === 'boolean') return current
        changed = true
        return { ...current, sidebar: true }
      })
      enabled = changed
    })
    this.saves = saved.catch(() => {})
    await saved
    return enabled
  }
}

/**
 * Mount the placement route while the connection is up.
 * @param ctx - the plugin's context.
 * @param settings - the configuration the route reads and saves.
 * @param isSignedIn - reports whether an Anywhere account is currently stored on this Host.
 */
export function installAnywherePlacement(
  ctx: Context,
  settings: AnywhereSettings,
  isSignedIn: () => Promise<boolean> = async () => false,
): void {
  const readSignedIn = async (): Promise<boolean> => {
    try {
      return await isSignedIn()
    } catch {
      return false
    }
  }
  ctx.inject(['connection'], (inner) => {
    inner.connection.fetch.register({
      path: ANYWHERE_ACCOUNT_ROUTES.placement, methods: ['GET', 'POST'], requestBody: 'buffered',
      fetch: async (request: Request) => {
        try {
          if (request.method !== 'POST') {
            return Response.json({ result: settings.placement(await readSignedIn()) }, { headers: NO_STORE })
          }
          const parsed: unknown = JSON.parse((await request.text()) || '{}')
          const body = typeof parsed === 'object' && parsed !== null ? parsed as Record<string, unknown> : {}
          const change: Partial<Record<'sidebar' | 'conversation', boolean>> = {
            ...(typeof body.sidebar === 'boolean' ? { sidebar: body.sidebar } : {}),
            ...(typeof body.conversation === 'boolean' ? { conversation: body.conversation } : {}),
          }
          if (typeof body.sidebar !== 'boolean' && body.autoSidebar === true) {
            await settings.autoEnableSidebar()
          }
          if (Object.keys(change).length > 0) {
            await settings.save(change)
          }
          return Response.json({ result: settings.placement(await readSignedIn()) }, { headers: NO_STORE })
        } catch (error) {
          if (!(error instanceof AnywhereError) && !(error instanceof SyntaxError)) console.error('[tokens-anywhere] Placement change failed', error)
          return Response.json({ error: anywhereProblem(error), result: settings.placement(await readSignedIn()) }, { status: 409, headers: NO_STORE })
        }
      },
    })
  })
}
