/**
 * Anywhere account: sign in to Tokens Anywhere and use its models without setting up a provider (dsh-desktop#1583).
 * Tokens Anywhere is an OAuth 2.1 authorization server for DSH (anywhere-tokenhub docs/oauth-provider-design.md):
 * the Host opens its authorize page with PKCE, in DSH Next's built-in window where the Desktop serves one, the user
 * signs in there with an Agents Anywhere account, and the code comes back to a one-shot listener on 127.0.0.1. With
 * the tokens the Host asks for the grant's own `dsh-next` key, writes the gateway as `llm-pi-ai` provider routes, and
 * keeps the refresh token sealed by the OS credential store for the balance, usage and key updates. Shared by the
 * Host and the renderer, so this module imports nothing.
 */

/** Host routes; GET reads, POST acts with a JSON body. */
export const ANYWHERE_ACCOUNT_ROUTES = {
  state: '/api/tokens-anywhere/state',
  signIn: '/api/tokens-anywhere/sign-in',
  cancel: '/api/tokens-anywhere/cancel',
  signOut: '/api/tokens-anywhere/sign-out',
  refresh: '/api/tokens-anywhere/refresh',
  /**
   * POST `{ id, enabled?, name? }` switches one model on or off in the model picker or renames it; `{ family, enabled }`
   * switches a whole family.
   */
  model: '/api/tokens-anywhere/model',
  /** POST: forget those switches and names. */
  resetModels: '/api/tokens-anywhere/models/reset',
  /** POST `{ enabled }`: whether the routes are the user's, as an edit in Settings → Models the list cannot express makes them; off puts Tokens Anywhere's back. */
  custom: '/api/tokens-anywhere/custom',
  /** GET with `days` (7 or 30): the account's usage by day and model, which the page sums up. */
  usage: '/api/tokens-anywhere/usage',
  /** GET reads public chat model prices for the signed-out landing page (cached by Host). */
  pricing: '/api/tokens-anywhere/pricing',
  /** GET reads where the page shows besides Settings; POST `{ sidebar?, autoSidebar?, conversation? }` changes it. */
  placement: '/api/tokens-anywhere/placement',
  /** POST `{ localCurrency }`: whether the page shows amounts in the local currency instead of US dollars; the account's own setting stays as it is. */
  currency: '/api/tokens-anywhere/currency',
  /** POST `{ storeKey?, writeModels?, geminiNative? }`: what the account writes into DSH's local files, and how. */
  local: '/api/tokens-anywhere/local',
  /** POST: the key's secret, for the clipboard. */
  copyKey: '/api/tokens-anywhere/key/copy',
  /** POST: give the key a new secret; the old one stops working at once. */
  rotateKey: '/api/tokens-anywhere/key/rotate',
  /** POST `{ file }`: show one of the account's local files in the file manager. */
  revealFile: '/api/tokens-anywhere/reveal',
  /** POST: open the active Profile's configuration, where the models are, as the Settings dialog's own button does. */
  openConfig: '/api/tokens-anywhere/config/open',
} as const

/** DSH's local files the account writes: the active Profile's configuration (model routes), and the credentials document (the key). */
export type AnywhereLocalFile = 'profile-config' | 'credentials'

/** What the account writes into DSH's local files, kept in the plugin's configuration. */
export interface AnywhereLocalState {
  /** The key is kept in the credentials document, where the model routes read it. */
  readonly storeKey: boolean
  /** The models are written into the active Profile's configuration; they need the stored key. */
  readonly writeModels: boolean
  /** Gemini models go through Google's own Gemini API rather than OpenAI Chat Completions. */
  readonly geminiNative: boolean
  /** Whether a configuration editor can save a change. */
  readonly writable: boolean
  /** Whether the shell can show the files in the file manager. */
  readonly revealFiles: boolean
}

/** Tri-state sidebar preference: `auto` follows sign-in, `shown` and `hidden` are explicit user choices. */
export type AnywhereSidebarPreference = 'auto' | 'shown' | 'hidden'

/** Where the page shows besides Settings, kept in the plugin's configuration. */
export interface AnywherePlacementState {
  readonly sidebar: boolean
  readonly conversation: boolean
  /** Whether a configuration editor can save a change. */
  readonly writable: boolean
  /** Underlying tri-state preference: `undefined` -> `'auto'`, `true` -> `'shown'`, `false` -> `'hidden'`. */
  readonly sidebarPreference?: AnywhereSidebarPreference
}

/** Tokens Anywhere international site: its sign-in and authorize pages, the console, its API and its gateway share this origin. */
export const TOKENS_ANYWHERE_ORIGIN = 'https://tokens-anywhere.com'
/** Tokens Anywhere China site: yuan billing and mainland China model lineup. */
export const TOKENS_ANYWHERE_CN_ORIGIN = 'https://tokens-anywhere.cn'
/** Agents Anywhere homepage. */
export const AGENTS_ANYWHERE_ORIGIN = 'https://www.agents-anywhere.com'

/** The two Tokens Anywhere editions offered before sign-in when no development override fixes a single origin. */
export type AnywhereEdition = 'cn' | 'global'

/** Production origin of each edition, in sign-in button order (international highlighted first). */
export const TOKENS_ANYWHERE_ORIGINS: Readonly<Record<AnywhereEdition, string>> = {
  global: TOKENS_ANYWHERE_ORIGIN,
  cn: TOKENS_ANYWHERE_CN_ORIGIN,
}

/** Editions offered at sign-in when no development override is set. */
export const ANYWHERE_EDITIONS: readonly AnywhereEdition[] = ['global', 'cn']

/** Whether an origin is one of the two official production Tokens Anywhere sites. */
export function isProductionTokensOrigin(origin: string): boolean {
  return origin === TOKENS_ANYWHERE_ORIGIN || origin === TOKENS_ANYWHERE_CN_ORIGIN
}

/**
 * Development override of Tokens Anywhere's origin, read by the Host at startup, such as a local web dev server
 * (`http://localhost:5173`, which proxies the API and needs `localhost` for its Secure cookies).
 */
export const TOKENS_ANYWHERE_URL_VARIABLE = 'DSH_NEXT_TOKENS_ANYWHERE_URL'

/** Maximum accepted length for a profile picture URL, aligned with Tokens Anywhere and Agents Anywhere. */
export const MAX_AVATAR_URL_LENGTH = 2_048

/**
 * Accept only clean HTTP(S) avatar URLs with no embedded credentials, whitespace or control characters.
 * Returns undefined for empty, relative, non-HTTP(S) or malformed values so the UI falls back to its default icon.
 */
export function sanitizeAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed.length > MAX_AVATAR_URL_LENGTH || /[\s\u0000-\u001f\u007f]/u.test(trimmed)) return undefined
  try {
    const parsed = new URL(trimmed)
    if (parsed.username !== '' || parsed.password !== '') return undefined
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? trimmed : undefined
  } catch {
    return undefined
  }
}

/**
 * Normalized development override origin when `override` is HTTPS or HTTP on this computer; undefined otherwise.
 * Tokens and the key travel to this origin, so nothing else is accepted.
 * @param override - the development variable's value, if set.
 */
export function tokensAnywhereOverride(override: string | undefined): string | undefined {
  if (override === undefined || override.trim() === '') return undefined
  let url: URL
  try {
    url = new URL(override.trim())
  } catch {
    return undefined
  }
  if (url.username !== '' || url.password !== '') return undefined
  const local = url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1')
  return url.protocol === 'https:' || local ? url.origin : undefined
}

/**
 * The Tokens Anywhere origin to use: an override that is HTTPS, or HTTP on this computer, else the international site.
 * @param override - the development variable's value, if set.
 */
export function tokensAnywhereOrigin(override: string | undefined): string {
  return tokensAnywhereOverride(override) ?? TOKENS_ANYWHERE_ORIGIN
}

/**
 * Provider routes the account writes into the `llm-pi-ai` entry, one per model vendor so the model picker groups them
 * that way, and the credential reference they read. DeepSeek and GPT go through OpenAI Chat Completions
 * (dsh-desktop#1583), and Claude through Anthropic Messages, the only protocol Tokens Anywhere serves it with. Gemini
 * goes through Chat Completions too, as Tokens Anywhere's own DeepSeek Harness guide sets it up, or, where the account's
 * setting asks, through Google's Gemini API, which `llm-pi-ai` takes on a hand-declared route since dsh 0.2.2-rc.2.
 * GLM, Kimi and Grok go through Chat Completions as well, and MiniMax through Anthropic Messages, the protocol pi-ai's
 * catalog sets MiniMax up with, as its Chat Completions writes the thinking into the reply. A vendor the account does
 * not know yet gets a route of its own as well ({@link anywhereRouteId}), and models no provider is named for share
 * Chat Completions under the plain id. pi-ai 1.4 sends Gemini 4 models the thinking level they require, not a
 * thinking budget.
 */
export const ANYWHERE_ROUTE_IDS = {
  deepseek: 'tokens-anywhere-deepseek',
  claude: 'tokens-anywhere-claude',
  gpt: 'tokens-anywhere-gpt',
  gemini: 'tokens-anywhere-gemini',
  minimax: 'tokens-anywhere-minimax',
  glm: 'tokens-anywhere-glm',
  kimi: 'tokens-anywhere-kimi',
  grok: 'tokens-anywhere-grok',
  other: 'tokens-anywhere',
} as const satisfies Record<KnownModelFamily | 'other', string>
/** Routes an earlier build wrote, removed whenever the routes are rewritten. */
export const RETIRED_ROUTE_IDS: readonly string[] = ['tokens-anywhere-openai']
export const ANYWHERE_API_KEY_REF = 'TOKENS_ANYWHERE_API_KEY'

