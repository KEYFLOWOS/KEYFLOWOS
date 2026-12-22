import type { ModuleContext, AiSuggestion } from "@/hooks/use-module-ai";
import { bookableServices, counted, offerOf, offerWords } from "../storefront-counts";

export type StoreCustomData = {
  /** The whole catalog (the analysis tools). */
  products?: unknown[];
  services?: unknown[];
  /**
   * P231 r7-r12: what the storefront shows (the copy tools): the products on the store, and the bookable services.
   * `null` or absent when it is not known (the store graph or the storefront config was not read: still loading,
   * failed, or refused; or a caller without the store's view): then nothing is said about what is on the store, and
   * the copy counts none of it (never the whole catalog as if it were live).
   */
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
  industryHint?: string;
  primaryColor?: string;
  hasMetaTitle?: boolean;
  hasMetaDescription?: boolean;
  hasPolicies?: boolean;
  hasFaq?: boolean;
  activeDeliveryCount?: number;
  readinessScores?: { overall: number; launch: number; conversion: number; merchandising: number; promotion: number };
  readinessItems?: { id: string; category: string; severity: string; title: string; detail: string; actionLabel: string; actionTab: string; resolved: boolean }[];
  revenueSnapshot?: { totalRevenue30d: number; totalOrders30d: number; avgOrderValue: number; conversionRate: number | null };
  graphStats?: { liveCount: number; draftCount: number; driftCount: number; totalProducts: number };
};

