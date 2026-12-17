/**
 * Live public chat model price list for the signed-out landing page (`GET /api/tokens-anywhere/pricing`),
 * comparing each live model price against its vendor's official API list price. Uses static inline SVG vendor marks
 * (never rendering raw upstream SVG markup) and degrades silently when offline.
 */
import { useEffect, useMemo, useState } from 'react'
import {
  ANYWHERE_ACCOUNT_ROUTES, type AnywhereCurrency, type AnywhereLandingPricing, type AnywhereModelFamily,
} from '../account.ts'
import { callHost, formatTokenLimit, type Copy } from './shared.ts'

function ProviderMark({ family }: { family: AnywhereModelFamily }) {
  switch (family) {
    case 'deepseek':
      return (
        <svg className="dshAnywhereLandingProviderIcon" viewBox="0 0 50 50" fill="currentColor" aria-hidden="true">
          <path d="M48.8354 10.0479C48.3232 9.79199 48.1025 10.2798 47.8032 10.5278C47.7007 10.6079 47.6143 10.7119 47.5273 10.8076C46.7793 11.624 45.9048 12.1597 44.7622 12.0957C43.0923 12 41.666 12.5356 40.4058 13.8398C40.1377 12.2319 39.2476 11.272 37.8926 10.6558C37.1836 10.3359 36.4668 10.0156 35.9702 9.31982C35.6235 8.82373 35.5293 8.27197 35.356 7.72754C35.2456 7.3999 35.1353 7.06396 34.7651 7.00781C34.3633 6.94385 34.2056 7.2876 34.0479 7.57568C33.418 8.75195 33.1733 10.0479 33.1973 11.3599C33.2524 14.312 34.4736 16.6641 36.8999 18.3359C37.1758 18.5278 37.2466 18.7197 37.1597 19C36.9946 19.5757 36.7974 20.1357 36.624 20.7119C36.5137 21.0801 36.3486 21.1597 35.9624 21C34.6309 20.4321 33.481 19.5918 32.4644 18.5757C30.7393 16.8721 29.1792 14.9917 27.2334 13.52C26.7764 13.1758 26.3193 12.856 25.8467 12.5518C23.8618 10.584 26.1069 8.96777 26.627 8.77588C27.1704 8.57568 26.8159 7.8877 25.0591 7.896C23.3022 7.90381 21.6953 8.50391 19.647 9.30371C19.3477 9.42383 19.0322 9.51172 18.7095 9.58398C16.8501 9.22363 14.9199 9.14355 12.9033 9.37598C9.10596 9.80762 6.07275 11.6396 3.84326 14.7681C1.16455 18.5278 0.53418 22.7998 1.30664 27.2559C2.11768 31.9521 4.46582 35.8398 8.07373 38.8799C11.8159 42.0322 16.1255 43.5762 21.041 43.2803C24.0269 43.104 27.3516 42.6963 31.1016 39.4561C32.0469 39.936 33.0396 40.1279 34.686 40.272C35.9546 40.3921 37.1758 40.208 38.1211 40.0078C39.6021 39.688 39.4995 38.2881 38.9639 38.0322C34.623 35.9678 35.5762 36.8081 34.71 36.1279C36.9155 33.4639 40.2402 30.6958 41.54 21.728C41.6426 21.0161 41.5557 20.5679 41.54 19.9917C41.5322 19.6396 41.6108 19.5039 42.0049 19.4639C43.0923 19.3359 44.1479 19.0317 45.1167 18.4878C47.9292 16.9199 49.064 14.3438 49.3315 11.2559C49.3711 10.7837 49.3237 10.2959 48.8354 10.0479ZM24.3262 37.8398C20.1196 34.4639 18.0791 33.3521 17.2358 33.3999C16.4482 33.4482 16.5898 34.3682 16.7632 34.9678C16.9443 35.5601 17.1812 35.9683 17.5117 36.4878C17.7402 36.832 17.8979 37.3442 17.2832 37.728C15.9282 38.584 13.5728 37.4399 13.4624 37.3838C10.7207 35.7358 8.42822 33.5601 6.81348 30.584C5.25342 27.7197 4.34766 24.6479 4.19775 21.3677C4.1582 20.5757 4.38672 20.2959 5.15869 20.1519C6.17529 19.96 7.22314 19.9199 8.23926 20.0718C12.5327 20.7119 16.1885 22.6719 19.2529 25.7759C21.002 27.5439 22.3252 29.6558 23.6885 31.7202C25.1377 33.9121 26.6978 36 28.6831 37.7119C29.3843 38.312 29.9434 38.7681 30.479 39.104C28.8643 39.2881 26.1699 39.3281 24.3262 37.8398ZM26.3433 24.6001C26.3433 24.248 26.6191 23.9678 26.9658 23.9678C27.0444 23.9678 27.1152 23.9839 27.1782 24.0078C27.2651 24.04 27.3438 24.0879 27.4067 24.1602C27.5171 24.272 27.5801 24.4321 27.5801 24.6001C27.5801 24.9521 27.3042 25.2319 26.9575 25.2319C26.6108 25.2319 26.3433 24.9521 26.3433 24.6001ZM32.6064 27.8799C32.2046 28.0479 31.8027 28.1919 31.4165 28.208C30.8179 28.2397 30.1641 27.9922 29.8096 27.688C29.2583 27.2158 28.8643 26.9521 28.6987 26.1279C28.6279 25.7759 28.6675 25.2319 28.7305 24.9199C28.8721 24.248 28.7144 23.8159 28.2495 23.4238C27.8716 23.104 27.3911 23.0161 26.8633 23.0161C26.666 23.0161 26.4849 22.9277 26.3511 22.856C26.1304 22.7441 25.9492 22.4639 26.1226 22.1201C26.1777 22.0078 26.4458 21.7358 26.5088 21.688C27.2256 21.272 28.0527 21.4077 28.8169 21.7197C29.5259 22.0161 30.0615 22.5601 30.834 23.3281C31.6216 24.2559 31.7632 24.5117 32.2124 25.208C32.5669 25.752 32.8901 26.312 33.1104 26.9521C33.2446 27.3521 33.0713 27.6802 32.6064 27.8799Z" />
        </svg>
      )
    case 'kimi':
      return (
        <svg className="dshAnywhereLandingProviderIcon" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true">
          <path d="M21.846 0a1.923 1.923 0 110 3.846H20.15a.226.226 0 01-.227-.226V1.923C19.923.861 20.784 0 21.846 0z" />
          <path d="M11.065 11.199l7.257-7.2c.137-.136.06-.41-.116-.41H14.3a.164.164 0 00-.117.051l-7.82 7.756c-.122.12-.302.013-.302-.179V3.82c0-.127-.083-.23-.185-.23H3.186c-.103 0-.186.103-.186.23V19.77c0 .128.083.23.186.23h2.69c.103 0 .186-.102.186-.23v-3.25c0-.069.025-.135.069-.178l2.424-2.406a.158.158 0 01.205-.023l6.484 4.772a7.677 7.677 0 003.453 1.283c.108.012.2-.095.2-.23v-3.06c0-.117-.07-.212-.164-.227a5.028 5.028 0 01-2.027-.807l-5.613-4.064c-.117-.078-.132-.279-.028-.381z" />
        </svg>
      )
    case 'glm':
      return (
        <svg className="dshAnywhereLandingProviderIcon" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true">
          <path d="M11.991 23.503a.24.24 0 00-.244.248.24.24 0 00.244.249.24.24 0 00.245-.249.24.24 0 00-.22-.247l-.025-.001zM9.671 5.365a1.697 1.697 0 011.099 2.132l-.071.172-.016.04-.018.054c-.07.16-.104.32-.104.498-.035.71.47 1.279 1.186 1.314h.366c1.309.053 2.338 1.173 2.286 2.523-.052 1.332-1.152 2.38-2.478 2.327h-.174c-.715.018-1.274.64-1.239 1.368 0 .124.018.23.053.337.209.373.54.658.96.8.75.23 1.517-.125 1.9-.782l.018-.035c.402-.64 1.17-.96 1.92-.711.854.284 1.378 1.226 1.099 2.167a1.661 1.661 0 01-2.077 1.102 1.711 1.711 0 01-.907-.711l-.017-.035c-.2-.323-.463-.58-.851-.711l-.056-.018a1.646 1.646 0 00-1.954.746 1.66 1.66 0 01-1.065.764 1.677 1.677 0 01-1.989-1.279c-.209-.906.332-1.83 1.257-2.043a1.51 1.51 0 01.296-.035h.018c.68-.071 1.151-.622 1.116-1.333a1.307 1.307 0 00-.227-.693 2.515 2.515 0 01-.366-1.403 2.39 2.39 0 01.366-1.208c.14-.195.21-.444.227-.693.018-.71-.506-1.261-1.186-1.332l-.07-.018a1.43 1.43 0 01-.299-.07l-.05-.019a1.7 1.7 0 01-1.047-2.114 1.68 1.68 0 012.094-1.101zm-5.575 10.11c.26-.264.639-.367.994-.27.355.096.633.379.728.74.095.362-.007.748-.267 1.013-.402.41-1.053.41-1.455 0a1.062 1.062 0 010-1.482zm14.845-.294c.359-.09.738.024.992.297.254.274.344.665.237 1.025-.107.36-.396.634-.756.718-.551.128-1.1-.22-1.23-.781a1.05 1.05 0 01.757-1.26zm-.064-4.39c.314.32.49.753.49 1.206 0 .452-.176.886-.49 1.206-.315.32-.74.5-1.185.5-.444 0-.87-.18-1.184-.5a1.727 1.727 0 010-2.412 1.654 1.654 0 012.369 0zm-11.243.163c.364.484.447 1.128.218 1.691a1.665 1.665 0 01-2.188.923c-.855-.36-1.26-1.358-.907-2.228a1.68 1.68 0 011.33-1.038c.593-.08 1.183.169 1.547.652zm11.545-4.221c.368 0 .708.2.892.524.184.324.184.724 0 1.048a1.026 1.026 0 01-.892.524c-.568 0-1.03-.47-1.03-1.048 0-.579.462-1.048 1.03-1.048zm-14.358 0c.368 0 .707.2.891.524.184.324.184.724 0 1.048a1.026 1.026 0 01-.891.524c-.569 0-1.03-.47-1.03-1.048 0-.579.461-1.048 1.03-1.048zm10.031-1.475c.925 0 1.675.764 1.675 1.706s-.75 1.705-1.675 1.705-1.674-.763-1.674-1.705c0-.942.75-1.706 1.674-1.706zm-2.626-.684c.362-.082.653-.356.761-.718a1.062 1.062 0 00-.238-1.028 1.017 1.017 0 00-.996-.294c-.547.14-.881.7-.752 1.257.13.558.675.907 1.225.783zm0 16.876c.359-.087.644-.36.75-.72a1.062 1.062 0 00-.237-1.019 1.018 1.018 0 00-.985-.301 1.037 1.037 0 00-.762.717c-.108.361-.017.754.239 1.028.245.263.606.377.953.305l.043-.01z" />
        </svg>
      )
    case 'minimax':
      return (
        <svg className="dshAnywhereLandingProviderIcon" viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true">
          <path d="M16.278 2c1.156 0 2.093.927 2.093 2.07v12.501a.74.74 0 00.744.709.74.74 0 00.743-.709V9.099a2.06 2.06 0 012.071-2.049A2.06 2.06 0 0124 9.1v6.561a.649.649 0 01-.652.645.649.649 0 01-.653-.645V9.1a.762.762 0 00-.766-.758.762.762 0 00-.766.758v7.472a2.037 2.037 0 01-2.048 2.026 2.037 2.037 0 01-2.048-2.026v-12.5a.785.785 0 00-.788-.753.785.785 0 00-.789.752l-.001 15.904A2.037 2.037 0 0113.441 22a2.037 2.037 0 01-2.048-2.026V18.04c0-.356.292-.645.652-.645.36 0 .652.289.652.645v1.934c0 .263.142.506.372.638.23.131.514.131.744 0a.734.734 0 00.372-.638V4.07c0-1.143.937-2.07 2.093-2.07zm-5.674 0c1.156 0 2.093.927 2.093 2.07v11.523a.648.648 0 01-.652.645.648.648 0 01-.652-.645V4.07a.785.785 0 00-.789-.78.785.785 0 00-.789.78v14.013a2.06 2.06 0 01-2.07 2.048 2.06 2.06 0 01-2.071-2.048V9.1a.762.762 0 00-.766-.758.762.762 0 00-.766.758v3.8a2.06 2.06 0 01-2.071 2.049A2.06 2.06 0 010 12.9v-1.378c0-.357.292-.646.652-.646.36 0 .653.29.653.646V12.9c0 .418.343.757.766.757s.766-.339.766-.757V9.099a2.06 2.06 0 012.07-2.048 2.06 2.06 0 012.071 2.048v8.984c0 .419.343.758.767.758.423 0 .766-.339.766-.758V4.07c0-1.143.937-2.07 2.093-2.07z" />
        </svg>
      )
    default:
      return (
        <svg className="dshAnywhereLandingProviderIcon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <circle cx="10" cy="10" r="6.5" />
          <circle cx="10" cy="10" r="2" fill="currentColor" stroke="none" />
        </svg>
      )
  }
}

