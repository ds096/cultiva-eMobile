import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useMemo, useRef, useState, type ComponentRef } from "react";
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { IconButton, Text } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { validateCalendarDate } from "../domain/activity";
import {
  CALENDAR_MONTH_NAMES,
  getMonthDays,
  shiftCalendarMonth,
} from "../domain/calendar";
import { tokens } from "../theme/theme";
import { formatDate, localCalendarDay } from "../utilities/activityDateInput";
import { CalendarMonthDays } from "./CalendarMonthDays";
import { FormButton } from "./FormControls";
import { FieldModal, FieldTrigger } from "./SelectField";

type Props = {
  label: string;
  accessibilityLabel?: string;
  value?: string;
  error?: string;
  disabled?: boolean;
  maxDate?: string;
  onChange: (date: string) => void;
  onClear?: () => void;
};

export function DateField({
  label,
  accessibilityLabel,
  value,
  error,
  disabled,
  maxDate,
  onChange,
  onClear,
}: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <FieldTrigger
        label={label}
        accessibilityLabel={accessibilityLabel}
        value={value ? formatDate(value) : undefined}
        placeholder="Selecionar data"
        error={error}
        disabled={disabled}
        expanded={open}
        icon="calendar"
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
      />
      {open && (
        <DateModal
          value={value}
          onClear={onClear}
          maxDate={maxDate}
          onClose={() => setOpen(false)}
          onConfirm={(date) => {
            onChange(date);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function DateModal({
  value,
  maxDate,
  onClear,
  onClose,
  onConfirm,
}: {
  onClear?: () => void;
  value?: string;
  maxDate?: string;
  onClose: () => void;
  onConfirm: (date: string) => void;
}) {
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  // O diálogo reserva uma margem externa e outra interna antes da grade.
  const horizontalPadding = tokens.space.md * 2;
  const initialWidth =
    Math.min(width - left - right - horizontalPadding, tokens.size.formWidth) -
    horizontalPadding;
  const today = localCalendarDay(new Date());
  const dayScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const anchorDay = value?.slice(0, 10) || today;
  const [selected, setSelected] = useState(() => value?.slice(0, 10));
  const [month, setMonth] = useState(() => {
    const initial = value?.slice(0, 10) || today;
    return (maxDate && initial > maxDate ? maxDate : initial).slice(0, 7);
  });
  const { firstWeekday, dates } = useMemo(() => getMonthDays(month), [month]);
  const days = dates.map((date) => ({ date, activities: [], pendingCount: 0 }));
  const year = month.slice(0, 4);
  const monthName = CALENDAR_MONTH_NAMES[Number(month.slice(5)) - 1];
  const prev = shiftCalendarMonth(month, -1);
  const next = shiftCalendarMonth(month, 1);
  const maxMonth = maxDate?.slice(0, 7);
  const valid =
    selected?.startsWith(month + "-") && (!maxDate || selected <= maxDate)
      ? validateCalendarDate(selected)
      : undefined;

  return (
    <FieldModal onClose={onClose} animationType="none">
      <View style={styles.navigation}>
        <IconButton
          icon={({ color, size }) => (
            <MaterialDesignIcons
              name="chevron-left"
              color={color}
              size={size}
            />
          )}
          accessibilityLabel="Mês anterior"
          style={styles.arrow}
          disabled={!prev}
          onPress={() => prev && setMonth(prev)}
        />
        <Text
          variant="titleMedium"
          accessibilityLiveRegion="polite"
          style={styles.monthTitle}
        >
          {monthName} de {year}
        </Text>
        <IconButton
          icon={({ color, size }) => (
            <MaterialDesignIcons
              name="chevron-right"
              color={color}
              size={size}
            />
          )}
          accessibilityLabel="Mês seguinte"
          style={styles.arrow}
          disabled={!next || Boolean(maxMonth && next > maxMonth)}
          onPress={() => next && setMonth(next)}
        />
      </View>
      <ScrollView
        key={month}
        ref={dayScroll}
        style={styles.scroll}
        contentContainerStyle={styles.list}
      >
        <CalendarMonthDays
          days={days}
          firstWeekday={firstWeekday}
          today={today}
          selectedDate={selected}
          onSelect={setSelected}
          maxDate={maxDate}
          showAllDays
          initialWidth={initialWidth}
          listAnchor={{
            date: anchorDay,
            onLayout: (y) =>
              dayScroll.current?.scrollTo({ y, animated: false }),
          }}
        />
      </ScrollView>
      <View style={styles.actions}>
        {onClear && value && (
          <FormButton
            label="Limpar data"
            variant="secondary"
            onPress={() => {
              onClear();
              onClose();
            }}
          />
        )}
        <FormButton
          label="Confirmar data"
          disabled={!valid}
          onPress={() => valid && onConfirm(valid)}
        />
      </View>
    </FieldModal>
  );
}

const styles = StyleSheet.create({
  navigation: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  arrow: { margin: 0, width: tokens.size.touch, height: tokens.size.touch },
  scroll: { flexShrink: 1, flexGrow: 0 },
  list: { gap: tokens.space.xs },
  actions: { alignItems: "center", gap: tokens.space.sm },
  monthTitle: { flex: 1, textAlign: "center" },
});
