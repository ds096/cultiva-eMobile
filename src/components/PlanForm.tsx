import { useRef, useState } from "react";
import type { ComponentRef } from "react";
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Switch, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, usePreventRemove } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useProfile } from "../context/ProfileContext";
import { planRepository } from "../repositories/planRepository";
import { normalizePlanInput, type Plan } from "../domain/plan";
import {
  ACTIVITY_CATEGORIES,
  normalizePlanActivityInput,
  type ActivityCategory,
  type PlanActivityInput,
} from "../domain/activity";
import { FormButton, FormField, type FormInput } from "./FormControls";
import { theme, tokens } from "../theme/theme";
import { DiscardChangesModal } from "./DiscardChangesModal";
import { formatDate } from "../utilities/activityDateInput";
import { SelectField } from "./SelectField";

const emptyActivity = {
  notes: "",
  notify: true as boolean | undefined,
  category: undefined as ActivityCategory | undefined,
};
const categories = ACTIVITY_CATEGORIES.map((label) => ({
  value: label,
  label,
}));
type ActivityFields = typeof emptyActivity;
type DraftActivity = {
  id: string;
  storedId?: string;
  input: PlanActivityInput;
};

export function PlanForm({ initialPlan }: { initialPlan?: Plan }) {
  const { email } = useProfile();
  const headerHeight = useHeaderHeight();
  const [name, setName] = useState(initialPlan?.name ?? "");
  const [description, setDescription] = useState(
    initialPlan?.description ?? "",
  );
  const [nameError, setNameError] = useState("");
  const [activity, setActivity] = useState({ ...emptyActivity });
  const [categoryError, setCategoryError] = useState("");
  const [activities, setActivities] = useState<DraftActivity[]>(
    () =>
      initialPlan?.activities.map((item) => ({
        id: item.id,
        storedId: item.id,
        input: {
          category: item.category,
          notes: item.notes,
          plannedDate: item.plannedDate,
          notify: item.notify,
        },
      })) ?? [],
  );
  const [editingActivityId, setEditingActivityId] = useState<string | null>(
    null,
  );
  const [initialDraft] = useState(() =>
    JSON.stringify({
      name: initialPlan?.name ?? "",
      description: initialPlan?.description ?? "",
      activities:
        initialPlan?.activities.map((item) => ({
          id: item.id,
          storedId: item.id,
          input: {
            category: item.category,
            notes: item.notes,
            plannedDate: item.plannedDate,
            notify: item.notify,
          },
        })) ?? [],
    }),
  );
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const saveLock = useRef(false);
  const pendingRemoval = useRef<(() => void) | null>(null);
  const [discardVisible, setDiscardVisible] = useState(false);
  const nextActivityId = useRef(0);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const descriptionRef = useRef<FormInput>(null);
  // Detecta campos preenchidos para evitar perder uma atividade não adicionada.
  const hasPendingActivity = Boolean(
    activity.category ||
    activity.notes.trim() ||
    activity.notify !== emptyActivity.notify,
  );
  const dirty = Boolean(
    initialPlan
      ? JSON.stringify({ name, description, activities }) !== initialDraft ||
          hasPendingActivity ||
          editingActivityId
      : name || description || activities.length || hasPendingActivity,
  );

  // Confirma o descarte tanto pelo cabeçalho quanto pelo botão Voltar do Android.
  const disablePrevention = usePreventRemove(
    dirty && !leaving,
    ({ repeat }) => {
      // Guarda a navegação solicitada até o usuário confirmar o descarte.
      pendingRemoval.current = repeat;
      Keyboard.dismiss();
      setDiscardVisible(true);
    },
  );
  function showFeedback(message: string) {
    setFeedback(message);
    Keyboard.dismiss();
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }
  function updateActivity<K extends keyof ActivityFields>(
    field: K,
    value: ActivityFields[K],
  ) {
    setActivity((previous) => ({ ...previous, [field]: value }));
    if (field === "category") setCategoryError("");
    setFeedback("");
  }
  function handleAddActivity() {
    if (!activity.category) {
      setCategoryError("Selecione a categoria.");
      showFeedback("Revise os campos da atividade antes de adicioná-la.");
      return;
    }
    const previous = activities.find((item) => item.id === editingActivityId);
    const input = normalizePlanActivityInput({
      ...activity,
      category: activity.category,
      plannedDate: previous?.input.plannedDate,
    });
    if (previous) {
      setActivities((items) =>
        items.map((item) =>
          item.id === previous.id ? { ...item, input } : item,
        ),
      );
      setEditingActivityId(null);
      setActivity({ ...emptyActivity });
      setFeedback("");
      Keyboard.dismiss();
      return;
    }
    // ID temporário para o rascunho; o repositório gera os IDs persistentes.
    const draft = { id: `draft-${nextActivityId.current++}`, input };
    setActivities((previous) => [...previous, draft]);
    setActivity({ ...emptyActivity });
    setFeedback("");
    Keyboard.dismiss();
  }
  function handleRemoveActivity(item: DraftActivity) {
    Alert.alert(
      "Remover atividade?",
      `Remover "${item.input.category}" deste plano?`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Remover",
          style: "destructive",
          onPress: () => {
            setActivities((previous) =>
              previous.filter(({ id }) => id !== item.id),
            );
            setFeedback("");
          },
        },
      ],
    );
  }
  function handleSavePlan() {
    if (saveLock.current) return;
    setNameError("");
    try {
      normalizePlanInput({ name, description });
    } catch {
      setNameError("Informe o nome do plano.");
      showFeedback("Revise os campos indicados antes de salvar.");
      return;
    }
    // Não descarta silenciosamente uma atividade digitada, mas ainda não adicionada.
    if (hasPendingActivity || editingActivityId) {
      showFeedback(
        "Conclua ou cancele a edição da atividade antes de salvar o plano.",
      );
      return;
    }
    saveLock.current = true;
    setSaving(true);
    try {
      if (!email) throw new Error("Perfil não identificado.");
      if (initialPlan) {
        planRepository.updateWithActivities(
          email,
          initialPlan.id,
          { name, description },
          activities.map(({ storedId, input }) => ({ ...input, id: storedId })),
        );
      } else {
        planRepository.createWithActivities(
          email,
          { name, description },
          activities.map(({ input }) => input),
        );
      }
    } catch {
      showFeedback(
        "Não foi possível salvar o plano. Verifique se já existe um plano com o mesmo nome e descrição. Seus campos foram mantidos; tente novamente.",
      );
      saveLock.current = false;
      setSaving(false);
      return;
    }
    // A saída só é liberada após a escrita; a trava impede gravação duplicada.
    setLeaving(true);
    disablePrevention();
    Keyboard.dismiss();
    router.dismissTo("/plans");
  }

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={styles.screen}>
      <DiscardChangesModal
        visible={discardVisible}
        onContinue={() => {
          pendingRemoval.current = null;
          setDiscardVisible(false);
        }}
        onDiscard={() => {
          const repeat = pendingRemoval.current;
          pendingRemoval.current = null;
          setDiscardVisible(false);
          setLeaving(true);
          repeat?.();
        }}
      />
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={headerHeight}
        style={styles.flex}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={styles.form}>
            {feedback ? (
              <View style={styles.feedback}>
                <Text
                  variant="bodyLarge"
                  style={styles.error}
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                >
                  {feedback}
                </Text>
              </View>
            ) : null}
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text variant="labelLarge" style={styles.step}>
                  01
                </Text>
                <Text
                  variant="titleLarge"
                  accessibilityRole="header"
                  style={styles.sectionTitle}
                >
                  Identificação do plano
                </Text>
              </View>
              <FormField
                id="plan-name"
                label="Nome"
                value={name}
                onChangeText={(value) => {
                  setName(value);
                  setNameError("");
                  setFeedback("");
                }}
                error={nameError}
                editable={!saving}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => descriptionRef.current?.focus()}
              />
              <FormField
                id="plan-description"
                inputRef={descriptionRef}
                label="Descrição"
                value={description}
                onChangeText={(value) => {
                  setDescription(value);
                  setFeedback("");
                }}
                editable={!saving}
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
              />
            </View>
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <Text variant="labelLarge" style={styles.step}>
                  02
                </Text>
                <Text
                  variant="titleLarge"
                  accessibilityRole="header"
                  style={styles.sectionTitle}
                >
                  Atividades do plano
                </Text>
              </View>
              <SelectField
                label="Categoria"
                title="Selecionar categoria"
                options={categories}
                value={activity.category}
                error={categoryError}
                disabled={saving}
                onChange={(value) => updateActivity("category", value)}
              />
              <FormField
                id="activity-notes"
                label="Observações (opcional)"
                value={activity.notes}
                onChangeText={(value) => updateActivity("notes", value)}
                editable={!saving}
                returnKeyType="done"
                submitBehavior="blurAndSubmit"
              />
              <View style={styles.notificationField}>
                <View style={styles.notificationText}>
                  <Text variant="labelLarge">Receber notificação</Text>
                </View>
                <Switch
                  value={activity.notify ?? false}
                  onValueChange={(value) => updateActivity("notify", value)}
                  disabled={saving}
                  accessibilityLabel="Receber notificação para esta atividade"
                />
              </View>
              <FormButton
                label={
                  editingActivityId
                    ? "Concluir edição da atividade"
                    : "Adicionar atividade"
                }
                compact
                variant="secondary"
                onPress={handleAddActivity}
                disabled={saving}
              />
              {editingActivityId && (
                <FormButton
                  label="Cancelar edição da atividade"
                  variant="secondary"
                  onPress={() => {
                    setEditingActivityId(null);
                    setActivity({ ...emptyActivity });
                    setCategoryError("");
                  }}
                  disabled={saving}
                />
              )}
              <Text variant="titleMedium" accessibilityRole="header">
                Atividades adicionadas ({activities.length})
              </Text>
              {activities.map((item) => (
                <View key={item.id} style={styles.activityCard}>
                  <Text variant="titleMedium">{item.input.category}</Text>
                  {item.input.plannedDate && (
                    <Text>Data: {formatDate(item.input.plannedDate)}</Text>
                  )}
                  <Text>Notificação: {item.input.notify ? "Sim" : "Não"}</Text>
                  {item.input.notes ? (
                    <Text variant="bodyLarge">
                      Observações: {item.input.notes}
                    </Text>
                  ) : null}
                  <FormButton
                    label="Editar atividade"
                    accessibilityLabel={`Editar atividade ${item.input.category}`}
                    variant="secondary"
                    disabled={
                      saving || Boolean(editingActivityId) || hasPendingActivity
                    }
                    onPress={() => {
                      setEditingActivityId(item.id);
                      setActivity({
                        category: item.input.category,
                        notes: item.input.notes ?? "",
                        notify: item.input.notify,
                      });
                      scrollRef.current?.scrollTo({ y: 0, animated: true });
                    }}
                  />
                  <FormButton
                    label="Remover atividade"
                    accessibilityLabel={`Remover atividade ${item.input.category}`}
                    variant="remove"
                    onPress={() => handleRemoveActivity(item)}
                    disabled={saving || Boolean(editingActivityId)}
                  />
                </View>
              ))}
            </View>
            <FormButton
              label={saving ? "Salvando plano..." : "Salvar plano"}
              onPress={handleSavePlan}
              disabled={saving}
              loading={saving}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// Mesmos tokens, áreas seguras e organização em uma coluna do cadastro de talhão.