/** Format a per-1M token decimal price string cleanly without losing sub-cent cache rates (e.g. `0.009`). */
export function formatLandingUnitPrice(value: string, currency: AnywhereCurrency): string {
  const symbol = currency === 'CNY' ? '¥' : '$'
  const num = Number(value)
  if (!Number.isFinite(num)) return `${symbol}${value}`
  if (num === 0) return `${symbol}0.00`
  if (num < 0.01) return `${symbol}${num.toFixed(4).replace(/0+$/, '')}`
  if (num < 1) {
    const trimmed = num.toFixed(3).replace(/0+$/, '')
    const decimals = trimmed.split('.')[1]?.length ?? 0
    return `${symbol}${decimals < 2 ? num.toFixed(2) : trimmed}`
  }
  const trimmed = num.toFixed(3).replace(/0+$/, '')
  const decimals = trimmed.split('.')[1]?.length ?? 0
  return `${symbol}${decimals < 2 ? num.toFixed(2) : trimmed}`
}

/** Format a ratio in Chinese discount notation (`0.45` -> `"4.5"`, `0.6` -> `"6"`, `0.78` -> `"7.8"`). */
export function formatOfficialDiscountZh(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return ''
  const fold = Math.round(ratio * 100) / 10
  return Number.isInteger(fold) ? String(fold) : fold.toFixed(1)
}

