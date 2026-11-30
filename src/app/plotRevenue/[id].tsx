import { router, Stack, useLocalSearchParams } from "expo-router";
import { PlotRevenueForm } from "../../components/PlotRevenueForm";
import { PlotScreen } from "../../components/PlotScreen";
import {
  PlotRevenueSaveError,
  plotRevenueRepository,
} from "../../repositories/plotRevenueRepository";
import { usePlotData } from "../../utilities/usePlotData";

function readProfileEmail(email: string) {
  return email;
}

export default function PlotRevenueScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, load } = usePlotData(id, readProfileEmail);
  return (
    <>
      <Stack.Screen options={{ title: "Lançar resultado" }} />
      <PlotScreen status={data.status} label="o talhão" onRetry={load}>
        {data.status === "ready" && (
          <PlotRevenueForm
            key={JSON.stringify([data.value, id])}
            plotName={data.name}
            onSave={(command) => {
              try {
                plotRevenueRepository.create(data.value, {
                  ...command,
                  plotId: id,
                });
                return { saved: true };
              } catch (error) {
                if (error instanceof PlotRevenueSaveError) {
                  return { saved: false, message: error.message };
                }
                return {
                  saved: false,
                  message:
                    "Não foi possível confirmar o salvamento. Tente novamente.",
                  retrySameCommand: true,
                };
              }
            }}
            onSaved={() =>
              router.replace({
                pathname: "/plot/[id]",
                params: { id },
              })
            }
          />
        )}
      </PlotScreen>
    </>
  );
}
