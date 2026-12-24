import type { View } from "../shared/rules";
declare global {
  interface Window {
    Telegram?: {
      WebApp: {
        initData: string;
        ready: () => void;
        expand: () => void;
        HapticFeedback?: { notificationOccurred: (type: string) => void };
        BackButton?: {
          show: () => void;
          hide: () => void;
          onClick: (f: () => void) => void;
          offClick: (f: () => void) => void;
        };
      };
    };
  }
}
export const demo = new URLSearchParams(location.search).has("demo");
export type Action = Record<string, unknown>;
export type Run = (payload: Action, close?: boolean) => Promise<boolean>;
export async function api(payload: Action) {
  const res = await fetch("/api", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      authorization: "tma " + (window.Telegram?.WebApp.initData || ""),
    },
    body: JSON.stringify({
      ...payload,
      demo,
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw Error((await res.json()).error || "Ошибка загрузки");
  return res;
}
export async function request(payload: Action): Promise<View> {
  return (await api(payload)).json();
}