/** A table's own entry for a key that may come from Tokens Anywhere, never one an object inherits. */
function own<T>(table: Readonly<Partial<Record<string, T>>>, key: string): T | undefined {
  return Object.hasOwn(table, key) ? table[key] : undefined
}

/** The route of a family: a known vendor's above, `tokens-anywhere-<family>` for any other provider's. */
export function anywhereRouteId(family: AnywhereModelFamily): string {
  return own<string>(ANYWHERE_ROUTE_IDS, family) ?? `${ANYWHERE_ROUTE_IDS.other}-${family}`
}

/**
 * Whether an `llm-pi-ai` provider is one of the account's routes: a known vendor's or a retired id, or a route under
 * the account's prefix that reads the account's key, as every route it writes does. A provider the user added under a
 * similar id reads another key, so it stays theirs.
 */
export function isAnywhereRoute(id: string, route: { readonly apiKeyEnv?: unknown } | undefined): boolean {
  if ((Object.values(ANYWHERE_ROUTE_IDS) as string[]).includes(id) || RETIRED_ROUTE_IDS.includes(id)) return true
  return id.startsWith(`${ANYWHERE_ROUTE_IDS.other}-`) && route?.apiKeyEnv === ANYWHERE_API_KEY_REF
}

/** Sign-in progress, like the official DeepSeek account's attempt phases. */
export type AnywhereSignInPhase =
  | 'idle'
  | 'waiting-browser'
  | 'exchanging'
  | 'configuring'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'expired'

/** Failure kinds the page explains in its own language. */
export type AnywhereErrorCode =
  | 'network' | 'server' | 'rejected' | 'session-ended' | 'denied' | 'cancelled' | 'expired' | 'busy'
  | 'no-models' | 'no-catalog' | 'unknown-model' | 'failed'

/** A failure as the page shows it; `detail` is Tokens Anywhere's own wording, if any. */
export interface AnywhereProblem {
  readonly code: AnywhereErrorCode
  readonly detail?: string
}

/** The vendors the account knows, in display order, under DSH's names for them: Claude is Anthropic's, GPT OpenAI's. */
export const KNOWN_MODEL_FAMILIES = ['deepseek', 'claude', 'gpt', 'gemini', 'minimax', 'glm', 'kimi', 'grok'] as const
export type KnownModelFamily = typeof KNOWN_MODEL_FAMILIES[number]

/**
 * A model family, as the page groups models and the routes split them: a vendor the account knows, any other provider
 * Tokens Anywhere names under that provider's id, or `other` for models no provider is named for.
 */
export type AnywhereModelFamily = string

function isKnownFamily(family: AnywhereModelFamily): family is KnownModelFamily {
  return (KNOWN_MODEL_FAMILIES as readonly string[]).includes(family)
}

/** Providers Tokens Anywhere names (`GET /api/v1/status`, the price list, `owned_by`) that DSH calls by a model's name. */
const RENAMED_PROVIDERS: Readonly<Record<string, KnownModelFamily>> = { anthropic: 'claude', openai: 'gpt' }

/**
 * The family of a provider Tokens Anywhere names: a known vendor under DSH's name, any other under its own id,
 * lowercased with anything but letters and digits made a dash, so it can name a route. Undefined for no usable id.
 */
export function anywhereProviderFamily(provider: string): AnywhereModelFamily | undefined {
  const id = provider.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  if (id === '' || id === 'other') return undefined
  return own(RENAMED_PROVIDERS, id) ?? id
}

/** Families in display order: the known vendors in theirs, then any other provider by id, then `other`. */
export function compareFamilies(a: AnywhereModelFamily, b: AnywhereModelFamily): number {
  const rank = (family: AnywhereModelFamily): number => family === 'other' ? KNOWN_MODEL_FAMILIES.length + 1
    : isKnownFamily(family) ? KNOWN_MODEL_FAMILIES.indexOf(family) : KNOWN_MODEL_FAMILIES.length
  return rank(a) - rank(b) || a.localeCompare(b)
}

const FAMILY_NAMES: Readonly<Record<KnownModelFamily, string>> = {
  deepseek: 'DeepSeek', claude: 'Claude', gpt: 'GPT', gemini: 'Gemini', minimax: 'MiniMax', glm: 'GLM', kimi: 'Kimi', grok: 'Grok',
}

/** A family's name on the page and on its route: DSH's for a known vendor, Tokens Anywhere's provider name for another, else its id capitalized. */
export function anywhereFamilyName(family: AnywhereModelFamily, providerNames?: Readonly<Record<string, string>>): string {
  return own(FAMILY_NAMES, family)
    ?? (providerNames === undefined ? undefined : own(providerNames, family))
    ?? `${family.charAt(0).toUpperCase()}${family.slice(1)}`
}

/** Display names of unknown providers from `GET /api/v1/providers`, keyed by normalized family id. */
export function providerDisplayNames(body: unknown): Record<string, string> {
  const items = (body as { items?: unknown } | undefined)?.items
  if (!Array.isArray(items)) return {}
  const names: Record<string, string> = {}
  for (const item of items as { id?: unknown; name?: unknown }[]) {
    if (typeof item?.id !== 'string' || typeof item?.name !== 'string') continue
    const family = anywhereProviderFamily(item.id)
    const name = item.name.trim()
    if (family !== undefined && !isKnownFamily(family) && name !== '') names[family] = name
  }
  return names
}

/** The protocol of a route, as `llm-pi-ai` names it. */
export type AnywhereRouteApi = 'anthropic-messages' | 'google-generative-ai' | 'openai-completions'

/** Preferred protocols for each known vendor, first choice first; a family falls back only when no model answers its preferred protocol. */
function familyApiPreference(family: AnywhereModelFamily, geminiNative: boolean): readonly AnywhereRouteApi[] {
  switch (family) {
    case 'claude': return ['anthropic-messages']
    case 'minimax': return ['anthropic-messages', 'openai-completions']
    case 'gemini': return geminiNative ? ['google-generative-ai', 'openai-completions'] : ['openai-completions', 'google-generative-ai']
    case 'deepseek':
    case 'glm':
    case 'kimi': return ['openai-completions', 'anthropic-messages']
    case 'gpt':
    case 'grok': return ['openai-completions']
    default: return ['openai-completions', 'anthropic-messages', 'google-generative-ai']
  }
}

/** One model Tokens Anywhere offers the key, as the page lists it. */
export interface AnywhereModelView {
  readonly id: string
  /** The name shown in the model picker: the user's own, else Tokens Anywhere's. */
  readonly name: string
  /** Tokens Anywhere's name, for going back from a rename. */
  readonly defaultName: string
  readonly family: AnywhereModelFamily
  /** The route serving it; absent for a model listed where none of our routes can call it. */
  readonly route?: string
  /** The protocol its family's route speaks; absent where no protocol a route speaks reaches the family. */
  readonly api?: AnywhereRouteApi
  /** Offered in the model picker. */
  readonly enabled: boolean
  readonly contextWindow?: number
  readonly maxTokens?: number
  readonly vision: boolean
  /** Thinking levels the picker offers, weakest first, `off` first where thinking can be turned off; empty for a model that does not think. */
  readonly thinking: readonly string[]
}

/** The user's switches and names on Tokens Anywhere's list, kept across refreshes and sign-outs. */
export interface AnywhereModelOverrides {
  /** Models left out of the model picker. */
  readonly hidden: readonly string[]
  /** Display names by model id. */
  readonly names: Readonly<Record<string, string>>
  /** Families switched off as a whole: models Tokens Anywhere adds to them later stay off too. */
  readonly hiddenFamilies?: readonly string[]
}

/** One model our routes offer right now, whoever configured them. */
export interface AnywhereOfferedModel {
  readonly route: string
  readonly id: string
  readonly name: string
  /** Thinking levels it offers, weakest first; empty for a model that does not think. */
  readonly thinking: readonly string[]
}

/** Summary of differences detected on Tokens Anywhere compared to the currently loaded model list. */
export interface AnywhereModelsUpdate {
  /** Number of newly offered models on Tokens Anywhere. */
  readonly added: number
  /** Number of models no longer offered by Tokens Anywhere. */
  readonly removed: number
  /** Number of existing models whose route, display name, limits, vision, or thinking levels changed. */
  readonly updated: number
  /** ISO timestamp when this update was first detected for the current difference. */
  readonly detectedAt: string
}

/** What the page renders; it never carries a token or key. */
export interface AnywhereAccountSnapshot {
  /** The Tokens Anywhere the page links to for the console and top-up, or the edition currently signing in. */
  readonly origin: string
  /** The editions offered before sign-in when no development override fixes a single origin. */
  readonly editions?: readonly AnywhereEdition[]
  /** Whether a signed-in production account can switch between the China and international sites. */
  readonly canSwitchEdition?: boolean
  /** What that Tokens Anywhere says of itself, once read: its currency and the providers it serves. */
  readonly site?: AnywhereSite
  readonly attempt?: {
    readonly id: string
    readonly phase: AnywhereSignInPhase
    readonly authorizeUrl?: string
    /** Whether the Desktop shell opened a built-in sign-in window for this attempt. */
    readonly openedInWindow?: boolean
    readonly error?: AnywhereProblem
  }
  readonly account?: {
    readonly displayName: string
    readonly email: string
    /** Sanitized HTTP(S) profile picture URL synced from Tokens Anywhere, if set. */
    readonly avatarUrl?: string
    readonly keyPrefix: string
    readonly connectedAt: string
    /** No usable refresh token: the models keep working; the balance and usage need a new sign-in. */
    readonly sessionEnded?: boolean
    /** The OS credential store is unavailable, so the refresh token lives only until the app quits. */
    readonly memoryOnly?: boolean
  }
  readonly balance?: {
    /** In the site's currency with six decimals, as are all of the page's amounts. */
    readonly available: string
    readonly held: string
    /** Promotional or trial credit balance in the site's currency, with six decimals. */
    readonly bonus?: string
    readonly checkedAt: string
  }
  /** Why the balance could not be read, while the account stays signed in. */
  readonly balanceError?: AnywhereProblem
  /** How the account shows money, while signed in. */
  readonly money?: AnywhereMoneyDisplay
  /** Every model Tokens Anywhere offers the key, absent until it was read once since the Host started. */
  readonly models?: readonly AnywhereModelView[]
  /** Why the model list could not be read. */
  readonly modelsError?: AnywhereProblem
  /** Changes detected on Tokens Anywhere that are waiting for the user to refresh and apply. */
  readonly modelsUpdate?: AnywhereModelsUpdate
  /** What the routes offer now, as the model picker lists them. */
  readonly offered?: readonly AnywhereOfferedModel[]
  /** The routes are the user's, edited in Settings → Models; Tokens Anywhere's list no longer changes them. */
  readonly custom?: boolean
  /** Custom routes differ from what Tokens Anywhere's list would write, so leaving custom configuration loses something. */
  readonly customEdited?: boolean
  /** Whether Gemini models are offered through both Chat Completions and Google's Gemini API, so the format switch can choose between them. */
  readonly geminiSwitchable?: boolean
  /** Why the account signed itself out, until the next sign-in. */
  readonly notice?: AnywhereProblem
  readonly local: AnywhereLocalState
}

