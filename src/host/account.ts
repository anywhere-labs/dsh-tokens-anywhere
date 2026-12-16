/**
 * Host half of the Anywhere account (see ../account.ts and dsh-desktop#1583). A sign-in opens Tokens Anywhere's
 * authorize page, with PKCE, in DSH Next's built-in window where the Desktop serves one (./shell.ts); the code comes
 * back to a one-shot listener on 127.0.0.1 (the Host web server admits only the native renderer, and the official
 * DeepSeek sign-in owns its `/oauth/callback`). The Host redeems it, asks for the grant's own `dsh-next` key, writes the
 * gateway as `llm-pi-ai` provider routes, and keeps the refresh token sealed by the OS credential store for the
 * balance, usage and key updates. The page reads and drives it through ANYWHERE_ACCOUNT_ROUTES.
 */
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-connection'
import { credentialKey, credentialRef, type CredentialProvider } from '@deepseek-ai/dsh-credentials'
import type { SettingsForms } from '@deepseek-ai/dsh-settings'
import {
  ANYWHERE_ACCOUNT_ROUTES, ANYWHERE_API_KEY_REF, ANYWHERE_EDITIONS, TOKENS_ANYWHERE_CN_ORIGIN, TOKENS_ANYWHERE_ORIGINS,
  TOKENS_ANYWHERE_URL_VARIABLE, beijingDates, isProductionTokensOrigin, parseAnywhereUsageRange, sanitizeAvatarUrl,
  tokensAnywhereOverride, usageDateChunks,
  type AnywhereAccountSnapshot, type AnywhereCurrency, type AnywhereEdition, type AnywhereLandingPricing,
  type AnywhereMoneyDisplay, type AnywhereProblem, type AnywhereSignInPhase, type AnywhereSite, type AnywhereUsageRows,
} from '../account.ts'
import { AnywhereModels, PI_AI_ENTRY } from './models.ts'
import type { AnywhereSettings } from './settings.ts'
import { AnywhereShell } from './shell.ts'
import {
  AnywhereError, TokensApi, TokensGrantError, anywhereProblem, exchangeTokensCode, readTokensLandingPricing,
  readTokensSite, readYuanRate, refreshTokens, revokeTokens, tokensAuthorizeUrl, type TokensUser,
} from './tokens-client.ts'

const NO_STORE = { 'cache-control': 'no-store' }
const ACCOUNT_RECORD = credentialKey('tokens-anywhere', 'account')
/** The browser part of a sign-in, including signing up and signing in to Agents Anywhere on the way. */
const ATTEMPT_TIMEOUT_MS = 10 * 60_000
const BALANCE_MAX_AGE_MS = 30_000
/** Minimum gap between page-enter / window-focus balance refreshes so rapid switches or multiple panes do not spam the server. */
const FOCUS_BALANCE_COOLDOWN_MS = 5_000
/** The account profile (display name, email, avatar) is re-read in the background on the same cadence as the balance. */
const PROFILE_MAX_AGE_MS = 30_000
const PROFILE_RETRY_MS = 30_000
/** Minimum gap between page-enter / window-focus profile refreshes, aligned with the Tokens Anywhere console. */
const FOCUS_PROFILE_COOLDOWN_MS = 5_000
/** Maximum time an enter/focus/refresh state read waits for an in-flight profile read so slow networks never stall the reply. */
const PROFILE_CHECK_WAIT_MS = 2_000
/** The day's yuan rate is kept an hour, as the Tokens Anywhere console keeps it; a failed read is tried again a minute on. */
const RATE_MAX_AGE_MS = 3_600_000
const RATE_RETRY_MS = 60_000
/** What a Tokens Anywhere says of itself hardly changes: it is read again after an hour, and a minute after a failed read. */
const SITE_MAX_AGE_MS = 3_600_000
const SITE_RETRY_MS = 60_000
/** Minimum gap between remote model checks triggered by entering the page, switching back to Models, or foregrounding the window. */
const MODEL_CHECK_ENTER_COOLDOWN_MS = 10_000
/** Minimum gap between passive background checks while the page stays open, and retry delay after a failed check. */
const MODEL_CHECK_INTERVAL_MS = 60_000
const MODEL_CHECK_RETRY_MS = 30_000
/** Access tokens are renewed this long before Tokens Anywhere would refuse them. */
const ACCESS_MARGIN_MS = 60_000
/** How often a signed-in Host checks its key and checks for model updates again. */
const SYNC_INTERVAL_MS = 6 * 3_600_000
/** How long a state read waits for the routes to settle after an edit elsewhere, before it answers anyway. */
const SETTLE_WAIT_MS = 2_000
/** Maximum time an enter/focus state read waits for an in-flight model check so slow networks never stall the reply. */
const MODEL_CHECK_WAIT_MS = 2_000

interface AccountRecord {
  readonly version: 3
  /** The Tokens Anywhere the account signed in to; its tokens and key work only there. */
  readonly origin: string
  readonly user: { readonly displayName: string; readonly email: string; readonly avatarUrl?: string }
  /** The grant's key; its secret is the API key credential. */
  readonly key: { readonly id: string; readonly prefix: string }
  /** The refresh token as the OS credential store sealed it; present when OS sealing succeeded. */
  readonly sealedRefreshToken?: string
  /**
   * The refresh token kept in DSH's 0600 credentials document when no OS credential store is available
   * (official DSH, earlier Desktop shells, or headless hosts). Never stored alongside `sealedRefreshToken`.
   */
  readonly refreshToken?: string
  readonly connectedAt: string
  /**
   * The currency the Tokens Anywhere keeps money in, as it said when last asked; a site never changes it, so amounts
   * read right while its status cannot be read. Absent until it was read.
   */
  readonly currency?: AnywhereCurrency
}

function isAccountRecord(value: unknown): value is AccountRecord {
  const record = value as Partial<AccountRecord> | undefined
  return record?.version === 3 && typeof record.origin === 'string' && typeof record.key?.id === 'string'
}

function accountUserOf(user: TokensUser): AccountRecord['user'] {
  const avatarUrl = sanitizeAvatarUrl(user.avatarUrl)
  return {
    displayName: user.displayName || user.loginName,
    email: user.email,
    ...(avatarUrl === undefined ? {} : { avatarUrl }),
  }
}

function sameAccountUser(a: AccountRecord['user'], b: AccountRecord['user']): boolean {
  return a.displayName === b.displayName
    && a.email === b.email
    && sanitizeAvatarUrl(a.avatarUrl) === sanitizeAvatarUrl(b.avatarUrl)
}

/** Store the refresh token sealed when the OS store is available, else directly in DSH's 0600 credentials document. */
function tokenStorage(refreshToken: string, sealed: string | undefined): Pick<AccountRecord, 'sealedRefreshToken' | 'refreshToken'> {
  return sealed !== undefined ? { sealedRefreshToken: sealed } : { refreshToken }
}

interface Attempt {
  readonly id: string
  readonly initialOrigin: string
  readonly trackingId?: string
  origin: string
  /** Production two-site sign-ins may finish on either official Tokens Anywhere site after a cross-site switch. */
  readonly allowCrossSiteIss: boolean
  phase: AnywhereSignInPhase
  authorizeUrl?: string
  openedInWindow?: boolean
  error?: AnywhereProblem
  readonly controller: AbortController
  callback?: LoopbackCallback
  timer?: NodeJS.Timeout
}

function sanitizeAuthorizeParams(raw: unknown): Readonly<Record<string, string>> | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const out: Record<string, string> = {}
  let count = 0
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 16) break
    if (!/^(?:ta|utm)_[a-z0-9_]{1,40}$/.test(key)) continue
    if (typeof value !== 'string') continue
    const trimmed = value.trim()
    if (trimmed === '' || trimmed.length > 512) continue
    out[key] = trimmed
    count++
  }
  return count > 0 ? out : undefined
}

