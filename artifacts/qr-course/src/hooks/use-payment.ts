import { useGetBillingStatus, useCreateBillingCheckout, useCreateBillingPortal, getGetBillingStatusQueryKey } from "@workspace/api-client-react";

export function useCreateCheckout() {
  return useCreateBillingCheckout();
}

export function useEntitlement(enabled = true) {
  const query = useGetBillingStatus({
    query: {
      queryKey: getGetBillingStatusQueryKey(),
      enabled,
      retry: false,
      staleTime: 15_000,
    },
  });
  
  return {
    ...query,
    data: query.data ? {
      hasAccess: query.data.entitlement.status === "active" || query.data.entitlement.status === "trialing",
      managementUrl: undefined
    } : undefined
  };
}

export function useCreatePortal() {
  return useCreateBillingPortal();
}