/**
 * The currency a Tokens Anywhere keeps every amount in, fixed when it was set up: US dollars on the international site,
 * yuan on the China site (anywhere-tokenhub docs/deployment.md). One site never converts to the other.
 */
export type AnywhereCurrency = 'USD' | 'CNY'

/** What a Tokens Anywhere says of itself (`GET /api/v1/status`, with its public price list and `GET /api/v1/providers`). */
export interface AnywhereSite {
  /** Its currency; US dollars where it does not say, as every site did before the China site. */
  readonly currency: AnywhereCurrency
  /** The providers it serves that it prices a conversation model of, in its own order; absent where it does not say. */
  readonly providers?: readonly string[]
  /** Display names of providers this plugin does not know by name (`GET /api/v1/providers`), by normalized family id. */
  readonly providerNames?: Readonly<Record<string, string>>
}

/** One chat model row shown on the signed-out landing page's live price table. */
export interface AnywherePricedRow {
  readonly id: string
  readonly name: string
  readonly family: AnywhereModelFamily
  readonly provider: string
  readonly providerLabel: string
  readonly contextWindow?: number
  /** Lowest-tier input price per 1M tokens in the site's currency, as a decimal string. */
  readonly input: string
  /** Lowest-tier cached input price per 1M tokens (equals input when cacheRead is unset). */
  readonly cacheRead: string
  /** Lowest-tier output price per 1M tokens in the site's currency, as a decimal string. */
  readonly output: string
  /** True when the price varies by prompt length or time of day (marked with `*`). */
  readonly variable: boolean
  /** Official API lowest-tier input price per 1M tokens in the same currency, when known and strictly higher. */
  readonly officialInput?: string
  /** Official API lowest-tier cached input price per 1M tokens in the same currency, when known. */
  readonly officialCacheRead?: string
  /** Official API lowest-tier output price per 1M tokens in the same currency, when known and strictly higher. */
  readonly officialOutput?: string
  /** Rounded ratio of Tokens Anywhere's price to the official API price (e.g. `0.45` = 0.45× official), when cheaper. */
  readonly officialRatio?: number
}

/** Public chat model price list for the signed-out landing page (`GET /api/tokens-anywhere/pricing`). */
export interface AnywhereLandingPricing {
  readonly origin: string
  readonly currency: AnywhereCurrency
  readonly models: readonly AnywherePricedRow[]
}

/**
 * How Tokens Anywhere's console shows money (web/lib/currency.ts, web/lib/local-currency.ts): every amount is in the
 * site's currency. On the international site, whose amounts are US dollars, a reader whose language has a currency of
 * its own sees it beside them at the day's rate, display only, while local currency is on; the China site keeps yuan
 * and has no rates. The page shows one currency only: yuan for a Chinese reader while local currency is on, the site's
 * own currency otherwise.
 */
export interface AnywhereMoneyDisplay {
  /** The site's currency, the one every amount is in. */
  readonly currency: AnywhereCurrency
  /**
   * Whether local currency is on: the page's own choice, else the account's setting (`GET /api/v1/me/preferences`), else
   * off. Always off on a site that keeps yuan.
   */
  readonly localCurrency: boolean
  /** How many yuan a US dollar buys (`GET /api/v1/exchange-rates`); absent while there is no rate, and on the China site. */
  readonly cnyRate?: number
}

/** Usage ranges the page offers (`1`, `7`, `30`, `90`), plus `365` for the full-year heatmap window. */
export type AnywhereUsageRange = 1 | 7 | 30 | 90 | 365

/** Maximum Beijing calendar days accepted in a single Tokens Anywhere `/api/v1/usage/daily` request (`MaxUsageDays = 92`). */
export const MAX_USAGE_QUERY_DAYS = 92

/** Parse a `days` query parameter into a supported usage range; missing or unknown values default to `30`. */
export function parseAnywhereUsageRange(raw: string | null | undefined): AnywhereUsageRange {
  switch (raw) {
    case '1': return 1
    case '7': return 7
    case '90': return 90
    case '365': return 365
    default: return 30
  }
}

/** Split an ordered list of Beijing `YYYY-MM-DD` dates into contiguous chunks within {@link MAX_USAGE_QUERY_DAYS}. */
export function usageDateChunks(dates: readonly string[], maxDays = MAX_USAGE_QUERY_DAYS): { from: string; to: string }[] {
  if (dates.length === 0) return []
  const size = Math.max(1, Math.min(MAX_USAGE_QUERY_DAYS, Math.floor(maxDays)))
  const chunks: { from: string; to: string }[] = []
  for (let start = 0; start < dates.length; start += size) {
    const end = Math.min(dates.length - 1, start + size - 1)
    chunks.push({ from: dates[start]!, to: dates[end]! })
  }
  return chunks
}

/** Metric displayed by the daily trend chart and usage heatmap. */
export type AnywhereUsageMetric = 'amount' | 'tokens' | 'requests'

export interface AnywhereUsageTotals {
  readonly requests: number
  readonly inputTokens: number
  readonly outputTokens: number
  /** Cache reads and writes. */
  readonly cacheTokens: number
  /** Charged, in the site's currency with six decimals. */
  readonly amount: string
}

/** One Beijing day of summarized usage, with per-model breakdowns for spend, requests and tokens. */
export interface AnywhereUsageDay extends AnywhereUsageTotals {
  readonly date: string
  readonly byModel: Readonly<Record<string, string>>
  readonly byModelRequests: Readonly<Record<string, number>>
  readonly byModelTokens: Readonly<Record<string, number>>
}

/** The usage board's data, per Beijing day as Tokens Anywhere bills. */
export interface AnywhereUsage {
  readonly days: AnywhereUsageRange
  readonly from: string
  readonly to: string
  readonly totals: AnywhereUsageTotals
  /** Every day of the range, oldest first, days without use included, with its spend, requests and tokens per model. */
  readonly daily: readonly AnywhereUsageDay[]
  /** Per model, costliest first. */
  readonly models: readonly (AnywhereUsageTotals & { readonly model: string })[]
}

/** One row of Tokens Anywhere's `GET /api/v1/usage/daily?groupBy=model`. */
export interface TokensUsageRow {
  readonly date: string
  readonly model: string | null
  readonly requests: number
  readonly inputTokens: number
  readonly outputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWrite5mTokens: number
  readonly cacheWrite1hTokens: number
  readonly amountCharged: string
}

/** What the Host reads for a range. The page sums it up, for every model or a chosen one, without asking again. */
export interface AnywhereUsageRows {
  readonly days: AnywhereUsageRange
  /** Every date of the range, oldest first. */
  readonly dates: readonly string[]
  readonly rows: readonly TokensUsageRow[]
}

/** Slice the trailing `days` window from a wider {@link AnywhereUsageRows} payload without hitting the Host again. */
export function sliceAnywhereUsageRows(read: AnywhereUsageRows, days: AnywhereUsageRange): AnywhereUsageRows {
  if (read.dates.length <= days && read.days === days) return read
  const dates = read.dates.slice(-days)
  const allowed = new Set(dates)
  return {
    days,
    dates,
    rows: read.rows.filter(row => allowed.has(row.date)),
  }
}

/**
 * Trim leading zero-usage dates before the earliest active day for the "All" view, keeping every active day through
 * today so charts and daily averages reflect actual account history instead of empty pre-signup months.
 */
export function trimLeadingEmptyUsageRows(read: AnywhereUsageRows): AnywhereUsageRows {
  const activeDates = new Set<string>()
  for (const row of read.rows) {
    const tokens = row.inputTokens + row.outputTokens + row.cacheReadTokens + row.cacheWrite5mTokens + row.cacheWrite1hTokens
    if (row.requests > 0 || moneyUnits(row.amountCharged) > 0 || tokens > 0) activeDates.add(row.date)
  }
  const firstActive = read.dates.findIndex(date => activeDates.has(date))
  if (firstActive <= 0) return read
  const dates = read.dates.slice(firstActive)
  const allowed = new Set(dates)
  return {
    days: read.days,
    dates,
    rows: read.rows.filter(row => allowed.has(row.date)),
  }
}

const BEIJING_OFFSET_MS = 8 * 3_600_000

/**
 * The last `days` Beijing calendar dates up to `now`'s, oldest first.
 * @returns the dates and the range's ends in `YYYY-MM-DD`.
 */
