import { ref } from "vue";
import { api, ApiError } from "../../app/api.ts";
import type { PublicConfig } from "../../config.ts";

export interface SessionInfo {
  user: { id: number; login: string };
  config: PublicConfig;
}

export type SessionState =
  | { status: "loading" }
  | { status: "signed-out"; title: string; reason: string | undefined }
  | { status: "signed-in"; info: SessionInfo }
  | { status: "unreachable" };

const reasons: Record<string, string> = {
  "#signin=denied": "This GitHub account is not allowed to use this Studio.",
  "#signin=failed": "Signing in did not finish. Try again.",
};

export const useSession = () => {
  const state = ref<SessionState>({ status: "loading" });

  const load = async (): Promise<void> => {
    try {
      const info = await api<SessionInfo>("/api/session");
      document.title = info.config.title;
      state.value = { status: "signed-in", info };
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        const title = typeof error.body.title === "string" ? error.body.title : "Studio";
        document.title = title;
        state.value = { status: "signed-out", title, reason: reasons[location.hash] };
        return;
      }
      state.value = { status: "unreachable" };
    }
  };

  const signOut = async (): Promise<void> => {
    await api("/auth/logout", { method: "POST" });
    await load();
  };

  return { state, load, signOut };
};