export async function generateStoreSuggestions(context: ModuleContext): Promise<AiSuggestion[]> {
  const { businessId, activeView, customData } = context;
  if (!businessId) return [];

  const suggestions: AiSuggestion[] = [];
  const data = (customData ?? {}) as StoreCustomData;


  const products = (data.products ?? []) as Record<string, unknown>[];

  const services = (data.services ?? []) as Record<string, unknown>[];
  const testimonials = (data.testimonials ?? []) as unknown[];
  const storeEnabled = data.storeEnabled ?? false;
  const hasHeroImage = data.hasHeroImage ?? false;
  const hasHeroHeadline = data.hasHeroHeadline ?? false;
  const hasHeroCta = data.hasHeroCta ?? false;
  const hasLogo = data.hasLogo ?? false;
  const hoursConfigured = data.hoursConfigured ?? false;
  const hasMetaTitle = data.hasMetaTitle ?? false;
  const hasMetaDescription = data.hasMetaDescription ?? false;
  const hasPolicies = data.hasPolicies ?? false;
  const _hasFaq = data.hasFaq ?? false;
  const activeDeliveryCount = data.activeDeliveryCount ?? 0;
  const readinessScores = data.readinessScores;
  const readinessItems = data.readinessItems;
  const revenueSnapshot = data.revenueSnapshot;
  const graphStats = data.graphStats;

  if (readinessItems && readinessItems.length > 0) {
    const unresolvedByView = readinessItems.filter((i) => !i.resolved);
    const viewItems = activeView
      ? unresolvedByView.filter((i) => i.actionTab === activeView)
      : [];
    const globalItems = unresolvedByView.filter((i) => i.severity === "blocker");

    const itemsToShow = viewItems.length > 0 ? viewItems : globalItems;

    for (const item of itemsToShow.slice(0, 3)) {
      suggestions.push({
        id: `readiness-${item.id}-${Date.now()}`,
        type: item.severity === "blocker" ? "risk" : item.severity === "warning" ? "action" : "insight",
        title: item.title,
        description: item.detail,
        explanation: `Store readiness: ${readinessScores?.overall ?? 0}%. This ${item.category} issue affects your store's ability to convert visitors.`,
        priority: item.severity === "blocker" ? "high" : "medium",
        actionLabel: item.actionLabel,
        actionKey: `switch_tab:${item.actionTab}`,
      });
    }

    if (revenueSnapshot && revenueSnapshot.totalOrders30d > 0 && activeView === "overview") {
      suggestions.push({
        id: `revenue-insight-${Date.now()}`,
        type: "insight",
        title: `${revenueSnapshot.totalOrders30d} Orders · $${revenueSnapshot.totalRevenue30d.toFixed(0)} Revenue (30d)`,
        description: `Average order value is $${revenueSnapshot.avgOrderValue.toFixed(2)}.${revenueSnapshot.conversionRate != null ? ` Conversion rate: ${revenueSnapshot.conversionRate.toFixed(1)}%.` : ""} Use the Pricing Advisor tool for optimization.`,
        explanation: "Revenue data from your store graph. Use conversion audit and pricing tools to optimize.",
        priority: "low",
        actionLabel: "Run Pricing Advisor",
        actionKey: "tool:pricing-advisor",
      });
    }

    if (graphStats && graphStats.driftCount > 0) {
      suggestions.push({
        id: `drift-alert-${Date.now()}`,
        type: "risk",
        title: `${graphStats.driftCount} Price/Duration Drift${graphStats.driftCount !== 1 ? "s" : ""} Detected`,
        description: "Some store items have different prices or durations than their Commerce products. Sync them to maintain consistency.",
        explanation: "Price drift confuses customers and can lead to billing disputes. The graph detected mismatches between your Commerce catalog and store services.",
        priority: "high",
        actionLabel: "Review Drift",
        actionKey: "switch_tab:catalog",
      });
    }

    if (readinessScores && readinessScores.overall >= 80 && suggestions.length === 0) {
      suggestions.push({
        id: `healthy-store-${Date.now()}`,
        type: "opportunity",
        title: "Store Health: Strong",
        description: `Overall readiness ${readinessScores.overall}%. Your store is well-configured. Focus on marketing and conversion optimization.`,
        explanation: "Your store has passed most readiness checks. Shift focus to growth strategies.",
        priority: "low",
      });
    }

    return suggestions;
  }

  if (!storeEnabled) {
    suggestions.push({
      id: `store-offline-${Date.now()}`,
      type: "risk",
      title: "Store is Offline",
      description: "Your storefront is in draft mode. Customers cannot find or access it. Go to Launch to publish.",
      explanation: "An offline store generates zero revenue — publishing is the most impactful action you can take.",
      priority: "high",
      actionLabel: "Go to Launch",
      actionKey: "switch_tab:launch",
    });
  }

  // P231 r9: the catalog's items are its products and bookable services; a listing row alone (a deleted product's)
  // is not one, so a catalog of listing rows only is empty.
  const bookable = bookableServices(services);
  if (products.length + bookable.length === 0) {
    suggestions.push({
      id: `no-catalog-${Date.now()}`,
      type: "risk",
      title: "Empty Catalog",
      description: "Your store has no products or services. Add items so visitors have something to browse and purchase.",
      explanation: "An empty catalog means visitors have nothing to buy — this is your store's core content.",
      priority: "high",
      actionLabel: "Add items",
      actionKey: "switch_tab:catalog",
    });
  } else if (Array.isArray(data.storeProducts) && Array.isArray(data.storeServices) && storeOffer(data).total === 0) {
    // P231 r7-r10: the catalog has items, but none is on the store (only said when what is on the store is known: r10,
    // not when the store graph was not read). Say what to do, in the number each part counts:
    // - active products not listed: add them;
    // - otherwise, every product switched off (and no hidden service): switch them on, and add the ones not listed;
    // - otherwise, what is listed and on is not showing: r11, for any of its causes (out of stock, hidden by the
    //   storefront, a category /book does not draw, a mapping not live, a service of the same name), so the words
    //   name none of them as the cause; a bookable service the storefront hides is told to unhide it (r10).
    const listed = new Set(services.map((s) => s.sourceProductId).filter(Boolean));
    const shown = new Set(((data.storeServices ?? []) as Record<string, unknown>[]).map((s) => s.id));
    const active = products.filter((p) => p.isActive !== false);
    const toAdd = active.filter((p) => !listed.has(p.id)).length;
    const hiddenServices = bookable.filter((s) => !shown.has(s.id)).length;
    const notShowing = active.length + hiddenServices;
    const off = products.length - active.length;
    const offUnlisted = products.filter((p) => p.isActive === false && !listed.has(p.id)).length;
    const pron = (n: number) => (n === 1 ? "it" : "them");
    const addUnlisted = offUnlisted === 0 ? "" : offUnlisted === off ? `, then add ${pron(off)} to your store` : `, then add the ${offUnlisted === 1 ? "one" : offUnlisted} not on your store yet`;
    const [description, actionLabel] =
      toAdd > 0
        ? [`${counted(toAdd, "item")} in your catalog ${toAdd === 1 ? "is" : "are"} not on your store yet. Add ${pron(toAdd)} to your store so visitors have something to browse and buy.`, `Add ${pron(toAdd)} to your store`]
        : notShowing === 0
          ? [`Your catalog has ${counted(off, "item")}, but ${off === 1 ? "it is" : "every one is"} switched off. Switch ${pron(off)} on${addUnlisted} so visitors have something to browse and buy.`, `Switch ${pron(off)} on`]
          : active.length === 0
            ? [`${counted(hiddenServices, "service")} ${hiddenServices === 1 ? "is" : "are"} on your store but hidden. Unhide ${pron(hiddenServices)} in the catalog so visitors can book ${pron(hiddenServices)}.`, `Unhide ${pron(hiddenServices)}`]
            : [`${counted(notShowing, "item")} ${notShowing === 1 ? "is" : "are"} set up for your store but not showing on it. Check ${notShowing === 1 ? "its" : "their"} status, category, stock and visibility in the catalog.`, "Check the catalog"];
    suggestions.push({
      id: `nothing-on-store-${Date.now()}`,
      type: "risk",
      title: "Nothing on Your Store Yet",
      description,
      explanation: "Visitors only see what is on your store.",
      priority: "high",
      actionLabel,
      actionKey: "switch_tab:catalog",
    });
  }

  if (!hasHeroHeadline || !hasHeroCta) {
    suggestions.push({
      id: `weak-hero-${Date.now()}`,
      type: "risk",
      title: "Weak Hero Section",
      description: "Missing headline or CTA in your hero. AI can generate compelling copy for you in the Design tab.",
      explanation: "The hero section is the first thing visitors see — strong copy increases time on site and conversions.",
      priority: "high",
      actionLabel: "Generate hero copy",
      actionKey: "tool:hero-copy-generator",
    });
  }

  if (!hasHeroImage) {
    suggestions.push({
      id: `no-hero-${Date.now()}`,
      type: "insight",
      title: "Missing Hero Image",
      description: "Stores with a hero banner see up to 40% higher engagement. Upload one in the Design tab.",
      explanation: "Visual hero banners create immediate emotional impact and set brand expectations.",
      priority: "medium",
      actionLabel: "Customize design",
      actionKey: "switch_tab:design",
    });
  }

  if (!hasLogo) {
    suggestions.push({
      id: `no-logo-${Date.now()}`,
      type: "insight",
      title: "No Logo Uploaded",
      description: "A branded logo builds trust and recognition. Add one in the Design tab.",
      explanation: "Logos are a key trust signal — visitors are more likely to purchase from branded stores.",
      priority: "medium",
      actionLabel: "Go to design",
      actionKey: "switch_tab:design",
    });
  }

  if (testimonials.length < 3) {
    suggestions.push({
      id: `low-testimonials-${Date.now()}`,
      type: "insight",
      title: "Low Social Proof",
      description: `Only ${testimonials.length} testimonial${testimonials.length !== 1 ? "s" : ""}. Aim for 3+ to boost conversions by up to 30%.`,
      explanation: "Social proof is one of the strongest conversion drivers in e-commerce.",
      priority: "medium",
      actionLabel: "Add testimonials",
      actionKey: "switch_tab:merchandising",
    });
  }

  if (!hoursConfigured) {
    suggestions.push({
      id: `no-hours-${Date.now()}`,
      type: "insight",
      title: "Business Hours Not Set",
      description: "Setting your hours helps customers know when you're available and improves local SEO.",
      explanation: "Business hours improve Google My Business ranking and reduce customer frustration.",
      priority: "medium",
      actionLabel: "Set hours",
      actionKey: "switch_tab:operations",
    });
  }

  if (!hasPolicies) {
    suggestions.push({
      id: `no-policies-${Date.now()}`,
      type: "insight",
      title: "No Store Policies",
      description: "Refund and privacy policies are top trust signals. AI can draft them for you.",
      explanation: "Clear policies reduce purchase hesitation and protect your business legally.",
      priority: "medium",
      actionLabel: "Generate policies",
      actionKey: "tool:policy-generator",
    });
  }

  if (!hasMetaTitle || !hasMetaDescription) {
    suggestions.push({
      id: `no-seo-${Date.now()}`,
      type: "insight",
      title: "SEO Not Configured",
      description: "Missing meta title or description hurts search visibility. AI can generate optimized copy.",
      explanation: "SEO metadata determines how your store appears in Google search results.",
      priority: "low",
      actionLabel: "Generate SEO",
      actionKey: "tool:seo-generator",
    });
  }

  if (activeDeliveryCount === 0 && (products.length + services.length) > 0) {
    suggestions.push({
      id: `no-delivery-${Date.now()}`,
      type: "risk",
      title: "No Delivery Method Configured",
      description: "Customers can't complete purchases without knowing how orders are fulfilled.",
      explanation: "Missing delivery options block checkout completion and cause cart abandonment.",
      priority: "high",
      actionLabel: "Configure delivery",
      actionKey: "switch_tab:operations",
    });
  }

  if (activeView === "design") {
    suggestions.push({
      id: `ai-hero-${Date.now()}`,
      type: "opportunity",
      title: "AI Hero Copy",
      description: "Let AI write your headline, subheadline, offer ribbon, and CTA based on your business.",
      explanation: "AI-generated hero copy is tailored to your business type and optimized for conversions.",
      priority: "low",
      actionLabel: "Generate hero copy",
      actionKey: "tool:hero-copy-generator",
    });
    suggestions.push({
      id: `storefront-model-${Date.now()}`,
      type: "opportunity",
      title: "Storefront Model Advisor",
      description: "Get a personalized recommendation for the best storefront theme and layout for your business type.",
      explanation: "The right theme and layout can significantly improve user experience and conversion rates.",
      priority: "low",
      actionLabel: "Get recommendation",
      actionKey: "tool:storefront-model-advisor",
    });
  }

  if (activeView === "merchandising") {
    suggestions.push({
      id: `faq-gen-${Date.now()}`,
      type: "opportunity",
      title: "Generate FAQ Content",
      description: "AI can generate relevant FAQ entries based on your products, services, and business type.",
      explanation: "FAQ content reduces support inquiries and improves SEO with long-tail keyword coverage.",
      priority: "low",
      actionLabel: "Generate FAQ",
      actionKey: "tool:faq-generator",
    });
    suggestions.push({
      id: `seo-gen-${Date.now()}`,
      type: "opportunity",
      title: "Generate SEO Metadata",
      description: "AI will craft an optimized meta title, description, and keyword strategy for your store.",
      explanation: "Optimized metadata improves click-through rates from search engine results pages.",
      priority: "low",
      actionLabel: "Generate SEO",
      actionKey: "tool:seo-generator",
    });
    suggestions.push({
      id: `featured-gen-${Date.now()}`,
      type: "opportunity",
      title: "Featured Products Advisor",
      description: "AI will recommend which products to feature based on demand signals and launch goals.",
      explanation: "Strategic featuring drives attention to high-margin or high-demand items.",
      priority: "low",
      actionLabel: "Get recommendations",
      actionKey: "tool:featured-products-advisor",
    });
  }

  if (activeView === "catalog") {
    if (products.length > 0) {
      suggestions.push({
        id: `catalog-reorder-${Date.now()}`,
        type: "opportunity",
        title: "Optimize Display Order",
        description: "Drag items to reorder. Place your best-selling or highest-margin items first for maximum visibility.",
        explanation: "Items displayed first get disproportionately more clicks and purchases.",
        priority: "low",
        actionLabel: "Reorder catalog",
        actionKey: "switch_tab:catalog",
      });
    }
    if (products.length >= 5) {
      suggestions.push({
        id: `catalog-emphasis-${Date.now()}`,
        type: "opportunity",
        title: "Category Emphasis",
        description: "Set emphasis levels per category to control which types of items get more visual prominence in your storefront.",
        explanation: "Category emphasis directs visitor attention to your most profitable or strategic categories.",
        priority: "low",
        actionLabel: "Adjust emphasis",
        actionKey: "switch_tab:catalog",
      });
    }
    const productsWithoutImages = products.filter((p) => !p.imageUrl).length;
    if (productsWithoutImages > 0) {
      suggestions.push({
        id: `catalog-images-${Date.now()}`,
        type: "insight",
        title: `${counted(productsWithoutImages, "Item")} Missing Images`,
        description: "Products with images convert 2× better. Add images to improve click-through and conversions.",
        explanation: "Visual products significantly outperform text-only listings in both clicks and sales.",
        priority: "medium",
        actionLabel: "Add images",
        actionKey: "switch_tab:catalog",
      });
    }
  }

  if (activeView === "operations") {
    if (activeDeliveryCount === 0) {
      suggestions.push({
        id: `ops-delivery-${Date.now()}`,
        type: "risk",
        title: "No Delivery Methods Active",
        description: "Customers cannot complete orders without a fulfillment method. Add shipping, pickup, or digital delivery.",
        explanation: "No delivery method means 100% cart abandonment at checkout.",
        priority: "high",
        actionLabel: "Configure delivery",
        actionKey: "switch_tab:operations",
      });
    }
    if (!hoursConfigured) {
      suggestions.push({
        id: `ops-hours-${Date.now()}`,
        type: "insight",
        title: "Set Business Hours",
        description: "Business hours help customers plan visits and improve local search ranking.",
        explanation: "Visible hours build trust and are a key factor in local search engine rankings.",
        priority: "medium",
        actionLabel: "Configure hours",
        actionKey: "switch_tab:operations",
      });
    }
    suggestions.push({
      id: `ops-zones-${Date.now()}`,
      type: "opportunity",
      title: "Shipping Zones",
      description: "Configure delivery zones with different rates for local, regional, and international customers.",
      explanation: "Zone-based shipping provides accurate costs and prevents under or overcharging customers.",
      priority: "low",
      actionLabel: "Manage zones",
      actionKey: "switch_tab:operations",
    });
  }

  if (activeView === "launch") {
    suggestions.push({
      id: `launch-campaign-${Date.now()}`,
      type: "opportunity",
      title: "Launch Campaign Generator",
      description: "Generate social posts, WhatsApp messages, and email copy to announce your store launch.",
      explanation: "A coordinated multi-channel launch drives initial traffic and builds early momentum.",
      priority: "low",
      actionLabel: "Generate campaign",
      actionKey: "tool:launch-campaign-generator",
    });
    if (storeEnabled) {
      suggestions.push({
        id: `launch-share-${Date.now()}`,
        type: "opportunity",
        title: "Share Your Store",
        description: "Your store is live! Share the URL on social media, WhatsApp groups, and email newsletters.",
        explanation: "Word-of-mouth sharing is the most cost-effective way to drive early store traffic.",
        priority: "low",
      });
    }
  }

  if (suggestions.length === 0) {
    suggestions.push({
      id: `healthy-${Date.now()}`,
      type: "opportunity",
      title: "Store Health",
      description: `${products.length + services.length} catalog items, ${testimonials.length} testimonials. Your store is looking good!`,
      explanation: "Your store has a solid foundation — continue optimizing for conversion and traffic growth.",
      priority: "low",
    });
  }

  return suggestions;
}

/**
 * P231 r7-r12 (D-303): the lists the copy tools write from: what the storefront shows (storeProducts, storeServices,
 * from the store page), counted the way /book draws them (storefront-counts.ts). A list not given (null, or absent:
 * r12, never the whole catalog in its place) is not known: it is not counted, and the offer is partial, so the copy
 * states no total. The analysis tools keep reading the whole catalog.
 */

export function storeOffer(d: StoreCustomData) {
  const productsKnown = Array.isArray(d.storeProducts);
  const servicesKnown = Array.isArray(d.storeServices);
  // What is not known is not counted by offerWords (its known gate), whatever list stands in for it here.
  const products = (d.storeProducts ?? []) as Record<string, unknown>[];
  const services = bookableServices((d.storeServices ?? []) as Record<string, unknown>[]);
  return offerWords({ ...offerOf(products, services), productsKnown, servicesKnown });
}
