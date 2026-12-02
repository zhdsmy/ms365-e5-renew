import { plural } from "../plural";

/** Reference English dictionary. All other locales are type-checked against typeof en. */
export const en = {
  common: {
    retry: "Retry",
    cancel: "Cancel",
    closeDialog: "Close dialog",
    save: "Save",
    delete: "Delete",
    tryAgainLater: "Please try again later",
    overview: "Overview",
    unknownError: "Unknown error",
    listSeparator: "; ",
  },

  header: {
    refresh: "Refresh now",
    settings: "Settings",
    logout: "Sign out",
    github: "GitHub repository",
    viewCommit: (sha: string) => `Commit ${sha} on GitHub`,
  },

  themeMenu: {
    label: "Appearance",
    ariaLabel: "Switch appearance theme",
    tooltip: (name: string) => `Appearance: ${name}`,
    system: "System",
    light: "Light",
    dark: "Dark",
  },

  languageMenu: {
    label: "Language",
    ariaLabel: "Switch language",
    tooltip: (name: string) => `Language: ${name}`,
  },

  login: {
    heading: "Admin token required",
    description:
      "Enter the admin token configured on the server to view account status and run renewal actions. The token stays in this browser until you sign out.",
    tokenLabel: "Admin token",
    tokenPlaceholder: "Enter admin token",
    tokenEmptyError: "Enter the admin token",
    submit: "Verify and sign in",
    verifyFailed: "Verification failed. Please try again later.",
    loggedOutNotice: "Signed out. Enter the admin token to sign in again.",
  },

  app: {
    loadOverviewFailed: "Failed to load overview",
    loadAccountFailed: "Failed to load account details",
    refreshFailed: (msg: string) => `Refresh failed: ${msg}`,
    refreshFailedDesc: "Showing the last data fetched successfully.",
    toastRunTitle: (name: string) => `Triggered run for "${name}"`,
    toastRunDesc: "Renewal round started. Status will update automatically.",
    toastBusyTitle: "Account is running",
    toastPausedTitle: "Account is paused",
    toastRunFailed: (name: string) => `Failed to run "${name}"`,
    toastPauseTitle: (name: string) => `Paused "${name}"`,
    toastPauseReason: (reason: string) => `Reason: ${reason}`,
    toastPauseManualDesc: "Paused manually. It will not resume automatically.",
    toastPauseFailed: (name: string) => `Failed to pause "${name}"`,
    toastResumeTitle: (name: string) => `Resumed "${name}"`,
    toastResumeDesc: "The next renewal round will be scheduled within 10 seconds.",
    toastResumeFailed: (name: string) => `Failed to resume "${name}"`,
    toastAddedTitle: (name: string) => `Added "${name}"`,
    toastAddedDesc: "The first round will start within 10 seconds.",
    toastSavedTitle: (name: string) => `Saved credentials for "${name}"`,
    toastSavedDesc: "A new round will run with the updated credentials in a few seconds.",
    toastDeletedTitle: (name: string) => `Deleted "${name}"`,
  },

  format: {
    justNow: "just now",
    soon: "in a moment",
    durationMinSec: (minutes: number, seconds: number) => `${minutes}m ${seconds}s`,
    rounds: (count: number, formatted: string) =>
      `${formatted} ${plural("en", count, { one: "round", other: "rounds" })}`,
    requests: (count: number, formatted: string) =>
      `${formatted} ${plural("en", count, { one: "request", other: "requests" })}`,
    daysLeft: (days: number, formatted: string) =>
      `${formatted} ${plural("en", days, { one: "day", other: "days" })} left`,
    today: "Today",
    daysPast: (days: number, formatted: string) =>
      `${formatted} ${plural("en", days, { one: "day", other: "days" })} overdue`,
  },

  state: {
    accountState: {
      idle: "Idle",
      running: "Running",
      paused: "Paused",
    },
    outcome: {
      ok: "Succeeded",
      rejected: "Rejected",
      transient: "Transient",
    },
    auth: {
      password: "Password",
      client_secret: "Client secret",
    },
    subscriptionStatus: {
      Enabled: { label: "Active", nextLabel: "Expires" },
      Warning: { label: "Expired (grace period)", nextLabel: "Suspends" },
      Suspended: { label: "Suspended", nextLabel: "Deletes" },
      LockedOut: { label: "Locked out", nextLabel: "Next change" },
      Deleted: { label: "Deleted", nextLabel: "Next change" },
      nextChangeDefault: "Next change",
    },
  },

  counters: {
    successRate: (rate: string) => `Success rate ${rate}`,
    totalRequests: "Requests",
    succeeded: "Succeeded",
    rejected: "Rejected",
    transient: "Transient",
    successShare: "Request success rate",
    noRequests: "No requests yet",
    summaryStats: (rounds: string, requests: string, rate: string) =>
      `${rounds} · ${requests} · Success rate ${rate}`,
    summaryNoRequests: (rounds: string) => `${rounds} · No requests yet`,
    rejectedShort: (n: string) => `Rejected ${n}`,
    transientShort: (n: string) => `Transient ${n}`,
  },

  overview: {
    loadingAria: "Loading overview",
    loadErrorTitle: "Could not load overview",
    reload: "Reload",
    startedLabel: "Started:",
    timezone: (tz: string) => `Time zone: ${tz}`,
    updatedNote: (time: string) => `Updated ${time} · Refreshes every 10s`,
    statsRegionAria: "Request statistics",
    todayTitle: "Today",
    yesterdayShort: "Yesterday",
    yesterdayTitle: "Yesterday",
    accountsRegionAria: "Accounts",
    accountsHeading: "Accounts",
    lastRoundLegend: "Last round: succeeded / rejected / transient",
    addAccount: "Add account",
    colAccount: "Account",
    colAuth: "Sign-in",
    colState: "Status",
    colLastRound: "Last round",
    colNextRun: "Next run",
    colToday: "Today",
    colActions: "Actions",
    noRecords: "No rounds yet",
    tokenErrorBadge: "Token error",
    runNow: "Run now",
    resume: "Resume",
    pause: "Pause",
    moreActionsAria: (name: string) => `More actions for "${name}"`,
    editCredentials: "Edit credentials",
    runningLabel: "Running",
    pausedLabel: "Paused",
    pausedBannerTitle: (reason: string) => `Paused: ${reason}`,
    codePrefix: (code: string) => `Code: ${code}`,
    todayLine: (requests: string, rounds: string) => `${requests} · ${rounds}`,
    todayBreakdown: (ok: string, rejected: string, transient: string) =>
      `OK ${ok} · Rejected ${rejected} · Transient ${transient}`,
    lastRoundMobileLabel: "Last round (OK / rejected / transient)",
    viewDetails: "View details",
  },

  accountDetail: {
    loadingAria: "Loading account details",
    loadErrorTitle: "Could not load account details",
    backToOverview: "Back to overview",
    tabLastRound: (count: number) => `Last round (${count})`,
    tabRecentRounds: (count: number) => `Recent rounds (${count})`,
    tabEndpointStats: (count: number) => `Endpoint stats (${count})`,
    tabsScrollStart: "Scroll tabs left",
    tabsScrollEnd: "Scroll tabs right",
    pausedBannerTitle: (reason: string) => `Account paused: ${reason}`,
    errorCodeLabel: "Error code:",
    pausedSinceLabel: "Paused since:",
    autoResumeLabel: "Auto-resume:",
    manualNoAutoResume: "Manual pause, no auto-resume",
    resumeNow: "Resume now",
    nextRunLabel: "Next run",
    currentlyRunning: "Currently running",
    pausedWaitingResume: "Paused, waiting for resume",
    todayStatsLabel: "Today",
    lastRoundLabel: "Last round",
    roundDurationInline: (id: number, duration: string) => `#${id} · ${duration}`,
    noRunsYet: "No runs yet",
    noRunsDesc: 'Click "Run now" or wait for the scheduler to run the first round.',
    tokenFailedTitle: (reason: string) => `Token acquisition failed: ${reason}`,
    errorCodeLine: (code: string) => `Error code: ${code}`,
    roundMetaStart: (id: number) => `Round #${id} · Started`,
    roundMetaCounts: (req: string, ok: string, rej: string, trans: string) =>
      `Requests ${req} · OK ${ok} · Rejected ${rej} · Transient ${trans}`,
    noGraphRequestsTitle: "No Graph requests sent in this round",
    noGraphRequestsTokenErr:
      "This round failed while acquiring an access token before calling any Graph endpoint.",
    noGraphRequestsEmpty: "No endpoint results were recorded for this round.",
    colEndpoint: "Endpoint",
    colPermission: "Permission",
    colMethod: "Method",
    colStatusCode: "Status",
    colOutcome: "Outcome",
    colErrorCode: "Error code",
    colDuration: "Duration",
    mobileErrorCode: (code: string) => `Error code: ${code}`,
    emptyRecentTitle: "No recent rounds",
    emptyRecentDesc: "This account has no retained round history yet.",
    colRound: "Round",
    colStartedAt: "Started",
    colTotalRequests: "Requests",
    colSucceeded: "Succeeded",
    colRejected: "Rejected",
    colTransient: "Transient",
    colStatus: "Status",
    badgeTokenFailed: "Token failed",
    badgeHasRejected: "Has rejections",
    badgePartialTransient: "Transient errors",
    badgeAllOk: "All succeeded",
    mobileDuration: (dur: string) => `Duration ${dur}`,
    mobileRequests: (n: string) => `Requests ${n}`,
    mobileSucceeded: (n: string) => `OK ${n}`,
    emptyEndpointsTitle: "No endpoint stats yet",
    emptyEndpointsDesc:
      "Per-endpoint statistics appear here after at least one round with Graph requests.",
    sortLabel: "Sort:",
    sortCalls: "Calls",
    sortFailures: "Failures",
    sortAvgMs: "Avg latency",
    sortEndpoint: "Endpoint",
    colLastStatus: "Last status",
    failureTitle: (rej: number, trans: number) =>
      `Rejected ${rej} / Transient ${trans}`,
    mobileAvgDuration: (dur: string) => `Avg ${dur}`,
    mobileCalls: (n: string) => `Calls ${n}`,
    mobileFailures: (n: string) => `Failed ${n}`,
  },

  subscriptions: {
    skuDeveloperE5: "Microsoft 365 E5 Developer",
    heading: "E5 subscriptions",
    checkedAt: (time: string) => `Microsoft Graph · Checked ${time}`,
    optionalDefaultOff: "Optional, off by default",
    toggleLabel: "Check subscription status",
    developerPortalBtn: "Developer dashboard",
    loadingAria: "Loading subscriptions",
    loadFailedTitle: "Failed to load subscriptions",
    enableFailedTitle: "Failed to turn on subscription lookup",
    disableFailedTitle: "Failed to turn off subscription lookup",
    disabledDesc:
      "When turned on, uses the refresh account's existing sign-in to read subscription status and expiry from Microsoft Graph without storing extra sessions or credentials. A standard member account works; no admin role is required.",
    cannotReadTitle: "Could not read subscriptions",
    noSubscriptions: "No subscriptions found in this tenant.",
    trialBadge: "Trial",
    notProvided: "Not provided",
    licensesLabel: "Licenses",
    createdLabel: "Created",
    disclaimer:
      "Status from Microsoft Graph is for reference only. Check the official Developer Program dashboard for authoritative dates using the account that created your E5 tenant.",
    dialogTitle: "Open Developer Program dashboard",
    dialogDesc:
      "Sign in to the official dashboard with the account that created your E5 subscription (the account you used to join the Microsoft 365 Developer Program). These three accounts are easy to mix up:",
    dialogConfirmNote: "Opens in a new tab after confirmation.",
    dialogConfirmBtn: "Continue",
  },

  accountRoles: {
    creatorTerm: "Creator account",
    creatorDesc:
      "The account used to join the Microsoft 365 Developer Program — usually a personal Microsoft account (such as Outlook or Hotmail). Use it to sign in to the official Developer dashboard.",
    adminTerm: "Admin account",
    adminDesc:
      "The Global Administrator of the E5 tenant, e.g. admin@tenant.onmicrosoft.com. Used to manage the tenant and users.",
    refreshTerm: "Refresh account",
    refreshDesc:
      "The account this service uses to sign in to Microsoft Graph. It must be a work account in the tenant and can be a separate standard member without an admin role.",
    refreshDescWithUser:
      "The account this service uses to sign in to Microsoft Graph (currently {username}). It must be a work account in the tenant and can be a separate standard member without an admin role.",
  },

  notify: {
    eventPaused: "Automatic pause",
    eventResumed: "Auto-resume succeeded",
    eventResumeFailed: "Auto-resume failed",
    modeInherit: "Follow global",
    modeOff: "Off",
    modeCustom: "Custom",
    urlInvalid: "Must be an http or https URL with a host",
    urlUnset: "Not set",
    urlConfigured: "Configured; enter a new URL to replace",
    urlConfiguredPlaceholder: "Configured",
    barkLabel: "Bark URL",
    barkPlaceholder: "https://api.day.app/device-key",
    telegramHelp: "Create a bot with @BotFather and send it a message first. The chat ID is your user ID, a group ID (negative), or @channelname.",
    telegramTokenLabel: "Bot token",
    telegramTokenPlaceholder: "123456789:ABCdef…",
    telegramTokenInvalid: "Should look like 123456789:ABCdef…",
    tokenConfigured: "Configured; enter a new token to replace",
    telegramChatLabel: "Chat ID",
    telegramChatPlaceholder: "123456789 or @channelname",
    telegramChatInvalid: "Enter a numeric chat ID or @username",
    telegramNeedsChat: "Also enter a chat ID",
    telegramNeedsToken: "Also enter a bot token",
    telegramApiLabel: "API address (optional)",
    telegramApiPlaceholder: "https://api.telegram.org",
    telegramApiDesc: "Leave empty to use api.telegram.org. If this server cannot reach Telegram (for example in mainland China), enter your own reverse proxy. The proxy sees the bot token.",
    eventsLegend: "Notify on these events",
    eventsDesc: "Saved as soon as you change them. Test notifications ignore these switches.",
    pushLanguageLabel: "Notification language",
    pushLanguageDesc:
      "Language used for Bark and Telegram messages. Per-account notifications follow this setting.",
    testDraftHint: "Tests use the values above and save nothing",
    sendTest: "Send test",
    channelEnabled: "Enabled",
    setUp: "Set up",
    edit: "Edit",
    remove: "Remove",
    removeConfirm: (name: string) => `Remove ${name}? Its saved settings are deleted.`,
    telegramSummary: (chat: string) => `Chat ID ${chat}`,
    customNoChannel: "No channel is set up and enabled, so this account receives no notifications.",
    loadFailed: "Failed to load notification settings",
    savedGlobalToast: "Saved global notification settings",
    savedAccountToast: (name: string) => `Saved notification settings for "${name}"`,
    saveGlobalFailed: "Failed to save global notification settings",
    saveAccountFailed: (name: string) =>
      `Failed to save notification settings for "${name}"`,
    testGlobalSent: "Global test notification sent",
    testAccountSent: (name: string) => `Test notification sent for "${name}"`,
    testGlobalPartialFail: "Some channels failed for the global test notification",
    testAccountPartialFail: (name: string) =>
      `Some channels failed for "${name}" test notification`,
    testGlobalFailed: "Global test notification failed",
    testAccountFailed: (name: string) => `Test notification failed for "${name}"`,
    channelOk: (channel: string) => `${channel}: succeeded`,
    channelFail: (channel: string, err: string) => `${channel}: failed (${err})`,
    httpStatus: (status: number) => `HTTP ${status}`,
    httpStatusDetail: (status: number, detail: string) =>
      `HTTP ${status}: ${detail}`,
    configSourceTitle: "Using notify settings from config file",
    configSourceDesc:
      "After your first save, notification settings are saved in the database and the notify block in config.yaml is ignored.",
    refreshErrorTitle: (err: string) => `Failed to refresh notification settings: ${err}`,
    cannotLoadTitle: "Could not load notification settings",
    loadingAria: "Loading notification settings",
    globalHeading: "Global notifications",
    globalSubtitle: "Default channels, events, and language for all accounts",
    globalIntro:
      "Send notifications via Bark or Telegram when an account is automatically paused, auto-resumed, or fails auto-resume. Each channel is saved and tested on its own. Saved Bark URLs show only the host and last 4 characters, and bot tokens only the last 4 characters. Individual accounts can disable or customize notifications on their detail page.",
    accountHeading: "Notifications",
    accountNotFound: "Notification settings for this account were not found.",
    modeLabel: "Notification mode",
    inheritDesc: "Uses the global notification channels and event switches.",
    inheritDescNoChannel:
      "Uses the global notification channels and event switches (no global channel configured yet).",
    editGlobalLink: "Edit global notifications",
    offDesc: "No notifications will be sent for this account.",
  },

  settingsDialog: {
    title: "Settings",
    tabNotify: "Notifications",
    tabRetention: "Data retention",
    unsavedTitle: "Unsaved changes",
    unsavedDesc: "Closing will discard your unsaved changes.",
    keepEditing: "Keep editing",
    discardAndClose: "Discard and close",
  },

  retention: {
    heading: "Data retention",
    subtitle: "History kept in the database",
    intro:
      "Limits how much history the database keeps. Lowering a value deletes the older history when you save.",
    roundsLabel: "Rounds kept per account",
    roundsDesc: (min: number, max: number, def: number) =>
      `Used on account pages and for endpoint statistics. ${min}–${max}, default ${def}.`,
    daysLabel: "Days of daily counts",
    daysDesc: (min: number, max: number, def: number) =>
      `Today included. Pages show today and yesterday; older days stay in the database. ${min}–${max}, default ${def}.`,
    outOfRange: (min: number, max: number) =>
      `Enter a whole number from ${min} to ${max}`,
    lowerWarningTitle: "Saving deletes older history",
    lowerWarningDesc:
      "Rounds or daily counts beyond the new limit are deleted right away and cannot be recovered.",
    discard: "Discard",
    save: "Save retention",
    savedToast: "Saved data retention",
    saveFailed: "Failed to save data retention",
    loadFailed: "Failed to load data retention",
    cannotLoadTitle: "Could not load data retention",
    loadingAria: "Loading data retention",
  },

  pauseDialog: {
    title: (name: string) => `Pause account "${name}"`,
    description:
      "Manually pausing stops scheduled runs for this account. It will not resume automatically; click Resume when you are ready.",
    reasonLabel: "Pause reason",
    reasonPlaceholder: "e.g. Rotating credentials or temporary maintenance (optional)",
    reasonDesc: 'Leave blank to record as "Manual pause".',
    confirm: "Confirm pause",
  },

  editAccountDialog: {
    title: (name: string) => `Edit credentials for "${name}"`,
    description:
      "Enter only the fields you want to change; blank fields keep their saved values. The service tests sign-in before saving. Any running round is canceled and restarted within seconds.",
    unchangedPlaceholder: "Unchanged",
    usernamePasswordLabel: "Refresh account sign-in name",
    usernameAppLabel: "User to read data for",
    clientIdLabel: "Application (client) ID",
    tenantLabel: "Tenant",
    tenantDesc: "Directory (tenant) ID or domain",
    secretPasswordLabel: "New password",
    secretAppLabel: "New client secret",
    secretPasswordDesc: "Sent as typed",
    secretAppDesc: 'Use the "Value" column, not "Secret ID"',
    submit: "Sign in and save",
  },

  deleteAccountDialog: {
    title: (name: string) => `Delete account "${name}"?`,
    description:
      "Deleting stops API calls and removes the saved password or client secret, run history, and notification overrides for this account. This cannot be undone; you will need to add the account again later.",
    failed: (err: string) => `Delete failed: ${err}`,
  },

  insecureBanner: {
    title: "Accessed over plain HTTP",
    description:
      "Passwords and client secrets are encrypted in your browser before sending, but the admin token and page itself are not encrypted. Anyone on the same network could intercept the token or tamper with the page. Use HTTPS instead.",
  },

  accountSaveError: {
    saveFailed: "Save failed",
    signInRejected: "Sign-in test failed; nothing saved",
    signInUnavailable: "Could not complete sign-in test; nothing saved",
    fixPrefix: (fix: string) => `How to fix: ${fix}`,
  },

  accountForm: {
    nameInvalid:
      "Use only lowercase letters, digits, - and _, starting with a letter or digit (max 32 characters)",
    nameDuplicate: "An account with this name already exists; choose another name",
    usernameInvalid:
      "Enter the full sign-in name, e.g. renew@tenant.onmicrosoft.com",
    usernamePersonal:
      "This is a personal Microsoft account and cannot be used for renewal. Use a work account in your tenant",
    clientIdInvalid:
      "Application (client) ID must be a GUID, e.g. 11111111-2222-3333-4444-555555555555",
    tenantInvalid:
      "Enter a directory (tenant) ID or domain using only letters, digits, . and -",
    secretBlank: "Cannot contain only spaces",
    secretTooLong: (maxBytes: number) =>
      `Up to ${maxBytes} ${plural("en", maxBytes, { one: "byte", other: "bytes" })}`,
  },

  addAccount: {
    crumb: "Add account",
    firstRunHeading: "Get started: add your first account",
    heading: "Add account",
    subtitle:
      "Prepare the refresh account and app registration step by step, then enter the details on the last step. No server login required.",
    stepsNavAria: "Add account steps",
    steps: [
      "The 3 accounts",
      "Sign-in mode",
      "Refresh account",
      "App registration",
      "API permissions",
      "Details & add",
    ] as [string, string, string, string, string, string],
    stepProgress: (current: number, total: number) => `Step ${current} of ${total}`,
    prevStep: "Previous",
    nextStep: (title: string) => `Next: ${title}`,
    loadEndpointsFailed: "Failed to load endpoint list",
    permissionsThing: "permissions list",
    cannotLoad: (what: string) => `Could not load ${what}`,
    loadingAria: (what: string) => `Loading ${what}`,
    step1Intro:
      "An E5 developer tenant involves three accounts. This service only uses the refresh account; the other two are used only in the setup steps that follow.",
    authLegend: "Sign-in mode",
    authDesc:
      "The remaining steps and form follow your selection here. This cannot be changed after adding.",
    authPasswordLabel: "Password sign-in",
    authPasswordDesc: (count: number) =>
      count > 0
        ? `Calls ${count} ${plural("en", count, { one: "endpoint", other: "endpoints" })} as the refresh account, covering more APIs. The refresh account must not require multi-factor authentication (MFA).`
        : "Calls all endpoints as the refresh account, covering more APIs. The refresh account must not require multi-factor authentication (MFA).",
    authSecretLabel: "Client secret",
    authSecretDesc: (count: number) =>
      count > 0
        ? `Calls ${count} ${plural("en", count, { one: "endpoint", other: "endpoints" })} as the app to read the specified user's data. Unaffected by MFA, but the client secret expires and must be rotated.`
        : "Calls app-only endpoints as the app to read the specified user's data. Unaffected by MFA, but the client secret expires and must be rotated.",
    exampleCatalogNote: (count: number) =>
      `This build uses the example endpoint catalog (${count} ${plural("en", count, { one: "endpoint", other: "endpoints" })}) because it was built without a private catalog. See "Endpoint catalog" in the README.`,
    adminCenterLink: "Microsoft 365 admin center",
    entraLink: "Microsoft Entra admin center",
    msDocsLink: "Microsoft documentation",
    securityDefaultsDocUrl:
      "https://learn.microsoft.com/en-us/entra/fundamentals/security-defaults",
    exampleRefreshUser: "renew@tenant.onmicrosoft.com",
    exampleUsersPath: "/users/<username>/...",
    step3Password1:
      'Sign in to {adminCenter} as an administrator, go to "Users → Active users → Add a user", and create a refresh account such as {exampleUser}. Do not assign an admin role. You can use the admin account directly, but a separate standard member is safer.',
    step3Password2:
      "Assign an E5 developer license in the same wizard. Without a license, mail, OneDrive, and similar endpoints will fail.",
    step3Password3:
      'New tenants enable "Security defaults" by default, requiring MFA for every account and causing password sign-in to fail with 50076 or 50079. Sign in to {entra} as an administrator, go to "Entra ID → Overview → Properties → Manage security defaults", select "Disabled", and save. Requires Global Administrator or Conditional Access Administrator.',
    step3Password4:
      "Sign in to Microsoft 365 once in a private browser window as the refresh account and change the initial password when prompted. Enter the new password in step 6.",
    step3Secret1:
      "Client secret mode calls Microsoft Graph as the app without the user's password, so MFA and security defaults do not affect it.",
    step3Secret2:
      "Endpoints read that user's data via {usersPath}. Choose any user in the tenant with an E5 license (an admin account works too).",
    step3MfaBannerTitle:
      "Disabling security defaults removes tenant-wide MFA enforcement",
    step3MfaBannerDesc:
      "E5 includes Conditional Access. After disabling security defaults, you can create a Conditional Access policy that requires MFA for all other accounts while excluding the refresh account. See {docs}.",
    step4Item1:
      'Sign in to {entra} as an administrator and go to "Entra ID → App registrations → New registration".',
    step4Item2:
      'Enter any name such as {appName}; select "Accounts in this organizational directory only" (single tenant); leave Redirect URI blank; click "Register".',
    step4Item3:
      'Copy "Application (client) ID" from the app\'s "Overview" page for step 6. Copy "Directory (tenant) ID" too if you want to specify the tenant explicitly.',
    step4Password4:
      'Go to "Authentication", set "Allow public client flows" to "Yes", and save. Password sign-in does not send a client secret; leaving this off fails with 7000218.',
    step4Secret4:
      'Go to "Certificates & secrets → Client secrets → New client secret", choose an expiration period, and add it. Copy the "Value" column immediately — not "Secret ID" — as it is hidden after leaving the page. Rotate the secret before expiry to avoid 7000222.',
    delegatedPermissions: "Delegated permissions",
    applicationPermissions: "Application permissions",
    step5Item1: (permType: string) =>
      `In your app registration, go to "API permissions → Add a permission → Microsoft Graph → ${permType}".`,
    step5Item2: (count: number) =>
      count > 0
        ? `Select the ${count} ${plural("en", count, { one: "permission", other: "permissions" })} listed below and click "Add permissions".`
        : 'Select the permissions listed below and click "Add permissions".',
    step5Item3:
      'Click "Grant admin consent for <tenant>" and confirm every item shows "Granted". This step requires an admin account; skipping it fails with 65001.',
    step5ListCaption: (permType: string) =>
      `${permType}, matching the endpoints in this version. Directory.Read.All (used by the E5 subscriptions card) is included.`,
    step5ListAria: "Required permissions",
    step6IntroPassword:
      "Before saving, the service tests sign-in once with these details. Your password is encrypted in the browser before sending, stored encrypted in the service's data directory, and never shown again.",
    step6IntroClientSecret:
      "Before saving, the service tests sign-in once with these details. Your client secret is encrypted in the browser before sending, stored encrypted in the service's data directory, and never shown again.",
    formAria: "Add account",
    nameLabel: "Account name",
    nameDesc:
      "Used only within this service: lowercase letters, digits, - and _. Cannot be changed later",
    usernameDesc: "Full sign-in name; must be a work account in the tenant",
    clientIdDesc: 'GUID from the app\'s "Overview" page',
    tenantOptionalLabel: "Tenant (optional)",
    tenantPlaceholderPassword: "organizations",
    tenantPlaceholderSecret: "Domain from sign-in name",
    tenantDescPassword:
      "Leave blank for organizations, or enter a directory (tenant) ID or tenant.onmicrosoft.com",
    tenantDescSecret:
      "Leave blank to use the domain after @ in the sign-in name, or enter a directory (tenant) ID",
    secretLabelPassword: "Refresh account password",
    secretLabelSecret: "Client secret value",
    secretDescPassword: "The new password set in step 3, sent as typed",
    secretDescSecret: 'The "Value" column, not "Secret ID"',
    incompleteHintPassword:
      "Fill in name, sign-in name, client ID, and password before adding.",
    incompleteHintClientSecret:
      "Fill in name, sign-in name, client ID, and client secret before adding.",
    submitBtn: "Sign in and add",
    afterAddNote:
      "After adding, you will open the account page and the first round will start within 10 seconds. If sign-in fails, troubleshooting tips appear below the error.",
    troubleshootingTrigger: "Common errors and fixes",
    troubleshootingFooter:
      "If sign-in succeeds but some endpoints keep failing, the refresh account likely has no license or its mailbox and OneDrive are not provisioned yet. Open Outlook and OneDrive once in a browser as the refresh account, then wait for the next round.",
  },

  signInFixes: {
    reasons: {
      AADSTS50005: "Conditional Access blocked sign-in on this platform",
      AADSTS50034: "Account does not exist in this tenant",
      AADSTS50053: "Account is locked",
      AADSTS50055: "Password has expired and must be changed",
      AADSTS50057: "Account is disabled",
      AADSTS50059: "Could not determine tenant from sign-in name",
      AADSTS50076: "Multi-factor authentication (MFA) is required for sign-in",
      AADSTS50079: "Multi-factor authentication (MFA) registration is required",
      AADSTS50126: "Incorrect username or password",
      AADSTS50196: "Too many sign-in requests; temporarily blocked",
      AADSTS53003: "Blocked by Conditional Access policy",
      AADSTS65001: "App lacks permission grant (admin consent required)",
      AADSTS90002: "Tenant not found",
      AADSTS700016: "App not found in this tenant",
      AADSTS7000112: "Application is disabled",
      AADSTS7000215: "Incorrect client secret",
      AADSTS7000218: 'App has not enabled "Allow public client flows"',
      AADSTS7000222: "Client secret has expired",
    },
    entries: {
      invalidCredentials: {
        reason: "Incorrect username or password",
        fix: 'Verify the sign-in name and password. For an existing account, click "Edit credentials" to update them.',
      },
      userNotFound: {
        reason: "Account not found in this tenant",
        fix: "Check for typos in the sign-in name, or verify the tenant matches the account.",
      },
      tenantNotFoundFromDomain: {
        reason: "Could not determine tenant from sign-in name",
        fix: 'The domain after @ does not belong to any tenant (usually a typo). Check the sign-in name, or enter the directory (tenant) ID in "Tenant".',
      },
      passwordExpired: {
        reason: "Password expired and must be changed",
        fix: 'Sign in once in a browser as the refresh account to change its password, then click "Edit credentials" to save the new password. New accounts that never changed their initial password also trigger this error.',
      },
      mfaRequired: {
        reason: "Multi-factor authentication (MFA) required",
        fix: "Disable security defaults, exclude the refresh account in Conditional Access, or switch to client secret mode.",
      },
      conditionalAccess: {
        reason: "Blocked by Conditional Access policy",
        fix: "Exclude the refresh account or this app in your Conditional Access policy.",
      },
      accountLockedOrDisabled: {
        reason: "Account is locked or disabled",
        fix: "Lockouts usually come from repeated wrong passwords: fix the password and wait for the lockout to clear. Re-enable disabled accounts in the admin center.",
      },
      publicClientDisabled: {
        reason: '"Allow public client flows" is not enabled',
        fix: 'In the app\'s "Authentication" settings, set "Allow public client flows" to "Yes" and save.',
      },
      consentRequired: {
        reason: "Missing permission grant",
        fix: 'In the app\'s "API permissions", click "Grant admin consent" and confirm every permission is granted.',
      },
      appOrTenantNotFound: {
        reason: "Application or tenant not found",
        fix: "Check the Application (client) ID and tenant for typos. You can leave Tenant blank to use the default.",
      },
      appDisabled: {
        reason: "Application is disabled",
        fix: "Re-enable the enterprise application in Microsoft Entra admin center.",
      },
      invalidClientSecret: {
        reason: "Incorrect client secret",
        fix: 'Usually caused by pasting "Secret ID" instead of "Value". Create a new client secret and copy the "Value" column.',
      },
      clientSecretExpired: {
        reason: "Client secret expired",
        fix: 'Create a new client secret, click "Edit credentials" to save the new value, then delete the old secret.',
      },
      tooManyRequests: {
        reason: "Too many sign-in requests",
        fix: "Wait a few minutes before retrying; avoid submitting repeatedly.",
      },
      subscriptionsForbidden: {
        label: "HTTP 403 (E5 subscriptions)",
        reason: "Microsoft Graph denied reading subscriptions",
        fix: 'Confirm admin consent is granted for the permissions. If still denied, assign the "Directory Readers" role to the refresh account.',
      },
    },
  },

  serverErrors: {
    network: "Cannot reach the server. Check your network or service status.",
    unauthorized: "Admin token required",
    invalid_token: "Incorrect admin token",
    not_found: "API route not found",
    account_not_found: "Account not found",
    busy: "This account is currently running",
    paused: "This account is paused. Resume it before running.",
    transit_key_changed:
      "The service restarted and its encryption key changed. Please try again.",
    method_not_allowed: "HTTP method not allowed",
    internal: "Internal server error",
    bad_request: "Invalid request",
    invalid_json: "Invalid JSON request body",
    trailing_json: "Request body contains trailing data",
    body_too_large: (limitBytes: number) =>
      `Request body exceeds the ${limitBytes === 4096 ? "4 KiB" : `${limitBytes} B`} limit`,
    body_read_failed: "Failed to read request body",
    invalid_enabled: '"enabled" must be true or false',
    invalid_account_name:
      "Account name may use only lowercase letters, digits, - and _, starting with a letter or digit (max 32 characters)",
    account_exists: "An account with this name already exists",
    invalid_auth: "Sign-in mode must be password or client_secret",
    invalid_username:
      "Sign-in name must be a work email address, e.g. renew@tenant.onmicrosoft.com",
    invalid_client_id:
      "Application (client) ID must be a GUID, e.g. 00000000-0000-0000-0000-000000000000",
    invalid_tenant:
      "Tenant must be a tenant domain or directory (tenant) ID, or left blank",
    secret_required: "Password or client secret is required",
    secret_empty: "Password or client secret cannot be empty",
    secret_too_long: (limitBytes: number) =>
      `Password or client secret cannot exceed ${limitBytes} ${plural("en", limitBytes, { one: "byte", other: "bytes" })}`,
    secret_unreadable:
      "Could not decrypt password or client secret. Refresh the page and try again.",
    no_changes: "No fields to update",
    invalid_notify_mode: "Notification mode must be inherit, off, or custom",
    invalid_notify_channel: "Channel must be bark or telegram",
    invalid_notify_locale: "Unsupported notification language",
    invalid_bark_url: "Bark URL must be an http or https URL with a host",
    invalid_telegram_token: "Telegram bot token must look like 123456789:ABCdef…",
    invalid_telegram_chat_id: "Telegram chat ID must be a number or an @username",
    invalid_telegram_api_url: "Telegram API address must be an http or https URL with a host",
    telegram_incomplete: "Telegram needs both a bot token and a chat ID",
    notify_disabled: "Notifications are turned off for this account",
    notify_no_channel: "No notification channel is configured",
    invalid_retention_rounds: (min: number, max: number) =>
      `Rounds kept per account must be between ${min} and ${max}`,
    invalid_retention_days: (min: number, max: number) =>
      `Days of daily counts must be between ${min} and ${max}`,
    httpFallback: (status: number) => `Request failed (HTTP ${status})`,
    signInFailedCode: (code: string) => `Sign-in failed (${code})`,
    signInRejectedFormat: (code: string, reason: string) => `${code}: ${reason}`,
    signInUnreachable: (detail: string) =>
      `Could not complete sign-in test (${detail})`,
    tokenUnavailable: (status: number) =>
      `Sign-in service temporarily unavailable (HTTP ${status})`,
    tokenEndpointError: (status: number, oauthErr?: string) =>
      oauthErr
        ? `Sign-in endpoint returned an error (HTTP ${status}, ${oauthErr})`
        : `Sign-in endpoint returned an error (HTTP ${status})`,
    causeTimeout: "request timed out",
    causeNetwork: "network error",
    causeCanceled: "request canceled",
    manualPauseDefault: "Manual pause",
    allRejected: (rejected: number) =>
      rejected > 0
        ? `All requests rejected in this round (0 succeeded, ${rejected} rejected)`
        : "All requests rejected in this round",
    probeNoOk: "Auto-resume probe received no successful responses",
    subsDecode: "Could not parse subscription data returned by Microsoft Graph",
    subsForbidden:
      "Microsoft Graph denied reading subscriptions (HTTP 403): the app needs Organization.Read.All or Directory.Read.All with admin consent. If still denied after consent, assign the Directory Readers role to the refresh account.",
    subsRejected: (status: number) =>
      `Microsoft Graph rejected the request (HTTP ${status})`,
    subsToken: "Failed to acquire access token. Please try again later.",
    subsNetwork: "Cannot reach Microsoft Graph. Please try again later.",
    subsTransient: (status: number) =>
      `Microsoft Graph is temporarily unavailable (HTTP ${status}). Please try again later.`,
  },
};

export type Messages = typeof en;
