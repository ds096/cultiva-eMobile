import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useProfile } from "../context/ProfileContext";
import { getCurrentRevision } from "../domain/plot";
import { plotRepository } from "../repositories/plotRepository";

type Result<T> =
  { status: "missing" | "error" } | { status: "ready"; name: string; value: T };

export function usePlotData<T>(
  id: string,
  read: (email: string, id: string) => T | undefined,
  selectionKey = "",
) {
  const { email } = useProfile();
  const key = JSON.stringify([email, id, selectionKey]);
  const [snapshot, setSnapshot] = useState<{
    key: string;
    result: Result<T>;
  }>();
  const load = useCallback(() => {
    if (!email || !id) {
      setSnapshot({ key, result: { status: "missing" } });
      return;
    }
    try {
      const plot = plotRepository.findById(email, id);
      const value = plot && read(email, id);
      setSnapshot({
        key,
        result:
          plot && value !== undefined
            ? {
                status: "ready",
                name: getCurrentRevision(plot).data.name,
                value,
              }
            : { status: "missing" },
      });
    } catch {
      setSnapshot({ key, result: { status: "error" } });
    }
  }, [email, id, key, read]);
  useFocusEffect(load);
  // Uma troca de perfil ou registro invalida os dados da renderização anterior.
  const data =
    snapshot?.key === key ? snapshot.result : { status: "loading" as const };
  return { data, load };
}