const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: {
    flexGrow: 1,
    alignItems: "center",
    padding: tokens.space.md,
    paddingBottom: tokens.space.xl,
  },
  form: {
    width: "100%",
    maxWidth: tokens.size.formWidth,
    gap: tokens.space.lg,
  },
  section: {
    backgroundColor: tokens.color.surface,
    borderWidth: 1,
    borderColor: tokens.color.border,
    borderRadius: tokens.radius.card,
    padding: tokens.space.md,
    gap: tokens.space.md,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space.sm,
  },
  sectionTitle: { flex: 1 },
  notificationField: {
    flexDirection: "row",
    alignItems: "center",
    gap: tokens.space.sm,
  },
  notificationText: { flex: 1, gap: tokens.space.xs },
  step: {
    color: tokens.color.primary,
    backgroundColor: tokens.color.surfaceMuted,
    borderRadius: tokens.radius.input,
    padding: tokens.space.sm,
  },
  error: { color: tokens.color.error },
  feedback: {
    backgroundColor: tokens.color.errorBg,
    borderRadius: tokens.radius.card,
    padding: tokens.space.md,
  },
  activityCard: {
    borderWidth: 1,
    borderColor: tokens.color.border,
    borderRadius: tokens.radius.card,
    padding: tokens.space.md,
    gap: tokens.space.sm,
  },
});
