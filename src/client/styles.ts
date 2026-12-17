/**
 * Anywhere account page styles. The cards take the official account page's measures (dsh-client-ui-settings-account in
 * 0.2.1-rc.5) under names of their own, since those class names are hashed per release; in Settings the page frame,
 * switch rows and dropdowns take the Desktop settings sections' (dsh-desktop-next src/client/desktop-settings-styles.ts)
 * under this plugin's names, so the page looks the same wherever it loads, while the main column takes the official
 * entry pages' frame (the Plugins page); the usage board follows the one-series chart spec: thin columns, hairline grid,
 * text in text tokens.
 */
import { TOKENS_ANYWHERE_WORDMARK_MASK_URI } from './wordmark.ts'

const SERIES = 'var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6)'
const STYLE_ID = 'tokens-anywhere-styles'

const CSS = `
.dshAnywherePage {
  display: flex; flex-direction: column; gap: 24px; width: min(100%, 880px); padding: 2px 0 36px;
  color: var(--dsw-alias-label-primary);
}
/* Title rows as the official pages draw theirs: the title, then its tags. */
.dshAnywhereHeader { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.dshAnywhereHeaderBrand { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.dshAnywhereHeader h2 { margin: 0; font-size: 22px; font-weight: 600; line-height: 1.35; }
.dshAnywhereLandingHeader { justify-content: space-between; gap: 10px 20px; }
/* The official status tag size: beside a larger title, the capsule's own line box shows. */
.dshAnywhereStatusTag { height: 18px; padding: 0 7px; font-size: 10px; line-height: 1; }
/* Subtle edition badge trigger in Settings header: visually identical to a plain tag at rest. */
.dshAnywhereEditionTrigger {
  display: inline-flex; align-items: center; margin: 0; padding: 0; border: 0;
  border-radius: 999px; background: transparent; font: inherit; line-height: 0; cursor: pointer;
}
.dshAnywhereEditionTrigger:hover .dshAnywhereStatusTag { opacity: .8; }
.dshAnywhereEditionTrigger:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dshAnywhereError {
  margin: 0; padding: 10px 12px; border-radius: 8px; font-size: 12px; line-height: 1.55;
  color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);
}
.dshAnywhereUpdateNotice {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 14px; border-radius: var(--dsw-radius-lg, 10px);
  border: .5px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent);
  color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 20px;
}
.dshAnywhereUpdateNotice > span { min-width: 0; flex: 1; }
.dshAnywhereBalanceRefresh {
  display: inline-flex; flex: none; align-items: center; justify-content: center;
  width: 28px; height: 28px; padding: 0; border: 0; border-radius: var(--dsw-radius-sm, 6px);
  background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer;
}
.dshAnywhereBalanceRefresh:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary);
}
.dshAnywhereBalanceRefresh:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dshAnywhereBalanceRefresh:disabled { cursor: default; opacity: .55; }
@keyframes dshAnywhereSpin { to { transform: rotate(360deg); } }
.dshAnywhereBalanceRefresh[data-spinning] svg { animation: dshAnywhereSpin .9s linear infinite; }
.dshAnywhereBadge {
  display: inline-flex; align-items: center; min-height: 20px; padding: 1px 8px; border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 400;
}
.dshAnywhereToggleRow {
  display: flex; align-items: center; justify-content: space-between; gap: 24px; min-width: 0; padding: 16px 0;
  border: 0; border-bottom: .5px solid var(--dsw-alias-border-l2); border-radius: 0; background: transparent;
}
.dshAnywhereToggleCopy { display: flex; flex: 1; flex-direction: column; gap: 4px; min-width: 0; }
.dshAnywhereToggleLabel {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0;
  color: var(--dsw-alias-label-primary); font-size: 14px; line-height: 22px;
}
.dshAnywhereToggleDescription { margin: 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; font-weight: 400; line-height: 18px; }
.dshAnywhereToggleControl { display: inline-flex; flex: 0 0 auto; align-items: center; gap: 8px; }
.dshAnywhereToggle {
  box-sizing: border-box; position: relative; flex: 0 0 auto; width: 36px; height: 20px; padding: 2px;
  border: 0; border-radius: 999px; corner-shape: round; background: var(--dsw-alias-border-l3); cursor: pointer;
}
.dshAnywhereToggle[aria-checked="true"] { background: var(--dsw-alias-brand-primary); }
.dshAnywhereToggle:disabled { cursor: default; opacity: .5; }
.dshAnywhereToggle:focus-visible, .dshAnywhereExpander:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dshAnywhereToggleKnob {
  display: block; width: 16px; height: 16px; border-radius: 50%; corner-shape: round;
  background: var(--dsw-alias-label-primary-foreground); transition: transform 120ms ease;
}
.dshAnywhereToggle[aria-checked="false"] .dshAnywhereToggleKnob { background: var(--dsw-alias-switch-thumb); }
.dshAnywhereToggle[aria-checked="true"] .dshAnywhereToggleKnob { transform: translateX(16px); }
.dshAnywhereExpandableGroup, .dshAnywhereExpandedRows { display: flex; flex-direction: column; }
.dshAnywhereExpander {
  display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0;
  border: none; border-radius: var(--dsw-radius-xs, 4px); background: transparent; color: var(--dsw-alias-label-tertiary); cursor: pointer;
}
.dshAnywhereExpander:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshAnywhereExpander svg { transition: transform var(--ds-transition-duration-fast, 120ms) var(--ds-ease-in-out, ease); }
.dshAnywhereExpander[aria-expanded="true"] svg { transform: rotate(180deg); }
.dshAnywhereSelect {
  display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: space-between; gap: 12px;
  height: 36px; padding: 0 14px; border: none; border-radius: var(--dsw-radius-md, 8px);
  background-color: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 14px; line-height: 22px; white-space: nowrap; cursor: pointer;
}
.dshAnywhereSelect:hover:not(:disabled) { background-color: var(--dsw-alias-interactive-bg-hover); }
.dshAnywhereSelect:disabled { cursor: default; opacity: .45; }
.dshAnywhereSelectChevron { display: inline-flex; flex: none; align-items: center; justify-content: center; }
/* A failed file action says so beside its button, as the Settings dialog's 打开配置文件 does. */
.dshAnywhereActionError {
  max-width: 180px; overflow: hidden; color: var(--dsw-alias-state-error-primary);
  font-size: 12px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap;
}
@media (max-width: 720px) {
  .dshAnywhereToggleRow { align-items: flex-start; }
}
/*
 * The page outside Settings scrolls in a column of its own. In the main column it takes the official entry pages' frame
 * (the Plugins and Automation pages in 0.2.1-rc.5): content at most 960px wide between clamp(24px, 4vw, 48px) insets,
 * and the title row 28px down, plus the window strip's clearance on macOS (76px in all). A Conversation View starts 20px
 * down.
 */
.dshAnywhereStandalone { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; height: 100%; }
.dshAnywhereStandaloneScroll {
  flex: 1; min-height: 0; overflow: auto;
  scrollbar-gutter: stable; --dsh-scrollbar-width: 9px; --dsh-scrollbar-thumb-border: 2px;
}
.dshAnywherePage[data-frame="page"], .dshAnywherePage[data-frame="view"] {
  box-sizing: content-box; width: auto; max-width: 960px; margin: 0 auto; padding: 0 clamp(24px, 4vw, 48px) 48px;
}
.dshAnywherePage[data-frame="view"] { padding-top: 20px; }
.dshAnywherePage[data-frame="page"] > .dshAnywhereHeader { padding-top: 28px; }
[data-platform='darwin'] .dshAnywherePage[data-frame="page"] > .dshAnywhereHeader {
  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));
}
.dshAnywherePage[data-frame="page"] h1 { min-width: 0; max-width: 100%; margin: 0; font-size: 20px; font-weight: 500; line-height: 28px; }
.dshAnywhereSection { display: flex; flex-direction: column; gap: 16px; font-size: 13px; line-height: 22px; color: var(--dsw-alias-label-primary); }
.dshAnywhereSection p { margin: 0; }
.dshAnywhereCard,
.dshAnywhereBalanceCard,
.dshAnywhereUsageCard {
  border: .5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl);
  background: var(--dsw-alias-settings-card-fill);
}
.dshAnywhereCard, .dshAnywhereBalanceCard { padding: 12px 16px; }
.dshAnywhereCard, .dshAnywhereRow { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.dshAnywhereIdentity { display: flex; align-items: center; gap: 10px; min-width: 0; min-height: 44px; }
.dshAnywhereAvatar {
  display: flex; flex: none; align-items: center; justify-content: center;
  width: 32px; height: 32px; border-radius: 50%; corner-shape: round; overflow: hidden;
  color: var(--dsw-alias-label-tertiary); background: var(--dsw-alias-bg-skeleton);
}
.dshAnywhereAvatarImg { display: block; width: 100%; height: 100%; border-radius: 50%; corner-shape: round; object-fit: cover; }
.dshAnywhereIdentityCopy, .dshAnywhereRowCopy { display: flex; flex-direction: column; min-width: 0; }
.dshAnywhereName { font-size: 14px; font-weight: 500; }
.dshAnywhereSecondary { color: var(--dsw-alias-label-tertiary); }
.dshAnywhereAccountInfo {
  display: inline-flex; flex: none; align-items: center; gap: 2px;
  color: var(--dsw-alias-label-primary); font-size: 13px; text-decoration: none;
}
.dshAnywhereAccountInfo:hover { text-decoration: underline; }
.dshAnywhereBalanceCard { display: flex; flex-direction: column; gap: 8px; }
.dshAnywhereRow { box-sizing: border-box; min-height: 40px; padding: 6px 0; }
.dshAnywhereRowText { text-align: right; }
.dshAnywhereDivider { border-top: .5px solid var(--dsw-alias-border-l2); }
.dshAnywhereActions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 10px; }
.dshAnywhereLinkButton {
  box-sizing: border-box; display: inline-flex; flex: none; align-items: center; justify-content: center;
  min-width: 58px; height: 36px; padding: 0 14px;
  border: .5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md);
  background: transparent; color: var(--dsw-alias-label-primary);
  font-size: 14px; line-height: 22px; white-space: nowrap; text-decoration: none;
}
.dshAnywhereLinkButton:hover { background: var(--dsw-alias-interactive-bg-hover); }
.dshAnywherePrimary {
  border-color: transparent; font-weight: 500;
  color: var(--dsw-alias-label-primary-foreground); background: var(--dsw-alias-button-primary-fill);
}
.dshAnywherePrimary:hover { background: var(--dsw-alias-button-primary-hover); }
.dshAnywhereSignedOut { flex-direction: column; justify-content: center; gap: 12px; padding: 28px 16px; text-align: center; }
.dshAnywhereSignedOut .dshAnywhereActions { justify-content: center; margin-top: 2px; }
.dshAnywhereSignedOutTitle { font-size: 14px; font-weight: 500; }
.dshAnywhereSignedOutDescription { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.dshAnywhereSignIn { min-width: 96px; }

/* Anywhere UI split-capsule site-picker modal (equal-weight choices, invert on hover/focus/active). */
.dshAnywhereLoginDialog[role="dialog"] {
  width: min(calc(100vw - 32px), 520px);
  padding: 0;
  gap: 0;
  overflow: visible;
  border-radius: 26px;
  corner-shape: round;
  background: transparent;
  box-shadow: none;
}
.dshAnywhereSwitchDialog[role="dialog"] {
  width: min(calc(100vw - 32px), 380px);
}
[data-anywhere-login-ui] {
  --au-font-sans: "HarmonyOS Sans SC", "SF Pro Text", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  --au-font-display: "HarmonyOS Sans SC", "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  --au-background: oklch(1 0 0);
  --au-foreground: oklch(0.145 0 0);
  --au-popover: oklch(1 0 0);
  --au-popover-foreground: oklch(0.145 0 0);
  --au-muted: #ececec;
  --au-muted-foreground: #666666;
  --au-surface-raised: #f3f3f3;
  --au-destructive: oklch(0.55 0.245 27.325);
  --au-border: rgb(0 0 0 / 8%);
  --au-border-strong: rgb(0 0 0 / 16%);
  --au-ring: oklch(0.708 0 0);
  --au-dialog-ring: rgb(0 0 0 / 6%);
  font-family: var(--au-font-sans);
  color: var(--au-popover-foreground);
  -webkit-font-smoothing: antialiased;
}
[data-anywhere-login-ui],
[data-anywhere-login-ui] *,
[data-anywhere-login-ui] *::before,
[data-anywhere-login-ui] *::after {
  corner-shape: round;
}
body[data-ds-dark-theme] [data-anywhere-login-ui],
.dark [data-anywhere-login-ui] {
  --au-background: #000000;
  --au-foreground: #ffffff;
  --au-popover: #191919;
  --au-popover-foreground: #ffffff;
  --au-muted: #242424;
  --au-muted-foreground: #929292;
  --au-surface-raised: #242424;
  --au-destructive: oklch(0.704 0.191 22.216);
  --au-border: rgb(255 255 255 / 10%);
  --au-border-strong: rgb(255 255 255 / 18%);
  --au-ring: #929292;
  --au-dialog-ring: rgb(255 255 255 / 10%);
}
.dshAnywhereLoginModal {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 20px;
  width: 100%;
  padding: 26px 28px 28px;
  border-radius: 26px;
  background: var(--au-popover);
  color: var(--au-popover-foreground);
  box-shadow: 0 20px 60px rgb(0 0 0 / 18%), 0 0 0 1px var(--au-dialog-ring);
  font-size: 14px;
  line-height: 1.5;
}
.dshAnywhereLoginHeader {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.dshAnywhereLoginTitle {
  margin: 0;
  font-family: var(--au-font-display);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: -0.01em;
  color: var(--au-foreground);
}
.dshAnywhereWordmark {
  position: relative;
  display: inline-block;
  font-size: 1.16em;
  width: 5.67em;
  height: 0.942em;
  line-height: 1;
  vertical-align: -0.21em;
  margin: 0 0.06em;
  color: transparent;
  overflow: hidden;
  white-space: nowrap;
}
.dshAnywhereWordmark::before {
  content: "";
  position: absolute;
  inset: 0;
  background-color: var(--au-foreground);
  -webkit-mask: url("${TOKENS_ANYWHERE_WORDMARK_MASK_URI}") no-repeat center / contain;
  mask: url("${TOKENS_ANYWHERE_WORDMARK_MASK_URI}") no-repeat center / contain;
}
.dshAnywhereLoginClose {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin-right: -6px;
  padding: 0;
  border: 0;
  border-radius: 9999px;
  background: transparent;
  color: var(--au-muted-foreground);
  cursor: pointer;
  outline: none;
  transition: background-color 140ms ease, color 140ms ease;
}
.dshAnywhereLoginClose:hover:not(:disabled) {
  background: var(--au-muted);
  color: var(--au-foreground);
}
.dshAnywhereLoginClose:focus-visible {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--au-ring) 45%, transparent);
}
.dshAnywhereLoginClose:disabled { opacity: .5; cursor: default; }
.dshAnywhereLoginSites {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
}
.dshAnywhereLoginSplitBtn {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  height: 48px;
  padding: 0 20px;
  border: 1px solid var(--au-border-strong);
  border-radius: 16px;
  background: transparent;
  color: var(--au-foreground);
  font-family: inherit;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  outline: none;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease, opacity 140ms ease, transform 80ms ease;
}
.dshAnywhereLoginSplitBtn:hover:not(:disabled),
.dshAnywhereLoginSplitBtn:focus-visible:not(:disabled),
.dshAnywhereLoginSplitBtn:active:not(:disabled) {
  background: var(--au-foreground);
  border-color: var(--au-foreground);
  color: var(--au-background);
}
.dshAnywhereLoginSplitBtn:focus-visible {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--au-ring) 45%, transparent);
}
.dshAnywhereLoginSplitBtn:active:not(:disabled) { transform: translateY(1px); }
.dshAnywhereLoginSplitBtn:disabled { pointer-events: none; opacity: .5; }
.dshAnywhereLoginSplitLabel {
  flex: none;
  font-size: 15px;
  font-weight: 500;
  line-height: 1.3;
}
.dshAnywhereLoginSplitCaption {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 13px;
  font-weight: 400;
  line-height: 1.3;
  color: var(--au-muted-foreground);
  transition: color 140ms ease;
}
.dshAnywhereLoginSplitBtn:hover:not(:disabled) .dshAnywhereLoginSplitCaption,
.dshAnywhereLoginSplitBtn:focus-visible:not(:disabled) .dshAnywhereLoginSplitCaption,
.dshAnywhereLoginSplitBtn:active:not(:disabled) .dshAnywhereLoginSplitCaption {
  color: color-mix(in srgb, var(--au-background) 70%, transparent);
}
.dshAnywhereLoginError {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  text-align: center;
  color: var(--au-destructive);
}
.dshAnywhereSwitchFooter {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}
.dshAnywhereSwitchPending {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--au-border);
  border-radius: 16px;
  background: var(--au-surface-raised);
  text-align: center;
}
.dshAnywhereSwitchStatus {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
  color: var(--au-foreground);
}
.dshAnywhereSwitchActions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 10px;
}
.dshAnywhereAmountColumn { display: flex; flex-direction: column; align-items: flex-end; }
.dshAnywhereAmount { font-size: 18px; font-weight: 510; line-height: 28px; }

/* The official Plugins page's tab list, a step of 24px below the cards like the title above them. */
.dshAnywhereTabsRow {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 8px 12px; margin-top: 8px;
}
.dshAnywhereTabs { flex: 0 0 auto; width: fit-content; min-width: 180px; }
.dshAnywhereTabsRow [role="tab"] { white-space: nowrap; }
.dshAnywherePanel { display: flex; flex-direction: column; gap: 12px; }
.dshAnywherePanelHead { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
.dshAnywhereRows { display: flex; flex-direction: column; }
.dshAnywhereRows > :last-child, .dshAnywhereRows > .dshAnywhereExpandableGroup:last-child > :last-child { border-bottom: 0; }
.dshAnywhereModel { padding-left: 12px; }
.dshAnywhereModelTitle { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshAnywhereModel[data-off] .dshAnywhereModelTitle { color: var(--dsw-alias-label-tertiary); }
.dshAnywhereModelEdit { display: flex; align-items: center; gap: 6px; max-width: 420px; }
.dshAnywhereModelEdit > :first-child { flex: 1; min-width: 0; }
.dshAnywhereIconButton {
  display: inline-flex; flex: none; align-items: center; justify-content: center;
  width: 22px; height: 22px; padding: 0; border: 0; border-radius: 6px;
  background: transparent; color: var(--dsw-alias-label-tertiary); opacity: 0; cursor: pointer;
}
.dshAnywhereModel:hover .dshAnywhereIconButton, .dshAnywhereIconButton:focus-visible { opacity: 1; }
.dshAnywhereIconButton:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshAnywherePanelHead .dshAnywhereActions { flex: none; }

.dshAnywhereFilters { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.dshAnywhereRangeTabs { flex: 0 0 auto; width: fit-content; }
/* Beside the range tabs the model dropdown and refresh button take their outer box: 42px tall on the same fill, with the track's corners. */
.dshAnywhereFilters .dshAnywhereSelect { max-width: 200px; height: 42px; border-radius: var(--dsw-radius-lg); }
.dshAnywhereFilters .dshAnywhereSelect > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.dshAnywhereFilterButton {
  box-sizing: border-box; display: inline-flex; flex: 0 0 auto; align-items: center; justify-content: center; gap: 6px;
  height: 42px; padding: 0 14px; border: none; border-radius: var(--dsw-radius-lg);
  background-color: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 14px; line-height: 22px; white-space: nowrap; cursor: pointer;
}
.dshAnywhereFilterButton svg { flex: none; }
.dshAnywhereFilterButton:hover:not(:disabled) { background-color: var(--dsw-alias-interactive-bg-hover); }
.dshAnywhereFilterButton:active:not(:disabled) { background-color: var(--dsw-alias-interactive-bg-active); }
.dshAnywhereFilterButton:focus-visible, .dshAnywhereSelect:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dshAnywhereFilterButton:disabled { cursor: default; opacity: .45; }
.dshAnywhereFilterButton[data-spinning] svg { animation: dshAnywhereSpin .9s linear infinite; }
.dshAnywhereInlineProblem { display: flex; align-items: center; justify-content: space-between; gap: 12px; color: var(--dsw-alias-label-secondary); }
.dshAnywhereBoard { display: flex; flex-direction: column; gap: 12px; transition: opacity .15s; }
.dshAnywhereBoard[data-loading] { opacity: .5; }
.dshAnywhereStats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.dshAnywhereStat {
  display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 12px 16px;
  border: .5px solid var(--dsw-alias-settings-card-stroke);
  border-radius: var(--dsw-radius-xl);
  background: var(--dsw-alias-settings-card-fill);
}
.dshAnywhereStatHead { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 20px; }
.dshAnywhereStatValue {
  overflow: hidden; font-size: 20px; font-weight: 500; line-height: 30px;
  font-variant-numeric: tabular-nums; text-overflow: ellipsis; white-space: nowrap;
}
.dshAnywhereStatDetail {
  overflow: hidden; font-size: 12px; line-height: 18px;
  font-variant-numeric: tabular-nums; text-overflow: ellipsis; white-space: nowrap;
}
.dshAnywhereUsageCard { margin: 0; padding: 12px 16px; }
.dshAnywherePanelTitle { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 12px; min-height: 28px; margin-bottom: 8px; font-weight: 500; }
.dshAnywhereTitleGroup { display: inline-flex; align-items: center; gap: 8px; min-width: 0; }
.dshAnywhereCardControls { display: inline-flex; flex: none; align-items: center; gap: 6px; }
.dshAnywhereMetricTabs { flex: 0 0 auto; width: fit-content; }
.dshAnywhereMetricTabs [role="tab"] { padding: 0 10px; font-size: 12px; white-space: nowrap; }
.dshAnywhereEmpty { padding: 28px 0; color: var(--dsw-alias-label-tertiary); text-align: center; }
.dshAnywhereChart { position: relative; width: 100%; }
.dshAnywhereChart svg { display: block; overflow: visible; }
.dshAnywhereGrid { stroke: var(--dsw-alias-border-l2); stroke-width: 1; shape-rendering: crispEdges; }
.dshAnywhereTick { fill: var(--dsw-alias-label-tertiary); font-size: 11px; font-variant-numeric: tabular-nums; }
.dshAnywherePeak { fill: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 500; pointer-events: none; font-variant-numeric: tabular-nums; }
.dshAnywhereBoard {
  --dsh-anywhere-series-1: #2a78d6; --dsh-anywhere-series-2: #eb6834; --dsh-anywhere-series-3: #1baf7a;
  --dsh-anywhere-series-4: #eda100; --dsh-anywhere-series-5: #e87ba4; --dsh-anywhere-series-other: #a3a3a3;
  --dsh-anywhere-heat-0: var(--dsw-alias-bg-module-platform);
  --dsh-anywhere-heat-1: #dbeafe; --dsh-anywhere-heat-2: #93c5fd; --dsh-anywhere-heat-3: #4b8fe2; --dsh-anywhere-heat-4: #1f63bc;
  --dsh-anywhere-heat-stroke: color-mix(in srgb, var(--dsw-alias-border-l2) 70%, transparent);
}
body[data-ds-dark-theme] .dshAnywhereBoard,
.dark .dshAnywhereBoard {
  --dsh-anywhere-series-1: #3987e5; --dsh-anywhere-series-2: #d95926; --dsh-anywhere-series-3: #199e70;
  --dsh-anywhere-series-4: #c98500; --dsh-anywhere-series-5: #d55181; --dsh-anywhere-series-other: #5c5c5c;
  --dsh-anywhere-heat-0: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 85%, transparent);
  --dsh-anywhere-heat-1: #162944; --dsh-anywhere-heat-2: #1f4477; --dsh-anywhere-heat-3: #2d68b8; --dsh-anywhere-heat-4: #5299f2;
  --dsh-anywhere-heat-stroke: color-mix(in srgb, var(--dsw-alias-border-l2) 55%, transparent);
}
.dshAnywhereBar { fill: ${SERIES}; }
.dshAnywhereStack[data-active] { opacity: .78; }
.dshAnywhereTodayDist { display: flex; flex-direction: column; gap: 4px; padding: 8px 0 2px; }
.dshAnywhereTodayBar {
  display: flex; align-items: stretch; gap: 2px; width: 100%; height: 18px;
  border-radius: var(--dsw-radius-sm, 6px); overflow: hidden;
}
.dshAnywhereTodayBarSeg {
  display: flex; align-items: center; justify-content: center; min-width: 4px; border-radius: 3px;
  transition: opacity 120ms ease; cursor: default;
}
.dshAnywhereTodayBarSeg[data-dimmed] { opacity: .35; }
.dshAnywhereTodayBarPct { color: #ffffff; font-size: 10px; font-weight: 500; line-height: 1; font-variant-numeric: tabular-nums; user-select: none; }
.dshAnywhereSwatch { flex: none; width: 8px; height: 8px; border-radius: 2px; }
.dshAnywhereLegend { display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 12px 0 0; padding: 0; list-style: none; font-size: 12px; line-height: 18px; }
.dshAnywhereLegend li { display: inline-flex; align-items: center; gap: 6px; min-width: 0; transition: opacity 120ms ease; }
.dshAnywhereLegend li[data-dimmed] { opacity: .45; }
.dshAnywhereLegendName { max-width: 200px; overflow: hidden; color: var(--dsw-alias-label-primary); text-overflow: ellipsis; white-space: nowrap; }
.dshAnywhereLegendValue { color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dshAnywhereHeatmapHead { margin-bottom: 10px; }
.dshAnywhereHeatmapSummary {
  display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px;
  color: var(--dsw-alias-label-tertiary); font-size: 12px; font-weight: 400; line-height: 18px; font-variant-numeric: tabular-nums;
}
.dshAnywhereDot { opacity: .6; }
.dshAnywhereHeatmapFrame { position: relative; width: 100%; }
.dshAnywhereHeatmapScroll { width: 100%; overflow-x: auto; overflow-y: visible; padding-bottom: 2px; }
.dshAnywhereHeatmapCanvas { position: relative; margin: 0 auto; }
.dshAnywhereHeatmapCanvas svg { display: block; overflow: visible; }
.dshAnywhereHeatCell {
  fill: var(--dsh-anywhere-heat-0); stroke: var(--dsh-anywhere-heat-stroke); stroke-width: .75;
  cursor: pointer; outline: none; transition: opacity 100ms ease, stroke 100ms ease;
}
.dshAnywhereHeatCell[data-level="1"] { fill: var(--dsh-anywhere-heat-1); stroke: transparent; }
.dshAnywhereHeatCell[data-level="2"] { fill: var(--dsh-anywhere-heat-2); stroke: transparent; }
.dshAnywhereHeatCell[data-level="3"] { fill: var(--dsh-anywhere-heat-3); stroke: transparent; }
.dshAnywhereHeatCell[data-level="4"] { fill: var(--dsh-anywhere-heat-4); stroke: transparent; }
.dshAnywhereHeatCell[data-today] { stroke: var(--dsh-anywhere-series-1); stroke-width: 1.4; }
.dshAnywhereHeatCell[data-selected],
.dshAnywhereHeatCell[data-active],
.dshAnywhereHeatCell:focus-visible { stroke: var(--dsw-alias-label-primary); stroke-width: 1.5; }
.dshAnywhereHeatmapFoot {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 16px;
  margin-top: 10px; padding-top: 8px; border-top: .5px solid var(--dsw-alias-border-l2);
  font-size: 12px; line-height: 18px;
}
.dshAnywhereHeatmapHint { font-size: 12px; }
.dshAnywhereHeatmapPinned {
  display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 0;
  color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums;
}
.dshAnywhereHeatmapPinnedDate { color: var(--dsw-alias-label-primary); font-weight: 500; }
.dshAnywhereHeatmapPinnedStats { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.dshAnywhereHeatmapPinnedStats strong { color: var(--dsw-alias-label-primary); font-weight: 500; }
.dshAnywhereHeatmapPinnedModels { color: var(--dsw-alias-label-tertiary); }
.dshAnywherePinnedClear {
  display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; padding: 0;
  border: 0; border-radius: var(--dsw-radius-xs, 4px); background: transparent;
  color: var(--dsw-alias-label-tertiary); cursor: pointer;
}
.dshAnywherePinnedClear:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshAnywhereHeatLegend {
  display: inline-flex; flex: none; align-items: center; gap: 4px; margin-left: auto;
  color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px;
}
.dshAnywhereHeatSwatch {
  width: 10px; height: 10px; border-radius: 2.5px; box-sizing: border-box;
  background: var(--dsh-anywhere-heat-0); border: .5px solid var(--dsh-anywhere-heat-stroke);
}
.dshAnywhereHeatSwatch[data-level="1"] { background: var(--dsh-anywhere-heat-1); border-color: transparent; }
.dshAnywhereHeatSwatch[data-level="2"] { background: var(--dsh-anywhere-heat-2); border-color: transparent; }
.dshAnywhereHeatSwatch[data-level="3"] { background: var(--dsh-anywhere-heat-3); border-color: transparent; }
.dshAnywhereHeatSwatch[data-level="4"] { background: var(--dsh-anywhere-heat-4); border-color: transparent; }
.dshAnywhereTooltipRow { display: flex; align-items: center; gap: 6px; }
.dshAnywhereTooltipValue { margin-left: auto; padding-left: 12px; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.dshAnywhereTooltipMeta { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.dshAnywhereHit { outline: none; cursor: default; }
.dshAnywhereHit:focus-visible { stroke: var(--dsw-alias-label-tertiary); stroke-width: 1; }
.dshAnywhereTooltip {
  position: absolute; z-index: 3; display: flex; flex-direction: column; gap: 2px;
  min-width: 112px; padding: 7px 10px; pointer-events: none;
  border: .5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1); box-shadow: 0 4px 16px rgb(0 0 0 / 12%);
  color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 18px; white-space: nowrap;
}
.dshAnywhereTooltip[data-before] { transform: translateX(-100%); }
.dshAnywhereTooltip strong { color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; }
.dshAnywhereTooltipDate { color: var(--dsw-alias-label-tertiary); font-variant-numeric: tabular-nums; }
.dshAnywhereDateCell { display: inline-flex; align-items: center; gap: 6px; }
.dshAnywhereModelCount { font-size: 12px; font-weight: 400; line-height: 18px; }
.dshAnywhereModelCell { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
.dshAnywhereModelCellName { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dshAnywhereShareCell { display: inline-flex; align-items: center; justify-content: flex-end; gap: 6px; }
.dshAnywhereShareTrack {
  display: inline-block; width: 42px; height: 5px; border-radius: 999px; overflow: hidden;
  background: var(--dsw-alias-bg-module-platform);
}
.dshAnywhereShareFill { display: block; height: 100%; border-radius: 999px; }
.dshAnywhereSharePct { min-width: 34px; text-align: right; color: var(--dsw-alias-label-secondary); }
.dshAnywhereTableFrame { overflow-x: auto; }
.dshAnywhereTable { width: 100%; border-collapse: collapse; font-size: 12px; line-height: 18px; }
.dshAnywhereTable th, .dshAnywhereTable td { padding: 6px 0 6px 12px; text-align: right; white-space: nowrap; font-weight: 400; font-variant-numeric: tabular-nums; }
.dshAnywhereTable th:first-child { max-width: 240px; overflow: hidden; padding-left: 0; text-align: left; text-overflow: ellipsis; }
.dshAnywhereTable thead th { color: var(--dsw-alias-label-tertiary); }
.dshAnywhereTable tbody tr { border-top: .5px solid var(--dsw-alias-border-l2); }
.dshAnywhereTable tbody th { color: var(--dsw-alias-label-primary); font-variant-numeric: normal; }
.dshAnywhereTable tfoot tr { border-top: .5px solid var(--dsw-alias-border-l3); }
.dshAnywhereTable tfoot th, .dshAnywhereTable tfoot td { padding-top: 8px; color: var(--dsw-alias-label-primary); font-weight: 500; }
.dshAnywhereRangeNote { font-size: 12px; line-height: 18px; text-align: right; }
@media (max-width: 640px) {
  .dshAnywhereStats { grid-template-columns: minmax(0, 1fr); }
}

/* Signed-out DSH Landing Page (left-aligned secondary page; DSH shell scale × AA-landingpage display contrast). */
.dshAnywherePage {
  --dsh-anywhere-connect-gradient: linear-gradient(100deg, #5d6f96 0%, #766d96 55%, #917386 100%);
  --dsh-anywhere-gold-gradient: linear-gradient(110deg, #8a7e67 0%, #685e49 32%, #857860 55%, #5f5542 78%, #8a7e67 100%);
  --dsh-anywhere-discount: #d9480f;
  --dsh-anywhere-discount-gradient: linear-gradient(100deg, #d9480f 0%, #e8590c 55%, #f08c00 100%);
  --dsh-anywhere-discount-bg: rgb(217 72 15 / 10%);
  --dsh-anywhere-discount-border: rgb(217 72 15 / 24%);
}
body[data-ds-dark-theme] .dshAnywherePage,
.dark .dshAnywherePage {
  --dsh-anywhere-connect-gradient: linear-gradient(100deg, #c0c9dc 0%, #c9c2dc 55%, #d6c5d0 100%);
  --dsh-anywhere-gold-gradient: linear-gradient(110deg, #ddd7cc 0%, #b8ae9b 30%, #d2c9b8 54%, #a89e8b 78%, #ddd7cc 100%);
  --dsh-anywhere-discount: #ff8a4c;
  --dsh-anywhere-discount-gradient: linear-gradient(100deg, #ff7a45 0%, #ff9a52 55%, #ffc069 100%);
  --dsh-anywhere-discount-bg: rgb(255 138 76 / 14%);
  --dsh-anywhere-discount-border: rgb(255 138 76 / 30%);
}
.dshAnywhereLandingWordmark {
  display: inline-block; flex: none; height: 19px; aspect-ratio: 5670 / 942;
  background-color: var(--dsw-alias-label-primary);
  -webkit-mask: url("${TOKENS_ANYWHERE_WORDMARK_MASK_URI}") no-repeat left center / contain;
  mask: url("${TOKENS_ANYWHERE_WORDMARK_MASK_URI}") no-repeat left center / contain;
}
.dshAnywherePage[data-frame="section"] .dshAnywhereLandingWordmark { height: 18px; }
.dshAnywhereLandingSidebarCtrl {
  display: inline-flex; flex: none; align-items: center; gap: 9px;
  padding: 4px 4px 4px 10px; border-radius: 999px; corner-shape: round;
  color: var(--dsw-alias-label-tertiary); font-size: 13px; line-height: 20px;
  -webkit-app-region: no-drag; app-region: no-drag;
  transition: background 120ms ease, color 120ms ease;
}
.dshAnywherePage[data-frame="section"] .dshAnywhereLandingSidebarCtrl { font-size: 12.5px; }
.dshAnywhereLandingSidebarCtrl:hover {
  background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary);
}
.dshAnywhereLandingSidebarLabel { cursor: pointer; user-select: none; }
.dshAnywhereLandingSwitch { width: 34px; height: 19px; }
.dshAnywhereLandingSwitch .dshAnywhereToggleKnob { width: 15px; height: 15px; }
.dshAnywhereLandingSwitch[aria-checked="true"] .dshAnywhereToggleKnob { transform: translateX(15px); }
.dshAnywhereLanding {
  container-type: inline-size; display: flex; flex-direction: column; width: 100%; text-align: left;
}
.dshAnywhereHiddenBanner {
  display: flex; align-items: center; gap: 8px; margin-bottom: 20px; padding: 8px 12px;
  border: .5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md, 8px);
  background: var(--dsw-alias-settings-card-fill); color: var(--dsw-alias-label-secondary);
  font-size: 12px; line-height: 18px;
}
.dshAnywhereHiddenBannerDot {
  width: 6px; height: 6px; flex: none; border-radius: 50%; corner-shape: round;
  background: var(--dsw-alias-label-tertiary);
}
.dshAnywhereLandingHero { padding-bottom: 38px; }
.dshAnywherePage[data-frame="section"] .dshAnywhereLandingHero { padding-bottom: 30px; }
.dshAnywhereLandingHeroTitle {
  margin: 0; font-size: clamp(36px, 3.8vw, 44px); font-weight: 600; line-height: 1.18;
  letter-spacing: -0.035em; color: var(--dsw-alias-label-primary);
}
.dshAnywherePage[data-frame="page"] .dshAnywhereLandingHeroTitle {
  font-size: clamp(36px, 3.8vw, 44px); font-weight: 600; line-height: 1.18;
}
.dshAnywherePage[data-frame="section"] .dshAnywhereLandingHeroTitle {
  font-size: 32px; line-height: 1.2; letter-spacing: -0.03em;
}
.dshAnywherePage[data-frame="view"] .dshAnywhereLandingHeroTitle {
  font-size: 28px; line-height: 1.22; letter-spacing: -0.025em;
}
.dshAnywhereLandingHeroLine { display: block; }
.dshAnywhereToneAccent {
  background-image: var(--dsh-anywhere-connect-gradient);
  -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
}
.dshAnywhereToneGold {
  background-image: var(--dsh-anywhere-gold-gradient);
  -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
}
.dshAnywhereToneDiscount {
  color: var(--dsh-anywhere-discount);
  background-image: var(--dsh-anywhere-discount-gradient);
  -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
}
.dshAnywhereLandingError { margin-top: 16px; max-width: 560px; }
.dshAnywhereLandingCtaRow { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 26px; }
.dshAnywherePage[data-frame="section"] .dshAnywhereLandingCtaRow { margin-top: 22px; }
.dshAnywhereLandingPrimaryBtn {
  box-sizing: border-box; display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 8px;
  height: 42px; padding: 0 22px; border: 0; border-radius: 999px; corner-shape: round;
  background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground);
  font: inherit; font-size: 14px; font-weight: 500; line-height: 22px; white-space: nowrap; cursor: pointer;
  transition: background 120ms ease, opacity 120ms ease;
}
.dshAnywherePage[data-frame="section"] .dshAnywhereLandingPrimaryBtn { height: 40px; padding: 0 20px; }
.dshAnywhereLandingPrimaryBtn:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }
.dshAnywhereLandingPrimaryBtn:disabled { cursor: default; opacity: .6; }
.dshAnywhereLandingPrimaryBtn:focus-visible,
.dshAnywhereLandingSecondaryBtn:focus-visible,
.dshAnywhereLandingChip:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 2px;
}
.dshAnywhereLandingPrimaryBtn svg { transition: transform 140ms ease; }
.dshAnywhereLandingPrimaryBtn:hover:not(:disabled) svg { transform: translateX(2px); }
.dshAnywhereLandingWaitingBox {
  margin-top: 24px; padding: 16px 18px; max-width: 560px;
  border: .5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-xl, 12px);
  background: var(--dsw-alias-settings-card-fill);
}
.dshAnywhereLandingWaitingTitle {
  display: flex; align-items: center; gap: 8px;
  color: var(--dsw-alias-label-primary); font-size: 14px; font-weight: 500; line-height: 22px;
}
.dshAnywhereLandingSpinner {
  width: 14px; height: 14px; flex: none; border-radius: 50%; corner-shape: round;
  border: 1.8px solid var(--dsw-alias-border-l3); border-top-color: var(--dsw-alias-label-primary);
  animation: dshAnywhereSpin .85s linear infinite;
}
.dshAnywhereLandingWaitingDesc {
  margin: 6px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 20px;
}
.dshAnywhereLandingWaitingActions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 14px; }
.dshAnywhereLandingSecondaryBtn {
  box-sizing: border-box; display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 6px;
  height: 34px; padding: 0 14px; border: .5px solid var(--dsw-alias-border-l3);
  border-radius: 999px; corner-shape: round; background: transparent; color: var(--dsw-alias-label-primary);
  font: inherit; font-size: 13px; line-height: 20px; white-space: nowrap; text-decoration: none; cursor: pointer;
}
.dshAnywhereLandingSecondaryBtn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.dshAnywhereLandingSecondaryBtn:disabled { cursor: default; opacity: .55; }
.dshAnywhereLandingHeroMeta {
  margin: 14px 0 0; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px;
}
.dshAnywhereLandingPricing {
  border-top: .5px solid var(--dsw-alias-border-l2); padding: 38px 0 0;
}
.dshAnywherePage[data-frame="section"] .dshAnywhereLandingPricing { padding: 30px 0 0; }
.dshAnywhereLandingSectionHead {
  display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between;
  gap: 8px 24px; margin-bottom: 20px;
}
.dshAnywhereLandingSectionTitle {
  margin: 0; color: var(--dsw-alias-label-primary); font-size: clamp(26px, 2.6vw, 32px);
  font-weight: 600; line-height: 1.22; letter-spacing: -0.03em;
}
.dshAnywherePage[data-frame="section"] .dshAnywhereLandingSectionTitle {
  font-size: 24px; line-height: 1.25; letter-spacing: -0.025em;
}
.dshAnywhereLandingSectionLead {
  margin: 0; color: var(--dsw-alias-label-tertiary); font-size: 13px; line-height: 20px;
}
.dshAnywhereLandingFilters {
  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 14px;
}
.dshAnywhereLandingChip {
  height: 28px; padding: 0 12px; border: .5px solid var(--dsw-alias-border-l2);
  border-radius: 999px; corner-shape: round; background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12.5px; line-height: 1; cursor: pointer;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}
.dshAnywhereLandingChip:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.dshAnywhereLandingChip[aria-pressed="true"] {
  border-color: transparent; background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground); font-weight: 500;
}
.dshAnywhereLandingTableWrap { width: 100%; overflow-x: auto; }
.dshAnywhereLandingPriceTable { width: 100%; border-collapse: collapse; font-size: 14px; }
.dshAnywherePage[data-frame="section"] .dshAnywhereLandingPriceTable { font-size: 13.5px; }
.dshAnywhereLandingPriceTable thead th {
  padding: 12px 12px 12px 0; border-bottom: .5px solid var(--dsw-alias-border-l3);
  color: var(--dsw-alias-label-tertiary); font-size: 13px; font-weight: 400; line-height: 20px;
  text-align: right; white-space: nowrap;
}
.dshAnywherePage[data-frame="section"] .dshAnywhereLandingPriceTable thead th { font-size: 12.5px; }
.dshAnywhereLandingPriceTable thead th:first-child { text-align: left; }
.dshAnywhereLandingPriceTable thead th:last-child { padding-right: 0; }
.dshAnywhereLandingPriceTable tbody td {
  padding: 14px 12px 14px 0; border-bottom: .5px solid var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums;
  text-align: right; vertical-align: middle; white-space: nowrap;
}
.dshAnywhereLandingPriceTable tbody td:first-child { text-align: left; white-space: normal; }
.dshAnywhereLandingPriceTable tbody td:last-child { padding-right: 0; }
.dshAnywhereLandingPriceTable tbody tr:not(.dshAnywhereLandingSkeletonRow):hover {
  background: var(--dsw-alias-settings-card-fill);
}
.dshAnywhereLandingMutedNum { color: var(--dsw-alias-label-secondary) !important; }
.dshAnywhereLandingModelCell { display: flex; align-items: center; gap: 11px; min-width: 200px; }
.dshAnywhereLandingProviderIcon { width: 20px; height: 20px; flex: none; color: var(--dsw-alias-label-primary); opacity: .9; }
.dshAnywhereLandingModelMeta { display: flex; flex-direction: column; min-width: 0; }
.dshAnywhereLandingModelNameRow { display: flex; align-items: center; gap: 6px; }
.dshAnywhereLandingModelName { color: var(--dsw-alias-label-primary); font-size: 14px; font-weight: 500; line-height: 20px; }
.dshAnywherePage[data-frame="section"] .dshAnywhereLandingModelName { font-size: 13.5px; }
.dshAnywhereLandingCtxBadge {
  padding: 2px 5px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 1; font-variant-numeric: tabular-nums;
}
.dshAnywhereLandingProviderLabel { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
.dshAnywhereLandingPriceStack {
  display: inline-flex; flex-direction: column; align-items: flex-end; gap: 2px;
}
.dshAnywhereLandingPriceVal { position: relative; display: inline-block; }
.dshAnywhereLandingOfficialPrice {
  color: var(--dsw-alias-label-tertiary); font-size: 11px; line-height: 16px;
  text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--dsw-alias-label-tertiary) 65%, transparent);
  font-variant-numeric: tabular-nums;
}
.dshAnywhereLandingRatioBadge {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 3px 9px; border-radius: 999px; corner-shape: round;
  border: .5px solid var(--dsh-anywhere-discount-border);
  background: var(--dsh-anywhere-discount-bg);
  color: var(--dsh-anywhere-discount);
  font-size: 12px; font-weight: 600; line-height: 18px;
  font-variant-numeric: tabular-nums; white-space: nowrap;
}
.dshAnywhereLandingPriceFooter {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 8px 20px; margin-top: 14px; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px;
}
.dshAnywhereLandingPriceNotes {
  display: flex; flex-direction: column; align-items: flex-end; gap: 2px; text-align: right;
}
.dshAnywhereLandingTextLink {
  display: inline-flex; align-items: center; gap: 4px; color: var(--dsw-alias-label-secondary);
  font-size: 13px; font-weight: 500; text-decoration: none;
}
.dshAnywhereLandingTextLink:hover { color: var(--dsw-alias-label-primary); }
.dshAnywhereLandingSkeletonCircle {
  width: 20px; height: 20px; flex: none; border-radius: 50%; corner-shape: round;
  background: var(--dsw-alias-bg-skeleton, var(--dsw-alias-bg-layer-2));
}
.dshAnywhereLandingSkeletonLine {
  display: inline-block; height: 14px; border-radius: 4px;
  background: var(--dsw-alias-bg-skeleton, var(--dsw-alias-bg-layer-2));
}
.dshAnywhereLandingSkeletonSub { height: 11px; margin-top: 5px; }
.dshAnywhereLandingSkeletonNum { width: 48px; }
.dshAnywhereLandingSkeletonBadge { width: 76px; height: 22px; border-radius: 999px; }
@container (max-width: 620px) {
  .dshAnywherePage .dshAnywhereLandingHeroTitle { font-size: 30px; }
  .dshAnywherePage .dshAnywhereLandingSectionTitle { font-size: 24px; }
  .dshAnywhereLandingPriceNotes { align-items: flex-start; text-align: left; }
}
`

/** Install the page's stylesheet once; tolerate a headless client. */
export function installAnywhereAccountStyles(): () => void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID) !== null) return () => {}
  const style = document.createElement('style')
  style.id = STYLE_ID
  // DSH 0.2.2's loader claims every untagged stylesheet for the next module it materializes, and removes it with that
  // module; 0.2.3's leaves plugin sheets alone. Tagged with this plugin's client module id (the package name, as
  // tsdown.config.ts loads it), the sheet is this plugin's on both, and the disposer below removes it on unload.
  style.dataset.plugin = '@agents-anywhere/dsh-tokens-anywhere'
  style.dataset.pluginCss = '@agents-anywhere/dsh-tokens-anywhere/account'
  style.textContent = CSS
  document.head.append(style)
  return () => { style.remove() }
}
