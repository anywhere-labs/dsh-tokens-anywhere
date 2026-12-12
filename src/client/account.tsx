/**
 * Anywhere account page in the official Settings dialog, driving the Host routes of ../account.ts; the main column and
 * the Conversation Views can show it too (./entries.tsx), the main column in the frame of the official entry pages. One
 * card in the official account page's style holds the identity over the balance; below it the official segmented tabs
 * lead to what only this account has: its usage first, its models, and its settings on this computer (including where
 * the page shows besides Settings, and in which currency).
 */
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import {
  Button, IconCloseOutlineRegular, IconRefreshOutlineRegular, IconRightUpOutlineRegular, IconUserOutlineRegular, Modal,
  SegmentedTabs, Tag, type SegmentedTab,
} from '@deepseek-ai/dsh-client-ui-primitives'
import {
  ANYWHERE_ACCOUNT_ROUTES, TOKENS_ANYWHERE_CN_ORIGIN, TOKENS_ANYWHERE_ORIGIN,
  anywhereProviderFamily, compareFamilies, sanitizeAvatarUrl,
  type AnywhereAccountSnapshot, type AnywhereEdition, type AnywhereModelFamily, type AnywhereProblem, type AnywhereSite,
} from '../account.ts'
import { ToggleRow } from './controls.tsx'
import { LandingPriceSection } from './landing-pricing.tsx'
import { AnywhereKeyRows, AnywhereLocalFileRows } from './local.tsx'
import { AnywhereModelsPanel, ControlRow, type ModelSettings } from './models.tsx'
import {
  callHost, formatMoney, modelsUpdateText, moneyFormat, problemText, type AnywherePlacement, type Copy, type RouteReply,
  type WatchRoutes,
} from './shared.ts'
import { AnywhereUsageBoard, AnywhereUsageFilters, useAnywhereUsage } from './usage.tsx'

/** A sign-in and a first balance arrive soon; otherwise the page only has the balance to keep fresh. */
const POLL_WAITING_MS = 1500
const POLL_IDLE_MS = 15_000
/** Minimum gap between duplicate focus/visibilitychange events when the window returns to the foreground. */
const FOREGROUND_THROTTLE_MS = 2_000

/** Which control an action belongs to; only that control shows it is busy. */
type Control = 'sign-in' | 'sign-in-cn' | 'sign-in-global' | 'cancel' | 'sign-out'

const PENDING_PHASES: readonly string[] = ['waiting-browser', 'exchanging', 'configuring']

function editionLabel(edition: AnywhereEdition, t: Copy): string {
  return edition === 'cn' ? t('国内站', 'China') : t('国际站', 'International')
}

function originEdition(origin: string): AnywhereEdition | undefined {
  return origin === TOKENS_ANYWHERE_CN_ORIGIN ? 'cn' : origin === TOKENS_ANYWHERE_ORIGIN ? 'global' : undefined
}

/**
 * The families a site serves, in the page's order: each provider it names a conversation model of, under DSH's name
 * for a vendor it knows and the provider's own otherwise. Undefined where it does not say which providers it serves.
 */
function servedFamilies(site: AnywhereSite | undefined): AnywhereModelFamily[] | undefined {
  if (site?.providers === undefined) return undefined
  return [...new Set(site.providers.flatMap(provider => anywhereProviderFamily(provider) ?? []))].sort(compareFamilies)
}

/** Open a Tokens Anywhere page: the Desktop window hands http(s) pages to the system browser. */
function ExternalLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  return <a href={href} className={className} target="_blank" rel="noreferrer">{children}</a>
}

interface SignInReply {
  readonly authorizeUrl?: string
  readonly opened?: boolean
}

/** Open the authorize page in the browser when the Desktop has no built-in sign-in window; Electron routes `window.open` to the system browser. */
function openInBrowser(url: string): void {
  if (typeof window === 'undefined' || typeof window.open !== 'function') return
  window.open(url, '_blank', 'noopener,noreferrer')
}