export function beijingDates(days: number, now: Date): { from: string; to: string; dates: string[] } {
  const today = new Date(now.getTime() + BEIJING_OFFSET_MS)
  const dates: string[] = []
  for (let back = days - 1; back >= 0; back--) {
    dates.push(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - back)).toISOString().slice(0, 10))
  }
  return { from: dates[0]!, to: dates[dates.length - 1]!, dates }
}

/** Millionths of the site's currency, Tokens Anywhere's unit of money, so sums stay exact. */
export function moneyUnits(value: string): number {
  const match = /^(-)?(\d+)(?:\.(\d{1,6}))?$/u.exec(value.trim())
  if (match === null) return 0
  const units = Number(match[2]) * 1_000_000 + Number((match[3] ?? '').padEnd(6, '0'))
  return match[1] === undefined ? units : -units
}

/** Millionths as Tokens Anywhere writes an amount: whole units with six decimals. */
export function formatMoneyUnits(units: number): string {
  const sign = units < 0 ? '-' : ''
  const absolute = Math.abs(units)
  return `${sign}${Math.floor(absolute / 1_000_000)}.${String(absolute % 1_000_000).padStart(6, '0')}`
}

/**
 * Totals, daily series and per-model rows from Tokens Anywhere's daily usage.
 * @param usage - `groupBy=model` rows for the range and the range's dates.
 * @param only - this model alone, `''` for rows without a model; every model if undefined.
 */
export function summarizeAnywhereUsage({ days, dates, rows }: AnywhereUsageRows, only?: string): AnywhereUsage {
  interface Sum { requests: number; inputTokens: number; outputTokens: number; cacheTokens: number; units: number }
  const empty = (): Sum => ({ requests: 0, inputTokens: 0, outputTokens: 0, cacheTokens: 0, units: 0 })
  const add = (sum: Sum, row: TokensUsageRow): void => {
    sum.requests += row.requests
    sum.inputTokens += row.inputTokens
    sum.outputTokens += row.outputTokens
    sum.cacheTokens += row.cacheReadTokens + row.cacheWrite5mTokens + row.cacheWrite1hTokens
    sum.units += moneyUnits(row.amountCharged)
  }
  const done = ({ units, ...rest }: Sum): AnywhereUsageTotals => ({ ...rest, amount: formatMoneyUnits(units) })
  const total = empty()
  const byDate = new Map(dates.map(date => [date, empty()]))
  const byDateModel = new Map(dates.map(date => [date, new Map<string, number>()]))
  const byDateModelRequests = new Map(dates.map(date => [date, new Map<string, number>()]))
  const byDateModelTokens = new Map(dates.map(date => [date, new Map<string, number>()]))
  const byModel = new Map<string, Sum>()
  for (const row of rows) {
    const day = byDate.get(row.date)
    if (day === undefined) continue
    const model = row.model ?? ''
    if (only !== undefined && model !== only) continue
    add(day, row)
    const spent = byDateModel.get(row.date)!
    spent.set(model, (spent.get(model) ?? 0) + moneyUnits(row.amountCharged))
    const reqs = byDateModelRequests.get(row.date)!
    reqs.set(model, (reqs.get(model) ?? 0) + row.requests)
    const toks = byDateModelTokens.get(row.date)!
    const rowTokens = row.inputTokens + row.outputTokens + row.cacheReadTokens + row.cacheWrite5mTokens + row.cacheWrite1hTokens
    toks.set(model, (toks.get(model) ?? 0) + rowTokens)
    add(total, row)
    const sum = byModel.get(model) ?? empty()
    add(sum, row)
    byModel.set(model, sum)
  }
  return {
    days, from: dates[0] ?? '', to: dates[dates.length - 1] ?? '', totals: done(total),
    daily: dates.map(date => ({
      date, ...done(byDate.get(date)!),
      byModel: Object.fromEntries([...byDateModel.get(date)!].map(([model, units]) => [model, formatMoneyUnits(units)])),
      byModelRequests: Object.fromEntries(byDateModelRequests.get(date)!),
      byModelTokens: Object.fromEntries(byDateModelTokens.get(date)!),
    })),
    models: [...byModel.entries()].sort(([a, x], [b, y]) => y.units - x.units || y.requests - x.requests || a.localeCompare(b))
      .map(([model, sum]) => ({ model, ...done(sum) })),
  }
}

/** Total tokens across input, output and cache for a usage summary. */
export function totalUsageTokens(totals: AnywhereUsageTotals): number {
  return totals.inputTokens + totals.outputTokens + totals.cacheTokens
}

/** Integer-safe numeric intensity value of a day for a given metric (spend in millionths of the site's currency). */
export function usageDayMetricValue(day: AnywhereUsageTotals, metric: AnywhereUsageMetric): number {
  switch (metric) {
    case 'amount': return moneyUnits(day.amount)
    case 'tokens': return totalUsageTokens(day)
    case 'requests': return day.requests
  }
}

/** Whether a day had any recorded usage (requests, spend or tokens). */
export function isActiveUsageDay(day: AnywhereUsageTotals): boolean {
  return day.requests > 0 || moneyUnits(day.amount) > 0 || totalUsageTokens(day) > 0
}

/** Activity and daily-average statistics across an ordered daily series (oldest first). */
export interface AnywhereActivityStats {
  readonly totalDays: number
  readonly activeDays: number
  readonly longestStreak: number
  /** Consecutive active days ending on today, or on yesterday if today has no usage yet. */
  readonly currentStreak: number
  readonly dailyAverageAmount: string
  readonly activeAverageAmount: string
  readonly dailyAverageRequests: number
  readonly dailyAverageTokens: number
  readonly peakDate: string | undefined
  readonly peakAmount: string
  readonly peakRequests: number
  readonly peakTokens: number
}

/** Compute activity, streak, daily average and peak metrics for an ordered daily usage series. */
export function summarizeAnywhereActivity(daily: readonly AnywhereUsageDay[]): AnywhereActivityStats {
  const totalDays = daily.length
  let activeDays = 0
  let longestStreak = 0
  let run = 0
  let totalUnits = 0
  let totalRequests = 0
  let totalTokens = 0
  let peakDate: string | undefined
  let peakUnits = 0
  let peakRequests = 0
  let peakTokens = 0

  for (const day of daily) {
    const units = moneyUnits(day.amount)
    const tokens = totalUsageTokens(day)
    totalUnits += units
    totalRequests += day.requests
    totalTokens += tokens
    if (isActiveUsageDay(day)) {
      activeDays += 1
      run += 1
      if (run > longestStreak) longestStreak = run
    } else {
      run = 0
    }
    if (units > peakUnits || (peakDate === undefined && isActiveUsageDay(day))) {
      peakUnits = units
      peakDate = day.date
    }
    if (day.requests > peakRequests) peakRequests = day.requests
    if (tokens > peakTokens) peakTokens = tokens
  }

  let currentStreak = 0
  if (totalDays > 0) {
    let cursor = totalDays - 1
    if (!isActiveUsageDay(daily[cursor]!) && cursor > 0 && isActiveUsageDay(daily[cursor - 1]!)) {
      cursor -= 1
    }
    while (cursor >= 0 && isActiveUsageDay(daily[cursor]!)) {
      currentStreak += 1
      cursor -= 1
    }
  }

  return {
    totalDays,
    activeDays,
    longestStreak,
    currentStreak,
    dailyAverageAmount: formatMoneyUnits(totalDays > 0 ? Math.round(totalUnits / totalDays) : 0),
    activeAverageAmount: formatMoneyUnits(activeDays > 0 ? Math.round(totalUnits / activeDays) : 0),
    dailyAverageRequests: totalDays > 0 ? totalRequests / totalDays : 0,
    dailyAverageTokens: totalDays > 0 ? Math.round(totalTokens / totalDays) : 0,
    peakDate,
    peakAmount: formatMoneyUnits(peakUnits),
    peakRequests,
    peakTokens,
  }
}

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4

/**
 * Bucket non-negative daily metric values into 5 heatmap levels (`0` for empty, `1..4` for active).
 * Uses quartile thresholds when 4+ active days exist so one outlier spike never flattens normal activity.
 */
export function usageHeatmapLevels(values: readonly number[]): HeatmapLevel[] {
  const positive = values.filter(value => value > 0).sort((a, b) => a - b)
  if (positive.length === 0) return values.map(() => 0)
  const max = positive[positive.length - 1]!
  if (positive.length < 4 || positive[0] === max) {
    return values.map((value) => {
      if (value <= 0) return 0
      const ratio = value / max
      if (ratio <= 0.25) return 1
      if (ratio <= 0.5) return 2
      if (ratio <= 0.75) return 3
      return 4
    })
  }
  const quantile = (p: number): number => positive[Math.min(positive.length - 1, Math.floor((positive.length - 1) * p))]!
  const q1 = quantile(0.25)
  const q2 = quantile(0.5)
  const q3 = quantile(0.75)
  return values.map((value) => {
    if (value <= 0) return 0
    if (value <= q1) return 1
    if (value <= q2) return 2
    if (value <= q3) return 3
    return 4
  })
}

export interface HeatmapCell {
  readonly day: AnywhereUsageDay
  readonly level: HeatmapLevel
  readonly value: number
  /** Monday = 0 .. Sunday = 6. */
  readonly weekday: number
  readonly column: number
  readonly isToday: boolean
}

export interface HeatmapMonthLabel {
  readonly column: number
  readonly year: number
  /** 1-based calendar month (1..12). */
  readonly month: number
}

export interface UsageHeatmapGrid {
  readonly columns: readonly (readonly (HeatmapCell | undefined)[])[]
  readonly monthLabels: readonly HeatmapMonthLabel[]
  readonly cells: readonly HeatmapCell[]
}

