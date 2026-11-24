import { MaterialDesignIcons } from "@react-native-vector-icons/material-design-icons";
import { useState, type ReactNode } from "react";
import { Keyboard, Modal, ScrollView, StyleSheet, View } from "react-native";
import { Text, TouchableRipple } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { tokens } from "../theme/theme";
import { FormButton } from "./FormControls";

type FieldTriggerProps = {
  label: string;
  accessibilityLabel?: string;
  value?: string;
  placeholder: string;
  error?: string;
  disabled?: boolean;
  expanded: boolean;
  icon: "chevron-down" | "calendar";
  onPress: () => void;
};

export function FieldTrigger({
  label,
  accessibilityLabel = label,
  value,
  placeholder,
  error,
  disabled,
  expanded,
  icon,
  onPress,
}: FieldTriggerProps) {
  return (
    <View style={styles.field}>
      <Text variant="labelLarge">{label}</Text>
      <TouchableRipple
        style={[styles.control, error && styles.invalid]}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ text: value || placeholder }}
        accessibilityState={{ disabled, expanded }}
        accessibilityHint={error}
        disabled={disabled}
        onPress={onPress}
      >
        <View style={styles.controlContent}>
          <Text
            variant="bodyLarge"
            style={[styles.value, !value && styles.secondary]}
          >
            {value || placeholder}
          </Text>
          <MaterialDesignIcons
            name={icon}
            size={24}
            color={tokens.color.textSecondary}
            accessible={false}
          />
        </View>
      </TouchableRipple>
      {error && (
        <Text
          variant="bodyMedium"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={styles.error}
        >
          {error}
        </Text>
      )}
    </View>
  );
}

export function FieldModal({
  children,
  onClose,
  onShow,
  animationType = "fade",
}: {
  children: ReactNode;
  onClose: () => void;
  onShow?: () => void;
  animationType?: "none" | "fade";
}) {
  return (
    <Modal
      transparent
      animationType={animationType}
      onRequestClose={onClose}
      onShow={onShow}
    >
      <SafeAreaView
        edges={["top", "right", "bottom", "left"]}
        style={styles.backdrop}
      >
        <View style={styles.modal} accessibilityViewIsModal>
          {children}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

export type SelectOption<T extends string> = { value: T; label: string };

export function SelectField<T extends string>({
  label,
  title,
  value,
  options,
  error,
  disabled,
  onChange,
}: {
  label: string;
  title: string;
  value?: T;
  options: readonly SelectOption<T>[];
  error?: string;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value);
  return (
    <>
      <FieldTrigger
        label={label}
        value={selected?.label}
        placeholder={title}
        error={error}
        disabled={disabled}
        expanded={open}
        icon="chevron-down"
        onPress={() => {
          Keyboard.dismiss();
          setOpen(true);
        }}
      />
      {open && (
        <FieldModal onClose={() => setOpen(false)}>
          <Text variant="titleLarge" accessibilityRole="header">
            {title}
          </Text>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.options}
          >
            {options.map((option) => (
              <TouchableRipple
                key={option.value}
                onPress={() => {
                  setOpen(false);
                  onChange(option.value);
                }}
                accessibilityRole="button"
                accessibilityLabel={option.label}
                accessibilityState={{ selected: value === option.value }}
                style={styles.option}
              >
                <View style={styles.controlContent}>
                  <Text variant="bodyLarge" style={styles.value}>
                    {option.label}
                  </Text>
                  {value === option.value && (
                    <MaterialDesignIcons
                      name="check"
                      size={24}
                      color={tokens.color.primary}
                      accessible={false}
                    />
                  )}
                </View>
              </TouchableRipple>
            ))}
          </ScrollView>
          <FormButton
            label="Fechar"
            variant="secondary"
            onPress={() => setOpen(false)}
          />
        </FieldModal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  field: { gap: tokens.space.sm },
  control: {
    borderWidth: 1,
    borderColor: tokens.color.controlBorder,
    borderRadius: tokens.radius.input,
    backgroundColor: tokens.color.surface,
  },
  controlContent: {
    minHeight: tokens.size.input,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: tokens.space.md,
    paddingVertical: tokens.space.sm,
    gap: tokens.space.sm,
  },
  value: { flex: 1 },
  secondary: { color: tokens.color.textSecondary },
  error: { color: tokens.color.error },
  invalid: { borderColor: tokens.color.error },
  backdrop: {
    flex: 1,
    justifyContent: "center",
    padding: tokens.space.md,
    backgroundColor: "rgba(0, 0, 0, 0.5)",
  },
  modal: {
    width: "100%",
    maxWidth: tokens.size.formWidth,
    maxHeight: "100%",
    alignSelf: "center",
    borderRadius: tokens.radius.card,
    backgroundColor: tokens.color.surface,
    padding: tokens.space.md,
    gap: tokens.space.sm,
  },
  scroll: { flexShrink: 1, flexGrow: 0 },
  options: { gap: tokens.space.xs },
  option: {
    borderRadius: tokens.radius.input,
    borderWidth: 1,
    borderColor: tokens.color.border,
  },
});