function SignedOut({ state, t, busy, run, signIn, notice, sidebarHiddenNotice }: {
  state: AnywhereAccountSnapshot
  t: Copy
  busy: ReadonlySet<Control>
  run: (control: Control, path: string, body?: object) => Promise<RouteReply | undefined>
  signIn: (control: Control, body?: object) => Promise<void>
  notice: AnywhereProblem | undefined
  sidebarHiddenNotice: boolean
}) {
  const attempt = state.attempt
  const pending = attempt !== undefined && PENDING_PHASES.includes(attempt.phase)
  const waiting = attempt?.phase === 'waiting-browser'
  const inWindow = attempt?.openedInWindow === true
  const failure = attempt !== undefined && attempt.error !== undefined && attempt.error.code !== 'cancelled' && !pending ? attempt.error : notice
  const defaultChina = state.editions?.includes('cn') === true
  const pendingTitle = waiting
    ? inWindow
      ? t('请在登录窗口中完成登录…', 'Finish signing in in the sign-in window…')
      : t('正在等待浏览器完成登录…', 'Waiting for sign-in in your browser…')
    : attempt?.phase === 'exchanging'
      ? t('正在验证账号…', 'Checking your account…')
      : t('正在配置模型…', 'Setting up models…')
  const opening = busy.has('sign-in') || busy.has('sign-in-cn') || busy.has('sign-in-global')
  return (
    <div className="dshAnywhereLanding" data-tokens-anywhere-landing="">
      {sidebarHiddenNotice && (
        <div className="dshAnywhereHiddenBanner" role="status">
          <span className="dshAnywhereHiddenBannerDot" aria-hidden="true" />
          <span>{t('已从左侧边栏隐藏，之后可随时在「设置 → Tokens Anywhere」重新开启。', 'Hidden from the left sidebar. You can turn it back on here or in Settings → Tokens Anywhere anytime.')}</span>
        </div>
      )}

      <section className="dshAnywhereLandingHero">
        <h1 className="dshAnywhereLandingHeroTitle">
          <span className="dshAnywhereLandingHeroLine">{t('为 DSH 深度优化，', 'Built natively for DSH,')}</span>
          <span className="dshAnywhereLandingHeroLine dshAnywhereToneAccent">{t('一键登录即用顶尖模型。', 'sign in once for top models.')}</span>
        </h1>

        {failure !== undefined && (
          <div className="dshAnywhereError dshAnywhereLandingError" role="alert">{problemText(failure, t)}</div>
        )}

        {!pending ? (
          <div className="dshAnywhereLandingCtaRow">
            <button
              type="button"
              className="dshAnywhereLandingPrimaryBtn"
              disabled={opening}
              data-tokens-anywhere-sign-in=""
              onClick={() => {
                if (defaultChina) void signIn('sign-in-cn', { edition: 'cn' })
                else void signIn('sign-in')
              }}
            >
              <span>{opening ? t('正在打开…', 'Opening…') : t('登录 Tokens Anywhere', 'Sign in to Tokens Anywhere')}</span>
              {!opening && (
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3.5 8h9M8.5 4l4 4-4 4" />
                </svg>
              )}
            </button>
          </div>
        ) : (
          <div className="dshAnywhereLandingWaitingBox" role="status">
            <div className="dshAnywhereLandingWaitingTitle">
              <span className="dshAnywhereLandingSpinner" aria-hidden="true" />
              <span>{pendingTitle}</span>
            </div>
            {waiting && (
              <p className="dshAnywhereLandingWaitingDesc">
                {inWindow
                  ? t('窗口没有出现，或想用已登录的浏览器？可以点击下方按钮手动打开。', 'No window, or prefer your browser? Use the button below to open it.')
                  : t('已在浏览器打开 Tokens Anywhere 中国站授权页；如需切换国际站，可在网页登录页内选择。完成后将自动返回 DSH 并配置模型。', 'Opened the Tokens Anywhere China site in your browser. You can switch to the international site on the web login page if needed; DSH will finish setup automatically on return.')}
              </p>
            )}
            {waiting && (
              <div className="dshAnywhereLandingWaitingActions">
                {attempt.authorizeUrl !== undefined && (
                  <ExternalLink className="dshAnywhereLandingSecondaryBtn" href={attempt.authorizeUrl}>
                    {t('在浏览器中打开', 'Open in browser')}
                  </ExternalLink>
                )}
                <button
                  type="button"
                  className="dshAnywhereLandingSecondaryBtn"
                  disabled={busy.has('cancel')}
                  onClick={() => { void run('cancel', ANYWHERE_ACCOUNT_ROUTES.cancel, { id: attempt.id }) }}
                >
                  {t('取消', 'Cancel')}
                </button>
              </div>
            )}
          </div>
        )}

        <p className="dshAnywhereLandingHeroMeta">
          {t('按量计费 · 无需订阅 · 账号与服务由 Tokens Anywhere 独立提供', 'Pay as you go · No subscription · Account and service operated independently by Tokens Anywhere')}
        </p>
      </section>

      <section className="dshAnywhereLandingHighlights" aria-label={t('核心优势', 'Key highlights')}>
        <div className="dshAnywhereLandingGrid3">
          <div className="dshAnywhereLandingFeature">
            <span className="dshAnywhereLandingFeatureNum">01</span>
            <h2 className="dshAnywhereLandingFeatureTitle">{t('一键登录，零配置即用', 'Sign in once, zero setup')}</h2>
            <p className="dshAnywhereLandingFeatureBody">
              {t('不用到处注册、抄 Base URL 和 Key，也不用摸索协议格式；登录即自动配齐主流模型与思考、视觉、工具调用等原生能力。', 'No separate vendor sign-ups, base URLs, API keys, or protocol guesswork. Sign in to auto-configure leading models with thinking, vision, and tool calling ready.')}
            </p>
          </div>
          <div className="dshAnywhereLandingFeature">
            <span className="dshAnywhereLandingFeatureNum">02</span>
            <h2 className="dshAnywhereLandingFeatureTitle">{t('一份余额通吃，花销实时可控', 'One balance, clear spend in DSH')}</h2>
            <p className="dshAnywhereLandingFeatureBody">
              {t('无需订阅、不必在多家平台分散充值压余额；一份余额随时切换所有模型，账户余量与分模型消耗就在 DSH 内实时可见，跑 Agent 任务心里有底。', 'No subscriptions and no stranded balances across providers. Switch models freely on one balance while tracking live credit and per-model agent spend right inside DSH.')}
            </p>
          </div>
          <div className="dshAnywhereLandingFeature">
            <span className="dshAnywhereLandingFeatureNum">03</span>
            <h2 className="dshAnywhereLandingFeatureTitle">{t('价格优惠，新模型稳定跟进', 'Competitive pricing, steady updates')}</h2>
            <p className="dshAnywhereLandingFeatureBody">
              {t('按实际用量透明计费并支持高比例缓存命中折扣，长上下文任务更省钱；主流厂商新模型持续稳定上线，DSH 内一键即可同步使用。', 'Transparent pay-as-you-go rates with steep prompt-cache discounts for long-context agent runs. New flagship models roll out steadily and sync into DSH in one click.')}
            </p>
          </div>
        </div>
      </section>

      <LandingPriceSection t={t} />
    </div>
  )
}

