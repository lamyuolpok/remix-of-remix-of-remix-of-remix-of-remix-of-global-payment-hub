import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getPawaPayCatalogue } from "./pawapay.functions";
import { balanceCurrencies } from "./pawapay";
export function usePawaPay() {
  const read = useServerFn(getPawaPayCatalogue);
  return useQuery({
    queryKey: ["pawapay-catalogue"],
    queryFn: () => read(),
    staleTime: 60000,
    retry: 1,
  });
}
export function useBalanceCurrencies() {
  const c = usePawaPay();
  return balanceCurrencies([...(c.data?.deposits ?? []), ...(c.data?.payouts ?? [])]);
}