function base64url(bytes: Buffer): string {
  return bytes.toString('base64url')
}

/** What came back to the redirect URI. */
export type CallbackResult = { readonly code: string; readonly iss: string | null } | { readonly error: string; readonly iss: string | null }

/**
 * One sign-in's redirect target on 127.0.0.1 (RFC 8252 §7.3): the OS picks the port, the Host header must name it (no
 * DNS rebinding), the state must match, and only the first matching callback counts. Its answer waits until the
 * code is redeemed, then sends the browser to Tokens Anywhere's done page, so no page here ever shows anything.
 */
export class LoopbackCallback {
  readonly state = base64url(randomBytes(32))
  readonly verifier = base64url(randomBytes(48))
  readonly challenge = base64url(createHash('sha256').update(this.verifier).digest())
  private server: Server | undefined
  private port = 0
  private used = false

  /**
   * @param done - default URL where the browser goes afterwards.
   * @param received - settles the attempt with what came back; may return a final done URL when sign-in finishes on the paired production site.
   */
  constructor(private readonly done: string, private readonly received: (result: CallbackResult) => Promise<string | void>) {}

  get redirectUri(): string {
    return `http://127.0.0.1:${this.port}/oauth/callback`
  }

  async listen(): Promise<void> {
    const server = createServer((req, res) => { this.handle(req, res) })
    this.server = server
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve() })
    })
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('loopback listener has no port')
    this.port = address.port
  }

  /** Stop listening; a callback being answered still gets its answer. */
  close(): void {
    const server = this.server
    if (server === undefined) return
    this.server = undefined
    server.close()
    if (this.used) server.closeIdleConnections()
    else server.closeAllConnections()
  }

  private handle(req: IncomingMessage, res: ServerResponse): void {
    res.setHeader('cache-control', 'no-store')
    res.setHeader('referrer-policy', 'no-referrer')
    res.setHeader('x-content-type-options', 'nosniff')
    if (req.headers.host !== `127.0.0.1:${this.port}`) return this.end(res, 403, 'Forbidden')
    if (req.method !== 'GET') return this.end(res, 405, 'Method not allowed')
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${this.port}`)
    if (url.pathname !== '/oauth/callback') return this.end(res, 404, 'Not found')
    const expected = Buffer.from(this.state)
    const received = Buffer.from(url.searchParams.get('state') ?? '')
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return this.end(res, 400, 'This sign-in link is not for this attempt.')
    if (this.used) { this.leave(res); return }
    this.used = true
    const code = url.searchParams.get('code')
    const iss = url.searchParams.get('iss')
    const result: CallbackResult = code !== null && code !== '' ? { code, iss } : { error: url.searchParams.get('error') ?? 'invalid_request', iss }
    void this.received(result).then(
      (doneOverride) => { this.leave(res, typeof doneOverride === 'string' && doneOverride !== '' ? doneOverride : this.done) },
      () => { this.leave(res, this.done) },
    )
  }

  private leave(res: ServerResponse, location = this.done): void {
    if (!res.writableEnded) {
      res.writeHead(302, { location })
      res.end()
    }
    this.close()
  }

  private end(res: ServerResponse, status: number, message: string): void {
    res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' })
    res.end(message)
  }
}

/** What the account writes into DSH's local files, as the plugin's configuration keeps it. */
export interface LocalFiles {
  /** Keep the key in the credentials document. */
  storeKey(): boolean
  /** Write the models into the active Profile's configuration; never without the stored key. */
  writeModels(): boolean
  /** Configure the Gemini models with Google's Gemini API rather than Chat Completions. */
  geminiNative(): boolean
  /** Whether a change can be saved. */
  readonly writable: boolean
  save(change: { storeKey: boolean; writeModels: boolean; geminiNative: boolean }): Promise<void>
}

/** Both written, as a Host without the plugin's configuration has it. */
const WRITE_ALL: LocalFiles = {
  storeKey: () => true, writeModels: () => true, geminiNative: () => false, writable: false, save: async () => { throw new AnywhereError('failed') },
}

/** The page's own choice of local currency, as the plugin's configuration keeps it; the account's setting is only read. */
export interface CurrencyChoice {
  /** Undefined while the page follows the account's setting in the Tokens Anywhere console. */
  localCurrency(): boolean | undefined
  save(localCurrency: boolean): Promise<void>
}

/** Following the account, as a Host without the plugin's configuration has it. */
const FOLLOW_ACCOUNT: CurrencyChoice = { localCurrency: () => undefined, save: async () => { throw new AnywhereError('failed') } }

/** Sidebar auto-enable hook backed by the plugin's volatile configuration. */
export interface SidebarPlacement {
  /** Persist `sidebar: true` only while unset (`undefined`), never overriding explicit `false`. */
  autoEnableSidebar(): Promise<boolean>
}

/** Sign-in, tokens, key, models and account state; every change runs in order through one queue. */
export class AnywhereAccount {
  private attempt: Attempt | undefined
  private queue: Promise<unknown> = Promise.resolve()
  private access: { readonly token: string; readonly expiresAt: number } | undefined
  private refreshToken: string | undefined
  /** The stored refresh token being opened: until then, having none says nothing about the session. */
  private opening: Promise<AccountRecord | undefined> | undefined
  private renewing: Promise<string> | undefined
  private sessionEnded = false
  private memoryOnly = false
  private balance: AnywhereAccountSnapshot['balance']
  private balanceError: AnywhereProblem | undefined
  private balancePending: Promise<void> | undefined
  private profileCheckedAt: number | undefined
  private profileFailedAt: number | undefined
  private profilePending: Promise<void> | undefined
  /** The account's local currency setting in the console, read with each balance; undefined until read, or where it cannot be. */
  private localCurrency: boolean | undefined
  /** The day's yuan rate at the Tokens Anywhere it came from, undefined in `rate` while there is none. */
  private yuanRate: { readonly origin: string; readonly rate: number | undefined; readonly checkedAt: number } | undefined
  /** What a Tokens Anywhere said of itself, undefined in `site` while it could not be read. */
  private siteRead: { readonly origin: string; readonly site: AnywhereSite | undefined; readonly checkedAt: number } | undefined
  private sitePending: { readonly origin: string; readonly done: Promise<void> } | undefined
  private landingPricingRead: { readonly origin: string; readonly data: AnywhereLandingPricing; readonly checkedAt: number } | undefined
  private landingPricingPending: { readonly origin: string; readonly done: Promise<AnywhereLandingPricing> } | undefined
  private modelsCheckedAt: number | undefined
  private modelsCheckFailedAt: number | undefined
  private modelsCheckPending: Promise<void> | undefined
  private notice: AnywhereProblem | undefined
  private syncing: Promise<void> | undefined
  /** The routes settling after an edit elsewhere, which a state read waits for so the page shows the outcome. */
  private settling: Promise<void> | undefined
  private syncTimer: NodeJS.Timeout | undefined
  private readonly lifetime = new AbortController()
  readonly models: AnywhereModels

  constructor(
    private readonly credentials: CredentialProvider,
    settings: SettingsForms,
    private readonly shell: AnywhereShell,
    /** The default Tokens Anywhere origin, or the sole origin when `singleOrigin` is true. */
    private readonly origin: string,
    private readonly local: LocalFiles = WRITE_ALL,
    private readonly currency: CurrencyChoice = FOLLOW_ACCOUNT,
    /** Fixed to `origin` alone (development override or tests) rather than offering both production editions. */
    private readonly singleOrigin = !isProductionTokensOrigin(origin),
    private readonly sidebarPlacement?: SidebarPlacement,
  ) {
    this.models = new AnywhereModels(
      credentials, settings, () => local.storeKey() && local.writeModels(), () => local.geminiNative(),
      siteOrigin => this.siteOf(siteOrigin)?.providerNames,
    )
  }

  /** Pick up a stored account: open its refresh token, then check its key, models and balance in the background. */
  async start(): Promise<void> {
    // What the page says before a sign-in depends on the site when one origin is fixed.
    if (this.singleOrigin) void this.readSite(this.origin)
    this.opening = this.openStored()
    const account = await this.opening
    if (account === undefined) return
    void this.readSite(account.origin)
    this.schedule()
    void this.sync()
    if (!this.sessionEnded) {
      void this.refreshBalance(account)
      void this.refreshProfile(account)
    }
  }

  private async openStored(): Promise<AccountRecord | undefined> {
    const account = await this.account()
    if (account === undefined) return undefined
    // Upgraded signed-in users persist `sidebar: true` immediately so a later sign-out never hides their entry.
    void this.sidebarPlacement?.autoEnableSidebar().catch(() => {})
    let token: string | undefined
    if (account.sealedRefreshToken !== undefined) {
      token = await this.shell.open(account.sealedRefreshToken)
    } else if (typeof account.refreshToken === 'string' && account.refreshToken !== '') {
      token = account.refreshToken
      const sealed = await this.shell.seal(token)
      if (sealed !== undefined) {
        await this.updateAccount(({ refreshToken: _plain, ...rest }) => ({ ...rest, sealedRefreshToken: sealed }))
      }
    }
    if (token === undefined) this.sessionEnded = true
    else this.refreshToken = token
    return account
  }

  dispose(): void {
    this.lifetime.abort()
    clearInterval(this.syncTimer)
    this.endAttempt('cancelled')
    this.shell.dispose()
  }

  private serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.catch(() => {})
    return run
  }

  private schedule(): void {
    clearInterval(this.syncTimer)
    this.syncTimer = setInterval(() => { void this.backgroundCheck() }, SYNC_INTERVAL_MS)
    this.syncTimer.unref()
  }

  private async account(): Promise<AccountRecord | undefined> {
    const record = await this.credentials.readRecord(ACCOUNT_RECORD)
    return record?.kind === 'grant' && isAccountRecord(record.payload) ? record.payload : undefined
  }

  /** Whether a Tokens Anywhere account is currently stored on this Host. */
  async hasAccount(): Promise<boolean> {
    return (await this.account()) !== undefined
  }

  /** Change the stored account, unless it was signed out meanwhile. */
  private async updateAccount(change: (account: AccountRecord) => AccountRecord): Promise<void> {
    await this.credentials.modifyRecord(ACCOUNT_RECORD, async (current) => {
      if (current?.kind !== 'grant' || !isAccountRecord(current.payload)) return undefined
      return { kind: 'grant', payload: change(current.payload) }
    })
  }

  private api(origin: string): TokensApi {
    return new TokensApi(origin, renew => this.bearer(renew))
  }

  /** The key as the credentials document keeps it; a value from the environment is not the account's. */
  private async storedKey(): Promise<string | undefined> {
    const resolved = await this.credentials.resolve(credentialRef(ANYWHERE_API_KEY_REF))
    return resolved?.source === 'file' ? resolved.value : undefined
  }

  async snapshot(): Promise<AnywhereAccountSnapshot> {
    // An edit just saved in Settings → Models shows as what it came to, not as what was there before.
    if (this.settling !== undefined) {
      let timer: NodeJS.Timeout | undefined
      await Promise.race([this.settling, new Promise<void>((resolve) => { timer = setTimeout(resolve, SETTLE_WAIT_MS) })])
      clearTimeout(timer)
    }
    const account = await this.account()
    if (account !== undefined && !this.sessionEnded
      && (this.balance === undefined || Date.now() - Date.parse(this.balance.checkedAt) > BALANCE_MAX_AGE_MS)) {
      void this.refreshBalance(account)
    }
    if (account !== undefined && !this.sessionEnded) {
      void this.refreshProfile(account)
    }
    if (account !== undefined && this.models.loaded && this.models.writes()) {
      void this.checkModelsUpdate()
    }
    const attempt = this.attempt
    const origin = account?.origin ?? attempt?.origin ?? this.origin
    // Read site metadata for a signed-in account or a fixed single origin; in two-edition mode before sign-in, neither site is chosen yet.
    const siteKnown = account !== undefined || this.singleOrigin
    if (siteKnown) void this.readSite(origin)
    const site = siteKnown ? this.siteOf(origin) : undefined
    const catalog = account === undefined ? undefined : await this.models.view()
    const avatarUrl = account === undefined ? undefined : sanitizeAvatarUrl(account.user.avatarUrl)
    return {
      origin,
      ...(account === undefined && !this.singleOrigin ? { editions: ANYWHERE_EDITIONS } : {}),
      ...(account !== undefined && !this.singleOrigin && isProductionTokensOrigin(account.origin) ? { canSwitchEdition: true } : {}),
      ...(site === undefined ? {} : { site }),
      ...(attempt === undefined ? {} : { attempt: {
        id: attempt.id, phase: attempt.phase,
        ...(attempt.authorizeUrl === undefined ? {} : { authorizeUrl: attempt.authorizeUrl }),
        ...(attempt.openedInWindow ? { openedInWindow: true } : {}),
        ...(attempt.error === undefined ? {} : { error: attempt.error }),
      } }),
      ...(account === undefined ? {} : { account: {
        displayName: account.user.displayName, email: account.user.email,
        ...(avatarUrl === undefined ? {} : { avatarUrl }),
        keyPrefix: account.key.prefix,
        connectedAt: account.connectedAt,
        ...(this.sessionEnded ? { sessionEnded: true } : {}),
        ...(this.memoryOnly ? { memoryOnly: true } : {}),
      } }),
      local: {
        storeKey: this.local.storeKey(), writeModels: this.local.storeKey() && this.local.writeModels(),
        geminiNative: this.local.geminiNative(),
        writable: this.local.writable, revealFiles: this.shell.revealsFiles === true,
      },
      ...(account === undefined || this.balance === undefined ? {} : { balance: this.balance }),
      ...(account === undefined || this.balanceError === undefined ? {} : { balanceError: this.balanceError }),
      ...(account === undefined ? {} : { money: this.money(account) }),
      ...(catalog === undefined ? {} : {
        ...(catalog.models === undefined ? {} : { models: catalog.models }),
        ...(catalog.error === undefined ? {} : { modelsError: catalog.error }),
        ...(catalog.modelsUpdate === undefined ? {} : { modelsUpdate: catalog.modelsUpdate }),
        offered: catalog.offered, custom: catalog.custom, customEdited: catalog.customEdited,
        ...(catalog.geminiSwitchable === undefined ? {} : { geminiSwitchable: catalog.geminiSwitchable }),
      }),
      ...(account === undefined && this.notice !== undefined ? { notice: this.notice } : {}),
    }
  }

  /** Start a sign-in, or return the one waiting for the browser for the same origin. */
  begin(
    edition?: AnywhereEdition,
    customOrigin?: string,
    authorizeParams?: Readonly<Record<string, string>>,
  ): Promise<{ id: string; authorizeUrl: string; opened: boolean }> {
    return this.serial(() => this.startAttempt(edition, customOrigin, authorizeParams))
  }

  private async resolveSignInOrigin(edition?: AnywhereEdition, customOrigin?: string): Promise<{ origin: string; allowCrossSiteIss: boolean }> {
    if (this.singleOrigin) return { origin: this.origin, allowCrossSiteIss: false }
    if (customOrigin !== undefined && customOrigin.trim() !== '') {
      const normalized = tokensAnywhereOverride(customOrigin)
      if (normalized === undefined) throw new AnywhereError('rejected', 'invalid origin')
      return { origin: normalized, allowCrossSiteIss: false }
    }
    if (edition === 'cn' || edition === 'global') return { origin: TOKENS_ANYWHERE_ORIGINS[edition], allowCrossSiteIss: true }
    const existing = await this.account()
    if (existing !== undefined) return { origin: existing.origin, allowCrossSiteIss: false }
    return { origin: this.origin, allowCrossSiteIss: isProductionTokensOrigin(this.origin) }
  }

  private async startAttempt(
    edition?: AnywhereEdition,
    customOrigin?: string,
    authorizeParams?: Readonly<Record<string, string>>,
  ): Promise<{ id: string; authorizeUrl: string; opened: boolean }> {
    const { origin, allowCrossSiteIss } = await this.resolveSignInOrigin(edition, customOrigin)
    const extraParams = isProductionTokensOrigin(origin) ? sanitizeAuthorizeParams(authorizeParams) : undefined
    const trackingId = extraParams?.ta_attempt_id
    const current = this.attempt
    if (current?.phase === 'waiting-browser' && current.origin === origin && current.allowCrossSiteIss === allowCrossSiteIss
      && current.trackingId === trackingId && current.authorizeUrl !== undefined && current.callback !== undefined) {
      // Asking again for the same site opens the sign-in page again, as the official sign-in does.
      const opened = this.shell.openLogin(current.authorizeUrl, current.callback.redirectUri) === true
      current.openedInWindow = opened && this.shell.opensLoginInWindow
      return { id: current.id, authorizeUrl: current.authorizeUrl, opened }
    }
    if (current !== undefined && (current.phase === 'exchanging' || current.phase === 'configuring')) throw new AnywhereError('busy')
    this.endAttempt('cancelled')
    const attempt: Attempt = {
      id: randomUUID(), initialOrigin: origin, ...(trackingId === undefined ? {} : { trackingId }),
      origin, allowCrossSiteIss, phase: 'waiting-browser', controller: new AbortController(),
    }
    const callback: LoopbackCallback = new LoopbackCallback(`${origin}/oauth/done/`,
      (result): Promise<string | void> => this.serial(() => this.complete(attempt, callback, result)))
    await callback.listen()
    attempt.callback = callback
    attempt.authorizeUrl = tokensAuthorizeUrl(origin, {
      redirectUri: callback.redirectUri, state: callback.state, challenge: callback.challenge,
      ...(extraParams === undefined ? {} : { extraParams }),
    })
    attempt.timer = setTimeout(() => {
      if (attempt.phase === 'waiting-browser') this.finish(attempt, 'expired', { code: 'expired' })
    }, ATTEMPT_TIMEOUT_MS)
    attempt.timer.unref()
    this.attempt = attempt
    this.notice = undefined
    const opened = this.shell.openLogin(attempt.authorizeUrl, callback.redirectUri) === true
    attempt.openedInWindow = opened && this.shell.opensLoginInWindow
    return { id: attempt.id, authorizeUrl: attempt.authorizeUrl, opened }
  }

  /** Tokens Anywhere's link opened DSH: sign in from scratch, unless there is a working account already. */
  linkOpened(): void {
    void this.serial(async () => {
      if ((await this.account()) !== undefined && !this.sessionEnded) return
      await this.startAttempt()
    }).catch((error: unknown) => { if (!(error instanceof AnywhereError)) console.error('[tokens-anywhere] Anywhere sign-in link failed', error) })
  }

  cancel(id: string): void {
    const attempt = this.attempt
    if (attempt?.id !== id || attempt.phase !== 'waiting-browser') return
    this.finish(attempt, 'cancelled', { code: 'cancelled' })
  }

  /** The user closed the sign-in window while it still waited. */
  windowClosed(): void {
    const attempt = this.attempt
    if (attempt?.phase === 'waiting-browser') this.finish(attempt, 'cancelled', { code: 'cancelled' })
  }

  private finish(attempt: Attempt, phase: AnywhereSignInPhase, problem?: AnywhereProblem): void {
    if (['succeeded', 'failed', 'cancelled', 'expired'].includes(attempt.phase)) return
    attempt.phase = phase
    if (problem !== undefined) attempt.error = problem
    clearTimeout(attempt.timer)
    attempt.controller.abort()
    attempt.callback?.close()
    // The page shows the outcome; a cancelled attempt was the user's own doing.
    this.shell.closeLogin(phase !== 'cancelled')
    if (phase === 'succeeded' || phase === 'failed' || phase === 'cancelled' || phase === 'expired') {
      this.shell.reportSignInOutcome?.({
        attemptId: attempt.trackingId ?? attempt.id,
        initialOrigin: attempt.initialOrigin,
        finalOrigin: attempt.origin,
        status: phase,
        ...(problem === undefined ? {} : { errorCode: problem.code }),
      })
    }
  }

  private endAttempt(phase: AnywhereSignInPhase): void {
    const attempt = this.attempt
    if (attempt !== undefined) this.finish(attempt, phase, { code: 'cancelled' })
  }

  /** Redeem the code, get the grant's key and set the gateway up. */
  private async complete(attempt: Attempt, callback: LoopbackCallback, result: CallbackResult): Promise<string | void> {
    if (this.attempt !== attempt || attempt.phase !== 'waiting-browser' || this.lifetime.signal.aborted) return
    // RFC 9207: verify the issuer matches the requested origin, or the paired official production site after a cross-site switch.
    const issAllowed = result.iss === null
      || result.iss === attempt.origin
      || (attempt.allowCrossSiteIss && isProductionTokensOrigin(result.iss))
    if (!issAllowed) { this.finish(attempt, 'failed', { code: 'rejected', detail: 'iss' }); return }
    const origin = result.iss ?? attempt.origin
    attempt.origin = origin
    const doneUrl = `${origin}/oauth/done/`
    if ('error' in result) {
      this.finish(attempt, result.error === 'access_denied' ? 'cancelled' : 'failed', { code: result.error === 'access_denied' ? 'denied' : 'rejected', detail: result.error })
      return doneUrl
    }
    const signal = attempt.controller.signal
    let tokens: { refreshToken: string } | undefined
    let stored = false
    try {
      const previousAccount = await this.account()
      const previousRefresh = this.refreshToken
      const switchingSite = previousAccount !== undefined && previousAccount.origin !== origin
      attempt.phase = 'exchanging'
      const set = await exchangeTokensCode(origin, result.code, callback.verifier, callback.redirectUri, signal)
      tokens = set
      // A fresh access token lasts an hour: the attempt needs no renewal, and the stored account keeps its own.
      const api = new TokensApi(origin, async () => set.accessToken)
      // The site's currency comes along, so the account's amounts read right from the first balance on.
      const [user, key] = await Promise.all([api.me(signal), api.managedKey(signal), this.readSite(origin)])
      const currency = this.siteOf(origin)?.currency

      attempt.phase = 'configuring'
      await this.models.load(origin, key.secret, signal, { requireModels: true, resetCustom: switchingSite })
      this.modelsCheckedAt = Date.now()
      this.modelsCheckFailedAt = undefined
      if (this.local.storeKey()) await this.credentials.set(credentialRef(ANYWHERE_API_KEY_REF), key.secret)
      const sealed = await this.shell.seal(set.refreshToken)
      const record: AccountRecord = {
        version: 3, origin, user: accountUserOf(user),
        key: { id: key.id, prefix: key.prefix },
        ...tokenStorage(set.refreshToken, sealed),
        connectedAt: new Date().toISOString(),
        ...(currency === undefined ? {} : { currency }),
      }
      await this.credentials.modifyRecord(ACCOUNT_RECORD, async () => ({ kind: 'grant', payload: record }))
      stored = true
      this.access = { token: set.accessToken, expiresAt: set.expiresAt }
      this.refreshToken = set.refreshToken
      this.sessionEnded = false
      this.memoryOnly = false
      this.balance = undefined
      this.balanceError = undefined
      this.balancePending = undefined
      this.profileCheckedAt = Date.now()
      this.profileFailedAt = undefined
      this.profilePending = undefined
      this.localCurrency = undefined
      if (switchingSite) this.yuanRate = undefined
      if (previousAccount !== undefined && previousRefresh !== undefined && (switchingSite || previousRefresh !== set.refreshToken)) {
        void revokeTokens(previousAccount.origin, previousRefresh, AbortSignal.timeout(10_000))
      }
      await this.sidebarPlacement?.autoEnableSidebar().catch(() => {})
      this.finish(attempt, 'succeeded')
      this.schedule()
      void this.refreshBalance(record)
      return doneUrl
    } catch (error) {
      if (!(error instanceof AnywhereError)) console.error('[tokens-anywhere] Anywhere sign-in failed', error)
      // Nothing is left half signed in: a grant this attempt made goes, with its key, and so do routes nobody holds a key for.
      if (tokens !== undefined && !stored) void revokeTokens(origin, tokens.refreshToken, AbortSignal.timeout(10_000))
      if (!stored && (await this.account()) === undefined) await this.models.clear().catch(() => {})
      this.finish(attempt, 'failed', signal.aborted ? { code: 'cancelled' } : anywhereProblem(error))
      return doneUrl
    }
  }

  /** A valid access token; `renew` asks for a new one after Tokens Anywhere refused the last. */
  private async bearer(renew: boolean): Promise<string> {
    const access = this.access
    if (!renew && access !== undefined && access.expiresAt - Date.now() > ACCESS_MARGIN_MS) return access.token
    return this.renew()
  }

  /** One refresh at a time: Tokens Anywhere revokes a grant whose refresh token is used twice. */
  private renew(): Promise<string> {
    this.renewing ??= (async () => {
      await this.opening
      const account = await this.account()
      const refresh = this.refreshToken
      if (account === undefined || refresh === undefined) {
        this.sessionEnded = true
        throw new AnywhereError('session-ended')
      }
      try {
        const set = await refreshTokens(account.origin, refresh, this.lifetime.signal)
        this.refreshToken = set.refreshToken
        this.access = { token: set.accessToken, expiresAt: set.expiresAt }
        const sealed = await this.shell.seal(set.refreshToken)
        this.memoryOnly = false
        // The old token (sealed or plain) is spent either way; never leave it to be replayed.
        await this.updateAccount(({ sealedRefreshToken: _spentSealed, refreshToken: _spentPlain, ...rest }) => ({
          ...rest, ...tokenStorage(set.refreshToken, sealed),
        }))
        return set.accessToken
      } catch (error) {
        if (error instanceof TokensGrantError) {
          // The grant ended (revoked on the security page, replayed, expired): its key went with it.
          this.refreshToken = undefined
          this.access = undefined
          this.sessionEnded = true
          void this.serial(() => this.clearAccount({ code: 'session-ended' })).catch(() => {})
        }
        throw error
      }
    })().finally(() => { this.renewing = undefined })
    return this.renewing
  }

  /** Check the key (rotated in the console, say) and the models again, with the session if there still is one. */
  sync(options?: { forceSite?: boolean }): Promise<void> {
    const run = (): Promise<void> => this.serial(async () => {
      const account = await this.account()
      if (account === undefined) return
      const signal = this.lifetime.signal
      let secret = await this.storedKey()
      // A key the switch says not to keep goes, however it got there.
      if (!this.local.storeKey() && secret !== undefined) await this.credentials.unset(credentialRef(ANYWHERE_API_KEY_REF))
      if (!this.sessionEnded) {
        try {
          const key = await this.api(account.origin).managedKey(signal)
          if (this.local.storeKey() && key.secret !== secret) await this.credentials.set(credentialRef(ANYWHERE_API_KEY_REF), key.secret)
          secret = key.secret
          if (key.id !== account.key.id || key.prefix !== account.key.prefix) {
            await this.updateAccount(current => ({ ...current, key: { id: key.id, prefix: key.prefix } }))
          }
        } catch (error) {
          if (error instanceof TokensGrantError || (await this.account()) === undefined) return
          // Offline or Tokens Anywhere down: the stored key keeps working.
        }
      }
      if (secret !== undefined) {
        await this.readSite(account.origin, options?.forceSite === true ? { force: true } : undefined)
        const loaded = await this.models.load(account.origin, secret, signal).then(() => true, () => false)
        if (loaded) {
          this.modelsCheckedAt = Date.now()
          this.modelsCheckFailedAt = undefined
        }
      }
    })
    if (options?.forceSite === true) return run()
    this.syncing ??= run().finally(() => { this.syncing = undefined })
    return this.syncing
  }

  /**
   * Periodic background check: keeps the managed key fresh automatically; loads models if none were loaded since
   * startup, otherwise only checks for remote model list changes so the UI can prompt the user before applying them.
   */
  private async backgroundCheck(): Promise<void> {
    if (!this.models.loaded) {
      await this.sync()
      return
    }
    const secret = await this.serial(async () => {
      const account = await this.account()
      if (account === undefined) return undefined
      const signal = this.lifetime.signal
      let currentSecret = await this.storedKey()
      if (!this.local.storeKey() && currentSecret !== undefined) await this.credentials.unset(credentialRef(ANYWHERE_API_KEY_REF))
      if (!this.sessionEnded) {
        try {
          const key = await this.api(account.origin).managedKey(signal)
          if (this.local.storeKey() && key.secret !== currentSecret) await this.credentials.set(credentialRef(ANYWHERE_API_KEY_REF), key.secret)
          currentSecret = key.secret
          if (key.id !== account.key.id || key.prefix !== account.key.prefix) {
            await this.updateAccount(current => ({ ...current, key: { id: key.id, prefix: key.prefix } }))
          }
        } catch (error) {
          if (error instanceof TokensGrantError || (await this.account()) === undefined) return undefined
        }
      }
      return currentSecret
    })
    if (secret !== undefined) await this.checkModelsUpdate({ force: true })
    const account = await this.account()
    if (account !== undefined && !this.sessionEnded) void this.refreshProfile(account, { force: true })
  }

  /**
   * Check Tokens Anywhere's latest model list against the loaded catalog without modifying `llm-pi-ai` routes.
   * Respects `minAgeMs` (defaulting to `MODEL_CHECK_INTERVAL_MS`) and `MODEL_CHECK_RETRY_MS` backoff after failures
   * unless `force` is true.
   */
  checkModelsUpdate(options?: { force?: boolean; minAgeMs?: number }): Promise<void> {
    if (!this.models.loaded || !this.models.writes()) return Promise.resolve()
    const now = Date.now()
    const cooldown = options?.minAgeMs ?? MODEL_CHECK_INTERVAL_MS
    if (!options?.force) {
      if (this.modelsCheckFailedAt !== undefined && now - this.modelsCheckFailedAt < MODEL_CHECK_RETRY_MS) {
        return Promise.resolve()
      }
      if (this.modelsCheckedAt !== undefined && now - this.modelsCheckedAt < cooldown) {
        return Promise.resolve()
      }
      if (this.modelsCheckPending !== undefined) return this.modelsCheckPending
    }
    const done: Promise<void> = (async () => {
      const account = await this.account()
      if (account === undefined) return
      const secret = await this.storedKey()
      if (secret === undefined) return
      try {
        await this.models.checkUpdate(account.origin, secret, this.lifetime.signal)
        this.modelsCheckedAt = Date.now()
        this.modelsCheckFailedAt = undefined
      } catch {
        this.modelsCheckFailedAt = Date.now()
      }
    })().finally(() => { if (this.modelsCheckPending === done) this.modelsCheckPending = undefined })
    this.modelsCheckPending = done
    return done
  }

  /** Force a fresh balance read when signed in, respecting an optional cooldown for enter/focus events. */
  async refreshBalanceNow(options?: { minAgeMs?: number }): Promise<void> {
    const account = await this.account()
    if (account === undefined || this.sessionEnded) return
    if (options?.minAgeMs !== undefined && this.balance !== undefined
      && Date.now() - Date.parse(this.balance.checkedAt) < options.minAgeMs) {
      return
    }
    await this.refreshBalance(account)
  }

  /** Re-read `/api/v1/me` (display name, email, avatar) when signed in, respecting an optional cooldown for enter/focus events. */
  async refreshProfileNow(options?: { minAgeMs?: number }): Promise<void> {
    const account = await this.account()
    if (account === undefined || this.sessionEnded) return
    await this.refreshProfile(account, options === undefined ? { force: true } : options)
  }

  /** Optional refresh hooks on `GET /api/tokens-anywhere/state` (page entry, window focus, or explicit balance refresh). */
  async onStateRequest(query: URLSearchParams): Promise<void> {
    const waitBounded = async (task: Promise<void>, limitMs: number): Promise<void> => {
      let timer: NodeJS.Timeout | undefined
      await Promise.race([task, new Promise<void>((resolve) => { timer = setTimeout(resolve, limitMs) })])
      clearTimeout(timer)
    }
    if (query.get('refresh') === 'balance') {
      const check = this.checkModelsUpdate({ minAgeMs: MODEL_CHECK_ENTER_COOLDOWN_MS })
      const profile = this.refreshProfileNow()
      await Promise.all([
        this.refreshBalanceNow(),
        waitBounded(profile, PROFILE_CHECK_WAIT_MS),
        waitBounded(check, MODEL_CHECK_WAIT_MS),
      ])
    } else if (query.get('enter') === '1' || query.get('focus') === '1') {
      const check = this.checkModelsUpdate({ minAgeMs: MODEL_CHECK_ENTER_COOLDOWN_MS })
      const profile = this.refreshProfileNow({ minAgeMs: FOCUS_PROFILE_COOLDOWN_MS })
      await Promise.all([
        this.refreshBalanceNow({ minAgeMs: FOCUS_BALANCE_COOLDOWN_MS }),
        waitBounded(profile, PROFILE_CHECK_WAIT_MS),
        waitBounded(check, MODEL_CHECK_WAIT_MS),
      ])
    }
  }

  /** Sync display name, email, and avatar from `GET /api/v1/me` without failing state reads or rewriting unchanged records. */
  private refreshProfile(account: AccountRecord, options?: { force?: boolean; minAgeMs?: number }): Promise<void> {
    if (this.sessionEnded) return Promise.resolve()
    const now = Date.now()
    if (!options?.force) {
      const cooldown = options?.minAgeMs ?? PROFILE_MAX_AGE_MS
      if (options?.minAgeMs === undefined && this.profileFailedAt !== undefined && now - this.profileFailedAt < PROFILE_RETRY_MS) {
        return Promise.resolve()
      }
      if (this.profileCheckedAt !== undefined && now - this.profileCheckedAt < cooldown) {
        return Promise.resolve()
      }
    }
    if (this.profilePending !== undefined) return this.profilePending
    const done: Promise<void> = (async () => {
      try {
        const me = await this.api(account.origin).me(this.lifetime.signal)
        const nextUser = accountUserOf(me)
        const latest = await this.account()
        if (latest === undefined || latest.origin !== account.origin || latest.connectedAt !== account.connectedAt) return
        if (!sameAccountUser(latest.user, nextUser)) {
          await this.credentials.modifyRecord(ACCOUNT_RECORD, async (current) => {
            if (current?.kind !== 'grant' || !isAccountRecord(current.payload)) return undefined
            if (current.payload.origin !== account.origin || current.payload.connectedAt !== account.connectedAt) return undefined
            if (sameAccountUser(current.payload.user, nextUser)) return undefined
            return { kind: 'grant', payload: { ...current.payload, user: nextUser } }
          })
        }
        this.profileCheckedAt = Date.now()
        this.profileFailedAt = undefined
      } catch {
        if (!this.lifetime.signal.aborted) this.profileFailedAt = Date.now()
      }
    })().finally(() => { if (this.profilePending === done) this.profilePending = undefined })
    this.profilePending = done
    return done
  }

  private refreshBalance(account: AccountRecord): Promise<void> {
    if (this.balancePending !== undefined) return this.balancePending
    const done: Promise<void> = (async () => {
      const api = this.api(account.origin)
      const signal = this.lifetime.signal
      const isCurrent = async (): Promise<boolean> => {
        const latest = await this.account()
        return latest !== undefined && latest.origin === account.origin && latest.connectedAt === account.connectedAt
      }
      // How amounts read never holds the balance back: the site's currency, then for dollars the account's preference
      // and the day's rate. The China site keeps yuan and has neither.
      const display = this.readSite(account.origin).then(async () => {
        if (!await isCurrent()) return
        const siteCurrency = this.siteOf(account.origin)?.currency
        if (siteCurrency !== undefined && siteCurrency !== account.currency) {
          await this.updateAccount(current => current.origin === account.origin && current.connectedAt === account.connectedAt
            ? { ...current, currency: siteCurrency }
            : current)
        }
        if ((siteCurrency ?? account.currency ?? 'USD') !== 'USD') return
        const preference = api.preferences(signal).then(async (value) => {
          if (await isCurrent()) this.localCurrency = value.localCurrency
        }, () => {})
        const known = this.yuanRate?.origin === account.origin ? this.yuanRate : undefined
        const rate = known !== undefined && Date.now() - known.checkedAt < RATE_MAX_AGE_MS ? Promise.resolve() : readYuanRate(account.origin, signal).then(
          (value) => { this.yuanRate = { origin: account.origin, rate: value, checkedAt: Date.now() } },
          () => { this.yuanRate = { origin: account.origin, rate: known?.rate, checkedAt: Date.now() - RATE_MAX_AGE_MS + RATE_RETRY_MS } },
        )
        await Promise.all([preference, rate])
      }).catch(() => {})
      try {
        const balance = await api.balance(signal)
        if (await isCurrent()) {
          this.balance = { ...balance, checkedAt: new Date(Date.now()).toISOString() }
          this.balanceError = undefined
        }
      } catch (error) {
        if (await isCurrent()) this.balanceError = anywhereProblem(error)
      }
      await display
    })().finally(() => { if (this.balancePending === done) this.balancePending = undefined })
    this.balancePending = done
    return done
  }

  /** What a Tokens Anywhere said of itself when last asked, if it was this origin. */
  private siteOf(origin: string): AnywhereSite | undefined {
    return this.siteRead?.origin === origin ? this.siteRead.site : undefined
  }

  /** Ask a Tokens Anywhere what it is, unless it was asked recently; a failed read keeps what it said before. Never fails. */
  private readSite(origin: string, options?: { force?: boolean }): Promise<void> {
    const known = this.siteRead?.origin === origin ? this.siteRead : undefined
    if (!options?.force && known !== undefined && Date.now() - known.checkedAt < SITE_MAX_AGE_MS) return Promise.resolve()
    if (!options?.force && this.sitePending?.origin === origin) return this.sitePending.done
    const done: Promise<void> = readTokensSite(origin, this.lifetime.signal).then(
      (site) => { this.siteRead = { origin, site, checkedAt: Date.now() } },
      () => { this.siteRead = { origin, site: known?.site, checkedAt: Date.now() - SITE_MAX_AGE_MS + SITE_RETRY_MS } },
    ).finally(() => { if (this.sitePending?.done === done) this.sitePending = undefined })
    this.sitePending = { origin, done }
    return done
  }

  /**
   * How the account shows money: in the site's currency, which the site said or, while it cannot be read, the account
   * kept; on a site that keeps dollars, yuan instead while local currency is on and there is a rate.
   */
  private money(account: AccountRecord): AnywhereMoneyDisplay {
    const siteCurrency = this.siteOf(account.origin)?.currency ?? account.currency ?? 'USD'
    if (siteCurrency !== 'USD') return { currency: siteCurrency, localCurrency: false }
    const rate = this.yuanRate?.origin === account.origin ? this.yuanRate.rate : undefined
    // The page's own choice, else the account's setting in the console, else off.
    return {
      currency: siteCurrency, localCurrency: this.currency.localCurrency() ?? this.localCurrency ?? false,
      ...(rate === undefined ? {} : { cnyRate: rate }),
    }
  }

  /** Turn local currency on or off for the page alone; the account's setting in the console stays as it is. */
  async setLocalCurrency(change: { localCurrency?: unknown }): Promise<void> {
    if (typeof change.localCurrency !== 'boolean') throw new AnywhereError('failed')
    await this.currency.save(change.localCurrency)
  }

  /** Re-read the site metadata, key, model list (applying any pending updates), profile, and balance. */
  async refresh(): Promise<void> {
    const account = await this.account()
    if (account === undefined) return
    this.balance = undefined
    await this.sync({ forceSite: true })
    if (!this.sessionEnded) {
      const latest = await this.account() ?? account
      await Promise.all([this.refreshBalance(latest), this.refreshProfile(latest, { force: true })])
    }
  }

  /** The account's usage for the last 1, 7, 30, 90 or 365 Beijing days, by day and model. */
  async usage(query: URLSearchParams): Promise<AnywhereUsageRows> {
    const account = await this.account()
    if (account === undefined || this.sessionEnded) throw new AnywhereError('session-ended')
    const days = parseAnywhereUsageRange(query.get('days'))
    const { dates } = beijingDates(days, new Date())
    const chunks = usageDateChunks(dates)
    const api = this.api(account.origin)
    if (chunks.length === 1) {
      return { days, dates, rows: await api.dailyUsage(chunks[0]!.from, chunks[0]!.to, this.lifetime.signal) }
    }
    const parts = await Promise.all(chunks.map(chunk => api.dailyUsage(chunk.from, chunk.to, this.lifetime.signal)))
    return { days, dates, rows: parts.flat() }
  }

  /**
   * Public chat model prices for the signed-out landing page: fixed development origin when overridden, else the
   * China site (matching the default CN sign-in flow). Cached for an hour, coalescing concurrent reads.
   */
  async landingPricing(): Promise<AnywhereLandingPricing> {
    const origin = this.singleOrigin ? this.origin : TOKENS_ANYWHERE_CN_ORIGIN
    const known = this.landingPricingRead?.origin === origin ? this.landingPricingRead : undefined
    if (known !== undefined && Date.now() - known.checkedAt < SITE_MAX_AGE_MS) return known.data
    if (this.landingPricingPending?.origin === origin) return this.landingPricingPending.done
    const done = readTokensLandingPricing(origin, this.lifetime.signal).then(
      (data) => {
        this.landingPricingRead = { origin, data, checkedAt: Date.now() }
        return data
      },
      (error: unknown) => {
        if (known !== undefined) return known.data
        throw error
      },
    ).finally(() => {
      if (this.landingPricingPending?.done === done) this.landingPricingPending = undefined
    })
    this.landingPricingPending = { origin, done }
    return done
  }

  /** Remove the key, our routes and the account. */
  private async clearAccount(notice?: AnywhereProblem): Promise<void> {
    const account = await this.account()
    await this.models.clear()
    await this.credentials.unset(credentialRef(ANYWHERE_API_KEY_REF))
    await this.credentials.deleteRecord(ACCOUNT_RECORD)
    clearInterval(this.syncTimer)
    this.access = undefined
    this.refreshToken = undefined
    this.sessionEnded = false
    this.memoryOnly = false
    this.balance = undefined
    this.balanceError = undefined
    this.profileCheckedAt = undefined
    this.profileFailedAt = undefined
    this.profilePending = undefined
    this.localCurrency = undefined
    this.modelsCheckedAt = undefined
    this.modelsCheckFailedAt = undefined
    this.modelsCheckPending = undefined
    this.notice = account === undefined ? undefined : notice
  }

  /** Sign out: end the grant at Tokens Anywhere, which deletes its key, then forget everything here. */
  signOut(): Promise<void> {
    return this.serial(async () => {
      this.endAttempt('cancelled')
      this.attempt = undefined
      const account = await this.account()
      const refresh = this.refreshToken
      if (account !== undefined && refresh !== undefined) await revokeTokens(account.origin, refresh, AbortSignal.timeout(10_000))
      await this.clearAccount()
    })
  }

  changeModel(change: { id?: unknown; family?: unknown; enabled?: unknown; name?: unknown }): Promise<void> {
    return this.serial(() => this.models.change(change))
  }

  resetModels(): Promise<void> {
    return this.serial(() => this.models.reset())
  }

  setCustom(change: { enabled?: unknown }): Promise<void> {
    return this.serial(() => this.models.setCustom(change))
  }

  /**
   * The routes' settings changed, by an edit saved in Settings → Models, say, or by our own write: settle them now,
   * rather than when the list is next read, so the edit is never taken for ours and the page shows what it came to.
   */
  routesChanged(): void {
    this.settling = this.serial(() => this.models.apply()).catch((error: unknown) => {
      if (!(error instanceof AnywhereError)) console.error('[tokens-anywhere] Settling the model routes failed', error)
    })
  }

  /**
   * Change what the account writes into DSH's local files. The models need the stored key: switching the key off takes
   * them with it, and switching them on keeps the key again.
   */
  setLocal(change: { storeKey?: unknown; writeModels?: unknown; geminiNative?: unknown }): Promise<void> {
    return this.serial(async () => {
      let storeKey = typeof change.storeKey === 'boolean' ? change.storeKey : this.local.storeKey()
      let writeModels = typeof change.writeModels === 'boolean' ? change.writeModels : this.local.writeModels()
      const geminiNative = typeof change.geminiNative === 'boolean' ? change.geminiNative : this.local.geminiNative()
      if (change.writeModels === true) storeKey = true
      if (!storeKey) writeModels = false
      await this.local.save({ storeKey, writeModels, geminiNative })
      const account = await this.account()
      if (account === undefined) return
      const ref = credentialRef(ANYWHERE_API_KEY_REF)
      let secret = await this.storedKey()
      if (!storeKey && secret !== undefined) await this.credentials.unset(ref)
      if (storeKey && secret === undefined) {
        if (this.sessionEnded) throw new AnywhereError('session-ended')
        secret = (await this.api(account.origin).managedKey(this.lifetime.signal)).secret
        await this.credentials.set(ref, secret)
      }
      if (this.models.writes() && !this.models.loaded && secret !== undefined) {
        await this.models.load(account.origin, secret, this.lifetime.signal)
        this.modelsCheckedAt = Date.now()
        this.modelsCheckFailedAt = undefined
      }
      else await this.models.apply()
    })
  }

  /** The key's secret, for the clipboard: the one kept here, else Tokens Anywhere's. */
  async copyKey(): Promise<{ secret: string }> {
    const account = await this.account()
    if (account === undefined) throw new AnywhereError('session-ended')
    const stored = await this.storedKey()
    if (stored !== undefined) return { secret: stored }
    if (this.sessionEnded) throw new AnywhereError('session-ended')
    return { secret: (await this.api(account.origin).managedKey(this.lifetime.signal)).secret }
  }

  /** Give the key a new secret: the old one stops working at once, and the routes read the new one from here. */
  rotateKey(): Promise<void> {
    return this.serial(async () => {
      const account = await this.account()
      if (account === undefined || this.sessionEnded) throw new AnywhereError('session-ended')
      const key = await this.api(account.origin).rotateKey(account.key.id, this.lifetime.signal)
      if (this.local.storeKey()) await this.credentials.set(credentialRef(ANYWHERE_API_KEY_REF), key.secret)
      await this.updateAccount(current => ({ ...current, key: { id: key.id, prefix: key.prefix } }))
    })
  }

  /** Show one of the account's local files in the file manager, where the Desktop can. */
  revealFile(change: { file?: unknown }): void {
    if (change.file !== 'profile-config' && change.file !== 'credentials') throw new AnywhereError('failed')
    this.shell.revealFile(change.file)
  }

}

/** The official settings controller (dsh-api-settings-controller), whose action the Settings dialog's 打开配置文件 runs. */
interface SettingsDocumentOpener {
  openSettingsDocument(signal: AbortSignal): Promise<unknown>
}

/** How long a text editor gets to accept the configuration. */
const OPEN_CONFIG_TIMEOUT_MS = 20_000

/**
 * Open the active Profile's configuration, where the models are written, through the official settings controller:
 * the same document in the same text editor as the Settings dialog's 打开配置文件.
 */
export async function openProfileConfiguration(ctx: Context): Promise<void> {
  const controller = ctx.get('settingsController') as SettingsDocumentOpener | undefined
  if (controller === undefined) throw new AnywhereError('failed')
  try {
    await controller.openSettingsDocument(AbortSignal.timeout(OPEN_CONFIG_TIMEOUT_MS))
  } catch {
    throw new AnywhereError('failed')
  }
}

/**
 * Mount the account's Host routes while the connection, credentials and settings services are up, and use DSH Next's
 * sign-in window and keychain whenever its shell serves them.
 * @param ctx - the plugin's context.
 * @param settings - the plugin's configuration, which says what the account writes into DSH's local files.
 */
export function installAnywhereAccount(ctx: Context, settings: AnywhereSettings): { isSignedIn(): Promise<boolean> } {
  let activeAccount: AnywhereAccount | undefined
  const isSignedIn = async (): Promise<boolean> => {
    if (activeAccount !== undefined) return activeAccount.hasAccount()
    const credentials = ctx.get('credentials')
    if (credentials === undefined) return false
    const record = await credentials.readRecord(ACCOUNT_RECORD)
    return record?.kind === 'grant' && isAccountRecord(record.payload)
  }
  const local: LocalFiles = {
    storeKey: () => settings.get('storeKey'),
    writeModels: () => settings.get('writeModels'),
    geminiNative: () => settings.get('geminiNative'),
    get writable() { return settings.writable },
    save: change => settings.save(change),
  }
  const currency: CurrencyChoice = {
    localCurrency: () => settings.get('localCurrency'),
    save: localCurrency => settings.save({ localCurrency }),
  }
  ctx.inject(['configEditor'], () => {
    void isSignedIn().then((signedIn) => {
      if (signedIn) return settings.autoEnableSidebar()
    }).catch(() => {})
  })
  ctx.inject(['connection', 'credentials', 'settings'], (inner) => {
    const override = process.env[TOKENS_ANYWHERE_URL_VARIABLE]
    const overridden = tokensAnywhereOverride(override)
    const origin = overridden ?? TOKENS_ANYWHERE_CN_ORIGIN
    if (override !== undefined && override.trim() !== '' && overridden === undefined) {
      console.warn(`[tokens-anywhere] ${TOKENS_ANYWHERE_URL_VARIABLE} is not HTTPS or local HTTP; using ${origin}`)
    }
    let account: AnywhereAccount | undefined
    const shell = new AnywhereShell(() => { account?.windowClosed() }, () => { account?.linkOpened() })
    account = new AnywhereAccount(inner.credentials, inner.settings, shell, origin, local, currency, overridden !== undefined, settings)
    const current = account
    activeAccount = current
    inner.effect(() => () => {
      if (activeAccount === current) activeAccount = undefined
      current.dispose()
    }, 'Anywhere account sign-in')
    // The Desktop's service comes and goes with its own generation; the account outlives it.
    inner.inject(['desktopTokensAnywhere'], (desktop) => {
      desktop.effect(() => shell.attach(desktop.desktopTokensAnywhere), 'Anywhere account: DSH Next sign-in window and keychain')
    })
    void current.start().catch((error: unknown) => { console.error('[tokens-anywhere] Anywhere account did not start', error) })
    // An edit saved in Settings → Models lands in the routes' namespace: settle it at once, not at the next list read.
    inner.on('settings/document-updated', (ns) => {
      if (ns === PI_AI_ENTRY) current.routesChanged()
    })
    const act = async (request: Request, run: (body: Record<string, unknown>, query: URLSearchParams) => Promise<unknown>): Promise<Response> => {
      let body: Record<string, unknown> = {}
      if (request.method === 'POST') {
        try {
          const text = await request.text()
          const parsed: unknown = text === '' ? {} : JSON.parse(text)
          if (typeof parsed === 'object' && parsed !== null) body = parsed as Record<string, unknown>
        } catch {
          return Response.json({ error: { code: 'failed' } }, { status: 400, headers: NO_STORE })
        }
      }
      try {
        const result = await run(body, new URL(request.url).searchParams)
        return Response.json({ ...(result === undefined ? {} : { result }), state: await current.snapshot() }, { headers: NO_STORE })
      } catch (error) {
        if (!(error instanceof AnywhereError)) console.error('[tokens-anywhere] Anywhere account request failed', error)
        return Response.json({ error: anywhereProblem(error), state: await current.snapshot() }, { status: 409, headers: NO_STORE })
      }
    }
    const routes: [string, 'GET' | 'POST', (body: Record<string, unknown>, query: URLSearchParams) => Promise<unknown>][] = [
      [ANYWHERE_ACCOUNT_ROUTES.state, 'GET', (_body, query) => current.onStateRequest(query)],
      [ANYWHERE_ACCOUNT_ROUTES.signIn, 'POST', body => current.begin(
        body.edition === 'cn' || body.edition === 'global' ? body.edition : undefined,
        typeof body.customOrigin === 'string' ? body.customOrigin : undefined,
        sanitizeAuthorizeParams(body.authorizeParams),
      )],
      [ANYWHERE_ACCOUNT_ROUTES.cancel, 'POST', async (body) => { current.cancel(String(body.id ?? '')) }],
      [ANYWHERE_ACCOUNT_ROUTES.signOut, 'POST', () => current.signOut()],
      [ANYWHERE_ACCOUNT_ROUTES.refresh, 'POST', () => current.refresh()],
      [ANYWHERE_ACCOUNT_ROUTES.model, 'POST', body => current.changeModel(body)],
      [ANYWHERE_ACCOUNT_ROUTES.resetModels, 'POST', () => current.resetModels()],
      [ANYWHERE_ACCOUNT_ROUTES.local, 'POST', body => current.setLocal(body)],
      [ANYWHERE_ACCOUNT_ROUTES.currency, 'POST', body => current.setLocalCurrency(body)],
      [ANYWHERE_ACCOUNT_ROUTES.copyKey, 'POST', () => current.copyKey()],
      [ANYWHERE_ACCOUNT_ROUTES.rotateKey, 'POST', () => current.rotateKey()],
      [ANYWHERE_ACCOUNT_ROUTES.revealFile, 'POST', async (body) => { current.revealFile(body) }],
      [ANYWHERE_ACCOUNT_ROUTES.openConfig, 'POST', () => openProfileConfiguration(inner)],
      [ANYWHERE_ACCOUNT_ROUTES.custom, 'POST', body => current.setCustom(body)],
      [ANYWHERE_ACCOUNT_ROUTES.usage, 'GET', (_body, query) => current.usage(query)],
      [ANYWHERE_ACCOUNT_ROUTES.pricing, 'GET', () => current.landingPricing()],
    ]
    for (const [path, method, run] of routes) {
      inner.connection.fetch.register({
        path, methods: [method], requestBody: 'buffered',
        fetch: (request: Request) => act(request, run),
      })
    }
  })
  return { isSignedIn }
}