/**
 * Hidden site-switch dialog opened from the Settings header's edition badge: prompts simply whether to leave/return to
 * the China site, while keeping the existing session intact if cancelled or if sign-in fails.
 */
function SiteSwitchModal({ open, currentEdition, attempt, initialAttemptId, t, busy, onClose, run, signIn }: {
  open: boolean
  currentEdition: AnywhereEdition
  attempt: AnywhereAccountSnapshot['attempt']
  initialAttemptId: string | undefined
  t: Copy
  busy: ReadonlySet<Control>
  onClose: () => void
  run: (control: Control, path: string, body?: object) => Promise<RouteReply | undefined>
  signIn: (control: Control, body?: object) => Promise<void>
}) {
  const targetEdition: AnywhereEdition = currentEdition === 'cn' ? 'global' : 'cn'
  const targetControl: Control = targetEdition === 'global' ? 'sign-in-global' : 'sign-in-cn'
  const activeAttempt = attempt !== undefined && attempt.id !== initialAttemptId ? attempt : undefined
  const switching = activeAttempt !== undefined && PENDING_PHASES.includes(activeAttempt.phase)
  const waiting = activeAttempt?.phase === 'waiting-browser'
  const finishing = activeAttempt?.phase === 'exchanging' || activeAttempt?.phase === 'configuring'
  const opening = busy.has(targetControl)
  const failure = activeAttempt !== undefined && activeAttempt.error !== undefined && activeAttempt.error.code !== 'cancelled' && !switching
    ? activeAttempt.error
    : undefined

  useEffect(() => {
    if (open && activeAttempt?.phase === 'succeeded') onClose()
  }, [open, activeAttempt?.phase, onClose])

  const handleClose = (): void => {
    if (opening || finishing) return
    if (waiting && activeAttempt !== undefined) {
      void run('cancel', ANYWHERE_ACCOUNT_ROUTES.cancel, { id: activeAttempt.id })
    }
    onClose()
  }

  const promptTitle = currentEdition === 'cn'
    ? t('是否退出中国站？', 'Leave the China site?')
    : t('是否切回中国站？', 'Return to the China site?')
  const statusText = waiting
    ? activeAttempt.openedInWindow === true
      ? t('请在登录窗口中完成登录', 'Finish signing in in the sign-in window')
      : t('请在浏览器中完成登录', 'Finish signing in in your browser')
    : activeAttempt?.phase === 'exchanging'
      ? t('正在验证账号…', 'Checking your account…')
      : t('正在配置模型…', 'Setting up models…')

  return (
    <Modal
      open={open}
      onClose={handleClose}
      headless
      backdropBlur={false}
      title={promptTitle}
      className="dshAnywhereLoginDialog dshAnywhereSwitchDialog"
    >
      <div className="dshAnywhereLoginModal" data-anywhere-login-ui="" data-tokens-anywhere-site-switch-modal="">
        <div className="dshAnywhereLoginHeader">
          <h2 className="dshAnywhereLoginTitle">{promptTitle}</h2>
          <button
            type="button"
            className="dshAnywhereLoginClose"
            aria-label={t('关闭', 'Close')}
            disabled={opening || finishing}
            onClick={handleClose}
          >
            <IconCloseOutlineRegular size={16} />
          </button>
        </div>

        {switching ? (
          <div className="dshAnywhereSwitchPending" role="status">
            <div className="dshAnywhereSwitchStatus">{statusText}</div>
            {waiting && (
              <div className="dshAnywhereSwitchActions">
                {activeAttempt.authorizeUrl !== undefined && (
                  <ExternalLink className="dshAnywhereLinkButton" href={activeAttempt.authorizeUrl}>
                    {t('在浏览器中打开', 'Open in browser')}
                  </ExternalLink>
                )}
                <Button
                  variant="outline"
                  disabled={busy.has('cancel')}
                  onClick={() => { void run('cancel', ANYWHERE_ACCOUNT_ROUTES.cancel, { id: activeAttempt.id }) }}
                >
                  {t('取消', 'Cancel')}
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="dshAnywhereSwitchFooter">
            <Button variant="outline" disabled={opening} onClick={handleClose}>
              {t('取消', 'Cancel')}
            </Button>
            <Button
              variant="primary"
              disabled={opening}
              data-tokens-anywhere-site={targetEdition}
              onClick={() => { void signIn(targetControl, { edition: targetEdition }) }}
            >
              {opening ? t('正在打开…', 'Opening…') : t('确认', 'Confirm')}
            </Button>
          </div>
        )}

        {failure !== undefined && (
          <p className="dshAnywhereLoginError" role="alert">{problemText(failure, t)}</p>
        )}
      </div>
    </Modal>
  )
}

type AccountTab = 'usage' | 'models' | 'local'

type PlacementKey = 'sidebar' | 'conversation'

/** Where the account shows besides Settings; the right sidebar has no entry yet. */
function PlacementRows({ placement, t }: { placement: AnywherePlacement; t: Copy }) {
  const view = useSyncExternalStore(placement.subscribe, placement.getSnapshot)
  const [pending, setPending] = useState<ReadonlyMap<PlacementKey, boolean>>(new Map())
  useEffect(() => {
    if (view !== undefined) return
    void placement.load().catch(() => {})
    const timer = setInterval(() => { void placement.load().catch(() => {}) }, POLL_WAITING_MS)
    return () => { clearInterval(timer) }
  }, [placement, view])
  if (view === undefined) {
    return (
      <div className="dshAnywhereToggleRow" role="status">
        <span className="dshAnywhereSecondary">{t('正在读取…', 'Loading…')}</span>
      </div>
    )
  }
  const set = async (key: PlacementKey, value: boolean): Promise<void> => {
    setPending(current => new Map(current).set(key, value))
    try {
      await placement.set(key === 'sidebar' ? { sidebar: value } : { conversation: value })
    } catch {
      // The configuration keeps what it had, and the switch shows it again.
    } finally {
      setPending((current) => {
        const next = new Map(current)
        next.delete(key)
        return next
      })
    }
  }
  return (
    <>
      <ToggleRow
        label={t('在左侧边栏显示', 'Show in the left sidebar')}
        description={t('左侧边栏加一个 Tokens Anywhere 入口，点开直接进入这个页面。', 'Adds a Tokens Anywhere entry to the left sidebar that opens this page.')}
        checked={pending.get('sidebar') ?? view.sidebar}
        disabled={!view.writable || pending.has('sidebar')}
        onChange={(next) => { void set('sidebar', next) }}
      />
      <ToggleRow
        label={t('在会话区显示', 'Show in conversations')}
        description={t('会话的视图标签里加一个 Tokens Anywhere，不离开会话就能查看模型和用量。', 'Adds a Tokens Anywhere tab beside each conversation, to see models and usage without leaving it.')}
        checked={pending.get('conversation') ?? view.conversation}
        disabled={!view.writable || pending.has('conversation')}
        onChange={(next) => { void set('conversation', next) }}
      />
    </>
  )
}

/**
 * Amounts in the language's own currency instead of dollars: as the account has it in the Tokens Anywhere console until
 * changed here, which leaves the console's setting alone. Shown as it will be once saved.
 */
function LocalCurrencyRow({ state, t, act }: {
  state: AnywhereAccountSnapshot
  t: Copy
  act: (path: string, body?: object) => Promise<RouteReply | undefined>
}) {
  const [pending, setPending] = useState<boolean>()
  const set = async (next: boolean): Promise<void> => {
    setPending(next)
    await act(ANYWHERE_ACCOUNT_ROUTES.currency, { localCurrency: next })
    setPending(undefined)
  }
  return (
    <ToggleRow
      label={t('显示当地货币', 'Show local currency')}
      // As in the console, only Chinese has a currency of its own here.
      description={t(
        '按当天汇率以人民币显示金额。默认跟随网页端的设置，在这里更改不影响网页端。',
        'Your language has no local currency here, so amounts stay in US dollars.',
      )}
      checked={pending ?? state.money?.localCurrency === true}
      disabled={!state.local.writable || pending !== undefined}
      onChange={(next) => { void set(next) }}
    />
  )
}

/** Profile picture synced from Tokens Anywhere, falling back to the generic person icon while absent or unreadable. */
export function AnywhereAvatar({ avatarUrl, retryKey = 0 }: { avatarUrl?: string; retryKey?: number }) {
  const [failed, setFailed] = useState<{ readonly url: string; readonly retryKey: number }>()
  const safeUrl = sanitizeAvatarUrl(avatarUrl)
  const src = safeUrl !== undefined && (failed?.url !== safeUrl || failed.retryKey !== retryKey) ? safeUrl : undefined
  return (
    <span className="dshAnywhereAvatar">
      {src !== undefined ? (
        <img
          className="dshAnywhereAvatarImg"
          src={src}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onLoad={() => { setFailed(undefined) }}
          onError={() => { setFailed({ url: src, retryKey }) }}
        />
      ) : (
        <IconUserOutlineRegular size={20} />
      )}
    </span>
  )
}

function SignedIn({
  state, t, language, busy, run, signIn, act, modelSettings, placement,
  refreshingBalance, onRefreshBalance, refreshingModels, onRefreshModels, onEnterModels, foregroundTick, avatarRetryKey,
}: {
  state: AnywhereAccountSnapshot
  t: Copy
  language: string
  busy: ReadonlySet<Control>
  run: (control: Control, path: string, body?: object) => Promise<RouteReply | undefined>
  signIn: (control: Control, body?: object) => Promise<void>
  act: (path: string, body?: object) => Promise<RouteReply | undefined>
  modelSettings: ModelSettings
  placement: AnywherePlacement | undefined
  refreshingBalance: boolean
  onRefreshBalance: () => Promise<void>
  refreshingModels: boolean
  onRefreshModels: () => Promise<void>
  onEnterModels: () => void
  foregroundTick: number
  avatarRetryKey: number
}) {
  const navId = useId()
  const [selected, setSelected] = useState<AccountTab>('usage')
  const [confirmSignOut, setConfirmSignOut] = useState(false)
  const account = state.account!
  const attempt = state.attempt
  const pending = attempt !== undefined && PENDING_PHASES.includes(attempt.phase)
  const money = moneyFormat(state.money, language)
  // Gemini's switch only where Gemini offers both formats; before the list loads, fall back to whether the site serves Gemini.
  const served = servedFamilies(state.site)
  const gemini = state.geminiSwitchable !== undefined
    ? state.geminiSwitchable
    : served !== undefined ? served.includes('gemini') : state.models?.some(model => model.family === 'gemini') === true
  // Only the international site keeps dollars, which local currency can show in yuan.
  const dollars = state.money?.currency !== 'CNY'
  const part = (value: AccountTab, label: string): SegmentedTab<AccountTab> =>
    ({ value, label, id: `${navId}-${value}`, panelId: `${navId}-${value}-panel` })
  // Usage comes first while the session is active; if the session has ended, models stay available without usage.
  const parts: [SegmentedTab<AccountTab>, ...SegmentedTab<AccountTab>[]] = account.sessionEnded === true
    ? [part('models', t('模型', 'Models')), part('local', t('设置', 'Settings'))]
    : [part('usage', t('用量', 'Usage')), part('models', t('模型', 'Models')), part('local', t('设置', 'Settings'))]
  const tab: AccountTab = parts.some(item => item.value === selected) ? selected : parts[0].value
  const usageState = useAnywhereUsage({
    enabled: account.sessionEnded !== true,
    active: tab === 'usage',
    foregroundTick,
  })
  return (
    <>
      {/* One card for the account: who is signed in, then the balance, or why it cannot be read now. */}
      <div className="dshAnywhereBalanceCard">
        <div className="dshAnywhereRow">
          <div className="dshAnywhereIdentity">
            <AnywhereAvatar avatarUrl={account.avatarUrl} retryKey={avatarRetryKey} />
            <span className="dshAnywhereIdentityCopy">
              <span className="dshAnywhereName">{account.displayName || account.email}</span>
              <span className="dshAnywhereSecondary">{account.displayName !== '' && account.email !== '' ? account.email : t('已登录', 'Signed in')}</span>
            </span>
          </div>
          <ExternalLink className="dshAnywhereAccountInfo" href={`${state.origin}/console/settings/account/`}>
            {t('更多账号信息', 'More account info')}<IconRightUpOutlineRegular size={12} />
          </ExternalLink>
        </div>
        <div className="dshAnywhereDivider" />
        {account.sessionEnded === true ? (
          <div className="dshAnywhereRow" role="status">
            <span className="dshAnywhereRowCopy">
              <span>{t('需要重新登录', 'Sign in again')}</span>
              <span className="dshAnywhereSecondary">{t('模型仍可继续使用，查看余额和用量需要重新登录。', 'Models keep working. Sign in again to see your balance and usage.')}</span>
            </span>
            <span className="dshAnywhereActions">
              {pending && attempt?.phase === 'waiting-browser' && attempt.authorizeUrl !== undefined && (
                <ExternalLink className="dshAnywhereLinkButton" href={attempt.authorizeUrl}>{t('在浏览器中打开', 'Open in browser')}</ExternalLink>
              )}
              {pending && attempt?.phase === 'waiting-browser' ? (
                <Button variant="outline" disabled={busy.has('cancel')}
                  onClick={() => { void run('cancel', ANYWHERE_ACCOUNT_ROUTES.cancel, { id: attempt.id }) }}>{t('取消', 'Cancel')}</Button>
              ) : (
                <Button variant="primary" disabled={busy.has('sign-in') || pending}
                  onClick={() => { void signIn('sign-in') }}>{t('重新登录', 'Sign in')}</Button>
              )}
            </span>
          </div>
        ) : (
          <>
            <div className="dshAnywhereRow">
              <span>{t('账户余额', 'Balance')}</span>
              <span className="dshAnywhereActions">
                {state.balance !== undefined ? (
                  <span className="dshAnywhereAmountColumn">
                    <span className="dshAnywhereAmount">{formatMoney(state.balance.available, money)}</span>
                  </span>
                ) : (
                  <span className="dshAnywhereSecondary">{state.balanceError === undefined ? t('正在读取…', 'Reading…') : problemText(state.balanceError, t)}</span>
                )}
                <button
                  type="button"
                  className="dshAnywhereBalanceRefresh"
                  aria-label={t('刷新余额', 'Refresh balance')}
                  title={t('刷新余额', 'Refresh balance')}
                  disabled={refreshingBalance}
                  data-spinning={refreshingBalance ? '' : undefined}
                  onClick={() => { void onRefreshBalance() }}
                >
                  <IconRefreshOutlineRegular size={16} />
                </button>
                <ExternalLink className="dshAnywhereLinkButton dshAnywherePrimary" href={`${state.origin}/console/settings/billing/`}>{t('充值', 'Top up')}</ExternalLink>
              </span>
            </div>
            {state.balance !== undefined && (
              <>
                <div className="dshAnywhereDivider" />
                <div className="dshAnywhereRow">
                  <span>{t('赠金余额', 'Bonus balance')}</span>
                  <span className="dshAnywhereAmountColumn">
                    <span className="dshAnywhereAmount">{formatMoney(state.balance.bonus ?? '0.000000', money)}</span>
                  </span>
                </div>
              </>
            )}
          </>
        )}
      </div>

      {state.modelsUpdate !== undefined && state.local.writeModels && state.custom !== true && (
        <div className="dshAnywhereUpdateNotice" role="status">
          <span>{modelsUpdateText(state.modelsUpdate, t)}</span>
          <Button variant="primary" size="sm" icon={<IconRefreshOutlineRegular size={16} />} disabled={refreshingModels}
            onClick={() => { void onRefreshModels() }}>
            {refreshingModels ? t('正在刷新…', 'Refreshing…') : t('刷新模型', 'Refresh models')}
          </Button>
        </div>
      )}

      {/* The account's parts side by side, in the tabs of the official Plugins page, with Usage's filters on the right. */}
      <div className="dshAnywhereTabsRow">
        <SegmentedTabs
          className="dshAnywhereTabs"
          label={t('账户内容', 'Account sections')}
          value={tab}
          items={parts}
          onChange={(next) => {
            if (next === 'models' && tab !== 'models') onEnterModels()
            setSelected(next)
          }}
        />
        {account.sessionEnded !== true && tab === 'usage' && (
          <AnywhereUsageFilters state={usageState} t={t} models={state.models} />
        )}
      </div>
      {account.sessionEnded !== true && (
        <div role="tabpanel" id={`${navId}-usage-panel`} aria-labelledby={`${navId}-usage`} hidden={tab !== 'usage'}>
          <AnywhereUsageBoard state={usageState} t={t} language={language} models={state.models} money={state.money} />
        </div>
      )}
      <div role="tabpanel" id={`${navId}-models-panel`} aria-labelledby={`${navId}-models`} hidden={tab !== 'models'}>
        <AnywhereModelsPanel state={state} t={t} act={act} gemini={gemini} modelSettings={modelSettings}
          refreshing={refreshingModels} onRefresh={onRefreshModels} />
      </div>
      <div role="tabpanel" id={`${navId}-local-panel`} aria-labelledby={`${navId}-local`} hidden={tab !== 'local'}>
        <div className="dshAnywhereRows">
          {placement !== undefined && <PlacementRows placement={placement} t={t} />}
          {dollars && <LocalCurrencyRow state={state} t={t} act={act} />}
          <AnywhereKeyRows state={state} t={t} act={act} />
          <AnywhereLocalFileRows state={state} t={t} act={act} />
          {account.memoryOnly === true && (
            <ControlRow label={t('登录状态', 'Sign-in')} description={t(
              '系统钥匙串不可用，退出应用后需要重新登录才能查看余额和用量。',
              'The system keychain is unavailable, so you will need to sign in again after quitting to see your balance and usage.',
            )} />
          )}
          {confirmSignOut ? (
            <ControlRow label={t('退出登录？', 'Sign out?')} description={t(
              '退出后会断开这台电脑，并移除本机的 Key 和 Tokens Anywhere 模型。',
              'Signing out disconnects this computer and removes its key and the Tokens Anywhere models.',
            )}>
              <Button variant="outline" size="sm" onClick={() => { setConfirmSignOut(false) }}>{t('取消', 'Cancel')}</Button>
              <Button variant="primary" size="sm" disabled={busy.has('sign-out')}
                onClick={() => { void run('sign-out', ANYWHERE_ACCOUNT_ROUTES.signOut).then(() => { setConfirmSignOut(false) }) }}>
                {busy.has('sign-out') ? t('正在退出…', 'Signing out…') : t('确认退出', 'Sign out')}
              </Button>
            </ControlRow>
          ) : (
            <ControlRow label={t('退出登录', 'Sign out')} description={t('断开这台电脑和这个账户的连接。', 'Disconnect this computer from this account.')}>
              <Button variant="outline" size="sm" onClick={() => { setConfirmSignOut(true) }}>{t('退出', 'Sign out')}</Button>
            </ControlRow>
          )}
        </div>
      </div>
    </>
  )
}

/**
 * Where the page shows: a Settings section, under a heading of its own like the Desktop settings beside it; the main
 * column, in the official entry pages' frame with the page title; or a Conversation View, whose tab names the page.
 */
export type AnywherePageFrame = 'section' | 'page' | 'view'

export function AnywhereAccountSettings({ language, modelSettings, placement, watchRoutes, frame = 'section' }: {
  language: string
  modelSettings: ModelSettings
  /** Where the account shows besides Settings; absent where it cannot be changed. */
  placement?: AnywherePlacement | undefined
  /** Edits saved in Settings → Models, which the page shows as soon as they land. */
  watchRoutes?: WatchRoutes | undefined
  frame?: AnywherePageFrame
}) {
  const t: Copy = useCallback((zh, en) => language.startsWith('zh') ? zh : en, [language])
  const [state, setState] = useState<AnywhereAccountSnapshot>()
  const [unreachable, setUnreachable] = useState(false)
  const [busy, setBusy] = useState<ReadonlySet<Control>>(new Set())
  const [error, setError] = useState<AnywhereProblem>()
  const [refreshingBalance, setRefreshingBalance] = useState(false)
  const [refreshingModels, setRefreshingModels] = useState(false)
  const [foregroundTick, setForegroundTick] = useState(0)
  const [avatarRetryTick, setAvatarRetryTick] = useState(0)
  const [siteSwitchOpen, setSiteSwitchOpen] = useState(false)
  const [switchBaselineAttemptId, setSwitchBaselineAttemptId] = useState<string | undefined>()
  const [sidebarSaving, setSidebarSaving] = useState(false)
  const [sidebarHiddenNotice, setSidebarHiddenNotice] = useState(false)
  const placementView = useSyncExternalStore(
    useCallback((listener) => placement === undefined ? () => {} : placement.subscribe(listener), [placement]),
    () => placement?.getSnapshot(),
    () => undefined,
  )
  useEffect(() => {
    if (placement !== undefined && placementView === undefined) {
      void placement.load().catch(() => {})
    }
  }, [placement, placementView])
  useEffect(() => {
    if (placementView?.sidebar === true || state?.account !== undefined) setSidebarHiddenNotice(false)
  }, [placementView?.sidebar, state?.account])
  const toggleSidebarVisibility = useCallback((): void => {
    if (placement === undefined || placementView === undefined || !placementView.writable || sidebarSaving) return
    const next = !placementView.sidebar
    setSidebarSaving(true)
    setError(undefined)
    void placement.set({ sidebar: next }).then(
      () => { if (!next) setSidebarHiddenNotice(true) },
      () => { setError({ code: 'failed' }) },
    ).finally(() => { setSidebarSaving(false) })
  }, [placement, placementView, sidebarSaving])
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])
  const stateLoaded = state !== undefined
  const hasAccount = state?.account !== undefined
  const prevHasAccountRef = useRef<boolean | undefined>(undefined)
  const signedIn = state?.account !== undefined && state.account.sessionEnded !== true
  const signedInRef = useRef(false)
  signedInRef.current = signedIn
  const enterCheckedRef = useRef(false)
  const pending = state?.attempt !== undefined && PENDING_PHASES.includes(state.attempt.phase)
  // The Host reads the balance in the background and answers without it.
  const balanceDue = state?.account !== undefined && state.account.sessionEnded !== true && state.balance === undefined && state.balanceError === undefined

  useEffect(() => {
    if (!stateLoaded) return
    const prev = prevHasAccountRef.current
    prevHasAccountRef.current = hasAccount
    if (prev === undefined) {
      if (hasAccount) void placement?.load().catch(() => {})
      return
    }
    if (prev !== hasAccount) void placement?.load().catch(() => {})
  }, [stateLoaded, hasAccount, placement])

  const silentCheck = useCallback(async (reason: 'enter' | 'focus'): Promise<void> => {
    try {
      const reply = await callHost(`${ANYWHERE_ACCOUNT_ROUTES.state}?${reason}=1`)
      if (!mountedRef.current || reply.state === undefined) return
      setState(reply.state)
      setUnreachable(false)
    } catch {
      // Background checks stay silent; the main poll surfaces Host unreachability.
    }
  }, [])

  useEffect(() => {
    let stopped = false
    const read = async (): Promise<void> => {
      try {
        const reply = await callHost(ANYWHERE_ACCOUNT_ROUTES.state)
        if (stopped || reply.state === undefined) return
        setState(reply.state)
        setUnreachable(false)
      } catch {
        if (!stopped) setUnreachable(true)
      }
    }
    void read()
    const timer = setInterval(() => { void read() }, pending || balanceDue ? POLL_WAITING_MS : POLL_IDLE_MS)
    const unwatch = watchRoutes?.(() => { void read() })
    return () => { stopped = true; clearInterval(timer); unwatch?.() }
  }, [pending, balanceDue, watchRoutes])

  useEffect(() => {
    if (!signedIn) {
      enterCheckedRef.current = false
      return
    }
    if (enterCheckedRef.current) return
    enterCheckedRef.current = true
    void silentCheck('enter')
  }, [signedIn, silentCheck])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return
    let lastTrigger = 0
    const onForeground = (): void => {
      if (!mountedRef.current || document.visibilityState === 'hidden' || !signedInRef.current) return
      const now = Date.now()
      if (now - lastTrigger < FOREGROUND_THROTTLE_MS) return
      lastTrigger = now
      setForegroundTick(value => value + 1)
      void silentCheck('focus')
    }
    const onVisibility = (): void => { if (document.visibilityState === 'visible') onForeground() }
    window.addEventListener('focus', onForeground)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', onForeground)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [silentCheck])

  const enterModels = useCallback((): void => {
    if (signedInRef.current) void silentCheck('enter')
  }, [silentCheck])

  const act = useCallback(async (path: string, body: object = {}): Promise<RouteReply | undefined> => {
    setError(undefined)
    try {
      const reply = await callHost(path, body)
      if (reply.state !== undefined) setState(reply.state)
      if (reply.error !== undefined) setError(reply.error)
      return reply
    } catch {
      setError({ code: 'failed' })
      return undefined
    }
  }, [])

  const refreshBalance = useCallback(async (): Promise<void> => {
    setRefreshingBalance(true)
    setAvatarRetryTick(value => value + 1)
    setError(undefined)
    try {
      const reply = await callHost(`${ANYWHERE_ACCOUNT_ROUTES.state}?refresh=balance`)
      if (reply.state !== undefined) {
        setState(reply.state)
        setUnreachable(false)
      }
      if (reply.error !== undefined) setError(reply.error)
    } catch {
      setError({ code: 'failed' })
    } finally {
      setRefreshingBalance(false)
    }
  }, [])

  const refreshModels = useCallback(async (): Promise<void> => {
    setRefreshingModels(true)
    try {
      await act(ANYWHERE_ACCOUNT_ROUTES.refresh, {})
    } finally {
      setRefreshingModels(false)
    }
  }, [act])

  const run = useCallback(async (control: Control, path: string, body: object = {}): Promise<RouteReply | undefined> => {
    setBusy(current => new Set(current).add(control))
    try {
      return await act(path, body)
    } finally {
      setBusy((current) => {
        const next = new Set(current)
        next.delete(control)
        return next
      })
    }
  }, [act])

  const signIn = useCallback(async (control: Control, body?: object): Promise<void> => {
    const reply = await run(control, ANYWHERE_ACCOUNT_ROUTES.signIn, body)
    const result = reply?.result as SignInReply | undefined
    const authorizeUrl = result?.authorizeUrl ?? reply?.state?.attempt?.authorizeUrl
    const opened = result?.opened === true || reply?.state?.attempt?.openedInWindow === true
    if (authorizeUrl !== undefined && !opened) openInBrowser(authorizeUrl)
  }, [run])

  const signedInEdition = state?.account !== undefined ? originEdition(state.origin) : undefined
  const canSwitchInHeader = frame === 'section' && signedInEdition !== undefined && state?.canSwitchEdition === true
  const signedInCustomHost = (() => {
    if (state?.account === undefined || signedInEdition !== undefined) return undefined
    try { return new URL(state.origin).host } catch { return undefined }
  })()

  useEffect(() => {
    if (!canSwitchInHeader) setSiteSwitchOpen(false)
  }, [canSwitchInHeader])

  const openSiteSwitch = useCallback((): void => {
    setSwitchBaselineAttemptId(state?.attempt?.id)
    setSiteSwitchOpen(true)
  }, [state?.attempt?.id])

  const closeSiteSwitch = useCallback((): void => {
    setSiteSwitchOpen(false)
  }, [])

  const isLanding = state !== undefined && state.account === undefined

  return (
    <div className="dshAnywherePage" data-tokens-anywhere="" data-frame={frame}>
      {frame !== 'view' && (
        // As the official title rows: the title, then its tags. In the main column the row, which reaches the window's
        // top strip, drags the window like the Plugins page's.
        <header
          className={isLanding ? 'dshAnywhereHeader dshAnywhereLandingHeader' : 'dshAnywhereHeader'}
          data-window-drag={frame === 'page' ? '' : undefined}
        >
          <div className="dshAnywhereHeaderBrand">
            {isLanding ? (
              <span className="dshAnywhereLandingWordmark" role="img" aria-label="Tokens Anywhere" />
            ) : (
              frame === 'page' ? <h1>Tokens Anywhere</h1> : <h2>Tokens Anywhere</h2>
            )}
            <Tag className="dshAnywhereStatusTag" tone="info">Beta</Tag>
            {signedInEdition !== undefined && (canSwitchInHeader ? (
              <button
                type="button"
                className="dshAnywhereEditionTrigger"
                aria-label={editionLabel(signedInEdition, t)}
                data-tokens-anywhere-edition-switch={signedInEdition}
                onClick={openSiteSwitch}
              >
                <Tag className="dshAnywhereStatusTag" tone="neutral">{editionLabel(signedInEdition, t)}</Tag>
              </button>
            ) : (
              <Tag className="dshAnywhereStatusTag" tone="neutral">{editionLabel(signedInEdition, t)}</Tag>
            ))}
            {signedInCustomHost !== undefined && <Tag className="dshAnywhereStatusTag" tone="neutral">{signedInCustomHost}</Tag>}
          </div>
          {isLanding && placementView !== undefined && (
            <div
              className="dshAnywhereLandingSidebarCtrl"
              title={t('关闭后将从左侧边栏隐藏，之后可随时在「设置 → Tokens Anywhere」重新开启。', 'Turn off to hide from the left sidebar; reopen anytime in Settings → Tokens Anywhere.')}
            >
              <span
                className="dshAnywhereLandingSidebarLabel"
                onClick={toggleSidebarVisibility}
              >
                {t('在侧边栏显示', 'Show in sidebar')}
              </span>
              <button
                type="button"
                role="switch"
                className="dshAnywhereToggle dshAnywhereLandingSwitch"
                aria-checked={placementView.sidebar}
                aria-label={t('在侧边栏显示', 'Show in sidebar')}
                disabled={sidebarSaving || !placementView.writable}
                data-tokens-anywhere-landing-sidebar=""
                onClick={toggleSidebarVisibility}
              >
                <span className="dshAnywhereToggleKnob" />
              </button>
            </div>
          )}
        </header>
      )}
      {canSwitchInHeader && (
        <SiteSwitchModal
          open={siteSwitchOpen}
          currentEdition={signedInEdition}
          attempt={state?.attempt}
          initialAttemptId={switchBaselineAttemptId}
          t={t}
          busy={busy}
          onClose={closeSiteSwitch}
          run={run}
          signIn={signIn}
        />
      )}
      <div className="dshAnywhereSection">
        {state === undefined && !unreachable && <p className="dshAnywhereSecondary" role="status">{t('正在读取…', 'Loading…')}</p>}
        {unreachable && <p className="dshAnywhereError" role="alert">{t('暂时读不到账户状态。', 'The account state is unavailable right now.')}</p>}
        {error !== undefined && <p className="dshAnywhereError" role="alert">{problemText(error, t)}</p>}
        {state !== undefined && state.account === undefined && (
          <SignedOut
            state={state} t={t} busy={busy} run={run} signIn={signIn} notice={state.notice}
            sidebarHiddenNotice={sidebarHiddenNotice && placementView?.sidebar === false}
          />
        )}
        {state?.account !== undefined && (
          <SignedIn
            state={state} t={t} language={language} busy={busy} run={run} signIn={signIn} act={act}
            modelSettings={modelSettings} placement={placement}
            refreshingBalance={refreshingBalance} onRefreshBalance={refreshBalance}
            refreshingModels={refreshingModels} onRefreshModels={refreshModels}
            onEnterModels={enterModels}
            foregroundTick={foregroundTick}
            avatarRetryKey={foregroundTick + avatarRetryTick}
          />
        )}
      </div>
    </div>
  )
}
