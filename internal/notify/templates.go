package notify

import (
	"fmt"
	"regexp"
)

type localeTemplates struct {
	globalAccount string
	events        map[string]string
	bodyFmt       string
	testReason    string
	probeOK       string
	probeNoOK     string
	allRejected   func(rejected int) string
	signInFailed  func(code string) string
	aadsts        map[string]string
}

var aadstsRe = regexp.MustCompile(`^AADSTS\d+$`)

var pushTemplates = map[string]localeTemplates{
	LocaleEN: {
		globalAccount: "Global",
		events: map[string]string{
			EventPaused:       "paused automatically",
			EventResumed:      "resumed automatically",
			EventResumeFailed: "auto-resume failed",
			EventTest:         "test notification",
		},
		bodyFmt:    "Event: %s\nAccount: %s\nReason: %s\nTime: %s",
		testReason: "This is a test notification",
		probeOK:    "Auto-resume probe succeeded",
		probeNoOK:  "Auto-resume probe received no successful responses",
		allRejected: func(n int) string {
			if n > 0 {
				return fmt.Sprintf("All requests rejected in this round (0 succeeded, %d rejected)", n)
			}
			return "All requests rejected in this round"
		},
		signInFailed: func(code string) string {
			return fmt.Sprintf("Sign-in failed (%s)", code)
		},
		aadsts: map[string]string{
			"AADSTS50005":   "Conditional Access blocked sign-in on this platform",
			"AADSTS50034":   "Account does not exist in this tenant",
			"AADSTS50053":   "Account is locked",
			"AADSTS50055":   "Password has expired and must be changed",
			"AADSTS50057":   "Account is disabled",
			"AADSTS50059":   "Could not determine tenant from sign-in name",
			"AADSTS50076":   "Multi-factor authentication (MFA) is required for sign-in",
			"AADSTS50079":   "Multi-factor authentication (MFA) registration is required",
			"AADSTS50126":   "Incorrect username or password",
			"AADSTS50196":   "Too many sign-in requests; temporarily blocked",
			"AADSTS53003":   "Blocked by Conditional Access policy",
			"AADSTS65001":   "App lacks permission grant (admin consent required)",
			"AADSTS90002":   "Tenant not found",
			"AADSTS700016":  "App not found in this tenant",
			"AADSTS7000112": "Application is disabled",
			"AADSTS7000215": "Incorrect client secret",
			"AADSTS7000218": `App has not enabled "Allow public client flows"`,
			"AADSTS7000222": "Client secret has expired",
		},
	},
	LocaleZHCN: {
		globalAccount: "全局",
		events: map[string]string{
			EventPaused:       "已自动暂停",
			EventResumed:      "已自动恢复",
			EventResumeFailed: "自动恢复失败",
			EventTest:         "测试推送",
		},
		bodyFmt:    "事件: %s\n账号: %s\n原因: %s\n时间: %s",
		testReason: "这是一条测试推送",
		probeOK:    "自动恢复探测成功",
		probeNoOK:  "自动恢复探测未获得成功响应",
		allRejected: func(n int) string {
			if n > 0 {
				return fmt.Sprintf("本轮请求全部被拒绝（无成功，已拒绝 %d 次）", n)
			}
			return "本轮请求全部被拒绝"
		},
		signInFailed: func(code string) string {
			return fmt.Sprintf("登录失败（%s）", code)
		},
		aadsts: map[string]string{
			"AADSTS50005":   "条件访问策略阻止了此平台登录",
			"AADSTS50034":   "账号不在该租户中",
			"AADSTS50053":   "账号已锁定",
			"AADSTS50055":   "密码已过期，需要更改",
			"AADSTS50057":   "账号已禁用",
			"AADSTS50059":   "无法从登录名确定租户",
			"AADSTS50076":   "需要多重身份验证，不能用密码直接登录",
			"AADSTS50079":   "需要注册多重身份验证",
			"AADSTS50126":   "用户名或密码错误",
			"AADSTS50196":   "登录请求过于频繁，被暂时阻止",
			"AADSTS53003":   "条件访问策略阻止了登录",
			"AADSTS65001":   "应用缺少权限授权（需要管理员同意）",
			"AADSTS90002":   "租户不存在",
			"AADSTS700016":  "应用不在该租户中",
			"AADSTS7000112": "应用已禁用",
			"AADSTS7000215": "客户端密钥错误",
			"AADSTS7000218": "应用未开启“允许公共客户端流”",
			"AADSTS7000222": "客户端密钥已过期",
		},
	},
	LocaleZHTW: {
		globalAccount: "全域",
		events: map[string]string{
			EventPaused:       "已自動暫停",
			EventResumed:      "已自動恢復",
			EventResumeFailed: "自動恢復失敗",
			EventTest:         "測試通知",
		},
		bodyFmt:    "事件: %s\n帳號: %s\n原因: %s\n時間: %s",
		testReason: "這是一則測試通知",
		probeOK:    "自動恢復探測成功",
		probeNoOK:  "自動恢復探測未獲得成功回應",
		allRejected: func(n int) string {
			if n > 0 {
				return fmt.Sprintf("本輪請求全部被拒絕（無成功，已拒絕 %d 次）", n)
			}
			return "本輪請求全部被拒絕"
		},
		signInFailed: func(code string) string {
			return fmt.Sprintf("登入失敗（%s）", code)
		},
		aadsts: map[string]string{
			"AADSTS50005":   "條件式存取原則封鎖了此平台登入",
			"AADSTS50034":   "帳號不在此租用戶中",
			"AADSTS50053":   "帳號已鎖定",
			"AADSTS50055":   "密碼已過期，需要變更",
			"AADSTS50057":   "帳號已停用",
			"AADSTS50059":   "無法從登入名稱判斷租用戶",
			"AADSTS50076":   "需要多重要素驗證，無法以密碼直接登入",
			"AADSTS50079":   "需要註冊多重要素驗證",
			"AADSTS50126":   "使用者名稱或密碼錯誤",
			"AADSTS50196":   "登入請求過於頻繁，已暫時封鎖",
			"AADSTS53003":   "條件式存取原則封鎖了登入",
			"AADSTS65001":   "應用程式缺少權限授權（需要管理員同意）",
			"AADSTS90002":   "找不到租用戶",
			"AADSTS700016":  "應用程式不在此租用戶中",
			"AADSTS7000112": "應用程式已停用",
			"AADSTS7000215": "用戶端密碼錯誤",
			"AADSTS7000218": "應用程式未開啟「允許公用用戶端流程」",
			"AADSTS7000222": "用戶端密碼已過期",
		},
	},
	LocaleJA: {
		globalAccount: "グローバル",
		events: map[string]string{
			EventPaused:       "自動一時停止",
			EventResumed:      "自動再開",
			EventResumeFailed: "自動再開に失敗",
			EventTest:         "テスト通知",
		},
		bodyFmt:    "イベント: %s\nアカウント: %s\n理由: %s\n時刻: %s",
		testReason: "これはテスト通知です",
		probeOK:    "自動再開プローブに成功しました",
		probeNoOK:  "自動再開プローブで成功応答を得られませんでした",
		allRejected: func(n int) string {
			if n > 0 {
				return fmt.Sprintf("このラウンドのリクエストがすべて拒否されました（成功 0 件、拒否 %d 件）", n)
			}
			return "このラウンドのリクエストがすべて拒否されました"
		},
		signInFailed: func(code string) string {
			return fmt.Sprintf("サインインに失敗しました（%s）", code)
		},
		aadsts: map[string]string{
			"AADSTS50005":   "条件付きアクセスによりこのプラットフォームからのサインインがブロックされました",
			"AADSTS50034":   "アカウントがこのテナントに存在しません",
			"AADSTS50053":   "アカウントがロックされています",
			"AADSTS50055":   "パスワードの有効期限が切れているため変更が必要です",
			"AADSTS50057":   "アカウントが無効になっています",
			"AADSTS50059":   "サインイン名からテナントを特定できません",
			"AADSTS50076":   "多要素認証（MFA）が必要なためパスワードで直接サインインできません",
			"AADSTS50079":   "多要素認証（MFA）の登録が必要です",
			"AADSTS50126":   "ユーザー名またはパスワードが正しくありません",
			"AADSTS50196":   "サインイン要求が多すぎるため一時的にブロックされています",
			"AADSTS53003":   "条件付きアクセス ポリシーによってサインインがブロックされました",
			"AADSTS65001":   "アプリにアクセス許可が付与されていません（管理者の同意が必要）",
			"AADSTS90002":   "テナントが見つかりません",
			"AADSTS700016":  "アプリがこのテナントに見つかりません",
			"AADSTS7000112": "アプリケーションが無効になっています",
			"AADSTS7000215": "クライアント シークレットが正しくありません",
			"AADSTS7000218": "アプリで「パブリック クライアント フローを許可する」が有効になっていません",
			"AADSTS7000222": "クライアント シークレットの有効期限が切れています",
		},
	},
}

