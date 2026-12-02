import type { Messages } from "./en";

export const ja: Messages = {
  common: {
    retry: "再試行",
    cancel: "キャンセル",
    closeDialog: "ダイアログを閉じる",
    save: "保存",
    delete: "削除",
    tryAgainLater: "しばらくしてからもう一度お試しください",
    overview: "概要",
    unknownError: "不明なエラー",
    listSeparator: " / ",
  },

  header: {
    refresh: "今すぐ更新",
    settings: "設定",
    logout: "サインアウト",
    github: "GitHub リポジトリ",
    viewCommit: (sha: string) => `GitHub でコミット ${sha} を表示`,
  },

  themeMenu: {
    label: "外観テーマ",
    ariaLabel: "外観テーマを切り替え",
    tooltip: (name: string) => `外観：${name}`,
    system: "システムに従う",
    light: "ライト",
    dark: "ダーク",
  },

  languageMenu: {
    label: "言語",
    ariaLabel: "言語を切り替え",
    tooltip: (name: string) => `言語：${name}`,
  },

  login: {
    heading: "管理者トークンが必要です",
    description:
      "アカウントの状態確認や更新操作を行うには、サーバーに設定された管理者トークンを入力してください。トークンはこのブラウザーに保存され、サインアウトすると削除されます。",
    tokenLabel: "管理者トークン",
    tokenPlaceholder: "管理者トークンを入力",
    tokenEmptyError: "管理者トークンを入力してください",
    submit: "認証してサインイン",
    verifyFailed: "認証に失敗しました。しばらくしてからもう一度お試しください",
    loggedOutNotice:
      "サインアウトしました。もう一度管理者トークンを入力してください。",
  },

  app: {
    loadOverviewFailed: "概要データの読み込みに失敗しました",
    loadAccountFailed: "アカウント詳細の読み込みに失敗しました",
    refreshFailed: (msg: string) => `更新に失敗しました：${msg}`,
    refreshFailedDesc: "最後に正常取得したデータを表示しています。",
    toastRunTitle: (name: string) => `「${name}」の即時実行を開始しました`,
    toastRunDesc: "更新ラウンドが開始されました。状態は自動で更新されます。",
    toastBusyTitle: "アカウントは実行中です",
    toastPausedTitle: "アカウントは一時停止中です",
    toastRunFailed: (name: string) => `「${name}」の実行開始に失敗しました`,
    toastPauseTitle: (name: string) => `「${name}」を一時停止しました`,
    toastPauseReason: (reason: string) => `理由：${reason}`,
    toastPauseManualDesc: "手動で一時停止しました。自動再開は行われません。",
    toastPauseFailed: (name: string) => `「${name}」の一時停止に失敗しました`,
    toastResumeTitle: (name: string) => `「${name}」を再開しました`,
    toastResumeDesc: "10 秒以内に次の更新ラウンドが予定されます。",
    toastResumeFailed: (name: string) => `「${name}」の再開に失敗しました`,
    toastAddedTitle: (name: string) => `「${name}」を追加しました`,
    toastAddedDesc: "最初のラウンドは 10 秒以内に開始されます。",
    toastSavedTitle: (name: string) => `「${name}」の資格情報を保存しました`,
    toastSavedDesc: "数秒後に新しい資格情報でラウンドを実行します。",
    toastDeletedTitle: (name: string) => `「${name}」を削除しました`,
  },

  format: {
    justNow: "たった今",
    soon: "まもなく",
    durationMinSec: (minutes: number, seconds: number) =>
      `${minutes}分 ${seconds}秒`,
    rounds: (_count: number, formatted: string) => `${formatted} ラウンド`,
    requests: (_count: number, formatted: string) => `${formatted} 件`,
    daysLeft: (_days: number, formatted: string) => `残り ${formatted} 日`,
    today: "本日",
    daysPast: (_days: number, formatted: string) => `${formatted} 日経過`,
  },

  state: {
    accountState: {
      idle: "待機中",
      running: "実行中",
      paused: "一時停止",
    },
    outcome: {
      ok: "成功",
      rejected: "拒否",
      transient: "一時エラー",
    },
    auth: {
      password: "パスワード認証",
      client_secret: "クライアント シークレット",
    },
    subscriptionStatus: {
      Enabled: { label: "有効", nextLabel: "有効期限" },
      Warning: { label: "期限切れ（猶予期間）", nextLabel: "停止予定日" },
      Suspended: { label: "停止中", nextLabel: "削除予定日" },
      LockedOut: { label: "ロック済み", nextLabel: "次回変更" },
      Deleted: { label: "削除済み", nextLabel: "次回変更" },
      nextChangeDefault: "次回変更",
    },
  },

  counters: {
    successRate: (rate: string) => `成功率 ${rate}`,
    totalRequests: "総リクエスト",
    succeeded: "成功",
    rejected: "拒否",
    transient: "一時エラー",
    successShare: "リクエスト成功率",
    noRequests: "リクエストなし",
    summaryStats: (rounds: string, requests: string, rate: string) =>
      `${rounds} · ${requests} · 成功率 ${rate}`,
    summaryNoRequests: (rounds: string) => `${rounds} · リクエストなし`,
    rejectedShort: (n: string) => `拒否 ${n}`,
    transientShort: (n: string) => `一時 ${n}`,
  },

  overview: {
    loadingAria: "概要データを読み込み中",
    loadErrorTitle: "概要データを読み込めません",
    reload: "再読み込み",
    startedLabel: "起動時刻：",
    timezone: (tz: string) => `集計タイムゾーン：${tz}`,
    updatedNote: (time: string) => `更新 ${time} · 10 秒ごとに自動更新`,
    statsRegionAria: "リクエスト統計",
    todayTitle: "本日の統計",
    yesterdayShort: "昨日",
    yesterdayTitle: "昨日の統計",
    accountsRegionAria: "アカウント一覧",
    accountsHeading: "アカウント状態",
    lastRoundLegend: "最新ラウンド：成功 / 拒否 / 一時エラー",
    addAccount: "アカウントを追加",
    colAccount: "アカウント",
    colAuth: "認証方式",
    colState: "状態",
    colLastRound: "最新ラウンド",
    colNextRun: "次回実行",
    colToday: "本日",
    colActions: "操作",
    noRecords: "記録なし",
    tokenErrorBadge: "トークンエラー",
    runNow: "今すぐ実行",
    resume: "再開",
    pause: "一時停止",
    moreActionsAria: (name: string) => `「${name}」のその他の操作`,
    editCredentials: "資格情報を変更",
    runningLabel: "実行中",
    pausedLabel: "一時停止中",
    pausedBannerTitle: (reason: string) => `一時停止中：${reason}`,
    codePrefix: (code: string) => `コード：${code}`,
    todayLine: (requests: string, rounds: string) => `${requests} · ${rounds}`,
    todayBreakdown: (ok: string, rejected: string, transient: string) =>
      `成功 ${ok} · 拒否 ${rejected} · 一時 ${transient}`,
    lastRoundMobileLabel: "最新ラウンド（成功 / 拒否 / 一時エラー）",
    viewDetails: "詳細を見る",
  },

  accountDetail: {
    loadingAria: "アカウント詳細を読み込み中",
    loadErrorTitle: "アカウント詳細を読み込めません",
    backToOverview: "概要に戻る",
    tabLastRound: (count: number) => `最新ラウンド (${count})`,
    tabRecentRounds: (count: number) => `最近のラウンド (${count})`,
    tabEndpointStats: (count: number) => `エンドポイント統計 (${count})`,
    tabsScrollStart: "タブを左へスクロール",
    tabsScrollEnd: "タブを右へスクロール",
    pausedBannerTitle: (reason: string) => `アカウント一時停止中：${reason}`,
    errorCodeLabel: "エラーコード：",
    pausedSinceLabel: "停止開始：",
    autoResumeLabel: "自動再開：",
    manualNoAutoResume: "手動一時停止（自動再開なし）",
    resumeNow: "今すぐ再開",
    nextRunLabel: "次回実行",
    currentlyRunning: "現在実行中",
    pausedWaitingResume: "一時停止中（再開待ち）",
    todayStatsLabel: "本日の統計",
    lastRoundLabel: "最新ラウンド",
    roundDurationInline: (id: number, duration: string) => `#${id} · ${duration}`,
    noRunsYet: "実行記録がありません",
    noRunsDesc:
      "「今すぐ実行」をクリックするか、スケジュール実行による初回ラウンドをお待ちください。",
    tokenFailedTitle: (reason: string) => `トークン取得失敗：${reason}`,
    errorCodeLine: (code: string) => `エラーコード：${code}`,
    roundMetaStart: (id: number) => `ラウンド #${id} · 開始`,
    roundMetaCounts: (req: string, ok: string, rej: string, trans: string) =>
      `合計 ${req} · 成功 ${ok} · 拒否 ${rej} · 一時 ${trans}`,
    noGraphRequestsTitle: "このラウンドでは Graph リクエストが送信されませんでした",
    noGraphRequestsTokenErr:
      "アクセス トークンの取得段階で失敗したため、Graph エンドポイントは呼び出されませんでした。",
    noGraphRequestsEmpty: "このラウンドに記録されたエンドポイント結果はありません。",
    colEndpoint: "エンドポイント",
    colPermission: "アクセス許可",
    colMethod: "メソッド",
    colStatusCode: "ステータス",
    colOutcome: "結果",
    colErrorCode: "エラーコード",
    colDuration: "所要時間",
    mobileErrorCode: (code: string) => `エラーコード：${code}`,
    emptyRecentTitle: "最近のラウンドはありません",
    emptyRecentDesc: "このアカウントには保持されている履歴がまだありません。",
    colRound: "ラウンド",
    colStartedAt: "開始時刻",
    colTotalRequests: "総リクエスト",
    colSucceeded: "成功",
    colRejected: "拒否",
    colTransient: "一時エラー",
    colStatus: "状態",
    badgeTokenFailed: "トークン失敗",
    badgeHasRejected: "拒否あり",
    badgePartialTransient: "一部一時エラー",
    badgeAllOk: "すべて成功",
    mobileDuration: (dur: string) => `所要 ${dur}`,
    mobileRequests: (n: string) => `リクエスト ${n}`,
    mobileSucceeded: (n: string) => `成功 ${n}`,
    emptyEndpointsTitle: "エンドポイント統計がありません",
    emptyEndpointsDesc:
      "Graph リクエストを含むラウンドが 1 回以上完了すると、ここに集計が表示されます。",
    sortLabel: "並び替え：",
    sortCalls: "呼び出し回数",
    sortFailures: "失敗回数",
    sortAvgMs: "平均応答時間",
    sortEndpoint: "エンドポイント",
    colLastStatus: "最新ステータス",
    failureTitle: (rej: number, trans: number) => `拒否 ${rej} / 一時 ${trans}`,
    mobileAvgDuration: (dur: string) => `平均 ${dur}`,
    mobileCalls: (n: string) => `呼出 ${n}`,
    mobileFailures: (n: string) => `失敗 ${n}`,
  },

  subscriptions: {
    skuDeveloperE5: "Microsoft 365 E5 開発者サブスクリプション",
    heading: "E5 サブスクリプション",
    checkedAt: (time: string) => `Microsoft Graph · 確認日時 ${time}`,
    optionalDefaultOff: "任意機能（既定ではオフ）",
    toggleLabel: "サブスクリプション状態を確認",
    developerPortalBtn: "開発者ダッシュボード",
    loadingAria: "サブスクリプション情報を取得中",
    loadFailedTitle: "サブスクリプションの取得に失敗しました",
    enableFailedTitle: "サブスクリプション確認の有効化に失敗しました",
    disableFailedTitle: "サブスクリプション確認の無効化に失敗しました",
    disabledDesc:
      "有効にすると、更新アカウントの既存サインインを使って Microsoft Graph からサブスクリプションの状態と有効期限を読み取ります。別のセッションや資格情報は保存されません。一般メンバーで動作し、管理者ロールは不要です。",
    cannotReadTitle: "サブスクリプションを読み取れません",
    noSubscriptions: "このテナントにサブスクリプションはありません。",
    trialBadge: "試用版",
    notProvided: "未提供",
    licensesLabel: "ライセンス数",
    createdLabel: "作成日",
    disclaimer:
      "ここでの状態は Microsoft Graph からの参考情報です。正確な期限は、E5 テナントを作成したアカウントで公式の開発者ダッシュボードにサインインしてご確認ください。",
    dialogTitle: "開発者ダッシュボードを開く",
    dialogDesc:
      "公式ダッシュボードには、E5 サブスクリプションを作成したアカウント（Microsoft 365 開発者プログラムに参加したアカウント）でサインインしてください。次の 3 つのアカウントは混同しやすいためご注意ください：",
    dialogConfirmNote: "確認後、新しいタブで開きます。",
    dialogConfirmBtn: "開く",
  },

  accountRoles: {
    creatorTerm: "作成アカウント",
    creatorDesc:
      "Microsoft 365 開発者プログラムへの参加に使用したアカウントです。通常は個人の Microsoft アカウント（Outlook や Hotmail など）で、公式の開発者ダッシュボードへのサインインに使います。",
    adminTerm: "管理者アカウント",
    adminDesc:
      "E5 テナントのグローバル管理者（例：admin@テナント名.onmicrosoft.com）です。テナントやユーザーの管理に使います。",
    refreshTerm: "更新アカウント",
    refreshDesc:
      "このサービスが Microsoft Graph にサインインするためのアカウントです。テナント内の職場アカウントである必要があり、管理者ロールのない一般メンバーでも構いません。",
    refreshDescWithUser:
      "このサービスが Microsoft Graph にサインインするためのアカウントです（現在：{username}）。テナント内の職場アカウントである必要があり、管理者ロールのない一般メンバーでも構いません。",
  },

  notify: {
    eventPaused: "自動一時停止",
    eventResumed: "自動再開に成功",
    eventResumeFailed: "自動再開に失敗",
    modeInherit: "グローバルに従う",
    modeOff: "オフ",
    modeCustom: "カスタム",
    urlInvalid: "ホスト名を含む http または https の URL を入力してください",
    urlUnset: "未設定",
    urlConfigured: "設定済み（新しい URL を入力すると置き換えます）",
    urlConfiguredPlaceholder: "設定済み",
    barkLabel: "Bark URL",
    barkPlaceholder: "https://api.day.app/デバイスキー",
    telegramHelp: "先に @BotFather でボットを作成し、ボットにメッセージを 1 通送ってください。チャット ID はユーザー ID、グループ ID（負の数）、または @チャンネル名です。",
    telegramTokenLabel: "ボットトークン",
    telegramTokenPlaceholder: "123456789:ABCdef…",
    telegramTokenInvalid: "123456789:ABCdef… の形式で入力してください",
    tokenConfigured: "設定済み（新しいトークンを入力すると置き換えます）",
    telegramChatLabel: "チャット ID",
    telegramChatPlaceholder: "123456789 または @チャンネル名",
    telegramChatInvalid: "数字のチャット ID または @ユーザー名を入力してください",
    telegramNeedsChat: "チャット ID も入力してください",
    telegramNeedsToken: "ボットトークンも入力してください",
    telegramApiLabel: "API アドレス（任意）",
    telegramApiPlaceholder: "https://api.telegram.org",
    telegramApiDesc: "空欄の場合は api.telegram.org を使用します。サーバーから Telegram に接続できない場合（中国本土など）は、独自のリバースプロキシを入力してください。プロキシからはボットトークンが見えます。",
    eventsLegend: "通知するイベント",
    eventsDesc: "変更するとすぐに保存されます。テスト通知はこれらのスイッチに関係なく送信されます。",
    pushLanguageLabel: "通知の言語",
    pushLanguageDesc:
      "Bark と Telegram の通知メッセージの言語です。アカウント個別の通知もこの設定に従います。",
    testDraftHint: "テストは上の入力内容を使い、保存はしません",
    sendTest: "テスト送信",
    channelEnabled: "有効",
    setUp: "設定する",
    edit: "編集",
    remove: "削除",
    removeConfirm: (name: string) => `${name} を削除しますか？保存済みの設定は消去されます。`,
    telegramSummary: (chat: string) => `チャット ID: ${chat}`,
    customNoChannel: "有効なチャネルがないため、このアカウントには通知が届きません。",
    loadFailed: "通知設定の読み込みに失敗しました",
    savedGlobalToast: "グローバル通知設定を保存しました",
    savedAccountToast: (name: string) => `「${name}」の通知設定を保存しました`,
    saveGlobalFailed: "グローバル通知設定の保存に失敗しました",
    saveAccountFailed: (name: string) =>
      `「${name}」の通知設定の保存に失敗しました`,
    testGlobalSent: "グローバルのテスト通知を送信しました",
    testAccountSent: (name: string) => `「${name}」のテスト通知を送信しました`,
    testGlobalPartialFail: "グローバルのテスト通知で一部チャネルが失敗しました",
    testAccountPartialFail: (name: string) =>
      `「${name}」のテスト通知で一部チャネルが失敗しました`,
    testGlobalFailed: "グローバルのテスト通知に失敗しました",
    testAccountFailed: (name: string) => `「${name}」のテスト通知に失敗しました`,
    channelOk: (channel: string) => `${channel}：成功`,
    channelFail: (channel: string, err: string) => `${channel}：失敗（${err}）`,
    httpStatus: (status: number) => `HTTP ${status}`,
    httpStatusDetail: (status: number, detail: string) =>
      `HTTP ${status}：${detail}`,
    configSourceTitle: "設定ファイルの notify 設定を使用中です",
    configSourceDesc:
      "初回保存以降はデータベースに保存され、設定ファイルの notify ブロックは使用されなくなります。",
    refreshErrorTitle: (err: string) => `通知設定の更新に失敗しました：${err}`,
    cannotLoadTitle: "通知設定を読み込めません",
    loadingAria: "通知設定を読み込み中",
    globalHeading: "グローバル通知",
    globalSubtitle: "すべてのアカウントが既定で使うチャネル・イベント・言語",
    globalIntro:
      "アカウントの自動一時停止、自動再開の成功・失敗時に Bark または Telegram へ通知します。チャネルごとに保存・テストします。保存済みの Bark URL はホスト名と末尾 4 文字、ボットトークンは末尾 4 文字のみ表示されます。アカウント詳細ページから個別にオフまたはカスタム設定へ変更できます。",
    accountHeading: "通知",
    accountNotFound: "このアカウントの通知設定が見つかりません。",
    modeLabel: "通知方式",
    inheritDesc: "グローバル通知のチャネルとイベント設定を使用します。",
    inheritDescNoChannel:
      "グローバル通知のチャネルとイベント設定を使用します（グローバル側にチャネルが未設定です）。",
    editGlobalLink: "グローバル通知を編集",
    offDesc: "このアカウントの通知は送信されません。",
  },

  settingsDialog: {
    title: "設定",
    tabNotify: "通知",
    tabRetention: "データの保持",
    unsavedTitle: "未保存の変更があります",
    unsavedDesc: "閉じるとこれらの変更は失われます。",
    keepEditing: "編集を続ける",
    discardAndClose: "破棄して閉じる",
  },

  retention: {
    heading: "データの保持",
    subtitle: "データベースに残す履歴",
    intro:
      "データベースに残す履歴の量を制限します。値を下げて保存すると、超えた分の古い記録は削除されます。",
    roundsLabel: "アカウントごとに保持するラウンド数",
    roundsDesc: (min: number, max: number, def: number) =>
      `アカウントページとエンドポイント統計に使われます。${min}〜${max}、既定値 ${def}。`,
    daysLabel: "日別カウントの保持日数",
    daysDesc: (min: number, max: number, def: number) =>
      `今日を含みます。ページに表示されるのは今日と昨日で、それより前の日はデータベースに残ります。${min}〜${max}、既定値 ${def}。`,
    outOfRange: (min: number, max: number) =>
      `${min} から ${max} までの整数を入力してください`,
    lowerWarningTitle: "保存すると古い記録が削除されます",
    lowerWarningDesc:
      "新しい上限を超えるラウンドや日別カウントはすぐに削除され、元に戻せません。",
    discard: "変更を破棄",
    save: "保持設定を保存",
    savedToast: "データの保持設定を保存しました",
    saveFailed: "データの保持設定を保存できませんでした",
    loadFailed: "データの保持設定を読み込めませんでした",
    cannotLoadTitle: "データの保持設定を読み込めません",
    loadingAria: "データの保持設定を読み込み中",
  },

  pauseDialog: {
    title: (name: string) => `アカウント「${name}」を一時停止`,
    description:
      "手動で一時停止するとスケジュール実行が止まります。自動では再開されないため、準備ができたら手動で再開してください。",
    reasonLabel: "一時停止の理由",
    reasonPlaceholder: "例：資格情報の更新や一時的なメンテナンス（任意）",
    reasonDesc: "空欄のままにすると「手動一時停止」として記録されます。",
    confirm: "一時停止を確定",
  },

  editAccountDialog: {
    title: (name: string) => `「${name}」の資格情報を変更`,
    description:
      "変更したい項目のみ入力してください。空欄の項目は現在の設定を維持します。保存前に新しい情報でサインインテストを行い、成功した場合のみ保存されます。実行中のラウンドはキャンセルされ、数秒後に再実行されます。",
    unchangedPlaceholder: "変更しない",
    usernamePasswordLabel: "更新アカウントのサインイン名",
    usernameAppLabel: "データを読み取るユーザー",
    clientIdLabel: "アプリケーション (クライアント) ID",
    tenantLabel: "テナント",
    tenantDesc: "ディレクトリ (テナント) ID またはドメイン",
    secretPasswordLabel: "新しいパスワード",
    secretAppLabel: "新しいクライアント シークレット",
    secretPasswordDesc: "入力したとおりに送信されます",
    secretAppDesc: "「シークレット ID」ではなく「値」列を使用してください",
    submit: "サインインして保存",
  },

  deleteAccountDialog: {
    title: (name: string) => `アカウント「${name}」を削除しますか？`,
    description:
      "削除すると呼び出しを停止し、保存済みのパスワードまたはシークレット、実行履歴、このアカウントの通知設定を削除します。元に戻せないため、再利用するには再登録が必要です。",
    failed: (err: string) => `削除に失敗しました：${err}`,
  },

  insecureBanner: {
    title: "暗号化されていない HTTP でアクセスしています",
    description:
      "パスワードやシークレットはブラウザー内で暗号化してから送信されますが、管理者トークンやページ自体は暗号化されません。同じネットワーク上の第三者に傍受・改ざんされる恐れがあるため、HTTPS の使用を推奨します。",
  },

  accountSaveError: {
    saveFailed: "保存に失敗しました",
    signInRejected: "サインインテストに失敗したため保存されませんでした",
    signInUnavailable: "サインインテストを完了できなかったため保存されませんでした",
    fixPrefix: (fix: string) => `対処方法：${fix}`,
  },

  accountForm: {
    nameInvalid:
      "小文字英数字・-・_ のみ使用できます。英数字で始め、32 文字以内で入力してください",
    nameDuplicate: "同じ名前のアカウントが既に存在します。別の名前を入力してください",
    usernameInvalid:
      "完全なサインイン名を入力してください（例：renew@テナント名.onmicrosoft.com）",
    usernamePersonal:
      "個人の Microsoft アカウントは更新に使用できません。テナント内の職場アカウントを指定してください",
    clientIdInvalid:
      "アプリケーション (クライアント) ID は GUID 形式で入力してください（例：11111111-2222-3333-4444-555555555555）",
    tenantInvalid:
      "ディレクトリ (テナント) ID またはドメインを英数字・.・- で入力してください",
    secretBlank: "空白のみの値は指定できません",
    secretTooLong: (maxBytes: number) => `最大 ${maxBytes} バイトまでです`,
  },

  addAccount: {
    crumb: "アカウントを追加",
    firstRunHeading: "はじめましょう：最初のアカウントを追加",
    heading: "アカウントを追加",
    subtitle:
      "手順に沿って更新アカウントとアプリ登録を準備し、最後のステップで入力して追加します。サーバーへのログインは不要です。",
    stepsNavAria: "アカウント追加の手順",
    steps: [
      "3 つのアカウント",
      "認証方式を選択",
      "更新アカウント準備",
      "アプリの登録",
      "アクセス許可",
      "入力して追加",
    ],
    stepProgress: (current: number, total: number) =>
      `ステップ ${current} / ${total}`,
    prevStep: "戻る",
    nextStep: (title: string) => `次へ：${title}`,
    loadEndpointsFailed: "エンドポイント一覧の読み込みに失敗しました",
    permissionsThing: "アクセス許可一覧",
    cannotLoad: (what: string) => `${what}を読み込めません`,
    loadingAria: (what: string) => `${what}を読み込み中`,
    step1Intro:
      "E5 開発者テナントには 3 つのアカウントが関わります。このサービスが使うのは更新アカウントのみで、残りの 2 つはこの先の準備手順でのみ使用します。",
    authLegend: "認証方式",
    authDesc:
      "以降の案内と入力フォームはここでの選択に合わせて表示されます。追加後は変更できません。",
    authPasswordLabel: "パスワード認証",
    authPasswordDesc: (count: number) =>
      `更新アカウントとして${count ? ` ${count} 個の` : "すべての"}エンドポイントを呼び出します。対象 API が多くなりますが、更新アカウントで多要素認証（MFA）を要求しない設定が必要です。`,
    authSecretLabel: "クライアント シークレット",
    authSecretDesc: (count: number) =>
      `アプリ自身の権限で指定ユーザーのデータを読み取り、${count ? ` ${count} 個の` : "一部の"}エンドポイントを呼び出します。MFA の影響を受けませんが、シークレットの期限切れ前に更新が必要です。`,
    exampleCatalogNote: (count: number) =>
      `このビルドはプライベート一覧なしでビルドされたため、サンプルのエンドポイント一覧（${count} 件）を使っています。README の「Endpoint catalog」を参照してください。`,
    adminCenterLink: "Microsoft 365 管理センター",
    entraLink: "Microsoft Entra 管理センター",
    msDocsLink: "Microsoft ドキュメント",
    securityDefaultsDocUrl:
      "https://learn.microsoft.com/ja-jp/entra/fundamentals/security-defaults",
    exampleRefreshUser: "renew@テナント名.onmicrosoft.com",
    exampleUsersPath: "/users/サインイン名/…",
    step3Password1:
      "管理者アカウントで {adminCenter} にサインインし、「ユーザー → アクティブなユーザー → ユーザーの追加」から {exampleUser} などの更新アカウントを作成します。管理者ロールは付与しないでください。管理者アカウントをそのまま使うこともできますが、専用の一般メンバーの方が安全です。",
    step3Password2:
      "同じウィザードで E5 開発者ライセンスを割り当てます。ライセンスがないとメールや OneDrive などのエンドポイントが失敗します。",
    step3Password3:
      "新しいテナントでは既定で「セキュリティの既定値」が有効になっており、全アカウントに MFA 登録が求められるためパスワード認証が 50076 または 50079 で失敗します。管理者アカウントで {entra} にサインインし、「Entra ID → 概要 → プロパティ → セキュリティの既定値の管理」から「無効」を選んで保存してください（グローバル管理者または条件付きアクセス管理者ロールが必要です）。",
    step3Password4:
      "ブラウザーのプライベート ウィンドウで更新アカウントを使って Microsoft 365 に一度サインインし、指示に従って初期パスワードを変更します。ステップ 6 では変更後のパスワードを入力します。",
    step3Secret1:
      "クライアント シークレット方式はアプリとして Graph を呼び出すため、ユーザーのパスワードは不要で MFA やセキュリティの既定値の影響を受けません。",
    step3Secret2:
      "API は {usersPath} 経由でこのユーザーのデータを読み取ります。E5 ライセンスを持つテナント内のユーザーを 1 名選んでください（管理者アカウントも可）。",
    step3MfaBannerTitle:
      "セキュリティの既定値を無効にするとテナント全体の MFA 強制が解除されます",
    step3MfaBannerDesc:
      "E5 には条件付きアクセスが含まれています。無効化後に条件付きアクセス ポリシーを作成し、更新アカウントを除外した上で他のアカウントに MFA を再設定できます。詳しくは {docs} をご覧ください。",
    step4Item1:
      "管理者アカウントで {entra} にサインインし、「Entra ID → アプリの登録 → 新規登録」（App registrations → New registration）を開きます。",
    step4Item2:
      "名前を任意で入力し（例：{appName}）、「サポートされているアカウントの種類」は「この組織ディレクトリのみに含まれるアカウント（シングル テナント）」を選択、リダイレクト URI は空欄のまま「登録」をクリックします。",
    step4Item3:
      "アプリの「概要」ページから「アプリケーション (クライアント) ID」をコピーしておきます（ステップ 6 で使用）。テナントを明示する場合は「ディレクトリ (テナント) ID」もコピーしてください。",
    step4Password4:
      "「認証」（Authentication）を開き、「パブリック クライアント フローを許可する」（Allow public client flows）を「はい」にして保存します。パスワード認証ではシークレットを送らないため、未設定だと 7000218 になります。",
    step4Secret4:
      "「証明書とシークレット → クライアント シークレット → 新しいクライアント シークレット」（Certificates & secrets → New client secret）から有効期限を選んで追加します。「シークレット ID」ではなく「値」（Value）列をすぐにコピーしてください（ページを離れると再表示できません）。期限切れ前に更新しないと 7000222 になります。",
    delegatedPermissions: "委任されたアクセス許可",
    applicationPermissions: "アプリケーションのアクセス許可",
    step5Item1: (permType: string) =>
      `アプリ内で「API のアクセス許可 → アクセス許可の追加 → Microsoft Graph → ${permType}」を開きます。`,
    step5Item2: (count: number) =>
      `以下${count ? `の ${count} 件` : ""}のアクセス許可にチェックを入れ、「アクセス許可の追加」をクリックします。`,
    step5Item3:
      "「テナントに管理者の同意を与えます」（Grant admin consent）をクリックし、すべての状態が「付与済み」になったことを確認します。管理者アカウントが必要で、忘れると 65001 になります。",
    step5ListCaption: (permType: string) =>
      `${permType}（このバージョンの対象エンドポイントに準拠）。E5 サブスクリプション表示で使う Directory.Read.All も含まれています。`,
    step5ListAria: "必要なアクセス許可",
    step6IntroPassword:
      "追加前にこれらの情報でサインインテストを 1 回行い、成功した場合のみ保存します。パスワードはブラウザー内で暗号化して送信され、データディレクトリに暗号化保存された後は二度と表示されません。",
    step6IntroClientSecret:
      "追加前にこれらの情報でサインインテストを 1 回行い、成功した場合のみ保存します。クライアント シークレットはブラウザー内で暗号化して送信され、データディレクトリに暗号化保存された後は二度と表示されません。",
    formAria: "アカウントを追加",
    nameLabel: "アカウント名",
    nameDesc:
      "このサービス内での識別名（小文字英数字・-・_ のみ）。追加後は変更できません",
    usernameDesc: "完全なサインイン名（テナント内の職場アカウント）",
    clientIdDesc: "アプリの「概要」ページにある GUID",
    tenantOptionalLabel: "テナント（任意）",
    tenantPlaceholderPassword: "organizations",
    tenantPlaceholderSecret: "サインイン名のドメイン",
    tenantDescPassword:
      "空欄の場合は organizations を使用します。ディレクトリ (テナント) ID や テナント名.onmicrosoft.com も指定できます",
    tenantDescSecret:
      "空欄の場合はサインイン名の @ 以降のドメインを使用します。ディレクトリ (テナント) ID も指定できます",
    secretLabelPassword: "更新アカウントのパスワード",
    secretLabelSecret: "クライアント シークレットの値",
    secretDescPassword: "ステップ 3 で変更した新しいパスワード（そのまま送信）",
    secretDescSecret: "「シークレット ID」ではなく「値」列を貼り付け",
    incompleteHintPassword:
      "名前・サインイン名・クライアント ID・パスワードを入力すると追加できます。",
    incompleteHintClientSecret:
      "名前・サインイン名・クライアント ID・クライアント シークレットを入力すると追加できます。",
    submitBtn: "サインインして追加",
    afterAddNote:
      "追加後はアカウント詳細ページへ移動し、最初のラウンドが 10 秒以内に始まります。サインインに失敗した場合はエラーの下に対処方法が表示されます。",
    troubleshootingTrigger: "よくあるエラーと対処方法",
    troubleshootingFooter:
      "サインインは成功するのに一部エンドポイントが失敗し続ける場合は、更新アカウントにライセンスが割り当てられていないか、メールボックスや OneDrive が未初期化の可能性があります。ブラウザーで更新アカウントから Outlook と OneDrive を一度開いてから次のラウンドをお待ちください。",
  },

  signInFixes: {
    reasons: {
      AADSTS50005: "条件付きアクセスによりこのプラットフォームからのサインインがブロックされました",
      AADSTS50034: "アカウントがこのテナントに存在しません",
      AADSTS50053: "アカウントがロックされています",
      AADSTS50055: "パスワードの有効期限が切れているため変更が必要です",
      AADSTS50057: "アカウントが無効になっています",
      AADSTS50059: "サインイン名からテナントを特定できません",
      AADSTS50076: "多要素認証（MFA）が必要なためパスワードで直接サインインできません",
      AADSTS50079: "多要素認証（MFA）の登録が必要です",
      AADSTS50126: "ユーザー名またはパスワードが正しくありません",
      AADSTS50196: "サインイン要求が多すぎるため一時的にブロックされています",
      AADSTS53003: "条件付きアクセス ポリシーによってサインインがブロックされました",
      AADSTS65001: "アプリにアクセス許可が付与されていません（管理者の同意が必要）",
      AADSTS90002: "テナントが見つかりません",
      AADSTS700016: "アプリがこのテナントに見つかりません",
      AADSTS7000112: "アプリケーションが無効になっています",
      AADSTS7000215: "クライアント シークレットが正しくありません",
      AADSTS7000218: "アプリで「パブリック クライアント フローを許可する」が有効になっていません",
      AADSTS7000222: "クライアント シークレットの有効期限が切れています",
    },
    entries: {
      invalidCredentials: {
        reason: "ユーザー名またはパスワードが正しくありません",
        fix: "サインイン名とパスワードをご確認ください。登録済みの場合は「資格情報を変更」から再入力してください。",
      },
      userNotFound: {
        reason: "アカウントがこのテナントに存在しません",
        fix: "サインイン名の入力ミス、または別のテナントを指定している可能性があります。",
      },
      tenantNotFoundFromDomain: {
        reason: "サインイン名からテナントを特定できません",
        fix: "@ 以降のドメインがどのテナントにも属していません（入力ミスの可能性が高いです）。サインイン名を確認するか、「テナント」欄にディレクトリ (テナント) ID を入力してください。",
      },
      passwordExpired: {
        reason: "パスワードの有効期限が切れています",
        fix: "ブラウザーで更新アカウントに一度サインインしてパスワードを変更し、「資格情報を変更」から新しいパスワードを保存してください。初期パスワード未変更の新規アカウントでも発生します。",
      },
      mfaRequired: {
        reason: "多要素認証（MFA）が必要です",
        fix: "セキュリティの既定値を無効にするか、条件付きアクセスで更新アカウントを除外してください。クライアント シークレット方式への切り替えも有効です。",
      },
      conditionalAccess: {
        reason: "条件付きアクセス ポリシーによりブロックされました",
        fix: "条件付きアクセス ポリシーから更新アカウントまたはこのアプリを除外してください。",
      },
      accountLockedOrDisabled: {
        reason: "アカウントがロックまたは無効化されています",
        fix: "ロックはパスワード誤入力の繰り返しで発生します。正しいパスワードに直し、解除をお待ちください。無効なアカウントは管理センターでサインインを再許可してください。",
      },
      publicClientDisabled: {
        reason: "「パブリック クライアント フローを許可する」が無効です",
        fix: "アプリの「認証」設定で「パブリック クライアント フローを許可する」を「はい」にして保存してください。",
      },
      consentRequired: {
        reason: "アプリにアクセス許可が付与されていません",
        fix: "アプリの「API のアクセス許可」で「管理者の同意を付与」を実行し、すべてが付与済みになっていることを確認してください。",
      },
      appOrTenantNotFound: {
        reason: "アプリまたはテナントが見つかりません",
        fix: "アプリケーション (クライアント) ID やテナントの入力ミスを確認してください。テナントは空欄にして既定値を使うこともできます。",
      },
      appDisabled: {
        reason: "アプリケーションが無効になっています",
        fix: "Microsoft Entra 管理センターで対象のエンタープライズ アプリケーションを再度有効にしてください。",
      },
      invalidClientSecret: {
        reason: "クライアント シークレットが正しくありません",
        fix: "「シークレット ID」を誤って貼り付けているケースが多くあります。新しいクライアント シークレットを作成し、「値」列をコピーしてください。",
      },
      clientSecretExpired: {
        reason: "クライアント シークレットの有効期限切れです",
        fix: "新しいクライアント シークレットを作成し、「資格情報を変更」で新しい値を保存してから古いシークレットを削除してください。",
      },
      tooManyRequests: {
        reason: "サインイン要求が多すぎます",
        fix: "数分待ってから再試行してください。短時間に何度も送信しないでください。",
      },
      subscriptionsForbidden: {
        label: "HTTP 403（E5 サブスクリプション）",
        reason: "Graph がサブスクリプションの読み取りを拒否しました",
        fix: "アクセス許可に管理者の同意が付与されているか確認してください。それでも拒否される場合は、更新アカウントに「ディレクトリ閲覧者」ロールを割り当ててください。",
      },
    },
  },

  serverErrors: {
    network: "サーバーに接続できません。ネットワークまたはサービスの状態をご確認ください",
    unauthorized: "管理者トークンが必要です",
    invalid_token: "管理者トークンが正しくありません",
    not_found: "API パスが存在しません",
    account_not_found: "アカウントが見つかりません",
    busy: "このアカウントは実行中です",
    paused: "このアカウントは一時停止中です。再開してから実行してください",
    transit_key_changed:
      "サービスが再起動し暗号化キーが変更されました。もう一度お試しください",
    method_not_allowed: "許可されていない HTTP メソッドです",
    internal: "サーバー内部エラーが発生しました",
    bad_request: "リクエストが無効です",
    invalid_json: "リクエスト本文の JSON 形式が無効です",
    trailing_json: "リクエスト本文に余分なデータが含まれています",
    body_too_large: (limitBytes: number) =>
      `リクエスト本文が ${limitBytes === 4096 ? "4 KiB" : `${limitBytes} バイト`} の上限を超えています`,
    body_read_failed: "リクエスト本文の読み取りに失敗しました",
    invalid_enabled: "enabled は true または false である必要があります",
    invalid_account_name:
      "アカウント名は小文字英数字・-・_ のみ使用でき、英数字で始まる 32 文字以内にしてください",
    account_exists: "同じ名前のアカウントが既に存在します",
    invalid_auth: "認証方式は password または client_secret である必要があります",
    invalid_username:
      "サインイン名はメールアドレス形式で入力してください（例：renew@テナント名.onmicrosoft.com）",
    invalid_client_id:
      "アプリケーション (クライアント) ID は GUID 形式である必要があります（例：00000000-0000-0000-0000-000000000000）",
    invalid_tenant:
      "テナントはテナント ドメインまたはディレクトリ (テナント) ID を指定するか、空欄にしてください",
    secret_required: "パスワードまたはシークレットが必要です",
    secret_empty: "パスワードまたはシークレットは空にできません",
    secret_too_long: (limitBytes: number) =>
      `パスワードまたはシークレットは ${limitBytes} バイト以内にしてください`,
    secret_unreadable:
      "パスワードまたはシークレットの復号に失敗しました。ページを再読み込みしてもう一度お試しください",
    no_changes: "変更する項目がありません",
    invalid_notify_mode: "通知方式は inherit・off・custom のいずれかである必要があります",
    invalid_notify_channel: "チャネルは bark または telegram である必要があります",
    invalid_notify_locale: "サポートされていない通知言語です",
    invalid_bark_url: "Bark URL はホスト名を含む http または https の URL である必要があります",
    invalid_telegram_token: "Telegram のボットトークンは 123456789:ABCdef… の形式である必要があります",
    invalid_telegram_chat_id: "Telegram のチャット ID は数字または @ユーザー名である必要があります",
    invalid_telegram_api_url: "Telegram API アドレスはホスト名を含む http または https の URL である必要があります",
    telegram_incomplete: "Telegram にはボットトークンとチャット ID の両方が必要です",
    notify_disabled: "このアカウントの通知はオフになっています",
    notify_no_channel: "通知チャネルがまだ設定されていません",
    invalid_retention_rounds: (min: number, max: number) =>
      `アカウントごとに保持するラウンド数は ${min}〜${max} の範囲で指定してください`,
    invalid_retention_days: (min: number, max: number) =>
      `日別カウントの保持日数は ${min}〜${max} の範囲で指定してください`,
    httpFallback: (status: number) => `リクエストに失敗しました（HTTP ${status}）`,
    signInFailedCode: (code: string) => `サインインに失敗しました（${code}）`,
    signInRejectedFormat: (code: string, reason: string) => `${code}：${reason}`,
    signInUnreachable: (detail: string) =>
      `サインインテストを完了できませんでした（${detail}）`,
    tokenUnavailable: (status: number) =>
      `サインイン サービスが一時的に利用できません（HTTP ${status}）`,
    tokenEndpointError: (status: number, oauthErr?: string) =>
      oauthErr
        ? `サインイン エンドポイントがエラーを返しました（HTTP ${status}、${oauthErr}）`
        : `サインイン エンドポイントがエラーを返しました（HTTP ${status}）`,
    causeTimeout: "リクエストがタイムアウトしました",
    causeNetwork: "ネットワークエラー",
    causeCanceled: "リクエストがキャンセルされました",
    manualPauseDefault: "手動一時停止",
    allRejected: (rejected: number) =>
      rejected > 0
        ? `このラウンドのリクエストがすべて拒否されました（成功 0 件、拒否 ${rejected} 件）`
        : "このラウンドのリクエストがすべて拒否されました",
    probeNoOk: "自動再開プローブで成功応答を得られませんでした",
    subsDecode: "Microsoft Graph から返されたサブスクリプション情報を解析できませんでした",
    subsForbidden:
      "Microsoft Graph がサブスクリプションの読み取りを拒否しました（HTTP 403）：管理者の同意を得た Organization.Read.All または Directory.Read.All のアクセス許可が必要です。同意後も拒否される場合は、更新アカウントにディレクトリ閲覧者ロールを割り当ててください",
    subsRejected: (status: number) =>
      `Microsoft Graph がリクエストを拒否しました（HTTP ${status}）`,
    subsToken:
      "アクセス トークンの取得に失敗しました。しばらくしてからもう一度お試しください",
    subsNetwork:
      "Microsoft Graph に接続できません。しばらくしてからもう一度お試しください",
    subsTransient: (status: number) =>
      `Microsoft Graph が一時的に利用できません（HTTP ${status}）。しばらくしてからもう一度お試しください`,
  },
};
