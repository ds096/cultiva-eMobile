import { buildPlotHistory } from "../domain/plotHistory";
import { plotActivityRepository } from "./plotActivityRepository";
import { plotRevenueRepository } from "./plotRevenueRepository";

// As consultas usam a mesma combinação de atividades e receitas do talhão.
export function listPlotHistory(email: string, plotId: string) {
  return buildPlotHistory(
    plotActivityRepository.listHistory(email, plotId),
    plotRevenueRepository.list(email, plotId),
  );
}