func templatesFor(locale string) localeTemplates {
	if t, ok := pushTemplates[NormalizeLocale(locale)]; ok {
		return t
	}
	return pushTemplates[DefaultLocale]
}

func renderAccount(locale, account string) string {
	if account != "" {
		return account
	}
	return templatesFor(locale).globalAccount
}

func eventLabel(locale, ev string) string {
	if label, ok := templatesFor(locale).events[ev]; ok {
		return label
	}
	return ev
}

func intParam(params map[string]any, key string) int {
	if params == nil {
		return 0
	}
	switch v := params[key].(type) {
	case int:
		return v
	case int64:
		return int(v)
	case float64:
		return int(v)
	default:
		return 0
	}
}

func renderReason(locale, code string, params map[string]any, fallback string) string {
	t := templatesFor(locale)
	switch code {
	case "test":
		return t.testReason
	case "probe_ok":
		return t.probeOK
	case "probe_no_ok":
		return t.probeNoOK
	case "all_rejected":
		return t.allRejected(intParam(params, "rejected"))
	}
	if reason, ok := t.aadsts[code]; ok {
		return reason
	}
	if aadstsRe.MatchString(code) {
		return t.signInFailed(code)
	}
	return fallback
}

func renderBarkBody(locale, ev, account, reason, ts string) string {
	return fmt.Sprintf(templatesFor(locale).bodyFmt, ev, account, reason, ts)
}