/** ISO weekday index (Monday = 0 .. Sunday = 6) for a `YYYY-MM-DD` Beijing calendar date. */
function isoWeekday(date: string): number {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay()
  return (day + 6) % 7
}

/** Build a Monday-through-Sunday calendar heatmap matrix from an ordered daily series (oldest first). */
export function buildUsageHeatmapGrid(daily: readonly AnywhereUsageDay[], metric: AnywhereUsageMetric): UsageHeatmapGrid {
  if (daily.length === 0) return { columns: [], monthLabels: [], cells: [] }
  const values = daily.map(day => usageDayMetricValue(day, metric))
  const levels = usageHeatmapLevels(values)
  const leading = isoWeekday(daily[0]!.date)
  const totalSlots = leading + daily.length
  const columnCount = Math.ceil(totalSlots / 7)
  const columns: (HeatmapCell | undefined)[][] = Array.from({ length: columnCount }, () => Array<HeatmapCell | undefined>(7).fill(undefined))
  const cells: HeatmapCell[] = []
  const monthLabels: HeatmapMonthLabel[] = []
  let lastMonthKey = ''

  for (let index = 0; index < daily.length; index++) {
    const day = daily[index]!
    const slot = leading + index
    const column = Math.floor(slot / 7)
    const weekday = slot % 7
    const cell: HeatmapCell = {
      day,
      level: levels[index]!,
      value: values[index]!,
      weekday,
      column,
      isToday: index === daily.length - 1,
    }
    columns[column]![weekday] = cell
    cells.push(cell)

    const year = Number(day.date.slice(0, 4))
    const month = Number(day.date.slice(5, 7))
    const monthKey = `${year}-${month}`
    if (monthKey !== lastMonthKey) {
      const prev = monthLabels[monthLabels.length - 1]
      if (prev === undefined) {
        monthLabels.push({ column, year, month })
      } else if (monthLabels.length === 1 && prev.column === 0 && column <= 2) {
        // Replace a narrow partial leading month at column 0 so the first full month (e.g. Jan) is never skipped.
        monthLabels[0] = { column, year, month }
      } else if (column - prev.column >= 3) {
        monthLabels.push({ column, year, month })
      }
      lastMonthKey = monthKey
    }
  }

  return { columns, monthLabels, cells }
}

/** One model of Tokens Anywhere's public price list (`GET /api/v1/pricing`). */
export interface TokensPricedModel {
  readonly model: string
  readonly provider: string
  readonly maxOutputTokens?: number | null
  /** Set for a video model, priced by the second of video instead of by the token. */
  readonly video?: unknown
  /** Endpoints this group serves the model through; absent on releases before upstream-decided formats. */
  readonly endpoints?: unknown
}

/** One model of `GET /v1/models` in OpenAI's form; since November 2026 it also names the endpoints that reach it. */
export interface TokensListedModel {
  readonly id?: unknown
  /** The model's provider, as the price list names it. */
  readonly owned_by?: unknown
  readonly endpoints?: unknown
}

/** Endpoints Tokens Anywhere names that hold a conversation, as DSH's routes do. */
const CONVERSATION_ENDPOINTS: readonly string[] = ['chat_completions', 'responses', 'messages', 'generate_content']

/** The endpoint types the list names for a model; undefined where it names none, as releases before November 2026. */
export function listedEndpointTypes(item: TokensListedModel): string[] | undefined {
  if (!Array.isArray(item?.endpoints)) return undefined
  return item.endpoints.flatMap((endpoint: { type?: unknown } | null) => typeof endpoint?.type === 'string' ? [endpoint.type] : [])
}

/**
 * Models DSH leaves out of everything it lists: those that hold no conversation. Tokens Anywhere names each model's
 * endpoints, and a video or embeddings model has only its own (video tasks, embeddings), so a model is left out where
 * the list names endpoints for it but none that holds a conversation. A list without endpoints, as releases before
 * November 2026 answer, leaves it to the price list, which prices video models by the second of video.
 * @param listed - `GET /v1/models` in OpenAI's form.
 */
export function nonChatModelIds(listed: readonly TokensListedModel[], priced: readonly TokensPricedModel[]): Set<string> {
  const ids = new Set<string>()
  for (const item of listed) {
    const types = listedEndpointTypes(item)
    if (typeof item?.id === 'string' && types !== undefined && !types.some(type => CONVERSATION_ENDPOINTS.includes(type))) ids.add(item.id)
  }
  for (const item of priced) {
    if (item.video !== undefined && item.video !== null) ids.add(item.model)
  }
  return ids
}

/** The models of a price list's default group, which keys start in, else of its first; undefined for no price list. */
export function defaultPricedModels(pricing: unknown): TokensPricedModel[] | undefined {
  const groups = (pricing as { groups?: unknown } | undefined)?.groups
  if (!Array.isArray(groups)) return undefined
  const group = (groups as { name?: unknown; models?: unknown }[]).find(item => item?.name === 'default') ?? groups[0] as { models?: unknown } | undefined
  return Array.isArray(group?.models) ? group.models as TokensPricedModel[] : undefined
}

/**
 * The providers a price list has a conversation model of: when the price list names each model's served endpoints, a
 * model counts only if one of them holds a conversation; earlier releases without `endpoints` leave out video models.
 */
export function conversationProviders(priced: readonly TokensPricedModel[]): Set<string> {
  return new Set(priced.flatMap((item) => {
    if (typeof item?.provider !== 'string') return []
    if (Array.isArray(item.endpoints)) {
      return item.endpoints.some(endpoint => typeof endpoint === 'string' && CONVERSATION_ENDPOINTS.includes(endpoint)) ? [item.provider] : []
    }
    return item.video === undefined || item.video === null ? [item.provider] : []
  }))
}

/** Display facts Tokens Anywhere keeps per model. */
export interface TokensModelProfile {
  readonly displayName?: string
  readonly contextWindow?: number | null
  readonly capabilities?: readonly string[]
}

interface RawPriceTier {
  readonly input?: unknown
  readonly output?: unknown
  readonly cacheRead?: unknown
}