/** Format a ratio as an integer percentage (`0.45` -> `"45%"`, `0.6` -> `"60%"`) for English copy. */
export function formatOfficialPercentEn(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return ''
  return `${Math.round(ratio * 100)}%`
}

export function LandingPriceSection({ t }: { t: Copy }) {
  const [pricing, setPricing] = useState<AnywhereLandingPricing>()
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<string>('all')

  useEffect(() => {
    let cancelled = false
    void callHost<AnywhereLandingPricing>(ANYWHERE_ACCOUNT_ROUTES.pricing).then(
      (reply) => {
        if (cancelled) return
        if (reply.result !== undefined && reply.result.models.length > 0) setPricing(reply.result)
        setLoading(false)
      },
      () => {
        if (!cancelled) setLoading(false)
      },
    )
    return () => { cancelled = true }
  }, [])

  const providers = useMemo(() => {
    if (pricing === undefined) return []
    const seen = new Map<string, string>()
    for (const row of pricing.models) {
      if (!seen.has(row.family)) seen.set(row.family, row.providerLabel)
    }
    return [...seen.entries()].map(([id, label]) => ({ id, label }))
  }, [pricing])

  const visibleModels = useMemo(() => {
    if (pricing === undefined) return []
    if (filter === 'all') return pricing.models
    return pricing.models.filter(model => model.family === filter)
  }, [pricing, filter])

  const lowestRatio = useMemo(() => {
    let lowest: number | undefined
    for (const model of visibleModels) {
      if (model.officialRatio === undefined) continue
      if (lowest === undefined || model.officialRatio < lowest) lowest = model.officialRatio
    }
    return lowest
  }, [visibleModels])

  if (!loading && (pricing === undefined || pricing.models.length === 0)) return null

  const currency: AnywhereCurrency = 'CNY'
  const hasComparison = loading || lowestRatio !== undefined
  const lowestDiscountZh = lowestRatio === undefined ? undefined : formatOfficialDiscountZh(lowestRatio)
  const lowestPercentEn = lowestRatio === undefined ? undefined : formatOfficialPercentEn(lowestRatio)
  const lead = lowestRatio !== undefined
    ? t('实时价格 · 单位：元 / 百万 Token · 对比各厂商官方 API 标准价', 'Live rates · CNY per 1M tokens · Compared to official API rates')
    : t('实时价格 · 单位：元 / 百万 Token', 'Live rates · CNY per 1M tokens')

  return (
    <section className="dshAnywhereLandingPricing" data-tokens-anywhere-landing-pricing="">
      <div className="dshAnywhereLandingSectionHead">
        <h2 className="dshAnywhereLandingSectionTitle">
          <span>{t('主流模型，', 'Leading models, ')}</span>
          {lowestDiscountZh !== undefined && lowestPercentEn !== undefined ? (
            <span className="dshAnywhereToneDiscount" data-tokens-anywhere-lowest-discount={lowestDiscountZh}>
              {t(`低至官方 ${lowestDiscountZh} 折。`, `as low as ${lowestPercentEn} of official.`)}
            </span>
          ) : (
            <span className="dshAnywhereToneGold">{t('价格透明。', 'clear pricing.')}</span>
          )}
        </h2>
        <p className="dshAnywhereLandingSectionLead">{lead}</p>
      </div>

      {providers.length > 1 && (
        <div className="dshAnywhereLandingFilters" role="group" aria-label={t('按厂商筛选', 'Filter by provider')}>
          <button
            type="button"
            className="dshAnywhereLandingChip"
            aria-pressed={filter === 'all'}
            onClick={() => { setFilter('all') }}
          >
            {t('全部厂商', 'All providers')}
          </button>
          {providers.map(provider => (
            <button
              key={provider.id}
              type="button"
              className="dshAnywhereLandingChip"
              aria-pressed={filter === provider.id}
              onClick={() => { setFilter(provider.id) }}
            >
              {provider.label}
            </button>
          ))}
        </div>
      )}

      <div className="dshAnywhereLandingTableWrap">
        <table className="dshAnywhereLandingPriceTable">
          <thead>
            <tr>
              <th>{t('模型', 'Model')}</th>
              <th>{t('输入 / 1M', 'Input / 1M')}</th>
              <th>{t('缓存命中 / 1M', 'Cached / 1M')}</th>
              <th>{t('输出 / 1M', 'Output / 1M')}</th>
              {hasComparison && <th>{t('对比官方', 'vs. Official')}</th>}
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 4 }, (_, index) => (
              <tr key={index} className="dshAnywhereLandingSkeletonRow" aria-hidden="true">
                <td>
                  <div className="dshAnywhereLandingModelCell">
                    <span className="dshAnywhereLandingSkeletonCircle" />
                    <div className="dshAnywhereLandingModelMeta">
                      <span className="dshAnywhereLandingSkeletonLine" style={{ width: 132 }} />
                      <span className="dshAnywhereLandingSkeletonLine dshAnywhereLandingSkeletonSub" style={{ width: 64 }} />
                    </div>
                  </div>
                </td>
                <td><span className="dshAnywhereLandingSkeletonLine dshAnywhereLandingSkeletonNum" /></td>
                <td><span className="dshAnywhereLandingSkeletonLine dshAnywhereLandingSkeletonNum" /></td>
                <td><span className="dshAnywhereLandingSkeletonLine dshAnywhereLandingSkeletonNum" /></td>
                <td><span className="dshAnywhereLandingSkeletonLine dshAnywhereLandingSkeletonBadge" /></td>
              </tr>
            ))}
            {!loading && visibleModels.map(model => {
              const discountZh = model.officialRatio === undefined ? undefined : formatOfficialDiscountZh(model.officialRatio)
              const percentEn = model.officialRatio === undefined ? undefined : formatOfficialPercentEn(model.officialRatio)
              return (
                <tr key={model.id}>
                  <td>
                    <div className="dshAnywhereLandingModelCell">
                      <ProviderMark family={model.family} />
                      <div className="dshAnywhereLandingModelMeta">
                        <div className="dshAnywhereLandingModelNameRow">
                          <span className="dshAnywhereLandingModelName">{model.name}</span>
                          {model.contextWindow !== undefined && (
                            <span className="dshAnywhereLandingCtxBadge">{formatTokenLimit(model.contextWindow)}</span>
                          )}
                        </div>
                        <span className="dshAnywhereLandingProviderLabel">{model.providerLabel}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="dshAnywhereLandingPriceStack">
                      <span className="dshAnywhereLandingPriceVal">
                        {formatLandingUnitPrice(model.input, currency)}
                      </span>
                      {model.officialInput !== undefined && (
                        <span className="dshAnywhereLandingOfficialPrice">
                          {t('官方', 'Official')} {formatLandingUnitPrice(model.officialInput, currency)}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="dshAnywhereLandingMutedNum">
                    <div className="dshAnywhereLandingPriceStack">
                      <span>{formatLandingUnitPrice(model.cacheRead, currency)}</span>
                      {model.officialCacheRead !== undefined && (
                        <span className="dshAnywhereLandingOfficialPrice">
                          {t('官方', 'Official')} {formatLandingUnitPrice(model.officialCacheRead, currency)}
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="dshAnywhereLandingPriceStack">
                      <span>{formatLandingUnitPrice(model.output, currency)}</span>
                      {model.officialOutput !== undefined && (
                        <span className="dshAnywhereLandingOfficialPrice">
                          {t('官方', 'Official')} {formatLandingUnitPrice(model.officialOutput, currency)}
                        </span>
                      )}
                    </div>
                  </td>
                  {hasComparison && (
                    <td>
                      {discountZh !== undefined && percentEn !== undefined ? (
                        <span
                          className="dshAnywhereLandingRatioBadge"
                          data-tokens-anywhere-model-discount={discountZh}
                        >
                          {t(`官方 ${discountZh} 折`, `${percentEn} of official`)}
                        </span>
                      ) : (
                        <span className="dshAnywhereLandingMutedNum">—</span>
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {pricing !== undefined && (
        <div className="dshAnywhereLandingPriceFooter">
          <a
            className="dshAnywhereLandingTextLink"
            href={`${pricing.origin}/pricing`}
            target="_blank"
            rel="noreferrer"
          >
            <span>{t('在网页查看完整计费说明', 'View full pricing on the web')}</span>
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 11L11 5M6 5h5v5" />
            </svg>
          </a>
          {lowestRatio !== undefined && (
            <div className="dshAnywhereLandingPriceNotes">
              <span>
                {t('官方折扣按本站实时价相对各厂商公开 API 标准价（输入/输出均值）动态换算。', 'Official comparison uses live rates against each vendor’s published base API price (input/output average).')}
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
