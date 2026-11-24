import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useMemo, useRef, useState, type ComponentRef } from "react";
import {
  FlatList,
  Keyboard,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { IconButton, Text, TouchableRipple } from "react-native-paper";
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
import { CardActions, FormButton } from "./FormControls";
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
      {onClear && value && (
        <FormButton
          label="Limpar data"
          variant="secondary"
          disabled={disabled}
          onPress={onClear}
        />
      )}
      {open && (
        <DateModal
          label={label}
          value={value}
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
  label,
  value,
  maxDate,
  onClose,
  onConfirm,
}: {
  label: string;
  value?: string;
  maxDate?: string;
  onClose: () => void;
  onConfirm: (date: string) => void;
}) {
  const { fontScale, width } = useWindowDimensions();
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
  const [panel, setPanel] = useState<"days" | "months" | "years">("days");
  const { firstWeekday, dates } = useMemo(() => getMonthDays(month), [month]);
  const days = dates.map((date) => ({ date, activities: [], pendingCount: 0 }));
  const year = month.slice(0, 4);
  const monthName = CALENDAR_MONTH_NAMES[Number(month.slice(5)) - 1];
  const prev = shiftCalendarMonth(month, -1);
  const next = shiftCalendarMonth(month, 1);
  const maxMonth = maxDate?.slice(0, 7);
  const maxYear = maxDate ? Number(maxDate.slice(0, 4)) : 9999;
  const yearHeight = Math.ceil(
    Math.max(tokens.size.touch, 24 * fontScale + 16),
  );
  const valid =
    selected?.startsWith(month + "-") && (!maxDate || selected <= maxDate)
      ? validateCalendarDate(selected)
      : undefined;

  return (
    <FieldModal onClose={onClose} animationType="none">
      <Text variant="titleLarge" accessibilityRole="header">
        {label}
      </Text>
      {panel === "days" && (
        <>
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
            <FormButton
              compact
              label={`${monthName} de ${year}`}
              accessibilityLabel={`Escolher mês e ano. ${monthName} de ${year}`}
              variant="secondary"
              onPress={() => setPanel("months")}
            />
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
          <CardActions>
            <FormButton label="Fechar" variant="secondary" onPress={onClose} />
            <FormButton
              label="Confirmar data"
              disabled={!valid}
              onPress={() => valid && onConfirm(valid)}
            />
          </CardActions>
        </>
      )}
      {panel === "months" && (
        <>
          <FormButton
            label={`Ano ${year}`}
            accessibilityLabel={`Escolher ano. ${year}`}
            variant="secondary"
            onPress={() => setPanel("years")}
          />
          <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
            {CALENDAR_MONTH_NAMES.map((name, index) => {
              const target = `${year}-${String(index + 1).padStart(2, "0")}`;
              return (
                <FormButton
                  key={target}
                  label={name}
                  disabled={Boolean(maxMonth && target > maxMonth)}
                  variant={month === target ? "primary" : "secondary"}
                  onPress={() => {
                    setMonth(target);
                    setPanel("days");
                  }}
                />
              );
            })}
          </ScrollView>
          <FormButton
            label="Voltar aos dias"
            variant="secondary"
            onPress={() => setPanel("days")}
          />
        </>
      )}
      {panel === "years" && (
        <>
          <Text variant="titleMedium">Selecione o ano</Text>
          {/* A lista de anos só é montada quando solicitada, com rolagem virtualizada. */}
          <FlatList
            style={styles.scroll}
            data={Array.from(
              { length: maxYear },
              (_, index) => maxYear - index,
            )}
            keyExtractor={String}
            initialScrollIndex={Math.max(0, maxYear - Number(year))}
            getItemLayout={(_, index) => ({
              index,
              length: yearHeight,
              offset: index * yearHeight,
            })}
            renderItem={({ item }) => (
              <TouchableRipple
                accessibilityRole="button"
                accessibilityState={{ selected: item === Number(year) }}
                style={[styles.year, { height: yearHeight }]}
                onPress={() => {
                  const target = `${String(item).padStart(4, "0")}-${month.slice(5)}`;
                  setMonth(maxMonth && target > maxMonth ? maxMonth : target);
                  setPanel("months");
                }}
              >
                <Text variant="bodyLarge">{item}</Text>
              </TouchableRipple>
            )}
          />
          <FormButton
            label="Voltar aos meses"
            variant="secondary"
            onPress={() => setPanel("months")}
          />
        </>
      )}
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
  year: { justifyContent: "center", alignItems: "center" },
});