function numericPrice(value: unknown): number | undefined {
  if (typeof value !== 'string' || value.trim() === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
}

function rawProviderLabels(body: unknown): Record<string, string> {
  const items = (body as { items?: unknown } | undefined)?.items
  if (!Array.isArray(items)) return {}
  const labels: Record<string, string> = {}
  for (const item of items as { id?: unknown; name?: unknown }[]) {
    if (typeof item?.id !== 'string' || typeof item?.name !== 'string') continue
    const family = anywhereProviderFamily(item.id)
    const name = item.name.trim()
    if (family !== undefined && name !== '') labels[family] = name
  }
  return labels
}

/** Official API list prices per 1M tokens (base/lowest tier) for live comparison on the landing page. */
export interface OfficialModelPrice {
  readonly input: string
  readonly output: string
  readonly cacheRead?: string
}

/**
 * Published China-site official API list prices per 1M tokens (CNY) for live comparison on the landing page.
 */
export const OFFICIAL_MODEL_PRICES: Readonly<Record<string, OfficialModelPrice>> = {
  // DeepSeek (off-peak CNY list; peak is 2/0.04/8 at the same 45% ratio)
  'deepseek-flash': { input: '1', cacheRead: '0.02', output: '4' },
  // MiniMax
  'MiniMax-M4': { input: '5', cacheRead: '0.3', output: '20' },
  'MiniMax-M3': { input: '2.1', cacheRead: '0.42', output: '8.4' },
  'MiniMax-M3.1-Flash': { input: '1', cacheRead: '0.1', output: '4' },
  // Zhipu GLM
  'glm-5.3-flash': { input: '0.8', cacheRead: '0.23', output: '2.8' },
  // Moonshot Kimi
  'kimi-k3.1-pro': { input: '13', cacheRead: '1.3', output: '68' },
}

/**
 * Compare a China-site model's live Tokens Anywhere CNY input/output rates against its official CNY list price.
 * Returns undefined when currency is not CNY, when no official rate is known, or when the rounded ratio is not strictly below `1.00`.
 */
export function officialPriceComparison(
  modelId: string,
  input: string,
  output: string,
  currency: AnywhereCurrency = 'CNY',
): Pick<AnywherePricedRow, 'officialInput' | 'officialCacheRead' | 'officialOutput' | 'officialRatio'> | undefined {
  if (currency !== 'CNY') return undefined
  const official = own(OFFICIAL_MODEL_PRICES, modelId)
  if (official === undefined) return undefined
  const inputNum = numericPrice(input)
  const outputNum = numericPrice(output)
  const refInputNum = numericPrice(official.input)
  const refOutputNum = numericPrice(official.output)
  if (
    inputNum === undefined || outputNum === undefined || refInputNum === undefined || refOutputNum === undefined
    || !(inputNum > 0 && outputNum > 0 && refInputNum > 0 && refOutputNum > 0)
  ) {
    return undefined
  }
  const ratio = (inputNum / refInputNum + outputNum / refOutputNum) / 2
  const rounded = Math.round(ratio * 100) / 100
  if (!(rounded > 0 && rounded < 1)) return undefined
  return {
    officialInput: official.input,
    ...(official.cacheRead === undefined ? {} : { officialCacheRead: official.cacheRead }),
    officialOutput: official.output,
    officialRatio: rounded,
  }
}

/**
 * Conversation models and their lowest-tier prices from Tokens Anywhere's public `GET /api/v1/pricing` (and optional
 * `GET /api/v1/providers`), formatted for the signed-out landing page. Video and non-conversation models are excluded.
 * When `currency` is supplied, models with known official list prices also include official comparison fields.
 */
export function landingPricedModels(
  pricing: unknown,
  providersBody?: unknown,
  currency?: AnywhereCurrency,
): AnywherePricedRow[] {
  const priced = defaultPricedModels(pricing)
  if (priced === undefined) return []
  const rawProfiles = (pricing as { profiles?: unknown } | undefined)?.profiles
  const profiles = typeof rawProfiles === 'object' && rawProfiles !== null
    ? rawProfiles as Readonly<Record<string, TokensModelProfile | undefined>>
    : {}
  const rawFeatured = (pricing as { featured?: unknown } | undefined)?.featured
  const featuredOrder = new Map<string, number>()
  if (Array.isArray(rawFeatured)) {
    rawFeatured.forEach((entry: { model?: unknown }, index) => {
      if (typeof entry?.model === 'string' && !featuredOrder.has(entry.model)) featuredOrder.set(entry.model, index)
    })
  }
  const providerLabels = rawProviderLabels(providersBody)
  const unknownNames = providerDisplayNames(providersBody)
  const rows: AnywherePricedRow[] = []
  for (const item of priced) {
    if (typeof item?.model !== 'string' || item.model.trim() === '') continue
    if (Array.isArray(item.endpoints)) {
      if (!item.endpoints.some(endpoint => typeof endpoint === 'string' && CONVERSATION_ENDPOINTS.includes(endpoint))) continue
    } else if (item.video !== undefined && item.video !== null) {
      continue
    }
    const raw = item as TokensPricedModel & {
      readonly tiers?: unknown
      readonly schedule?: { readonly periods?: unknown } | null
    }
    const baseTiers = Array.isArray(raw.tiers) ? raw.tiers as RawPriceTier[] : []
    const periods = Array.isArray(raw.schedule?.periods)
      ? raw.schedule!.periods as { readonly tiers?: unknown }[]
      : []
    const tierLists: RawPriceTier[][] = [
      ...(baseTiers.length > 0 ? [baseTiers] : []),
      ...periods.flatMap(period => Array.isArray(period?.tiers) && period.tiers.length > 0 ? [period.tiers as RawPriceTier[]] : []),
    ]
    let best: { input: string; output: string; cacheRead: string; inputNum: number; outputNum: number } | undefined
    for (const tiers of tierLists) {
      const first = tiers[0]
      const inputNum = numericPrice(first?.input)
      const outputNum = numericPrice(first?.output)
      if (inputNum === undefined || outputNum === undefined) continue
      const input = String(first!.input).trim()
      const output = String(first!.output).trim()
      const cacheNum = numericPrice(first?.cacheRead)
      const cacheRead = cacheNum === undefined ? input : String(first!.cacheRead).trim()
      if (best === undefined || inputNum < best.inputNum || (inputNum === best.inputNum && outputNum < best.outputNum)) {
        best = { input, output, cacheRead, inputNum, outputNum }
      }
    }
    if (best === undefined) continue
    const provider = typeof item.provider === 'string' ? item.provider : ''
    const family = anywhereModelFamily(provider, item.model)
    const profile = own(profiles, item.model)
    const name = typeof profile?.displayName === 'string' && profile.displayName.trim() !== '' ? profile.displayName.trim() : item.model
    const contextWindow = typeof profile?.contextWindow === 'number' && Number.isFinite(profile.contextWindow) && profile.contextWindow > 0
      ? profile.contextWindow
      : undefined
    const providerLabel = own(providerLabels, family) ?? anywhereFamilyName(family, unknownNames)
    const variable = baseTiers.length > 1 || periods.length > 0
    const official = currency === undefined ? undefined : officialPriceComparison(item.model, best.input, best.output, currency)
    rows.push({
      id: item.model,
      name,
      family,
      provider,
      providerLabel,
      ...(contextWindow === undefined ? {} : { contextWindow }),
      input: best.input,
      cacheRead: best.cacheRead,
      output: best.output,
      variable,
      ...(official ?? {}),
    })
  }
  return rows.sort((a, b) => {
    const familyCmp = compareFamilies(a.family, b.family)
    if (familyCmp !== 0) return familyCmp
    const fa = featuredOrder.get(a.id) ?? Number.MAX_SAFE_INTEGER
    const fb = featuredOrder.get(b.id) ?? Number.MAX_SAFE_INTEGER
    return fa - fb || a.name.localeCompare(b.name)
  })
}

/** Levels pi-ai knows, weakest first. */
const THINKING_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const
type ThinkingLevel = typeof THINKING_LEVELS[number]

/** A model's thinking as pi-ai's catalog writes it: a string is the wire value, null an unsupported level. */
type CatalogThinking = Partial<Record<ThinkingLevel, string | null>>

/** Gemini's `thinkingLevel` values in pi-ai's catalog: the flash models', and those of the models without `minimal`. */
const GEMINI_LEVELS: CatalogThinking = { off: null, minimal: 'minimal', low: 'low', medium: 'medium', high: 'high', xhigh: null, max: null }
const GEMINI_CORE_LEVELS: CatalogThinking = { ...GEMINI_LEVELS, minimal: null }

/** GLM's reasoning efforts in pi-ai's catalog: 5.2 can turn thinking off, 5.3 adds a low effort instead. */
const GLM_52_LEVELS: CatalogThinking = { off: 'none', minimal: null, low: null, medium: null, high: 'high', xhigh: null, max: 'max' }
const GLM_53_LEVELS: CatalogThinking = { off: null, minimal: null, low: 'low', medium: null, high: 'high', xhigh: null, max: 'max' }
/** GPT's reasoning efforts in pi-ai's catalog: models that accept `none` to turn thinking off, and models that always think. */
const GPT_OPTIONAL_LEVELS: CatalogThinking = { off: 'none', minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' }
const GPT_ALWAYS_LEVELS: CatalogThinking = { ...GPT_OPTIONAL_LEVELS, off: null }
/** Kimi K3's thinking in pi-ai's catalog: OpenAI-style reasoning effort, keeping reasoning content across turns. */
const KIMI_K3_THINKING = {
  levels: { off: null, minimal: null, low: 'low', medium: null, high: 'high', xhigh: null, max: 'max' } as CatalogThinking,
  compat: { thinkingFormat: 'openai', supportsReasoningEffort: true, requiresReasoningContentOnAssistantMessages: true } as const,
}

/**
 * Thinking of the models Tokens Anywhere serves, copied from pi-ai's catalog for the same model ids (DSH 0.2.1-rc.5;
 * GLM, Kimi and MiniMax from pi-ai 1.4 in DSH 0.2.2-rc.3; synced through pi-ai 1.8 in DSH 0.2.3-alpha.4): the level map
 * and the switches that change how a level is sent. Our routes are not pi-ai catalog providers, so nothing would fill
 * these in. A model missing here gets its family's default below, which for GLM, Kimi and MiniMax is what the catalog
 * gives their earlier models.
 */
const KNOWN_THINKING: Readonly<Record<string, {
  levels: CatalogThinking; adaptive?: true; noTemperature?: true; compat?: Readonly<Record<string, string | boolean>>
}>> = {
  'claude-fable-5': { levels: { off: null, xhigh: 'xhigh', max: 'max' }, adaptive: true },
  'claude-fable-5-1': { levels: { off: null, xhigh: 'xhigh', max: 'max' }, adaptive: true },
  'claude-fable-5-2': { levels: { off: null, xhigh: 'xhigh', max: 'max' }, adaptive: true },
  'claude-haiku-4-5': { levels: {} },
  'claude-haiku-5-5': { levels: { minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' }, adaptive: true, noTemperature: true },
  'claude-opus-4-6': { levels: { max: 'max' }, adaptive: true },
  'claude-opus-4-7': { levels: { xhigh: 'xhigh', max: 'max' }, adaptive: true, noTemperature: true },
  'claude-opus-4-8': { levels: { xhigh: 'xhigh', max: 'max' }, adaptive: true, noTemperature: true },
  'claude-opus-5': { levels: { xhigh: 'xhigh', max: 'max' }, adaptive: true, noTemperature: true },
  'claude-opus-5-5': { levels: { off: null, minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' }, adaptive: true, noTemperature: true },
  'claude-sonnet-4-6': { levels: { max: 'max' }, adaptive: true },
  'claude-sonnet-5': { levels: { xhigh: 'xhigh', max: 'max' }, adaptive: true, noTemperature: true },
  'claude-sonnet-5-5': { levels: { off: null, minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' }, adaptive: true, noTemperature: true },
  'deepseek-flash': { levels: { minimal: null, low: 'low', medium: null, high: 'high', max: 'max' } },
  'deepseek-v4-pro': { levels: { minimal: null, low: null, medium: null, high: 'high', max: 'max' } },
  // pi-ai turns these into a thinking budget: the catalog declares no levels, and the budget can be zero.
  'gemini-2.5-flash': { levels: {} },
  'gemini-3-flash-preview': { levels: GEMINI_LEVELS },
  'gemini-3.1-flash-lite': { levels: GEMINI_LEVELS },
  'gemini-3.1-pro-preview': { levels: GEMINI_CORE_LEVELS },
  'gemini-3.5-flash': { levels: GEMINI_LEVELS },
  'gemini-3.5-flash-lite': { levels: GEMINI_LEVELS },
  'gemini-3.6-flash': { levels: GEMINI_LEVELS },
  'gemini-3.7-flash': { levels: GEMINI_CORE_LEVELS },
  'gemini-3.8-flash': { levels: GEMINI_CORE_LEVELS },
  'gemini-4-hydrogen': { levels: { ...GEMINI_CORE_LEVELS, xhigh: 'xhigh' } },
  'gemini-4-neon': { levels: { ...GEMINI_CORE_LEVELS, xhigh: 'xhigh' } },
  'gpt-5.6-cyber': { levels: GPT_ALWAYS_LEVELS },
  'gpt-5.6-luna': { levels: GPT_OPTIONAL_LEVELS },
  'gpt-5.6-sol': { levels: GPT_OPTIONAL_LEVELS },
  'gpt-5.6-terra': { levels: GPT_OPTIONAL_LEVELS },
  'gpt-6-astra': { levels: GPT_ALWAYS_LEVELS },
  'gpt-6-cyber': { levels: GPT_ALWAYS_LEVELS },
  'gpt-6-luna': { levels: GPT_OPTIONAL_LEVELS },
  'gpt-6-sol': { levels: GPT_OPTIONAL_LEVELS },
  'gpt-6.1-sol': { levels: GPT_ALWAYS_LEVELS },
  'gpt-6.1-terra': { levels: GPT_OPTIONAL_LEVELS },
  'gpt-6.2-astra': { levels: GPT_ALWAYS_LEVELS },
  'gpt-6.2-sol': { levels: GPT_ALWAYS_LEVELS },
  // GLM 5.2 and later take a reasoning effort besides switching thinking on.
  'glm-5.2': { levels: GLM_52_LEVELS, compat: { supportsReasoningEffort: true } },
  'glm-5.2-highspeed': { levels: GLM_52_LEVELS, compat: { supportsReasoningEffort: true } },
  'glm-5.3': { levels: GLM_53_LEVELS, compat: { supportsReasoningEffort: true } },
  'glm-5.3-flash': { levels: GLM_53_LEVELS, compat: { supportsReasoningEffort: true } },
  'glm-5.3-highspeed': { levels: GLM_53_LEVELS, compat: { supportsReasoningEffort: true } },
  'glm-5.4': { levels: GLM_53_LEVELS, compat: { supportsReasoningEffort: true } },
  // The coding models always think.
  'kimi-k2.7-code': { levels: { off: null } },
  'kimi-k2.7-code-highspeed': { levels: { off: null } },
  'kimi-k3': KIMI_K3_THINKING,
  'kimi-k3.1-pro': KIMI_K3_THINKING,
  'kimi-k3.1-pro-highspeed': KIMI_K3_THINKING,
  'MiniMax-M3.1-Flash': { levels: { off: null, minimal: null, low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' }, adaptive: true },
}

/** Family defaults for a model pi-ai's catalog does not describe yet; a vendor the account does not know has none. */
const FAMILY_THINKING: Readonly<Partial<Record<KnownModelFamily, CatalogThinking>>> = {
  gpt: { off: 'none', minimal: null },
  deepseek: { minimal: null, low: null, medium: null, high: 'high', max: 'max' },
  claude: {},
  gemini: GEMINI_CORE_LEVELS,
  minimax: {},
  glm: {},
  kimi: {},
}

/** DeepSeek through Chat Completions, as pi-ai's catalog sends it: thinking in its own format, kept across turns. */
const DEEPSEEK_COMPAT = {
  supportsStore: false, supportsDeveloperRole: false, maxTokensField: 'max_tokens',
  requiresReasoningContentOnAssistantMessages: true, thinkingFormat: 'deepseek',
} as const

/**
 * Gemini through Chat Completions, which Tokens Anywhere passes to Google's OpenAI compatibility as it is: system
 * instructions in the system role, as pi-ai's catalog sends Gemini through OpenAI-style gateways, and no `store`.
 */
const GEMINI_CHAT_COMPAT = { supportsStore: false, supportsDeveloperRole: false } as const

/**
 * GLM, Kimi and Grok through Chat Completions, as pi-ai sends them to their own APIs (its catalog, and what it detects
 * for Z.ai, Moonshot and xAI): no `store`, system instructions in the system role, and thinking switched on or off in
 * GLM's and DeepSeek's formats rather than as an effort, which only the models above that take one add. Tokens Anywhere
 * passes them on as they are, and our routes are not those providers, so nothing would detect these.
 */
const GLM_COMPAT = {
  supportsStore: false, supportsDeveloperRole: false, supportsReasoningEffort: false, maxTokensField: 'max_tokens', thinkingFormat: 'zai',
} as const
const KIMI_COMPAT = {
  supportsStore: false, supportsDeveloperRole: false, supportsReasoningEffort: false, maxTokensField: 'max_tokens', thinkingFormat: 'deepseek',
} as const
const GROK_COMPAT = { supportsStore: false, supportsDeveloperRole: false, supportsReasoningEffort: false } as const

/** What each family's models need on a Chat Completions route; a known model's own switches come on top. */
const CHAT_COMPAT: Readonly<Partial<Record<KnownModelFamily, Readonly<Record<string, string | boolean>>>>> = {
  deepseek: DEEPSEEK_COMPAT, gemini: GEMINI_CHAT_COMPAT, glm: GLM_COMPAT, kimi: KIMI_COMPAT, grok: GROK_COMPAT,
}

/**
 * The levels Gemini's own protocol accepts: pi-ai <= 1.5 (DSH <= 0.2.3-alpha.3) sends only the first four and throws on
 * any other value; pi-ai >= 1.7 (DSH 0.2.3-alpha.4+) adds `xhigh`. The official Models page offers no Off on such a route.
 */
const GEMINI_NATIVE_LEVELS: readonly ThinkingLevel[] = ['minimal', 'low', 'medium', 'high']
const GEMINI_NATIVE_XHIGH_LEVELS: readonly ThinkingLevel[] = [...GEMINI_NATIVE_LEVELS, 'xhigh']

/**
 * The levels a DSH profile declares for a catalog thinking map. In pi-ai's catalog a level left out keeps its default
 * wire value and only `xhigh` and `max` must be named; a DSH profile offers exactly the levels it declares. So a
 * missing `off` becomes `off: null` (the protocol's own off instruction), missing standard levels are declared under
 * their own names (Anthropic Messages takes them as efforts, Chat Completions as `reasoning_effort`), and `minimal`,
 * which Anthropic Messages has no effort for, is dropped there.
 * @param api - the route's protocol; Gemini's own keeps only {@link GEMINI_NATIVE_LEVELS} (plus `xhigh` when `geminiXhigh`).
 * @param geminiXhigh - whether the running `llm-pi-ai` accepts `xhigh` on `google-generative-ai` (pi-ai >= 1.7 / DSH 0.2.3-alpha.4+).
 */
function declaredThinking(
  levels: CatalogThinking,
  api: AnywhereRouteApi | undefined,
  geminiXhigh = true,
): Partial<Record<ThinkingLevel, string | null>> {
  const declared: Partial<Record<ThinkingLevel, string | null>> = {}
  for (const level of THINKING_LEVELS) {
    const wire = levels[level]
    if (wire === null) continue
    if (typeof wire === 'string') { declared[level] = wire; continue }
    if (level === 'off') declared.off = null
    else if (level === 'xhigh' || level === 'max' || (level === 'minimal' && api === 'anthropic-messages')) continue
    else declared[level] = level
  }
  if (api === 'google-generative-ai') {
    const allowed = geminiXhigh ? GEMINI_NATIVE_XHIGH_LEVELS : GEMINI_NATIVE_LEVELS
    for (const level of THINKING_LEVELS) if (!allowed.includes(level) || declared[level] !== level) delete declared[level]
  }
  return declared
}

/** One model as an `llm-pi-ai` route lists it. */
export interface PiAiRouteModel {
  readonly id: string
  readonly name: string
  readonly contextWindow?: number
  readonly maxTokens?: number
  readonly input: readonly ('text' | 'image')[]
  /** Offered thinking levels and their wire values; false for a model that does not think. */
  readonly reasoningEfforts?: false | Readonly<Partial<Record<string, string | null>>>
  readonly compat?: Readonly<Record<string, string | boolean>>
}

/** One `llm-pi-ai` provider route. */
export interface PiAiRoute {
  readonly displayName: string
  readonly apiKeyEnv: string
  readonly api: AnywhereRouteApi
  readonly baseURL: string
  /** Thinking level a session uses until it picks one; every model on the route offers it. */
  readonly reasoning?: string
  readonly models: readonly PiAiRouteModel[]
}

/** Model id prefixes of each family, for a model whose provider Tokens Anywhere does not name, as earlier releases. */
const FAMILY_PREFIXES: readonly (readonly [string, KnownModelFamily])[] = [
  ['claude-', 'claude'], ['deepseek-', 'deepseek'], ['gemini-', 'gemini'], ['minimax-', 'minimax'], ['glm-', 'glm'], ['kimi-', 'kimi'],
  ['grok-', 'grok'],
]

/** A model's family, from Tokens Anywhere's provider, else its id; `other` where neither tells. */
export function anywhereModelFamily(provider: string | undefined, id: string): AnywhereModelFamily {
  const named = provider === undefined ? undefined : anywhereProviderFamily(provider)
  if (named !== undefined) return named
  const lower = id.toLowerCase()
  return FAMILY_PREFIXES.find(([prefix]) => lower.startsWith(prefix))?.[1] ?? 'other'
}

/** Thinking level preferred as the default, strongest that every model is likely to offer first. */
const DEFAULT_THINKING_ORDER = ['high', 'medium', 'xhigh', 'max', 'low'] as const

/** A route's default level: one every model on it offers, as a default some model lacks fails its requests. */
export function commonThinkingLevel(models: readonly Pick<PiAiRouteModel, 'reasoningEfforts'>[]): string | undefined {
  const offered = models.map(model => model.reasoningEfforts ? Object.keys(model.reasoningEfforts) : [])
  return DEFAULT_THINKING_ORDER.find(level => offered.length > 0 && offered.every(levels => levels.includes(level)))
}

/** Whether Gemini models are offered through both Chat Completions and Google's Gemini API, so the format switch can choose between them. */
export function geminiHasBothFormats(input: {
  readonly chat: readonly string[]
  readonly gemini: readonly string[]
  readonly priced: readonly TokensPricedModel[]
  readonly owners?: Readonly<Record<string, string>>
}): boolean {
  const priced = new Map(input.priced.map(item => [item.model, item]))
  const isGemini = (id: string) => anywhereModelFamily(priced.get(id)?.provider ?? own(input.owners ?? {}, id), id) === 'gemini'
  return input.chat.some(isGemini) && input.gemini.some(isGemini)
}

/**
 * Everything Tokens Anywhere offers the key, with the user's switches and names: families, display names, sizes and
 * the thinking levels each model offers. Each family takes its preferred protocol when at least one of its models is
 * offered through it, and falls back to another protocol its vendor speaks if the site's upstreams omit the first:
 * Claude through Anthropic Messages; MiniMax through Anthropic Messages before Chat Completions; Gemini through Chat
 * Completions (or Google's own API with `geminiNative`) before the other; DeepSeek, GLM and Kimi through Chat
 * Completions before Anthropic Messages; GPT and Grok through Chat Completions; and any unknown vendor or `other`
 * through the first of Chat Completions, Anthropic Messages and Gemini's API that reaches it. Unknown vendors offer no
 * thinking levels, as nothing says how they take them.
 * @param input.chat - ids `GET /v1/models` lists in OpenAI form; input.anthropic - ids it lists in Anthropic form;
 * input.gemini - ids it lists to a Gemini client; input.owners - the providers the list names, for models the price
 * list does not have.
 */
export function planAnywhereModels(input: {
  readonly chat: readonly string[]
  readonly anthropic: readonly string[]
  readonly gemini: readonly string[]
  readonly priced: readonly TokensPricedModel[]
  readonly profiles: Readonly<Record<string, TokensModelProfile>>
  readonly owners?: Readonly<Record<string, string>>
  readonly overrides?: AnywhereModelOverrides
  /** Gemini through Google's Gemini API rather than Chat Completions. */
  readonly geminiNative?: boolean
  /** Whether the host's `llm-pi-ai` accepts `xhigh` on `google-generative-ai` (pi-ai >= 1.7 / DSH 0.2.3-alpha.4+). Defaults to true. */
  readonly geminiXhigh?: boolean
}): AnywhereModelView[] {
  const priced = new Map(input.priced.map(item => [item.model, item]))
  const ids = [...new Set([...input.chat, ...input.anthropic, ...input.gemini])]
  const hidden = new Set(input.overrides?.hidden)
  const hiddenFamilies = new Set(input.overrides?.hiddenFamilies)
  const lists: Readonly<Record<AnywhereRouteApi, ReadonlySet<string>>> = {
    'openai-completions': new Set(input.chat), 'anthropic-messages': new Set(input.anthropic), 'google-generative-ai': new Set(input.gemini),
  }
  const families = new Map(ids.map(id => [id, anywhereModelFamily(priced.get(id)?.provider ?? own(input.owners ?? {}, id), id)]))
  const apis = new Map<AnywhereModelFamily, AnywhereRouteApi | undefined>()
  const apiOf = (family: AnywhereModelFamily): AnywhereRouteApi | undefined => {
    if (!apis.has(family)) {
      const members = ids.filter(id => families.get(id) === family)
      apis.set(family, familyApiPreference(family, input.geminiNative === true).find(api => members.some(id => lists[api].has(id))))
    }
    return apis.get(family)
  }
  return ids.map((id): AnywhereModelView => {
    const family = families.get(id) ?? 'other'
    const api = apiOf(family)
    const route = api !== undefined && lists[api].has(id) ? anywhereRouteId(family) : undefined
    const profile = own(input.profiles, id)
    const defaultName = profile?.displayName || id
    const contextWindow = typeof profile?.contextWindow === 'number' ? profile.contextWindow : undefined
    const maxTokens = priced.get(id)?.maxOutputTokens ?? undefined
    const levels = own(KNOWN_THINKING, id)?.levels ?? (isKnownFamily(family) ? FAMILY_THINKING[family] : undefined)
    const declared = levels === undefined ? [] : Object.keys(declaredThinking(levels, api, input.geminiXhigh !== false))
    // A model offering nothing but `off` does not think.
    const thinking = declared.some(level => level !== 'off') ? declared : []
    return {
      id, name: own(input.overrides?.names ?? {}, id) || defaultName, defaultName, family,
      ...(route === undefined ? {} : { route }),
      ...(api === undefined ? {} : { api }),
      enabled: route !== undefined && !hidden.has(id) && !hiddenFamilies.has(family),
      ...(contextWindow === undefined ? {} : { contextWindow }),
      ...(typeof maxTokens === 'number' ? { maxTokens } : {}),
      vision: profile?.capabilities?.includes('vision') === true,
      thinking,
    }
  }).sort((a, b) => compareFamilies(a.family, b.family) || a.id.localeCompare(b.id))
}

/**
 * The `llm-pi-ai` routes for the enabled models, one per family in display order, each in the protocol its models
 * carry. Each model carries its thinking levels and the switches that send them; a route's default level is the
 * strongest common one every model on it offers, so new sessions think.
 * @param origin - the Tokens Anywhere origin; Chat Completions lives under `/v1`, Gemini's API under `/v1beta`.
 * @param providerNames - display names of unknown providers (`GET /api/v1/providers`), by normalized family id.
 */
export function anywhereRoutes(
  models: readonly AnywhereModelView[],
  origin: string,
  providerNames?: Readonly<Record<string, string>>,
): Record<string, PiAiRoute> {
  const base = origin.replace(/\/+$/, '')
  const baseURLs: Readonly<Record<AnywhereRouteApi, string>> = {
    'openai-completions': `${base}/v1`, 'anthropic-messages': base, 'google-generative-ai': `${base}/v1beta`,
  }
  const routes: Record<string, PiAiRoute> = {}
  for (const family of [...new Set(models.map(model => model.family))].sort(compareFamilies)) {
    const id = anywhereRouteId(family)
    const members = models.filter(model => model.enabled && model.route === id)
    const api = members[0]?.api
    if (api === undefined) continue
    const entries = members.map((model): PiAiRouteModel => {
      const known = own(KNOWN_THINKING, model.id)
      const levels = known?.levels ?? (isKnownFamily(model.family) ? FAMILY_THINKING[model.family] : undefined)
      const efforts = levels === undefined ? undefined : declaredThinking(levels, api, model.thinking.includes('xhigh'))
      const compat: Record<string, string | boolean> = {
        ...(api === 'openai-completions' && isKnownFamily(model.family) ? CHAT_COMPAT[model.family] : undefined),
        ...(api === 'openai-completions' ? known?.compat : undefined),
        ...(api === 'anthropic-messages' && known?.adaptive ? { forceAdaptiveThinking: true } : undefined),
        ...(api === 'anthropic-messages' && known?.noTemperature ? { supportsTemperature: false } : undefined),
      }
      return {
        id: model.id, name: model.name,
        ...(model.contextWindow === undefined ? {} : { contextWindow: model.contextWindow }),
        ...(model.maxTokens === undefined ? {} : { maxTokens: model.maxTokens }),
        input: model.vision ? ['text', 'image'] : ['text'],
        reasoningEfforts: efforts !== undefined && model.thinking.length > 0 ? efforts : false,
        ...(Object.keys(compat).length === 0 ? {} : { compat }),
      }
    })
    const common = commonThinkingLevel(entries)
    routes[id] = {
      displayName: family === 'other' ? 'Tokens Anywhere' : `Tokens Anywhere · ${anywhereFamilyName(family, providerNames)}`,
      apiKeyEnv: ANYWHERE_API_KEY_REF, api, baseURL: baseURLs[api], ...(common === undefined ? {} : { reasoning: common }), models: entries,
    }
  }
  return routes
}

/** JSON with sorted keys: a settings round trip may reorder them. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => typeof item === 'object' && item !== null && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
    : item)
}

/**
 * Compare two un-overridden model catalogs (as `planAnywhereModels` builds without user overrides) and count models
 * added, removed, or changed in their Tokens Anywhere definition. Returns undefined when both catalogs match.
 */
export function diffAnywhereModels(
  current: readonly AnywhereModelView[],
  remote: readonly AnywhereModelView[],
): Omit<AnywhereModelsUpdate, 'detectedAt'> | undefined {
  const signature = (model: AnywhereModelView): string => stableJson({
    defaultName: model.defaultName,
    family: model.family,
    route: model.route,
    api: model.api,
    contextWindow: model.contextWindow,
    maxTokens: model.maxTokens,
    vision: model.vision,
    thinking: model.thinking,
  })
  const before = new Map(current.map(model => [model.id, signature(model)]))
  const after = new Map(remote.map(model => [model.id, signature(model)]))
  let added = 0
  let removed = 0
  let updated = 0
  for (const [id, nextSig] of after) {
    const prevSig = before.get(id)
    if (prevSig === undefined) added += 1
    else if (prevSig !== nextSig) updated += 1
  }
  for (const id of before.keys()) {
    if (!after.has(id)) removed += 1
  }
  return added === 0 && removed === 0 && updated === 0 ? undefined : { added, removed, updated }
}

/**
 * What routes offer, as the model picker lists them.
 * @param routes - our routes as stored, however they were edited.
 */
export function offeredAnywhereModels(routes: Readonly<Record<string, Pick<PiAiRoute, 'models'>>>): AnywhereOfferedModel[] {
  return Object.entries(routes).flatMap(([route, { models }]) => models.map((model): AnywhereOfferedModel => {
    const efforts = model.reasoningEfforts ? Object.keys(model.reasoningEfforts) : []
    return {
      route, id: model.id, name: model.name || model.id,
      // A route row may list its levels in any order; the page offers them weakest first.
      thinking: THINKING_LEVELS.filter(level => efforts.includes(level) && efforts.some(item => item !== 'off')),
    }
  }))
}
