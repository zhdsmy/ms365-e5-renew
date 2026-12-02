/** Project facts shown in the UI. */
export const REPO_URL = "https://github.com/zhdsmy/ms365-e5-renew";
export const COPYRIGHT = "© 2026 zhdsmy";

export function commitUrl(sha: string): string {
  return `${REPO_URL}/commit/${sha}`;
}
