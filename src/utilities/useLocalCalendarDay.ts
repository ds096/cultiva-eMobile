import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState } from "react-native";
import { localCalendarDay } from "./activityDateInput";

export function useLocalCalendarDay() {
  const [day, setDay] = useState(() => localCalendarDay(new Date()));
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout>;
      function refresh() {
        clearTimeout(timer);
        const now = new Date();
        setDay(localCalendarDay(now));
        const midnight = new Date(now);
        // Usa o próximo dia local, inclusive quando a duração do dia muda.
        midnight.setHours(24, 0, 0, 0);
        timer = setTimeout(refresh, midnight.getTime() - now.getTime());
      }
      refresh();
      const listener = AppState.addEventListener("change", (state) => {
        if (state === "active") refresh();
      });
      return () => {
        clearTimeout(timer);
        listener.remove();
      };
    }, []),
  );
  return day;
}
