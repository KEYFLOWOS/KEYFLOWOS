"use client";

import { useCallback, useMemo } from "react";
import { useModuleAi } from "@/hooks/use-module-ai";
import { generateStoreSuggestions, type StoreCustomData } from "./store-ai-suggestions";
import { buildStoreTools } from "./store-ai-tools";

export { generateStoreSuggestions } from "./store-ai-suggestions";

export function useStoreAiHub() {
  const tools = useMemo(() => buildStoreTools(), []);

  const ai = useModuleAi({
    moduleId: "store",
    moduleName: "Store",
    generateSuggestions: generateStoreSuggestions,
    tools,
    useGlobalCopilot: true,
    executeAction: async (actionKey, context) => {
      if (actionKey.startsWith("tool:")) {
        const toolId = actionKey.replace("tool:", "");
        const tool = tools.find((t) => t.id === toolId);
        if (tool) await tool.execute(context);
      }
    },
  });

  const updateStoreContext = useCallback((params: {
    businessId: string;
    activeView: string;
    selectedItemId?: string;
    itemCount?: number;
    products?: unknown[];
    services?: unknown[];
    storeProducts?: unknown[] | null;
    storeServices?: unknown[] | null;
    testimonials?: unknown[];
    storeEnabled?: boolean;
    hasHeroImage?: boolean;
    hasHeroHeadline?: boolean;
    hasHeroCta?: boolean;
    hasLogo?: boolean;
    hoursConfigured?: boolean;
    storeName?: string;
    businessDescription?: string;
    businessTagline?: string;
    hasMetaTitle?: boolean;
    hasMetaDescription?: boolean;
    hasPolicies?: boolean;
    hasFaq?: boolean;
    activeDeliveryCount?: number;
    readinessScores?: StoreCustomData["readinessScores"];
    readinessItems?: StoreCustomData["readinessItems"];
    revenueSnapshot?: StoreCustomData["revenueSnapshot"];
    graphStats?: StoreCustomData["graphStats"];
  }) => {
    ai.updateContext({
      businessId: params.businessId,
      activeView: params.activeView,
      selectedItemId: params.selectedItemId,
      itemCount: params.itemCount,
      customData: {
        products: params.products,
        services: params.services,
        storeProducts: params.storeProducts,
        storeServices: params.storeServices,
        testimonials: params.testimonials,
        storeEnabled: params.storeEnabled,
        hasHeroImage: params.hasHeroImage,
        hasHeroHeadline: params.hasHeroHeadline,
        hasHeroCta: params.hasHeroCta,
        hasLogo: params.hasLogo,
        hoursConfigured: params.hoursConfigured,
        storeName: params.storeName,
        businessDescription: params.businessDescription,
        businessTagline: params.businessTagline,
        hasMetaTitle: params.hasMetaTitle,
        hasMetaDescription: params.hasMetaDescription,
        hasPolicies: params.hasPolicies,
        hasFaq: params.hasFaq,
        activeDeliveryCount: params.activeDeliveryCount,
        readinessScores: params.readinessScores,
        readinessItems: params.readinessItems,
        revenueSnapshot: params.revenueSnapshot,
        graphStats: params.graphStats,
      },
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- intentionally excludes 'ai' object as a whole; including it would re-create this hook on every AI hub state change. Only the specific method invoked is referenced.
  }, [ai.updateContext]);

  return {
    ...ai,
    aiHook: ai,
    updateStoreContext,
  };
}

export type UseStoreAiHubReturn = ReturnType<typeof useStoreAiHub>;
