import type { Messages } from "./en";

export const zhCN: Messages = {
  common: {
    retry: "重试",
    cancel: "取消",
    closeDialog: "关闭弹窗",
    save: "保存",
    delete: "删除",
    tryAgainLater: "请稍后重试",
    overview: "概览",
    unknownError: "未知错误",
    listSeparator: "；",
  },

  header: {
    refresh: "立即刷新",
    settings: "设置",
    logout: "退出登录",
    github: "GitHub 仓库",
    viewCommit: (sha: string) => `在 GitHub 上查看提交 ${sha}`,
  },

  themeMenu: {
    label: "外观主题",
    ariaLabel: "切换外观主题",
    tooltip: (name: string) => `外观：${name}`,
    system: "跟随系统",
    light: "浅色模式",
    dark: "深色模式",
  },

  languageMenu: {
    label: "语言",
    ariaLabel: "切换语言",
    tooltip: (name: string) => `语言：${name}`,
  },

  login: {
    heading: "需要管理令牌",
    description:
      "请输入服务端配置的管理令牌以查看账号状态并执行保活操作。令牌保存在本浏览器中，退出登录后清除。",
    tokenLabel: "管理令牌",
    tokenPlaceholder: "请输入管理令牌",
    tokenEmptyError: "请输入管理令牌",
    submit: "验证并登录",
    verifyFailed: "验证失败，请稍后重试",
    loggedOutNotice: "已退出当前会话，请重新输入管理令牌。",
  },

  app: {
    loadOverviewFailed: "加载概览数据失败",
    loadAccountFailed: "加载账号详情失败",
    refreshFailed: (msg: string) => `刷新失败：${msg}`,
    refreshFailedDesc: "当前展示的是最近一次成功获取的数据。",
    toastRunTitle: (name: string) => `已触发「${name}」立即运行`,
    toastRunDesc: "保活轮次已启动，状态将自动更新。",
    toastBusyTitle: "账号正在运行",
    toastPausedTitle: "账号已暂停",
    toastRunFailed: (name: string) => `触发「${name}」运行失败`,
    toastPauseTitle: (name: string) => `已暂停「${name}」`,
    toastPauseReason: (reason: string) => `原因：${reason}`,
    toastPauseManualDesc: "已设为手动暂停，不会自动恢复。",
    toastPauseFailed: (name: string) => `暂停「${name}」失败`,
    toastResumeTitle: (name: string) => `已恢复「${name}」`,
    toastResumeDesc: "系统将在 10 秒内安排下一次保活运行。",
    toastResumeFailed: (name: string) => `恢复「${name}」失败`,
    toastAddedTitle: (name: string) => `已添加「${name}」`,
    toastAddedDesc: "第一轮会在 10 秒内开始。",
    toastSavedTitle: (name: string) => `已保存「${name}」的凭据`,
    toastSavedDesc: "几秒后用新的凭据运行一轮。",
    toastDeletedTitle: (name: string) => `已删除「${name}」`,
  },

  format: {
    justNow: "刚刚",
    soon: "即将",
    durationMinSec: (minutes: number, seconds: number) =>
      `${minutes} 分 ${seconds} 秒`,
    rounds: (_count: number, formatted: string) => `${formatted} 轮`,
    requests: (_count: number, formatted: string) => `${formatted} 请求`,
    daysLeft: (_days: number, formatted: string) => `剩余 ${formatted} 天`,
    today: "今天",
    daysPast: (_days: number, formatted: string) => `已过 ${formatted} 天`,
  },

  state: {
    accountState: {
      idle: "空闲",
      running: "运行中",
      paused: "已暂停",
    },
    outcome: {
      ok: "成功",
      rejected: "被拒绝",
      transient: "临时错误",
    },
    auth: {
      password: "密码认证",
      client_secret: "客户端密钥",
    },
    subscriptionStatus: {
      Enabled: { label: "有效", nextLabel: "到期日" },
      Warning: { label: "已过期，宽限期", nextLabel: "停用日" },
      Suspended: { label: "已停用", nextLabel: "删除日" },
      LockedOut: { label: "已锁定", nextLabel: "下次变化" },
      Deleted: { label: "已删除", nextLabel: "下次变化" },
      nextChangeDefault: "下次变化",
    },
  },

  counters: {
    successRate: (rate: string) => `成功率 ${rate}`,
    totalRequests: "总请求",
    succeeded: "成功",
    rejected: "被拒绝",
    transient: "临时错误",
    successShare: "请求成功占比",
    noRequests: "尚无请求",
    summaryStats: (rounds: string, requests: string, rate: string) =>
      `${rounds} · ${requests} · 成功率 ${rate}`,
    summaryNoRequests: (rounds: string) => `${rounds} · 尚无请求`,
    rejectedShort: (n: string) => `被拒 ${n}`,
    transientShort: (n: string) => `临时 ${n}`,
  },

  overview: {
    loadingAria: "正在加载概览数据",
    loadErrorTitle: "无法加载概览数据",
    reload: "重新加载",
    startedLabel: "服务启动：",
    timezone: (tz: string) => `统计时区：${tz}`,
    updatedNote: (time: string) => `更新于 ${time} · 每 10 秒自动刷新`,
    statsRegionAria: "请求统计",
    todayTitle: "今日统计",
    yesterdayShort: "昨日",
    yesterdayTitle: "昨日统计",
    accountsRegionAria: "账号列表",
    accountsHeading: "账号状态",
    lastRoundLegend: "最近一轮显示：成功 / 被拒 / 临时错误",
    addAccount: "添加账号",
    colAccount: "账号",
    colAuth: "认证方式",
    colState: "状态",
    colLastRound: "最近一轮（成功/被拒/临时）",
    colNextRun: "下次运行",
    colToday: "今日统计",
    colActions: "操作",
    noRecords: "尚无记录",
    tokenErrorBadge: "令牌错误",
    runNow: "立即运行",
    resume: "恢复",
    pause: "暂停",
    moreActionsAria: (name: string) => `「${name}」的更多操作`,
    editCredentials: "修改凭据",
    runningLabel: "正在运行",
    pausedLabel: "已暂停",
    pausedBannerTitle: (reason: string) => `已暂停：${reason}`,
    codePrefix: (code: string) => `代码：${code}`,
    todayLine: (requests: string, rounds: string) => `${requests} · ${rounds}`,
    todayBreakdown: (ok: string, rejected: string, transient: string) =>
      `成功 ${ok} · 被拒 ${rejected} · 临时 ${transient}`,
    lastRoundMobileLabel: "最近一轮（成功/被拒/临时）",
    viewDetails: "查看详情",
  },

  accountDetail: {
    loadingAria: "正在加载账号详情",
    loadErrorTitle: "无法加载账号详情",
    backToOverview: "返回概览",
    tabLastRound: (count: number) => `最近一轮 (${count})`,
    tabRecentRounds: (count: number) => `近期轮次 (${count})`,
    tabEndpointStats: (count: number) => `端点统计 (${count})`,
    tabsScrollStart: "向左滚动标签",
    tabsScrollEnd: "向右滚动标签",
    pausedBannerTitle: (reason: string) => `账号已暂停：${reason}`,
    errorCodeLabel: "错误码：",
    pausedSinceLabel: "暂停时间：",
    autoResumeLabel: "自动恢复：",
    manualNoAutoResume: "手动暂停，不自动恢复",
    resumeNow: "立即恢复",
    nextRunLabel: "下次运行",
    currentlyRunning: "当前正在运行",
    pausedWaitingResume: "已暂停，等待恢复",
    todayStatsLabel: "今日统计",
    lastRoundLabel: "最近一轮",
    roundDurationInline: (id: number, duration: string) => `#${id} · 耗时 ${duration}`,
    noRunsYet: "尚无运行记录",
    noRunsDesc: "点击「立即运行」或等待定时调度执行第一轮请求。",
    tokenFailedTitle: (reason: string) => `令牌获取失败：${reason}`,
    errorCodeLine: (code: string) => `错误码：${code}`,
    roundMetaStart: (id: number) => `第 #${id} 轮 · 开始于`,
    roundMetaCounts: (req: string, ok: string, rej: string, trans: string) =>
      `总请求 ${req} · 成功 ${ok} · 被拒 ${rej} · 临时 ${trans}`,
    noGraphRequestsTitle: "本轮未发出 Graph 请求",
    noGraphRequestsTokenErr:
      "本轮在获取访问令牌阶段即失败，未进入 Graph 端点调用。",
    noGraphRequestsEmpty: "本轮没有记录任何端点结果。",
    colEndpoint: "端点",
    colPermission: "权限",
    colMethod: "方法",
    colStatusCode: "状态码",
    colOutcome: "结果",
    colErrorCode: "错误码",
    colDuration: "耗时",
    mobileErrorCode: (code: string) => `错误码：${code}`,
    emptyRecentTitle: "暂无近期轮次",
    emptyRecentDesc: "该账号尚未产生保留的历史轮次记录。",
    colRound: "轮次",
    colStartedAt: "开始时间",
    colTotalRequests: "总请求",
    colSucceeded: "成功",
    colRejected: "被拒绝",
    colTransient: "临时错误",
    colStatus: "状态",
    badgeTokenFailed: "令牌失败",
    badgeHasRejected: "存在拒绝",
    badgePartialTransient: "部分临时错误",
    badgeAllOk: "全部成功",
    mobileDuration: (dur: string) => `耗时 ${dur}`,
    mobileRequests: (n: string) => `请求 ${n}`,
    mobileSucceeded: (n: string) => `成功 ${n}`,
    emptyEndpointsTitle: "暂无端点统计",
    emptyEndpointsDesc:
      "完成至少一次包含 Graph 请求的轮次后，将在此汇总各端点表现。",
    sortLabel: "排序：",
    sortCalls: "调用次数",
    sortFailures: "失败次数",
    sortAvgMs: "平均耗时",
    sortEndpoint: "端点",
    colLastStatus: "最近状态",
    failureTitle: (rej: number, trans: number) => `被拒 ${rej} / 临时 ${trans}`,
    mobileAvgDuration: (dur: string) => `均耗时 ${dur}`,
    mobileCalls: (n: string) => `调用 ${n}`,
    mobileFailures: (n: string) => `失败 ${n}`,
  },

  subscriptions: {
    skuDeveloperE5: "Microsoft 365 E5 开发者订阅",
    heading: "E5 订阅",
    checkedAt: (time: string) => `Microsoft Graph · 查询于 ${time}`,
    optionalDefaultOff: "可选功能，默认关闭",
    toggleLabel: "查询订阅状态",
    developerPortalBtn: "开发者订阅页",
    loadingAria: "正在查询订阅",
    loadFailedTitle: "查询订阅失败",
    enableFailedTitle: "开启订阅查询失败",
    disableFailedTitle: "关闭订阅查询失败",
    disabledDesc:
      "开启后，用刷新账号现有的登录读取 Microsoft Graph 中的订阅状态和到期日，不另存登录态或凭据。普通成员账号即可，不需要管理员角色。",
    cannotReadTitle: "无法读取订阅",
    noSubscriptions: "这个租户没有订阅。",
    trialBadge: "试用",
    notProvided: "未提供",
    licensesLabel: "许可证",
    createdLabel: "创建日期",
    disclaimer:
      "这里的状态来自 Microsoft Graph，仅供参考，以官方开发者订阅页为准。官方页要用创建 E5 的账号登录。",
    dialogTitle: "前往开发者订阅页",
    dialogDesc:
      "官方订阅页要用创建 E5 的账号登录，也就是加入 Microsoft 365 开发者计划时用的账号。下面三个账号容易混淆：",
    dialogConfirmNote: "确认后在新页面打开。",
    dialogConfirmBtn: "确认前往",
  },

  accountRoles: {
    creatorTerm: "创建账号",
    creatorDesc:
      "加入 Microsoft 365 开发者计划时用的账号，常见是个人 Microsoft 账号（如 Outlook、Hotmail 邮箱）。用它登录官方开发者订阅页。",
    adminTerm: "管理员账号",
    adminDesc:
      "E5 租户的全局管理员，形如 admin@租户名.onmicrosoft.com。用来管理租户和用户。",
    refreshTerm: "刷新账号",
    refreshDesc:
      "本服务登录 Graph 用的账号。必须是租户里的工作账号，可以是单独创建的普通成员，不需要管理员角色。",
    refreshDescWithUser:
      "本服务登录 Graph 用的账号，当前是 {username}。必须是租户里的工作账号，可以是单独创建的普通成员，不需要管理员角色。",
  },

  notify: {
    eventPaused: "自动暂停",
    eventResumed: "自动恢复成功",
    eventResumeFailed: "自动恢复失败",
    modeInherit: "跟随全局",
    modeOff: "关闭",
    modeCustom: "自定义",
    urlInvalid: "必须是带主机名的 http 或 https 链接",
    urlUnset: "未设置",
    urlConfigured: "已设置，输入新地址替换",
    urlConfiguredPlaceholder: "已设置",
    barkLabel: "Bark 地址",
    barkPlaceholder: "https://api.day.app/设备 Key",
    telegramHelp: "先在 @BotFather 创建机器人，并给它发一条消息。Chat ID 是你的用户 ID、群组 ID（负数）或 @频道名。",
    telegramTokenLabel: "Bot token",
    telegramTokenPlaceholder: "123456789:ABCdef…",
    telegramTokenInvalid: "格式应为 123456789:ABCdef…",
    tokenConfigured: "已设置，输入新 token 替换",
    telegramChatLabel: "Chat ID",
    telegramChatPlaceholder: "123456789 或 @频道名",
    telegramChatInvalid: "请输入数字 Chat ID 或 @用户名",
    telegramNeedsChat: "还需要填写 Chat ID",
    telegramNeedsToken: "还需要填写 Bot token",
    telegramApiLabel: "API 地址（选填）",
    telegramApiPlaceholder: "https://api.telegram.org",
    telegramApiDesc: "留空则使用 api.telegram.org。服务器连不上 Telegram 时（例如在中国大陆），填写你自己的反向代理地址。反向代理能看到 bot token。",
    eventsLegend: "推送这些事件",
    eventsDesc: "改动后立即保存。测试推送不受这些开关影响。",
    pushLanguageLabel: "推送语言",
    pushLanguageDesc:
      "Bark 和 Telegram 推送消息使用的语言，单个账号的推送均跟随此设置。",
    testDraftHint: "测试使用上面填写的内容，不会保存",
    sendTest: "发送测试",
    channelEnabled: "启用",
    setUp: "设置",
    edit: "修改",
    remove: "删除",
    removeConfirm: (name: string) => `删除 ${name}？已保存的设置会被清除。`,
    telegramSummary: (chat: string) => `Chat ID：${chat}`,
    customNoChannel: "还没有启用的渠道，这个账号不会收到推送。",
    loadFailed: "加载推送设置失败",
    savedGlobalToast: "已保存全局推送设置",
    savedAccountToast: (name: string) => `已保存「${name}」推送设置`,
    saveGlobalFailed: "保存全局推送设置失败",
    saveAccountFailed: (name: string) => `保存「${name}」推送设置失败`,
    testGlobalSent: "全局测试推送已发送",
    testAccountSent: (name: string) => `「${name}」测试推送已发送`,
    testGlobalPartialFail: "全局测试推送有渠道失败",
    testAccountPartialFail: (name: string) => `「${name}」测试推送有渠道失败`,
    testGlobalFailed: "全局测试推送失败",
    testAccountFailed: (name: string) => `「${name}」测试推送失败`,
    channelOk: (channel: string) => `${channel}：成功`,
    channelFail: (channel: string, err: string) => `${channel}：失败（${err}）`,
    httpStatus: (status: number) => `HTTP ${status}`,
    httpStatusDetail: (status: number, detail: string) =>
      `HTTP ${status}：${detail}`,
    configSourceTitle: "当前使用配置文件中的 notify 设置",
    configSourceDesc:
      "第一次保存后，推送设置改存到数据库，配置文件中的 notify 不再生效。",
    refreshErrorTitle: (err: string) => `刷新推送设置失败：${err}`,
    cannotLoadTitle: "无法加载推送设置",
    loadingAria: "正在加载推送设置",
    globalHeading: "全局推送",
    globalSubtitle: "账号默认使用这里的渠道、事件开关和推送语言",
    globalIntro:
      "账号被自动暂停、自动恢复成功或失败时，通过 Bark 或 Telegram 发送通知。每个渠道单独保存、单独测试。Bark 地址保存后只显示主机名和末尾 4 个字符，bot token 只显示末尾 4 个字符。单个账号可以在它的账号页改为关闭或自定义。",
    accountHeading: "推送",
    accountNotFound: "没有这个账号的推送设置。",
    modeLabel: "推送方式",
    inheritDesc: "使用全局推送的渠道和事件开关。",
    inheritDescNoChannel:
      "使用全局推送的渠道和事件开关（全局推送还没有设置渠道）。",
    editGlobalLink: "修改全局推送",
    offDesc: "不发送这个账号的任何推送。",
  },

  settingsDialog: {
    title: "设置",
    tabNotify: "通知",
    tabRetention: "数据保留",
    unsavedTitle: "有未保存的修改",
    unsavedDesc: "关闭后这些修改会丢失。",
    keepEditing: "继续编辑",
    discardAndClose: "放弃并关闭",
  },

  retention: {
    heading: "数据保留",
    subtitle: "数据库保留的历史",
    intro: "限制数据库保留多少历史。调低数值并保存后，超出部分的旧记录会被删除。",
    roundsLabel: "每个账号保留的轮次",
    roundsDesc: (min: number, max: number, def: number) =>
      `用于账号页面和端点统计。范围 ${min}–${max}，默认 ${def}。`,
    daysLabel: "每日计数保留天数",
    daysDesc: (min: number, max: number, def: number) =>
      `含今天。页面只显示今天和昨天，更早的保留在数据库中。范围 ${min}–${max}，默认 ${def}。`,
    outOfRange: (min: number, max: number) => `请输入 ${min} 到 ${max} 之间的整数`,
    lowerWarningTitle: "保存后会删除旧记录",
    lowerWarningDesc: "超出新上限的轮次或每日计数会立即删除，无法恢复。",
    discard: "放弃修改",
    save: "保存保留设置",
    savedToast: "已保存数据保留设置",
    saveFailed: "保存数据保留设置失败",
    loadFailed: "加载数据保留设置失败",
    cannotLoadTitle: "无法加载数据保留设置",
    loadingAria: "正在加载数据保留设置",
  },

  pauseDialog: {
    title: (name: string) => `暂停账号「${name}」`,
    description:
      "手动暂停后将停止该账号的定时调用，不会自动恢复，需手动点击恢复。",
    reasonLabel: "暂停原因",
    reasonPlaceholder: "例如：维护凭据或临时停用（可选）",
    reasonDesc: "留空将记录为「手动暂停」。",
    confirm: "确认暂停",
  },

  editAccountDialog: {
    title: (name: string) => `修改「${name}」的凭据`,
    description:
      "只填要修改的项，留空的保持不变。保存前会用新的信息登录一次，登录成功才保存；正在运行的一轮会取消，几秒后重新运行。",
    unchangedPlaceholder: "不修改",
    usernamePasswordLabel: "刷新账号登录名",
    usernameAppLabel: "读取数据的用户",
    clientIdLabel: "应用程序(客户端) ID",
    tenantLabel: "租户",
    tenantDesc: "目录(租户) ID 或域名",
    secretPasswordLabel: "新密码",
    secretAppLabel: "新的客户端密钥",
    secretPasswordDesc: "按原样发送",
    secretAppDesc: "「值」那一列，不是「机密 ID」",
    submit: "登录并保存",
  },

  deleteAccountDialog: {
    title: (name: string) => `删除账号「${name}」？`,
    description:
      "删除后停止调用，并删除保存的密码或密钥、运行记录和这个账号的推送设置。不能撤销；要再用，需要重新添加。",
    failed: (err: string) => `删除失败：${err}`,
  },

  insecureBanner: {
    title: "当前通过 HTTP 访问",
    description:
      "密码或密钥会先在浏览器里加密再发送，但管理令牌和页面本身没有加密，同一网络里的人可能截获令牌或篡改页面。建议改用 HTTPS 访问。",
  },

  accountSaveError: {
    saveFailed: "保存失败",
    signInRejected: "登录测试失败，未保存",
    signInUnavailable: "无法完成登录测试，未保存",
    fixPrefix: (fix: string) => `处理办法：${fix}`,
  },

  accountForm: {
    nameInvalid: "只能用小写字母、数字、- 和 _，以字母或数字开头，最多 32 个字符",
    nameDuplicate: "已有同名账号，换一个名称",
    usernameInvalid: "填写完整的登录名，例如 renew@租户名.onmicrosoft.com",
    usernamePersonal:
      "这是个人 Microsoft 账号，不能用来刷新。请用租户里的工作账号",
    clientIdInvalid:
      "应用程序(客户端) ID 是 GUID，形如 11111111-2222-3333-4444-555555555555",
    tenantInvalid: "填目录(租户) ID 或域名，只能有字母、数字、. 和 -",
    secretBlank: "不能只有空格",
    secretTooLong: (maxBytes: number) => `最多 ${maxBytes} 字节`,
  },

  addAccount: {
    crumb: "添加账号",
    firstRunHeading: "开始使用：添加第一个账号",
    heading: "添加账号",
    subtitle:
      "按步骤准备好刷新账号和应用，最后一步填写并添加。不用登录服务器。",
    stepsNavAria: "添加账号步骤",
    steps: [
      "分清三个账号",
      "选择登录方式",
      "准备刷新账号",
      "注册应用",
      "授予权限",
      "填写并添加",
    ],
    stepProgress: (current: number, total: number) =>
      `第 ${current} 步，共 ${total} 步`,
    prevStep: "上一步",
    nextStep: (title: string) => `下一步：${title}`,
    loadEndpointsFailed: "加载端点列表失败",
    permissionsThing: "权限清单",
    cannotLoad: (what: string) => `无法加载${what}`,
    loadingAria: (what: string) => `正在加载${what}`,
    step1Intro:
      "一个 E5 开发者租户涉及三个账号。本服务只用到刷新账号；其余两个只在后面的准备步骤里用到。",
    authLegend: "登录方式",
    authDesc: "后面的步骤和添加表单会按这里的选择显示。添加后不能更改。",
    authPasswordLabel: "密码登录",
    authPasswordDesc: (count: number) =>
      `以刷新账号的身份调用${count ? ` ${count} 个` : "全部"}端点，用到的端点更多。刷新账号不能要求多重身份验证（MFA）。`,
    authSecretLabel: "应用密钥",
    authSecretDesc: (count: number) =>
      `以应用自己的身份读取指定用户的数据，调用${count ? ` ${count} 个` : "部分"}端点。不受 MFA 影响，但密钥有有效期，到期前要更换。`,
    exampleCatalogNote: (count: number) =>
      `此版本构建时没有提供私有清单，使用的是示例端点清单（${count} 个端点）。详见 README 的「端点清单」一节。`,
    adminCenterLink: "Microsoft 365 管理中心",
    entraLink: "Microsoft Entra 管理中心",
    msDocsLink: "Microsoft 文档",
    securityDefaultsDocUrl:
      "https://learn.microsoft.com/zh-cn/entra/fundamentals/security-defaults",
    exampleRefreshUser: "renew@租户名.onmicrosoft.com",
    exampleUsersPath: "/users/登录名/…",
    step3Password1:
      "用管理员账号登录 {adminCenter}，进入「用户 → 活跃用户 → 添加用户」，新建刷新账号，例如 {exampleUser}。不要分配管理员角色。也可以直接用管理员账号，但单独的普通成员更安全。",
    step3Password2:
      "在同一向导里给它分配 E5 开发者许可证。没有许可证，邮件、OneDrive 等端点会失败。",
    step3Password3:
      "新租户默认开启「安全默认值」，要求所有账号注册 MFA，密码登录会报 50076 或 50079。用管理员账号登录 {entra}，进入「Entra ID → 概述 → 属性 → 管理安全默认值」，选「已禁用」并保存。需要全局管理员或条件访问管理员角色。",
    step3Password4:
      "用刷新账号在浏览器的无痕窗口登录一次 Microsoft 365，按提示修改初始密码。第 6 步填改好的新密码。",
    step3Secret1:
      "应用密钥方式以应用身份调用 Graph，不用这个账号的密码，MFA 和安全默认值不影响它。",
    step3Secret2:
      "接口按 {usersPath} 读取这个用户的数据。选一个租户里有 E5 许可证的用户，管理员账号也可以。",
    step3MfaBannerTitle: "关闭安全默认值会让整个租户不再强制 MFA",
    step3MfaBannerDesc:
      "E5 包含条件访问。关闭后可以新建条件访问策略，给其他账号重新要求 MFA，并排除刷新账号。说明见 {docs}。",
    step4Item1:
      "用管理员账号登录 {entra}，进入「Entra ID → 应用注册 → 新建注册」（App registrations → New registration）。",
    step4Item2:
      "名称随意，例如 {appName}；「支持的帐户类型」选「仅限单租户」；重定向 URI 留空；点「注册」。",
    step4Item3:
      "在应用的「概述」页复制「应用程序(客户端) ID」，第 6 步要用。要指定租户时，再复制「目录(租户) ID」。",
    step4Password4:
      "进入「身份验证」（Authentication），把「允许公共客户端流」（Allow public client flows）设为「是」并保存。本服务用密码登录时不发送客户端密钥，不开会报 7000218。",
    step4Secret4:
      "进入「证书和机密 → 客户端密码 → 新建客户端密码」（Certificates & secrets → New client secret），选好有效期后添加。马上复制「值」（Value）那一列，不是「机密 ID」（Secret ID）；离开页面后值不再显示。到期前要新建密钥并替换，过期会报 7000222。",
    delegatedPermissions: "委托的权限",
    applicationPermissions: "应用程序权限",
    step5Item1: (permType: string) =>
      `在应用里进入「API 权限 → 添加权限 → Microsoft Graph → ${permType}」。`,
    step5Item2: (count: number) =>
      `勾选下面${count ? ` ${count} 项` : "的"}权限，点「添加权限」。`,
    step5Item3:
      "点「代表租户授予管理员同意」（Grant admin consent），确认每一项的状态都是「已授予」。这一步要用管理员账号，漏掉会报 65001。",
    step5ListCaption: (permType: string) =>
      `${permType}，按本服务当前版本的端点列出。E5 订阅卡片用到的 Directory.Read.All 已包含在内。`,
    step5ListAria: "需要的权限",
    step6IntroPassword:
      "添加前，服务会用这些信息登录一次，登录成功才保存。密码在浏览器里加密后发送，加密保存在服务的数据目录里，之后不会再显示。",
    step6IntroClientSecret:
      "添加前，服务会用这些信息登录一次，登录成功才保存。客户端密钥在浏览器里加密后发送，加密保存在服务的数据目录里，之后不会再显示。",
    formAria: "添加账号",
    nameLabel: "账号名称",
    nameDesc: "只在本服务里使用：小写字母、数字、- 和 _。添加后不能更改",
    usernameDesc: "完整的登录名，必须是租户里的工作账号",
    clientIdDesc: "应用「概述」页上的 GUID",
    tenantOptionalLabel: "租户（可选）",
    tenantPlaceholderPassword: "organizations",
    tenantPlaceholderSecret: "登录名的域名",
    tenantDescPassword:
      "留空用 organizations。也可以填目录(租户) ID 或 租户名.onmicrosoft.com",
    tenantDescSecret: "留空用登录名 @ 后面的域名。也可以填目录(租户) ID",
    secretLabelPassword: "刷新账号密码",
    secretLabelSecret: "客户端密钥的值",
    secretDescPassword: "第 3 步改好的新密码，按原样发送",
    secretDescSecret: "「值」那一列，不是「机密 ID」",
    incompleteHintPassword: "填好名称、登录名、客户端 ID 和密码后才能添加。",
    incompleteHintClientSecret:
      "填好名称、登录名、客户端 ID 和客户端密钥后才能添加。",
    submitBtn: "登录并添加",
    afterAddNote:
      "添加后会跳到账号页，第一轮在 10 秒内开始。登录失败时，错误下方会给出处理办法。",
    troubleshootingTrigger: "常见错误和处理办法",
    troubleshootingFooter:
      "有些端点一直失败、登录正常时，多半是刷新账号没有许可证，或邮箱和 OneDrive 还没开通。用刷新账号在浏览器打开一次 Outlook 和 OneDrive，再等下一轮。",
  },

  signInFixes: {
    reasons: {
      AADSTS50005: "条件访问策略阻止了此平台登录",
      AADSTS50034: "账号不在该租户中",
      AADSTS50053: "账号已锁定",
      AADSTS50055: "密码已过期，需要更改",
      AADSTS50057: "账号已禁用",
      AADSTS50059: "无法从登录名确定租户",
      AADSTS50076: "需要多重身份验证，不能用密码直接登录",
      AADSTS50079: "需要注册多重身份验证",
      AADSTS50126: "用户名或密码错误",
      AADSTS50196: "登录请求过于频繁，被暂时阻止",
      AADSTS53003: "条件访问策略阻止了登录",
      AADSTS65001: "应用缺少权限授权（需要管理员同意）",
      AADSTS90002: "租户不存在",
      AADSTS700016: "应用不在该租户中",
      AADSTS7000112: "应用已禁用",
      AADSTS7000215: "客户端密钥错误",
      AADSTS7000218: "应用未开启“允许公共客户端流”",
      AADSTS7000222: "客户端密钥已过期",
    },
    entries: {
      invalidCredentials: {
        reason: "用户名或密码错误",
        fix: "核对登录名和密码。已添加的账号点「修改凭据」重新填写。",
      },
      userNotFound: {
        reason: "账号不在该租户中",
        fix: "登录名拼错了，或租户填成了别的租户。",
      },
      tenantNotFoundFromDomain: {
        reason: "无法从登录名确定租户",
        fix: "登录名 @ 后面的域名不属于任何租户，多半拼错了。核对登录名，或在「租户」填目录(租户) ID。",
      },
      passwordExpired: {
        reason: "密码已过期，需要更改",
        fix: "用刷新账号在浏览器登录一次并修改密码，再点「修改凭据」填入新密码。新建账号没改过初始密码也会报这个错。",
      },
      mfaRequired: {
        reason: "需要多重身份验证",
        fix: "关闭安全默认值，或在条件访问策略里排除刷新账号；也可以改用应用密钥方式。",
      },
      conditionalAccess: {
        reason: "条件访问策略阻止了登录",
        fix: "在条件访问策略里排除刷新账号或本应用。",
      },
      accountLockedOrDisabled: {
        reason: "账号已锁定或已禁用",
        fix: "锁定多由反复输错密码引起：先改对密码，等锁定解除。禁用的账号要在管理中心重新允许登录。",
      },
      publicClientDisabled: {
        reason: "应用未开启“允许公共客户端流”",
        fix: "在应用的「身份验证」里把「允许公共客户端流」设为「是」并保存。",
      },
      consentRequired: {
        reason: "应用缺少权限授权",
        fix: "在应用的「API 权限」里点「授予管理员同意」，确认每项都显示已授予。",
      },
      appOrTenantNotFound: {
        reason: "应用或租户找不到",
        fix: "应用程序(客户端) ID 抄错，或租户写错。租户可以留空用默认值。",
      },
      appDisabled: {
        reason: "应用已禁用",
        fix: "在 Microsoft Entra 管理中心重新启用该企业应用程序。",
      },
      invalidClientSecret: {
        reason: "客户端密钥错误",
        fix: "多半填成了「机密 ID」。新建客户端密码，复制「值」那一列。",
      },
      clientSecretExpired: {
        reason: "客户端密钥已过期",
        fix: "新建客户端密码，点「修改凭据」填入新的值，再删掉旧的。",
      },
      tooManyRequests: {
        reason: "登录请求过于频繁",
        fix: "等几分钟再试，不要反复提交。",
      },
      subscriptionsForbidden: {
        label: "HTTP 403（E5 订阅）",
        reason: "Graph 拒绝读取订阅",
        fix: "确认权限已授予管理员同意；仍被拒绝时，给刷新账号分配「目录读取者」角色。",
      },
    },
  },

  serverErrors: {
    network: "无法连接到服务端，请检查网络或服务状态",
    unauthorized: "需要管理令牌",
    invalid_token: "管理令牌不正确",
    not_found: "接口不存在",
    account_not_found: "账号不存在",
    busy: "该账号正在运行",
    paused: "该账号已暂停",
    transit_key_changed: "服务已重启，加密密钥已更换，请重试",
    method_not_allowed: "不支持的请求方法",
    internal: "服务器内部错误",
    bad_request: "请求无效",
    invalid_json: "请求体 JSON 格式无效",
    trailing_json: "请求体包含多余内容",
    body_too_large: (limitBytes: number) =>
      `请求体超过 ${limitBytes === 4096 ? "4 KiB" : `${limitBytes} 字节`} 限制`,
    body_read_failed: "读取请求体失败",
    invalid_enabled: "enabled 必须是 true 或 false",
    invalid_account_name:
      "账号名称只能用小写字母、数字、- 和 _，以字母或数字开头，最多 32 个字符",
    account_exists: "已有同名账号",
    invalid_auth: "登录方式必须是 password 或 client_secret",
    invalid_username: "登录名必须是邮箱格式，如 renew@租户名.onmicrosoft.com",
    invalid_client_id:
      "应用程序(客户端) ID 必须是 GUID，如 00000000-0000-0000-0000-000000000000",
    invalid_tenant: "租户必须是租户域名或租户 ID，也可以留空",
    secret_required: "缺少密码或密钥",
    secret_empty: "密码或密钥不能为空",
    secret_too_long: (limitBytes: number) => `密码或密钥不能超过 ${limitBytes} 字节`,
    secret_unreadable: "密码或密钥解密失败，请刷新页面后重试",
    no_changes: "没有要修改的内容",
    invalid_notify_mode: "推送方式必须是 inherit、off 或 custom",
    invalid_notify_channel: "推送渠道必须是 bark 或 telegram",
    invalid_notify_locale: "不支持的推送语言",
    invalid_bark_url: "Bark 地址必须是带主机名的 http 或 https 链接",
    invalid_telegram_token: "Telegram bot token 格式应为 123456789:ABCdef…",
    invalid_telegram_chat_id: "Telegram Chat ID 必须是数字或 @用户名",
    invalid_telegram_api_url: "Telegram API 地址必须是带主机名的 http 或 https 链接",
    telegram_incomplete: "Telegram 需要同时填写 bot token 和 Chat ID",
    notify_disabled: "该账号的推送已关闭",
    notify_no_channel: "还没有设置推送渠道",
    invalid_retention_rounds: (min: number, max: number) =>
      `每个账号保留的轮次必须在 ${min} 到 ${max} 之间`,
    invalid_retention_days: (min: number, max: number) =>
      `每日计数保留天数必须在 ${min} 到 ${max} 之间`,
    httpFallback: (status: number) => `请求失败（HTTP ${status}）`,
    signInFailedCode: (code: string) => `登录失败（${code}）`,
    signInRejectedFormat: (code: string, reason: string) => `${code}：${reason}`,
    signInUnreachable: (detail: string) => `无法完成登录测试（${detail}）`,
    tokenUnavailable: (status: number) => `登录服务暂时不可用（HTTP ${status}）`,
    tokenEndpointError: (status: number, oauthErr?: string) =>
      oauthErr
        ? `登录端点返回错误（HTTP ${status}，${oauthErr}）`
        : `登录端点返回错误（HTTP ${status}）`,
    causeTimeout: "请求超时",
    causeNetwork: "网络错误",
    causeCanceled: "请求已取消",
    manualPauseDefault: "手动暂停",
    allRejected: (rejected: number) =>
      rejected > 0
        ? `本轮请求全部被拒绝（无成功，已拒绝 ${rejected} 次）`
        : "本轮请求全部被拒绝",
    probeNoOk: "自动恢复探测未获得成功响应",
    subsDecode: "无法解析 Graph 返回的订阅数据",
    subsForbidden:
      "Graph 拒绝读取订阅（HTTP 403）：应用需要已获管理员同意的 Organization.Read.All 或 Directory.Read.All 权限；已同意仍被拒绝时，可给刷新账号分配目录读取者角色",
    subsRejected: (status: number) => `Graph 拒绝了请求（HTTP ${status}）`,
    subsToken: "获取访问令牌失败，请稍后重试",
    subsNetwork: "无法连接 Microsoft Graph，请稍后重试",
    subsTransient: (status: number) =>
      `Graph 暂时不可用（HTTP ${status}），请稍后重试`,
  },
};
