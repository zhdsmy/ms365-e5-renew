import type { Messages } from "./en";

export const zhTW: Messages = {
  common: {
    retry: "重試",
    cancel: "取消",
    closeDialog: "關閉對話框",
    save: "儲存",
    delete: "刪除",
    tryAgainLater: "請稍後重試",
    overview: "概覽",
    unknownError: "未知錯誤",
    listSeparator: "；",
  },

  header: {
    refresh: "立即重新整理",
    settings: "設定",
    logout: "登出",
    github: "GitHub 儲存庫",
    viewCommit: (sha: string) => `在 GitHub 上檢視提交 ${sha}`,
  },

  themeMenu: {
    label: "外觀主題",
    ariaLabel: "切換外觀主題",
    tooltip: (name: string) => `外觀：${name}`,
    system: "跟隨系統",
    light: "淺色模式",
    dark: "深色模式",
  },

  languageMenu: {
    label: "語言",
    ariaLabel: "切換語言",
    tooltip: (name: string) => `語言：${name}`,
  },

  login: {
    heading: "需要管理權杖",
    description:
      "請輸入伺服器設定的管理權杖，以檢視帳號狀態並執行續期作業。權杖會保存在此瀏覽器中，登出後清除。",
    tokenLabel: "管理權杖",
    tokenPlaceholder: "請輸入管理權杖",
    tokenEmptyError: "請輸入管理權杖",
    submit: "驗證並登入",
    verifyFailed: "驗證失敗，請稍後重試",
    loggedOutNotice: "已登出目前工作階段，請重新輸入管理權杖。",
  },

  app: {
    loadOverviewFailed: "載入概覽資料失敗",
    loadAccountFailed: "載入帳號詳情失敗",
    refreshFailed: (msg: string) => `重新整理失敗：${msg}`,
    refreshFailedDesc: "目前顯示的是最近一次成功取得的資料。",
    toastRunTitle: (name: string) => `已觸發「${name}」立即執行`,
    toastRunDesc: "續期輪次已啟動，狀態將自動更新。",
    toastBusyTitle: "帳號正在執行",
    toastPausedTitle: "帳號已暫停",
    toastRunFailed: (name: string) => `觸發「${name}」執行失敗`,
    toastPauseTitle: (name: string) => `已暫停「${name}」`,
    toastPauseReason: (reason: string) => `原因：${reason}`,
    toastPauseManualDesc: "已設為手動暫停，不會自動恢復。",
    toastPauseFailed: (name: string) => `暫停「${name}」失敗`,
    toastResumeTitle: (name: string) => `已恢復「${name}」`,
    toastResumeDesc: "系統將在 10 秒內排程下一次續期執行。",
    toastResumeFailed: (name: string) => `恢復「${name}」失敗`,
    toastAddedTitle: (name: string) => `已新增「${name}」`,
    toastAddedDesc: "第一輪會在 10 秒內開始。",
    toastSavedTitle: (name: string) => `已儲存「${name}」的憑證`,
    toastSavedDesc: "幾秒後會以新的憑證執行一輪。",
    toastDeletedTitle: (name: string) => `已刪除「${name}」`,
  },

  format: {
    justNow: "剛剛",
    soon: "即將",
    durationMinSec: (minutes: number, seconds: number) =>
      `${minutes} 分 ${seconds} 秒`,
    rounds: (_count: number, formatted: string) => `${formatted} 輪`,
    requests: (_count: number, formatted: string) => `${formatted} 次請求`,
    daysLeft: (_days: number, formatted: string) => `剩餘 ${formatted} 天`,
    today: "今天",
    daysPast: (_days: number, formatted: string) => `已過 ${formatted} 天`,
  },

  state: {
    accountState: {
      idle: "閒置",
      running: "執行中",
      paused: "已暫停",
    },
    outcome: {
      ok: "成功",
      rejected: "被拒絕",
      transient: "暫時錯誤",
    },
    auth: {
      password: "密碼登入",
      client_secret: "用戶端密碼",
    },
    subscriptionStatus: {
      Enabled: { label: "有效", nextLabel: "到期日" },
      Warning: { label: "已過期，寬限期", nextLabel: "停用日" },
      Suspended: { label: "已停用", nextLabel: "刪除日" },
      LockedOut: { label: "已鎖定", nextLabel: "下次變更" },
      Deleted: { label: "已刪除", nextLabel: "下次變更" },
      nextChangeDefault: "下次變更",
    },
  },

  counters: {
    successRate: (rate: string) => `成功率 ${rate}`,
    totalRequests: "總請求",
    succeeded: "成功",
    rejected: "被拒絕",
    transient: "暫時錯誤",
    successShare: "請求成功率",
    noRequests: "尚無請求",
    summaryStats: (rounds: string, requests: string, rate: string) =>
      `${rounds} · ${requests} · 成功率 ${rate}`,
    summaryNoRequests: (rounds: string) => `${rounds} · 尚無請求`,
    rejectedShort: (n: string) => `被拒 ${n}`,
    transientShort: (n: string) => `暫時 ${n}`,
  },

  overview: {
    loadingAria: "正在載入概覽資料",
    loadErrorTitle: "無法載入概覽資料",
    reload: "重新載入",
    startedLabel: "服務啟動：",
    timezone: (tz: string) => `統計時區：${tz}`,
    updatedNote: (time: string) => `更新於 ${time} · 每 10 秒自動更新`,
    statsRegionAria: "請求統計",
    todayTitle: "今日統計",
    yesterdayShort: "昨日",
    yesterdayTitle: "昨日統計",
    accountsRegionAria: "帳號列表",
    accountsHeading: "帳號狀態",
    lastRoundLegend: "最近一輪顯示：成功 / 被拒 / 暫時錯誤",
    addAccount: "新增帳號",
    colAccount: "帳號",
    colAuth: "驗證方式",
    colState: "狀態",
    colLastRound: "最近一輪（成功/被拒/暫時）",
    colNextRun: "下次執行",
    colToday: "今日統計",
    colActions: "操作",
    noRecords: "尚無紀錄",
    tokenErrorBadge: "權杖錯誤",
    runNow: "立即執行",
    resume: "恢復",
    pause: "暫停",
    moreActionsAria: (name: string) => `「${name}」的更多操作`,
    editCredentials: "修改憑證",
    runningLabel: "正在執行",
    pausedLabel: "已暫停",
    pausedBannerTitle: (reason: string) => `已暫停：${reason}`,
    codePrefix: (code: string) => `代碼：${code}`,
    todayLine: (requests: string, rounds: string) => `${requests} · ${rounds}`,
    todayBreakdown: (ok: string, rejected: string, transient: string) =>
      `成功 ${ok} · 被拒 ${rejected} · 暫時 ${transient}`,
    lastRoundMobileLabel: "最近一輪（成功/被拒/暫時）",
    viewDetails: "檢視詳情",
  },

  accountDetail: {
    loadingAria: "正在載入帳號詳情",
    loadErrorTitle: "無法載入帳號詳情",
    backToOverview: "返回概覽",
    tabLastRound: (count: number) => `最近一輪 (${count})`,
    tabRecentRounds: (count: number) => `近期輪次 (${count})`,
    tabEndpointStats: (count: number) => `端點統計 (${count})`,
    tabsScrollStart: "向左捲動分頁",
    tabsScrollEnd: "向右捲動分頁",
    pausedBannerTitle: (reason: string) => `帳號已暫停：${reason}`,
    errorCodeLabel: "錯誤碼：",
    pausedSinceLabel: "暫停時間：",
    autoResumeLabel: "自動恢復：",
    manualNoAutoResume: "手動暫停，不自動恢復",
    resumeNow: "立即恢復",
    nextRunLabel: "下次執行",
    currentlyRunning: "目前正在執行",
    pausedWaitingResume: "已暫停，等待恢復",
    todayStatsLabel: "今日統計",
    lastRoundLabel: "最近一輪",
    roundDurationInline: (id: number, duration: string) => `#${id} · 耗時 ${duration}`,
    noRunsYet: "尚無執行紀錄",
    noRunsDesc: "點選「立即執行」或等待排程執行第一輪請求。",
    tokenFailedTitle: (reason: string) => `權杖取得失敗：${reason}`,
    errorCodeLine: (code: string) => `錯誤碼：${code}`,
    roundMetaStart: (id: number) => `第 #${id} 輪 · 開始於`,
    roundMetaCounts: (req: string, ok: string, rej: string, trans: string) =>
      `總請求 ${req} · 成功 ${ok} · 被拒 ${rej} · 暫時 ${trans}`,
    noGraphRequestsTitle: "本輪未送出 Graph 請求",
    noGraphRequestsTokenErr:
      "本輪在取得存取權杖階段即失敗，未進入 Graph 端點呼叫。",
    noGraphRequestsEmpty: "本輪沒有紀錄任何端點結果。",
    colEndpoint: "端點",
    colPermission: "權限",
    colMethod: "方法",
    colStatusCode: "狀態碼",
    colOutcome: "結果",
    colErrorCode: "錯誤碼",
    colDuration: "耗時",
    mobileErrorCode: (code: string) => `錯誤碼：${code}`,
    emptyRecentTitle: "尚無近期輪次",
    emptyRecentDesc: "此帳號尚未產生保留的歷史輪次紀錄。",
    colRound: "輪次",
    colStartedAt: "開始時間",
    colTotalRequests: "總請求",
    colSucceeded: "成功",
    colRejected: "被拒絕",
    colTransient: "暫時錯誤",
    colStatus: "狀態",
    badgeTokenFailed: "權杖失敗",
    badgeHasRejected: "有被拒絕",
    badgePartialTransient: "部分暫時錯誤",
    badgeAllOk: "全部成功",
    mobileDuration: (dur: string) => `耗時 ${dur}`,
    mobileRequests: (n: string) => `請求 ${n}`,
    mobileSucceeded: (n: string) => `成功 ${n}`,
    emptyEndpointsTitle: "尚無端點統計",
    emptyEndpointsDesc:
      "完成至少一次包含 Graph 請求的輪次後，將在此彙整各端點表現。",
    sortLabel: "排序：",
    sortCalls: "呼叫次數",
    sortFailures: "失敗次數",
    sortAvgMs: "平均耗時",
    sortEndpoint: "端點",
    colLastStatus: "最近狀態",
    failureTitle: (rej: number, trans: number) => `被拒 ${rej} / 暫時 ${trans}`,
    mobileAvgDuration: (dur: string) => `均耗時 ${dur}`,
    mobileCalls: (n: string) => `呼叫 ${n}`,
    mobileFailures: (n: string) => `失敗 ${n}`,
  },

  subscriptions: {
    skuDeveloperE5: "Microsoft 365 E5 開發人員訂閱",
    heading: "E5 訂閱",
    checkedAt: (time: string) => `Microsoft Graph · 查詢於 ${time}`,
    optionalDefaultOff: "選用功能，預設關閉",
    toggleLabel: "查詢訂閱狀態",
    developerPortalBtn: "開發人員訂閱頁",
    loadingAria: "正在查詢訂閱",
    loadFailedTitle: "查詢訂閱失敗",
    enableFailedTitle: "開啟訂閱查詢失敗",
    disableFailedTitle: "關閉訂閱查詢失敗",
    disabledDesc:
      "開啟後，會使用續期帳號現有的登入讀取 Microsoft Graph 中的訂閱狀態與到期日，不另存登入狀態或憑證。一般成員帳號即可，不需要管理員角色。",
    cannotReadTitle: "無法讀取訂閱",
    noSubscriptions: "此租用戶沒有訂閱。",
    trialBadge: "試用",
    notProvided: "未提供",
    licensesLabel: "授權數",
    createdLabel: "建立日期",
    disclaimer:
      "此處狀態來自 Microsoft Graph，僅供參考，請以官方開發人員訂閱頁為準。官方頁面需使用建立 E5 的帳號登入。",
    dialogTitle: "前往開發人員訂閱頁",
    dialogDesc:
      "官方訂閱頁需使用建立 E5 的帳號登入，也就是加入 Microsoft 365 開發人員計畫時用的帳號。以下三個帳號容易混淆：",
    dialogConfirmNote: "確認後將在新分頁開啟。",
    dialogConfirmBtn: "確認前往",
  },

  accountRoles: {
    creatorTerm: "建立帳號",
    creatorDesc:
      "加入 Microsoft 365 開發人員計畫時使用的帳號，通常是個人 Microsoft 帳號（如 Outlook、Hotmail 信箱）。用於登入官方開發人員訂閱頁。",
    adminTerm: "管理員帳號",
    adminDesc:
      "E5 租用戶的全域管理員，格式如 admin@租用戶名稱.onmicrosoft.com。用於管理租用戶與使用者。",
    refreshTerm: "續期帳號",
    refreshDesc:
      "本服務登入 Graph 使用的帳號。必須是租用戶內的工作帳號，可以是單獨建立的一般成員，不需要管理員角色。",
    refreshDescWithUser:
      "本服務登入 Graph 使用的帳號，目前為 {username}。必須是租用戶內的工作帳號，可以是單獨建立的一般成員，不需要管理員角色。",
  },

  notify: {
    eventPaused: "自動暫停",
    eventResumed: "自動恢復成功",
    eventResumeFailed: "自動恢復失敗",
    modeInherit: "跟隨全域",
    modeOff: "關閉",
    modeCustom: "自訂",
    urlInvalid: "必須是含主機名稱的 http 或 https 網址",
    urlUnset: "未設定",
    urlConfigured: "已設定，輸入新網址即可取代",
    urlConfiguredPlaceholder: "已設定",
    barkLabel: "Bark 網址",
    barkPlaceholder: "https://api.day.app/裝置金鑰",
    telegramHelp: "先在 @BotFather 建立機器人，並傳一則訊息給它。Chat ID 是你的使用者 ID、群組 ID（負數）或 @頻道名稱。",
    telegramTokenLabel: "Bot token",
    telegramTokenPlaceholder: "123456789:ABCdef…",
    telegramTokenInvalid: "格式應為 123456789:ABCdef…",
    tokenConfigured: "已設定，輸入新 token 即可取代",
    telegramChatLabel: "Chat ID",
    telegramChatPlaceholder: "123456789 或 @頻道名稱",
    telegramChatInvalid: "請輸入數字 Chat ID 或 @使用者名稱",
    telegramNeedsChat: "還需要填寫 Chat ID",
    telegramNeedsToken: "還需要填寫 Bot token",
    telegramApiLabel: "API 網址（選填）",
    telegramApiPlaceholder: "https://api.telegram.org",
    telegramApiDesc: "留空則使用 api.telegram.org。伺服器無法連上 Telegram 時（例如位於中國大陸），請填寫你自己的反向代理網址。反向代理能看到 bot token。",
    eventsLegend: "通知以下事件",
    eventsDesc: "變更後立即儲存。測試通知不受這些開關限制。",
    pushLanguageLabel: "通知語言",
    pushLanguageDesc:
      "Bark 與 Telegram 通知訊息所使用的語言，各帳號的通知皆跟隨此設定。",
    testDraftHint: "測試使用上方填寫的內容，不會儲存",
    sendTest: "發送測試",
    channelEnabled: "啟用",
    setUp: "設定",
    edit: "修改",
    remove: "刪除",
    removeConfirm: (name: string) => `刪除 ${name}？已儲存的設定會被清除。`,
    telegramSummary: (chat: string) => `Chat ID：${chat}`,
    customNoChannel: "尚無啟用的管道，此帳號不會收到通知。",
    loadFailed: "載入通知設定失敗",
    savedGlobalToast: "已儲存全域通知設定",
    savedAccountToast: (name: string) => `已儲存「${name}」的通知設定`,
    saveGlobalFailed: "儲存全域通知設定失敗",
    saveAccountFailed: (name: string) => `儲存「${name}」的通知設定失敗`,
    testGlobalSent: "全域測試通知已發送",
    testAccountSent: (name: string) => `「${name}」測試通知已發送`,
    testGlobalPartialFail: "全域測試通知有管道失敗",
    testAccountPartialFail: (name: string) => `「${name}」測試通知有管道失敗`,
    testGlobalFailed: "全域測試通知失敗",
    testAccountFailed: (name: string) => `「${name}」測試通知失敗`,
    channelOk: (channel: string) => `${channel}：成功`,
    channelFail: (channel: string, err: string) => `${channel}：失敗（${err}）`,
    httpStatus: (status: number) => `HTTP ${status}`,
    httpStatusDetail: (status: number, detail: string) =>
      `HTTP ${status}：${detail}`,
    configSourceTitle: "目前使用設定檔中的 notify 設定",
    configSourceDesc:
      "首次儲存後，通知設定會改存至資料庫，設定檔中的 notify 將不再生效。",
    refreshErrorTitle: (err: string) => `重新整理通知設定失敗：${err}`,
    cannotLoadTitle: "無法載入通知設定",
    loadingAria: "正在載入通知設定",
    globalHeading: "全域通知",
    globalSubtitle: "帳號預設使用此處的管道、事件開關與語言",
    globalIntro:
      "帳號自動暫停、自動恢復成功或失敗時，透過 Bark 或 Telegram 發送通知。每個管道分別儲存、分別測試。Bark 網址儲存後只顯示主機名稱與最後 4 個字元，bot token 只顯示最後 4 個字元。個別帳號可在帳號頁改為關閉或自訂。",
    accountHeading: "通知",
    accountNotFound: "找不到此帳號的通知設定。",
    modeLabel: "通知方式",
    inheritDesc: "使用全域通知的管道與事件開關。",
    inheritDescNoChannel: "使用全域通知的管道與事件開關（全域通知尚未設定管道）。",
    editGlobalLink: "修改全域通知",
    offDesc: "不發送此帳號的任何通知。",
  },

  settingsDialog: {
    title: "設定",
    tabNotify: "通知",
    tabRetention: "資料保留",
    unsavedTitle: "有未儲存的變更",
    unsavedDesc: "關閉後這些變更將會遺失。",
    keepEditing: "繼續編輯",
    discardAndClose: "捨棄並關閉",
  },

  retention: {
    heading: "資料保留",
    subtitle: "資料庫保留的歷史",
    intro: "限制資料庫保留多少歷史。調低數值並儲存後，超出部分的舊紀錄會被刪除。",
    roundsLabel: "每個帳號保留的輪次",
    roundsDesc: (min: number, max: number, def: number) =>
      `用於帳號頁面與端點統計。範圍 ${min}–${max}，預設 ${def}。`,
    daysLabel: "每日計數保留天數",
    daysDesc: (min: number, max: number, def: number) =>
      `含今天。頁面只顯示今天與昨天，更早的保留在資料庫中。範圍 ${min}–${max}，預設 ${def}。`,
    outOfRange: (min: number, max: number) => `請輸入 ${min} 到 ${max} 之間的整數`,
    lowerWarningTitle: "儲存後會刪除舊紀錄",
    lowerWarningDesc: "超出新上限的輪次或每日計數會立即刪除，無法復原。",
    discard: "捨棄變更",
    save: "儲存保留設定",
    savedToast: "已儲存資料保留設定",
    saveFailed: "儲存資料保留設定失敗",
    loadFailed: "載入資料保留設定失敗",
    cannotLoadTitle: "無法載入資料保留設定",
    loadingAria: "正在載入資料保留設定",
  },

  pauseDialog: {
    title: (name: string) => `暫停帳號「${name}」`,
    description:
      "手動暫停後將停止此帳號的排程呼叫，不會自動恢復，需手動點選恢復。",
    reasonLabel: "暫停原因",
    reasonPlaceholder: "例如：更換憑證或暫時維護（選填）",
    reasonDesc: "留空將記錄為「手動暫停」。",
    confirm: "確認暫停",
  },

  editAccountDialog: {
    title: (name: string) => `修改「${name}」的憑證`,
    description:
      "只需填寫要變更的欄位，留空者保持不變。儲存前會以新資訊測試登入一次，登入成功才會儲存；執行中的輪次將被取消，幾秒後重新執行。",
    unchangedPlaceholder: "不變更",
    usernamePasswordLabel: "續期帳號登入名稱",
    usernameAppLabel: "讀取資料的使用者",
    clientIdLabel: "應用程式(用戶端) ID",
    tenantLabel: "租用戶",
    tenantDesc: "目錄(租用戶) ID 或網域",
    secretPasswordLabel: "新密碼",
    secretAppLabel: "新的用戶端密碼",
    secretPasswordDesc: "依原樣傳送",
    secretAppDesc: "「值」那一欄，不是「祕密識別碼」",
    submit: "登入並儲存",
  },

  deleteAccountDialog: {
    title: (name: string) => `確定刪除帳號「${name}」？`,
    description:
      "刪除後會停止呼叫，並移除已儲存的密碼或金鑰、執行紀錄與此帳號的通知設定。此操作無法復原；日後需重新新增。",
    failed: (err: string) => `刪除失敗：${err}`,
  },

  insecureBanner: {
    title: "目前透過 HTTP 存取",
    description:
      "密碼或金鑰會先在瀏覽器中加密後才傳送，但管理權杖與頁面本身未加密，同一網路中的人可能攔截權杖或竄改頁面。建議改用 HTTPS 存取。",
  },

  accountSaveError: {
    saveFailed: "儲存失敗",
    signInRejected: "登入測試失敗，未儲存",
    signInUnavailable: "無法完成登入測試，未儲存",
    fixPrefix: (fix: string) => `處理方式：${fix}`,
  },

  accountForm: {
    nameInvalid:
      "只能使用小寫字母、數字、- 與 _，須以字母或數字開頭，最多 32 個字元",
    nameDuplicate: "已有同名帳號，請換一個名稱",
    usernameInvalid:
      "請填寫完整的登入名稱，例如 renew@租用戶名稱.onmicrosoft.com",
    usernamePersonal:
      "這是個人 Microsoft 帳號，無法用於續期。請使用租用戶內的工作帳號",
    clientIdInvalid:
      "應用程式(用戶端) ID 須為 GUID，例如 11111111-2222-3333-4444-555555555555",
    tenantInvalid: "請填寫目錄(租用戶) ID 或網域，僅限字母、數字、. 與 -",
    secretBlank: "不能只包含空白字元",
    secretTooLong: (maxBytes: number) => `最多 ${maxBytes} 位元組`,
  },

  addAccount: {
    crumb: "新增帳號",
    firstRunHeading: "開始使用：新增第一個帳號",
    heading: "新增帳號",
    subtitle:
      "依步驟準備續期帳號與應用程式，最後一步填寫並新增，無須登入伺服器。",
    stepsNavAria: "新增帳號步驟",
    steps: [
      "區分三個帳號",
      "選擇登入方式",
      "準備續期帳號",
      "註冊應用程式",
      "授予權限",
      "填寫並新增",
    ],
    stepProgress: (current: number, total: number) =>
      `第 ${current} 步，共 ${total} 步`,
    prevStep: "上一步",
    nextStep: (title: string) => `下一步：${title}`,
    loadEndpointsFailed: "載入端點清單失敗",
    permissionsThing: "權限清單",
    cannotLoad: (what: string) => `無法載入${what}`,
    loadingAria: (what: string) => `正在載入${what}`,
    step1Intro:
      "一個 E5 開發人員租用戶會涉及三個帳號。本服務只用到續期帳號；另外兩個只會在接下來的準備步驟中使用。",
    authLegend: "登入方式",
    authDesc: "後續步驟與新增表單會依此選擇調整，新增後無法變更。",
    authPasswordLabel: "密碼登入",
    authPasswordDesc: (count: number) =>
      `以續期帳號身分呼叫${count ? ` ${count} 個` : "全部"}端點，涵蓋更多 API。續期帳號不可啟用多重要素驗證（MFA）。`,
    authSecretLabel: "用戶端密碼",
    authSecretDesc: (count: number) =>
      `以應用程式身分讀取指定使用者的資料，呼叫${count ? ` ${count} 個` : "部分"}端點。不受 MFA 影響，但密碼有到期日，需定期更換。`,
    exampleCatalogNote: (count: number) =>
      `此版本建置時沒有提供私有清單，使用的是範例端點清單（${count} 個端點）。詳見 README 的「端點清單」一節。`,
    adminCenterLink: "Microsoft 365 系統管理中心",
    entraLink: "Microsoft Entra 系統管理中心",
    msDocsLink: "Microsoft 文件",
    securityDefaultsDocUrl:
      "https://learn.microsoft.com/zh-tw/entra/fundamentals/security-defaults",
    exampleRefreshUser: "renew@租用戶名稱.onmicrosoft.com",
    exampleUsersPath: "/users/登入名稱/…",
    step3Password1:
      "以管理員帳號登入 {adminCenter}，前往「使用者 → 使用中使用者 → 新增使用者」，建立續期帳號，例如 {exampleUser}。不要指派管理員角色。雖然也能直接使用管理員帳號，但獨立的一般成員更安全。",
    step3Password2:
      "在同一精靈中指派 E5 開發人員授權。若沒有授權，郵件、OneDrive 等端點將會失敗。",
    step3Password3:
      "新租用戶預設啟用「安全性預設值」，會強制所有帳號註冊 MFA，導致密碼登入出現 50076 或 50079。以管理員帳號登入 {entra}，前往「Entra ID → 概觀 → 屬性 → 管理安全性預設值」，改選「已停用」並儲存。需具備全域管理員或條件式存取管理員角色。",
    step3Password4:
      "用續期帳號在瀏覽器的無痕視窗登入一次 Microsoft 365，依指示變更初始密碼。第 6 步填寫改好的新密碼。",
    step3Secret1:
      "用戶端密碼方式以應用程式身分呼叫 Graph，不使用該帳號密碼，因此不受 MFA 與安全性預設值影響。",
    step3Secret2:
      "介面會透過 {usersPath} 讀取該使用者的資料。選擇租用戶內任一位擁有 E5 授權的使用者即可，管理員帳號也可以。",
    step3MfaBannerTitle: "停用安全性預設值會讓整個租用戶不再強制 MFA",
    step3MfaBannerDesc:
      "E5 包含條件式存取。停用後可建立條件式存取原則，要求其他帳號使用 MFA，並排除續期帳號。詳情請見 {docs}。",
    step4Item1:
      "以管理員帳號登入 {entra}，前往「Entra ID → 應用程式註冊 → 新增註冊」（App registrations → New registration）。",
    step4Item2:
      "名稱可自訂，例如 {appName}；「支援的帳戶類型」選「僅限單一租用戶」；重新導向 URI 留空；點選「註冊」。",
    step4Item3:
      "在應用程式「概觀」頁複製「應用程式(用戶端) ID」，第 6 步會用到。若要指定租用戶，請一併複製「目錄(租用戶) ID」。",
    step4Password4:
      "前往「驗證」（Authentication），將「允許公用用戶端流程」（Allow public client flows）設為「是」並儲存。密碼登入不傳送用戶端密碼，未開啟會報 7000218。",
    step4Secret4:
      "前往「憑證及祕密 → 用戶端密碼 → 新增用戶端密碼」（Certificates & secrets → New client secret），選好期限後新增。請立刻複製「值」（Value）那一欄，不是「祕密識別碼」（Secret ID）；離開頁面後即無法再次檢視。到期前須建立新密碼並更換，過期會報 7000222。",
    delegatedPermissions: "委派的權限",
    applicationPermissions: "應用程式權限",
    step5Item1: (permType: string) =>
      `在應用程式中前往「API 權限 → 新增權限 → Microsoft Graph → ${permType}」。`,
    step5Item2: (count: number) =>
      `勾選以下${count ? ` ${count} 項` : ""}權限，點選「新增權限」。`,
    step5Item3:
      "點選「代表租用戶授與管理員同意」（Grant admin consent），確認每項狀態皆為「已授與」。此步驟需使用管理員帳號，遺漏會報 65001。",
    step5ListCaption: (permType: string) =>
      `${permType}，依本服務目前版本的端點列出。E5 訂閱卡片所需的 Directory.Read.All 已包含在內。`,
    step5ListAria: "需要的權限",
    step6IntroPassword:
      "新增前，服務會先以這些資訊測試登入一次，登入成功才會儲存。密碼會在瀏覽器中加密後傳送，加密存放在伺服器資料目錄中，之後不會再顯示。",
    step6IntroClientSecret:
      "新增前，服務會先以這些資訊測試登入一次，登入成功才會儲存。用戶端密碼會在瀏覽器中加密後傳送，加密存放在伺服器資料目錄中，之後不會再顯示。",
    formAria: "新增帳號",
    nameLabel: "帳號名稱",
    nameDesc: "僅供本服務內部識別：小寫字母、數字、- 與 _，新增後無法變更",
    usernameDesc: "完整的登入名稱，必須是租用戶內的工作帳號",
    clientIdDesc: "應用程式「概觀」頁上的 GUID",
    tenantOptionalLabel: "租用戶（選填）",
    tenantPlaceholderPassword: "organizations",
    tenantPlaceholderSecret: "登入名稱的網域",
    tenantDescPassword:
      "留空使用 organizations，也可填入目錄(租用戶) ID 或 租用戶名稱.onmicrosoft.com",
    tenantDescSecret: "留空使用登入名稱 @ 後方的網域，也可填入目錄(租用戶) ID",
    secretLabelPassword: "續期帳號密碼",
    secretLabelSecret: "用戶端密碼的值",
    secretDescPassword: "第 3 步變更後的新密碼，依原樣傳送",
    secretDescSecret: "「值」那一欄，不是「祕密識別碼」",
    incompleteHintPassword: "填寫名稱、登入名稱、用戶端 ID 與密碼後即可新增。",
    incompleteHintClientSecret:
      "填寫名稱、登入名稱、用戶端 ID 與用戶端密碼後即可新增。",
    submitBtn: "登入並新增",
    afterAddNote:
      "新增後會跳轉至帳號頁，第一輪將在 10 秒內開始。若登入失敗，錯誤訊息下方會提供處理方式。",
    troubleshootingTrigger: "常見錯誤與處理方式",
    troubleshootingFooter:
      "若登入正常但部分端點持續失敗，通常是續期帳號尚未指派授權，或信箱與 OneDrive 尚未啟用。請以續期帳號在瀏覽器開啟一次 Outlook 與 OneDrive，再等待下一輪。",
  },

  signInFixes: {
    reasons: {
      AADSTS50005: "條件式存取原則封鎖了此平台登入",
      AADSTS50034: "帳號不在此租用戶中",
      AADSTS50053: "帳號已鎖定",
      AADSTS50055: "密碼已過期，需要變更",
      AADSTS50057: "帳號已停用",
      AADSTS50059: "無法從登入名稱判斷租用戶",
      AADSTS50076: "需要多重要素驗證，無法以密碼直接登入",
      AADSTS50079: "需要註冊多重要素驗證",
      AADSTS50126: "使用者名稱或密碼錯誤",
      AADSTS50196: "登入請求過於頻繁，已暫時封鎖",
      AADSTS53003: "條件式存取原則封鎖了登入",
      AADSTS65001: "應用程式缺少權限授權（需要管理員同意）",
      AADSTS90002: "找不到租用戶",
      AADSTS700016: "應用程式不在此租用戶中",
      AADSTS7000112: "應用程式已停用",
      AADSTS7000215: "用戶端密碼錯誤",
      AADSTS7000218: "應用程式未開啟「允許公用用戶端流程」",
      AADSTS7000222: "用戶端密碼已過期",
    },
    entries: {
      invalidCredentials: {
        reason: "使用者名稱或密碼錯誤",
        fix: "請核對登入名稱與密碼。已新增的帳號可點選「修改憑證」重新填寫。",
      },
      userNotFound: {
        reason: "帳號不在此租用戶中",
        fix: "登入名稱可能拼錯，或租用戶填成了其他租用戶。",
      },
      tenantNotFoundFromDomain: {
        reason: "無法從登入名稱判斷租用戶",
        fix: "登入名稱 @ 後方的網域不屬於任何租用戶，多半是拼寫錯誤。請核對登入名稱，或在「租用戶」填入目錄(租用戶) ID。",
      },
      passwordExpired: {
        reason: "密碼已過期，需要變更",
        fix: "以續期帳號在瀏覽器登入一次並修改密碼，再點選「修改憑證」填入新密碼。新建立但尚未更改初始密碼的帳號也會出現此錯誤。",
      },
      mfaRequired: {
        reason: "需要多重要素驗證",
        fix: "停用安全性預設值，或在條件式存取原則中排除續期帳號；也可改用用戶端密碼方式。",
      },
      conditionalAccess: {
        reason: "條件式存取原則封鎖了登入",
        fix: "在條件式存取原則中排除續期帳號或此應用程式。",
      },
      accountLockedOrDisabled: {
        reason: "帳號已鎖定或已停用",
        fix: "鎖定多半源自重複輸錯密碼：請先更正密碼並等待解鎖。停用的帳號須於系統管理中心重新允許登入。",
      },
      publicClientDisabled: {
        reason: "應用程式未開啟「允許公用用戶端流程」",
        fix: "在應用程式的「驗證」設定中，將「允許公用用戶端流程」設為「是」並儲存。",
      },
      consentRequired: {
        reason: "應用程式缺少權限授權",
        fix: "在應用程式的「API 權限」中點選「授與管理員同意」，確認每項皆顯示已授與。",
      },
      appOrTenantNotFound: {
        reason: "找不到應用程式或租用戶",
        fix: "應用程式(用戶端) ID 或租用戶可能填錯。租用戶可留空以使用預設值。",
      },
      appDisabled: {
        reason: "應用程式已停用",
        fix: "請至 Microsoft Entra 系統管理中心重新啟用該企業應用程式。",
      },
      invalidClientSecret: {
        reason: "用戶端密碼錯誤",
        fix: "常見原因是誤填了「祕密識別碼」。請建立新的用戶端密碼並複製「值」那一欄。",
      },
      clientSecretExpired: {
        reason: "用戶端密碼已過期",
        fix: "建立新的用戶端密碼，點選「修改憑證」填入新值，再刪除舊密碼。",
      },
      tooManyRequests: {
        reason: "登入請求過於頻繁",
        fix: "請稍候幾分鐘再試，避免重複送出。",
      },
      subscriptionsForbidden: {
        label: "HTTP 403（E5 訂閱）",
        reason: "Graph 拒絕讀取訂閱",
        fix: "確認權限已授與管理員同意；若仍遭拒絕，請為續期帳號指派「目錄讀取者」角色。",
      },
    },
  },

  serverErrors: {
    network: "無法連線至伺服器，請檢查網路或服務狀態",
    unauthorized: "需要管理權杖",
    invalid_token: "管理權杖不正確",
    not_found: "API 路徑不存在",
    account_not_found: "找不到帳號",
    busy: "此帳號正在執行中",
    paused: "此帳號已暫停，請先恢復再執行",
    transit_key_changed: "服務已重新啟動，加密金鑰已更換，請重試",
    method_not_allowed: "不支援的請求方法",
    internal: "伺服器內部錯誤",
    bad_request: "無效的請求",
    invalid_json: "請求內容 JSON 格式無效",
    trailing_json: "請求內容包含多餘資料",
    body_too_large: (limitBytes: number) =>
      `請求內容超過 ${limitBytes === 4096 ? "4 KiB" : `${limitBytes} 位元組`} 限制`,
    body_read_failed: "讀取請求內容失敗",
    invalid_enabled: "enabled 必須為 true 或 false",
    invalid_account_name:
      "帳號名稱只能使用小寫字母、數字、- 與 _，須以字母或數字開頭，最多 32 個字元",
    account_exists: "已有同名帳號",
    invalid_auth: "登入方式必須為 password 或 client_secret",
    invalid_username:
      "登入名稱須為電子郵件格式，例如 renew@租用戶名稱.onmicrosoft.com",
    invalid_client_id:
      "應用程式(用戶端) ID 須為 GUID，例如 00000000-0000-0000-0000-000000000000",
    invalid_tenant: "租用戶須為租用戶網域或目錄(租用戶) ID，亦可留空",
    secret_required: "缺少密碼或金鑰",
    secret_empty: "密碼或金鑰不可為空",
    secret_too_long: (limitBytes: number) => `密碼或金鑰不可超過 ${limitBytes} 位元組`,
    secret_unreadable: "密碼或金鑰解密失敗，請重新整理頁面後再試",
    no_changes: "沒有要變更的內容",
    invalid_notify_mode: "通知方式必須為 inherit、off 或 custom",
    invalid_notify_channel: "通知管道必須為 bark 或 telegram",
    invalid_notify_locale: "不支援的通知語言",
    invalid_bark_url: "Bark 網址必須是含主機名稱的 http 或 https 網址",
    invalid_telegram_token: "Telegram bot token 格式應為 123456789:ABCdef…",
    invalid_telegram_chat_id: "Telegram Chat ID 必須是數字或 @使用者名稱",
    invalid_telegram_api_url: "Telegram API 網址必須是含主機名稱的 http 或 https 網址",
    telegram_incomplete: "Telegram 需要同時填寫 bot token 與 Chat ID",
    notify_disabled: "此帳號的通知已關閉",
    notify_no_channel: "尚未設定通知管道",
    invalid_retention_rounds: (min: number, max: number) =>
      `每個帳號保留的輪次必須介於 ${min} 到 ${max} 之間`,
    invalid_retention_days: (min: number, max: number) =>
      `每日計數保留天數必須介於 ${min} 到 ${max} 之間`,
    httpFallback: (status: number) => `請求失敗（HTTP ${status}）`,
    signInFailedCode: (code: string) => `登入失敗（${code}）`,
    signInRejectedFormat: (code: string, reason: string) => `${code}：${reason}`,
    signInUnreachable: (detail: string) => `無法完成登入測試（${detail}）`,
    tokenUnavailable: (status: number) => `登入服務暫時無法使用（HTTP ${status}）`,
    tokenEndpointError: (status: number, oauthErr?: string) =>
      oauthErr
        ? `登入端點傳回錯誤（HTTP ${status}，${oauthErr}）`
        : `登入端點傳回錯誤（HTTP ${status}）`,
    causeTimeout: "請求逾時",
    causeNetwork: "網路錯誤",
    causeCanceled: "請求已取消",
    manualPauseDefault: "手動暫停",
    allRejected: (rejected: number) =>
      rejected > 0
        ? `本輪請求全部被拒絕（無成功，已拒絕 ${rejected} 次）`
        : "本輪請求全部被拒絕",
    probeNoOk: "自動恢復探測未獲得成功回應",
    subsDecode: "無法解析 Graph 傳回的訂閱資料",
    subsForbidden:
      "Graph 拒絕讀取訂閱（HTTP 403）：應用程式需要已獲管理員同意的 Organization.Read.All 或 Directory.Read.All 權限；若已同意仍被拒絕，請為續期帳號指派目錄讀取者角色",
    subsRejected: (status: number) => `Graph 拒絕了請求（HTTP ${status}）`,
    subsToken: "取得存取權杖失敗，請稍後重試",
    subsNetwork: "無法連線至 Microsoft Graph，請稍後重試",
    subsTransient: (status: number) =>
      `Graph 暫時無法使用（HTTP ${status}），請稍後重試`,
  },
};
