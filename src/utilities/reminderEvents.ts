const listeners = new Set<() => void>();
export function onRemindersChanged(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
// Repositórios avisam depois de gravar. Erros de agendamento não revertem dados.
export function emitRemindersChanged() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* O registro local já foi salvo. */
    }
  }
}
