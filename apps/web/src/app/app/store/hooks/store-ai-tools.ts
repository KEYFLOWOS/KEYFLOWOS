import type { AiTool } from "@/hooks/use-module-ai";
// P231 r6-r7: the copy tools count and name the storefront the way the panels and /book do.
import { bookableServices, clip, counted, offerWords } from "../storefront-counts";
import { storeOffer, type StoreCustomData } from "./store-ai-suggestions";


export function buildStoreTools(): AiTool[] {
  return [
    {
      id: "hero-copy-generator",
      name: "Hero Copy Generator",
      description: "Generate a compelling hero headline, subheadline, offer ribbon text, and CTA for your storefront.",
      icon: "analysis",
      category: "generate",
      requiresSelection: false,
      creditCost: 2,
      execute: async (ctx) => {
        const d = (ctx.customData ?? {}) as StoreCustomData;
        const storeName = d.storeName || "Your Store";

        const tagline = d.businessTagline || "";
        const description = d.businessDescription || "";

        const offer = storeOffer(d);
        const totalItems = offer.total;

        // P231 r4b-r6 (D-303): no quality, speed, delivery, popularity ("Your go-to for") or offer the product does not
        // know the merchant has, only what the store really offers (its counts), each count with the noun it counts;
        // a store with nothing yet is offered none of it.
        const headlines = [
          `${storeName} — ${tagline || "Now Online"}`,
          ...(totalItems > 0 ? [`Discover ${offer.counted} from ${storeName}`] : []),
        ];
        const subheadlines = [
          ...(description ? [description] : totalItems > 0 ? [`Browse ${offer.counted}. ${offer.action}`] : []),
          // r11: no total when not everything on the store is known.
          ...(totalItems > 0 && !offer.partial ? [`${offer.items}, online.`] : []),
        ];
        // A store with no description and nothing yet still gets one true subheadline.
        if (subheadlines.length === 0) subheadlines.push(`${storeName}, now online.`);
        const offerRibbons = [
          offer.shops ? "🎉 Now Open Online — Shop Today" : offer.books ? "🎉 Now Open Online — Book Today" : "🎉 Now Open Online",
          "✨ [your latest news]",
          "🔥 [your offer]",
        ];
        const ctas = [
          ...(offer.shops ? ["Shop Now", "Explore Collection"] : []),
          ...(offer.books ? ["Book Today"] : []),
          "Get Started",
        ];

        return {
          summary: `Generated ${counted(headlines.length, "headline option")}, ${counted(subheadlines.length, "subheadline")}, ${counted(offerRibbons.length, "ribbon option")}, and ${counted(ctas.length, "CTA")} for ${storeName}.`,
          headlines,
          subheadlines,
          offerRibbons,
          ctas,
          recommendation: {
            headline: headlines[0],
            subheadline: subheadlines[0],
            offerRibbon: offerRibbons[0],
            cta: ctas[0],
          },
          tip: "Use the recommended combination for maximum impact, or mix and match from the options above. Update these in Design → Appearance → Hero section.",
        };
      },
    },
    {
      id: "storefront-model-advisor",
      name: "Storefront Model Advisor",
      description: "Get a personalized theme, layout, and storefront model recommendation based on your business type and catalog.",
      icon: "detect",
      category: "analyze",
      requiresSelection: false,
      creditCost: 1,
      execute: async (ctx) => {
        const d = (ctx.customData ?? {}) as StoreCustomData;

        const products = (d.products ?? []) as Record<string, unknown>[];

        const services = (d.services ?? []) as Record<string, unknown>[];
        const storeName = d.storeName || "Your Store";

        const serviceCount = services.length;
        const productCount = products.length;
        const totalItems = serviceCount + productCount;

        const isServiceHeavy = serviceCount > productCount;
        const hasMultipleCategories = new Set([
          ...products.map((p) => p.category as string).filter(Boolean),
          ...services.map((s) => (s.category as string)).filter(Boolean),
        ]).size > 2;

        let modelType = "hybrid";
        let modelDescription = "";
        let themeRecommendation = "default";
        let themeReason = "";
        let layoutTips: string[] = [];

        if (totalItems === 0) {
          modelType = "not-configured";
          modelDescription = "Add products or services first to get a storefront model recommendation.";
        } else if (isServiceHeavy && serviceCount >= 3) {
          modelType = "service-booking";
          modelDescription = `With ${serviceCount} services, your store is best positioned as a service booking platform. Customers browse services and book directly.`;
          themeRecommendation = "elegant";
          themeReason = "The Elegant theme conveys professionalism and trust — ideal for service businesses.";
          layoutTips = [
            "Place your top 3 services in the Featured section",
            "Add testimonials prominently — service buyers rely heavily on social proof",
            "Ensure your business hours are visible — customers want to know availability",
            "Include a clear CTA like 'Book a Consultation' or 'Schedule Now'",
          ];
        } else if (productCount >= 5 && hasMultipleCategories) {
          modelType = "retail-catalog";
          modelDescription = `With ${productCount} products across multiple categories, your store is a full retail catalog. Category navigation is critical.`;
          themeRecommendation = "bold";
          themeReason = "The Bold theme uses strong visual hierarchy perfect for product-first retail stores.";
          layoutTips = [
            "Enable the Categories section for easy navigation",
            "Feature your bestsellers or new arrivals prominently",
            "Add a promotional banner to highlight limited-time offers",
            "Ensure product images are high quality — visual products need great imagery",
          ];
        } else if (productCount > 0 && serviceCount > 0) {
          modelType = "hybrid";
          modelDescription = "Your store mixes products and services — a hybrid model that requires clear section organization.";
          themeRecommendation = "fresh";
          themeReason = "The Fresh theme's clean, modern aesthetic works well for hybrid service/product stores.";
          layoutTips = [
            "Separate services and products clearly in your catalog",
            "Consider featuring one of each type in your hero section",
            "Use a ribbon to announce what's new or what's popular",
            "FAQ section can address common questions about both product orders and service bookings",
          ];
        } else {
          modelType = "boutique";
          modelDescription = "A small, curated catalog suggests a boutique approach — focus on quality over quantity.";
          themeRecommendation = "minimal";
          themeReason = "The Minimal theme's clean aesthetic positions small catalogs as premium and curated.";
          layoutTips = [
            "Focus on storytelling in your hero section — quality items need context",
            "Add detailed descriptions to each item",
            "Gather and display testimonials — social proof matters more for boutique stores",
          ];
        }

        return {
          summary: `Storefront model recommendation for "${storeName}": ${modelType.replace("-", " ").replace(/\b\w/g, (c) => c.toUpperCase())}.`,
          modelType,
          modelDescription,
          themeRecommendation,
          themeReason,
          layoutTips,
          catalogStats: { serviceCount, productCount, totalItems },
        };
      },
    },
    {
      id: "featured-products-advisor",
      name: "Featured Products Advisor",
      description: "Recommend which products or services to feature based on demand, variety, and launch goals.",
      icon: "score",
      category: "analyze",
      requiresSelection: false,
      creditCost: 1,
      execute: async (ctx) => {
        const d = (ctx.customData ?? {}) as StoreCustomData;

        const products = (d.products ?? []) as Record<string, unknown>[];

        const services = (d.services ?? []) as Record<string, unknown>[];


        type CatalogItem = Record<string, unknown> & { _type: string };
        const allItems: CatalogItem[] = [
          ...products.map((p) => ({ ...p, _type: "product" } as CatalogItem)),
          ...services.map((s) => ({ ...s, _type: "service" } as CatalogItem)),
        ];

        if (allItems.length === 0) {
          return {
            summary: "No items found. Add products or services first to get featured item recommendations.",
            recommendations: [],
          };
        }

        const pricedItems = allItems.filter((i) => i["price"] && (i["price"] as number) > 0);
        const prices = pricedItems.map((i) => i["price"] as number);
        const avgPrice = prices.length > 0 ? prices.reduce((a, b) => a + b, 0) / prices.length : 0;

        const recommendations: { id: string; name: string; reason: string; priority: string; badge?: string }[] = [];

        const highValue = pricedItems.filter((i) => (i["price"] as number) >= avgPrice * 1.2).slice(0, 2);
        for (const item of highValue) {
          recommendations.push({
            id: item["id"] as string,
            name: item["name"] as string,
            reason: `Premium pricing ($${(item["price"] as number).toFixed(2)}) — feature it as your anchor product to anchor the price perception of cheaper items.`,
            priority: "high",
            badge: "Premium",
          });
        }

        const withImages = allItems.filter((i) => i["imageUrl"]).slice(0, 2);
        for (const item of withImages) {
          if (!recommendations.find((r) => r.id === (item["id"] as string))) {
            recommendations.push({
              id: item["id"] as string,
              name: item["name"] as string,
              reason: "Has a product image — visual items perform significantly better in Featured sections.",
              priority: "medium",
              badge: "Visual",
            });
          }
        }

        const withDesc = allItems.filter((i) => i["description"] && (i["description"] as string).length > 50).slice(0, 2);
        for (const item of withDesc) {
          if (!recommendations.find((r) => r.id === (item["id"] as string))) {
            recommendations.push({
              id: item["id"] as string,
              name: item["name"] as string,
              reason: "Has a detailed description — well-described items convert better when featured.",
              priority: "low",
              badge: "Well Described",
            });
          }
        }

        if (recommendations.length === 0 && allItems.length > 0) {
          const first = allItems.slice(0, 3);
          for (const item of first) {
            recommendations.push({
              id: item["id"] as string,
              name: item["name"] as string,
              reason: "Consider adding images and descriptions to maximize featured item impact.",
              priority: "low",
            });
          }
        }

        return {
          summary: `Analyzed ${allItems.length} catalog items. ${recommendations.length} featured item recommendation${recommendations.length !== 1 ? "s" : ""} generated.`,
          recommendations: recommendations.slice(0, 4),
          tip: "Featured items appear prominently at the top of your storefront. Choose items that represent your brand best and have the strongest visual appeal.",
          totalItems: allItems.length,
        };
      },
    },
    {
      id: "faq-generator",
      name: "FAQ Generator",
      description: "Generate relevant FAQ entries based on your products, services, policies, and business type.",
      icon: "analysis",
      category: "generate",
      requiresSelection: false,
      creditCost: 2,
      execute: async (ctx) => {
        const d = (ctx.customData ?? {}) as StoreCustomData;

        const offer = storeOffer(d);
        const storeName = d.storeName || "Your Store";
        const activeDelivery = d.activeDeliveryCount ?? 0;

        const faqs: { question: string; answer: string; category: string }[] = [];

        if (offer.books) {
          faqs.push({
            question: "How do I book a service?",
            // r7: /book has no "Book Now" control: a service is added, and its time chosen at checkout.
            answer: "Add the service you want, then choose a date and time at checkout to complete your booking.",
            category: "Bookings",
          });
          faqs.push({
            question: "Can I reschedule or cancel my booking?",
            // P231 r4-r6 (D-303): the merchant's own policy, so the whole answer is theirs to fill in.
            answer: "[your reschedule and cancellation policy]",
            category: "Bookings",
          });
        }

        if (offer.buys) {
          faqs.push({
            question: "What payment methods do you accept?",
            // r7: not "Payment is processed at checkout": cash or manual payment is always offered.
            answer: "We accept [your payment methods].",
            category: "Payments",
          });
        }

        if (activeDelivery > 0) {
          faqs.push({
            question: "How long does delivery take?",
            // P231 r4b: no "Express options" or "local pickup" the product does not know the merchant offers.
            answer: "Delivery takes [your delivery time]. Delivery options are shown at checkout.",
            category: "Delivery",
          });
        }

        faqs.push({
          question: `What makes ${storeName} different?`,
          answer: "[what makes your business different]",
          category: "About",
        });

        faqs.push({
          question: "How can I contact you?",
          // r6: no contact section or contact details the product does not know the store shows.
          answer: "Reach us at [your contact details]. We respond within [your response time].",
          category: "Support",
        });

        faqs.push({
          question: "What is your refund policy?",
          // r6: no refund the product does not know the store offers.
          answer: "[your refund policy]",
          category: "Refunds",
        });

        return {
          // r5: the topics the entries really cover.
          summary: `Generated ${counted(faqs.length, "FAQ entry", "FAQ entries")} for "${storeName}" covering ${[...new Set(faqs.map((f) => f.category.toLowerCase()))].join(", ")}.`,
          faqs,
          instruction: "Copy these FAQs into your FAQ Manager in the Merchandising tab, then fill in the [bracketed] parts with your own policies there before you save.",
        };
      },
    },
    {
      id: "seo-generator",
      name: "SEO Metadata Generator",
      description: "Generate an optimized meta title, meta description, and keyword strategy for your storefront.",
      icon: "detect",
      category: "generate",
      requiresSelection: false,
      creditCost: 1,
      execute: async (ctx) => {
        const d = (ctx.customData ?? {}) as StoreCustomData;

        const products = (d.products ?? []) as Record<string, unknown>[];
        const storeName = d.storeName || "Your Store";
        const tagline = d.businessTagline || "";

        const offer = storeOffer(d);
        const totalItems = offer.total;

        // P231 r4b-r6: no "instantly", "delivered to you" or "quality" the product does not check, only what the store
        // really offers (its counts): no "shop"/"buy" without products, no "book" without services; each count with the
        // noun it counts, and the verb chosen by what is offered. (A commerce product's `category` is its type code,
        // PRODUCT, SERVICE or PACKAGE, not a category name, so none is put in the copy.)
        const metaTitleOptions = [
          // r11: a title naming the whole offer by its nouns, and a total, only when the whole offer is known.
          offer.Noun && !offer.partial ? `${storeName} — ${offer.Noun} Online` : `${storeName} — Now Online`,
          offer.shops && offer.books ? `${storeName} | Shop & Book Online` : offer.shops ? `${storeName} | Shop Online` : offer.books ? `${storeName} | Book Online` : `${storeName} Online`,
          tagline ? `${storeName} — ${tagline}` : `${storeName} | ${totalItems > 0 && !offer.partial ? offer.Items : "Online"}`,
        ].map((t) => clip(t, 60));

        const metaDescOptions = [
          clip(totalItems > 0 ? `Browse ${offer.counted} at ${storeName}. ${offer.action}` : `Visit ${storeName} online.`, 160),
          clip(totalItems > 0 ? `${storeName} offers ${offer.counted} online.${offer.action ? ` ${offer.action}` : ""}` : `${storeName} is now online.`, 160),
          clip(`${storeName}${offer.counted ? ` — ${offer.counted}` : ""}. ${tagline || "Now online."}`, 160),
        ];

        const keywords = [
          storeName.toLowerCase(),
          ...(offer.buys ? ["buy online"] : []),
          ...(offer.books ? ["book online"] : []),
        ];

        const issues: { field: string; issue: string; suggestion: string }[] = [];
        if (products.some((p) => !p.description)) {
          issues.push({ field: "Product Descriptions", issue: "Some products lack descriptions", suggestion: "Add at least 2 sentences per product for better indexing." });
        }
        if (!d.hasHeroImage) {
          issues.push({ field: "Hero Image", issue: "No OG image set for social sharing", suggestion: "Upload a 1200×630px image to improve social share previews." });
        }

        return {
          summary: offer.noun && !offer.partial ? `Generated SEO metadata for "${storeName}" targeting its ${offer.noun}.` : `Generated SEO metadata for "${storeName}".`,
          metaTitleOptions,
          metaDescOptions,
          recommendation: {
            metaTitle: metaTitleOptions[0],
            metaDescription: metaDescOptions[0],
          },
          keywords,
          issues,
          instruction: "Apply the recommended meta title and description in Merchandising → SEO section. Choose options that best describe your business.",
        };
      },
    },
    {
      id: "trust-copy-generator",
      name: "Trust Copy Generator",
      description: "Generate trust badges and social proof language, from your testimonials, to add to your storefront.",
      icon: "analysis",
      category: "generate",
      requiresSelection: false,
      creditCost: 1,
      execute: async (ctx) => {
        const d = (ctx.customData ?? {}) as StoreCustomData;
        const storeName = d.storeName || "Your Store";
        const testimonials = (d.testimonials ?? []) as unknown[];

        // P231 r1-r5 (D-303): no guarantee or service claim the product does not check ("100% Satisfaction
        // Guarantee", "Secure, Encrypted Checkout", "Verified Business", "5-Star Rated", "Secure Payments",
        // "Fast, Reliable Service", "Real Human Support"); r5: no guarantees field at all.
        // P231 r2-r4: only what the testimonials show, and none without them. r4: how many reviews there are, true at
        // any rating, never that the customers are happy or satisfied or keep coming back; and no "is committed to
        // delivering quality" about copy, which the product does not check.
        const reviews = testimonials.length === 1 ? "review" : "reviews";
        const trustBadges = testimonials.length > 0 ? [`${testimonials.length} customer ${reviews}`] : [];
        const socialProofCopy = testimonials.length > 0 ? [`Read ${testimonials.length} ${reviews} from our customers.`] : [];

        return {
          summary: testimonials.length > 0
            ? `Generated trust badges and social proof language for "${storeName}" from its ${testimonials.length} testimonial${testimonials.length === 1 ? "" : "s"}.`
            : `No trust copy for "${storeName}" yet: add testimonials, and the copy suggested will point to them.`,
          trustBadges,
          socialProofCopy,
          // r5: the instruction matches the result, and the badge counts reviews, so it is kept up to date.
          instruction: testimonials.length > 0
            ? "Add the review count to your description and the social proof copy near your testimonials section; update them when your reviews change."
            : "Add testimonials under Social Proof first; trust copy is then suggested from them.",
        };
      },
    },
    {
      id: "launch-campaign-generator",
      name: "Launch Campaign Generator",
      description: "Generate social media posts, WhatsApp messages, and email copy to announce your store launch.",
      icon: "analysis",
      category: "generate",
      requiresSelection: false,
      creditCost: 2,
      execute: async (ctx) => {
        const d = (ctx.customData ?? {}) as StoreCustomData;
        const storeName = d.storeName || "Your Store";

        const offer = storeOffer(d);
        const totalItems = offer.total;

        // P231 r4b-r5: the store's own item count (not "N+"), no "fast response" or "more coming soon", only what the
        // store really offers (its counts), and no existing customer base it may not have ("As always … amazing
        // customers like you").
        const socialPosts = [
          // r11: when not everything on the store is known, only what is (the counted services), never a total.
          totalItems > 0
            ? `🚀 We're officially live! ${storeName} is now open online. Browse our ${offer.partial ? offer.counted : offer.items}. Link in bio! ✨`
            : `🚀 We're officially live! ${storeName} is now open online. Link in bio! ✨`,
          `Big news! 🎉 ${storeName} just launched online.${offer.action ? ` ${offer.action}` : ""} Drop a comment if you want the link! 👇`,
          `We've been working hard behind the scenes, and it's finally here. ${storeName} is now live online. Come take a look! 🛍️`,
        ];

        const whatsappMessages = [
          `Hi! Just wanted to let you know that ${storeName} is now live online! 🎉 You can find us at ${d.storeName ? "[your store link]" : "our store"}. Would love to see you there! 😊`,
          `Big news — ${storeName} is now online! 🚀 Check it out and let me know what you think!`,
        ];

        const emailSubjectLines = [
          `We're Live! ${storeName} Is Now Online`,
          `Big News from ${storeName} — Visit Us Online`,
          `${storeName} Just Launched — Come Check It Out`,
        ];

        // r11: a total, or "just getting started", only when the whole offer is known; when it is not, only the
        // counted services, or nothing.
        const catalogLine =
          totalItems > 0 ? `We have ${offer.partial ? offer.counted : offer.items} available.\n\n` : offer.partial ? "" : "We're just getting started.\n\n";
        const emailBody = `Hi [First Name],

We're thrilled to announce that ${storeName} is now live online!

${offer.buys && offer.books ? "You can now buy and book directly from our store." : offer.buys ? "You can now order directly from our store." : offer.books ? "You can now book directly from our store." : "Take a look at our store."}

${catalogLine}[Your Store Link]

Thank you for reading.

Warmly,
${storeName}`;

        return {
          summary: `Generated launch campaign materials for "${storeName}": ${socialPosts.length} social posts, ${whatsappMessages.length} WhatsApp messages, and a launch email.`,
          socialPosts,
          whatsappMessages,
          emailSubjectLines,
          emailBody,
          tip: "Use these across your channels in the 24-48 hours around your launch for maximum impact. Personalize with your actual store link before sending.",
        };
      },
    },
    {
      id: "store-optimizer",
      name: "Store Optimizer",
      description: "Analyze your catalog, configuration, and appearance for improvement suggestions to maximize conversions.",
      icon: "analysis",
      category: "optimize",
      requiresSelection: false,
      creditCost: 2,
      execute: async (ctx) => {
        const d = (ctx.customData ?? {}) as StoreCustomData;

        const products = (d.products ?? []) as Record<string, unknown>[];

        const services = (d.services ?? []) as Record<string, unknown>[];
        const testimonials = (d.testimonials ?? []) as unknown[];
        const storeEnabled = d.storeEnabled ?? false;
        const hasHeroImage = d.hasHeroImage ?? false;
        const hasHeroHeadline = d.hasHeroHeadline ?? false;
        const hasHeroCta = d.hasHeroCta ?? false;
        const hasPolicies = d.hasPolicies ?? false;
        const hasMetaTitle = d.hasMetaTitle ?? false;

        const totalItems = products.length + services.length;
        const score = Math.min(100,
          (storeEnabled ? 15 : 0) +
          Math.min(20, totalItems * 4) +
          (hasHeroImage ? 12 : 0) +
          (hasHeroHeadline ? 8 : 0) +
          (hasHeroCta ? 5 : 0) +
          Math.min(18, testimonials.length * 6) +
          (hasPolicies ? 8 : 0) +
          (hasMetaTitle ? 7 : 0) +
          7
        );

        const recommendations: { title: string; description: string; priority: string; expectedImpact?: string }[] = [];
        if (!storeEnabled) recommendations.push({ title: "Enable Your Store", description: "Your store is offline. Toggle it live to start receiving visitors.", priority: "high", expectedImpact: "Critical — no traffic while offline" });
        if (totalItems === 0) recommendations.push({ title: "Add Catalog Items", description: "Add at least 3-5 products or services to give visitors a reason to stay.", priority: "high", expectedImpact: "High — empty stores have near-zero conversions" });
        if (!hasHeroHeadline || !hasHeroCta) recommendations.push({ title: "Complete Hero Section", description: "Add a headline and CTA to your hero. Use the AI Hero Copy Generator for instant results.", priority: "high", expectedImpact: "Up to 90% higher CTA click-through" });
        if (!hasHeroImage) recommendations.push({ title: "Add a Hero Image", description: "A visually appealing banner grabs attention and communicates your brand instantly.", priority: "medium", expectedImpact: "Up to 40% more engagement" });
        if (testimonials.length < 3) recommendations.push({ title: "Gather More Reviews", description: "Social proof is the #1 trust signal. Ask your best customers for testimonials.", priority: "medium", expectedImpact: "Up to 30% conversion lift" });
        if (!hasPolicies) recommendations.push({ title: "Add Store Policies", description: "Refund and privacy policies reduce purchase anxiety for first-time buyers.", priority: "medium", expectedImpact: "Lower cart abandonment" });
        if (!hasMetaTitle) recommendations.push({ title: "Configure SEO", description: "Set your meta title and description to improve search visibility.", priority: "low", expectedImpact: "Better search ranking and click-through" });

        return {
          summary: `Your store health score is ${score}/100. ${recommendations.length} improvement${recommendations.length !== 1 ? "s" : ""} recommended.`,
          score,
          totalItems,
          testimonialCount: testimonials.length,
          recommendations,
        };
      },
    },
    {
      id: "seo-advisor",
      name: "SEO Advisor",
      description: "Get storefront SEO suggestions to improve search visibility, meta tags, and content structure.",
      icon: "detect",
      category: "analyze",
      requiresSelection: false,
      creditCost: 1,
      execute: async (ctx) => {
        const d = (ctx.customData ?? {}) as StoreCustomData;

        const products = (d.products ?? []) as Record<string, unknown>[];
        const storeName = d.storeName || "Your Store";

        const tips: string[] = [
          "Include your primary service keyword in the store title and description.",
          "Add alt text to all product images for better image search ranking.",
          "Keep product descriptions between 100-300 words with natural keyword usage.",
          "Use structured business hours data — search engines reward consistency.",
          "Add a clear call-to-action on your storefront hero section.",
        ];

        const issues: { field: string; issue: string; suggestion: string; impact: string }[] = [];
        if (products.some((p) => !p.description || (p.description as string).length < 20)) {
          issues.push({ field: "Product Descriptions", issue: "Some products have missing or very short descriptions.", suggestion: "Write at least 2-3 sentences describing each product's benefits.", impact: "high" });
        }
        if (products.some((p) => !p.imageUrl)) {
          issues.push({ field: "Product Images", issue: "Some products are missing images.", suggestion: "Add high-quality images to every product for better engagement and SEO.", impact: "high" });
        }
        if (!d.hasMetaTitle) {
          issues.push({ field: "Meta Title", issue: "No meta title configured.", suggestion: "Use the SEO Generator tool to create an optimized title.", impact: "high" });
        }
        if (!d.hasMetaDescription) {
          issues.push({ field: "Meta Description", issue: "No meta description set.", suggestion: "A compelling description improves click-through from search results.", impact: "medium" });
        }
        issues.push({ field: "Store Title", issue: `Ensure "${storeName}" includes a relevant keyword.`, suggestion: "Example: 'KeyFlow Studio — Premium Design Services'", impact: "medium" });

        return {
          summary: `SEO analysis for "${storeName}" — ${issues.length} issue${issues.length !== 1 ? "s" : ""} found with ${tips.length} general tips.`,
          issues,
          tips,
        };
      },
    },
    {
      id: "pricing-advisor",
      name: "Pricing Advisor",
      description: "Analyze your product pricing and get competitive insights to optimize revenue.",
      icon: "score",
      category: "analyze",
      requiresSelection: false,
      creditCost: 2,
      execute: async (ctx) => {
        const d = (ctx.customData ?? {}) as StoreCustomData;

        const products = (d.products ?? []) as Record<string, unknown>[];
        const pricedProducts = products.filter((p) => p.price && (p.price as number) > 0);

        if (pricedProducts.length === 0) {
          return {
            summary: "No priced products found. Add products with prices to get pricing insights.",
            recommendations: [{ title: "Add Product Pricing", description: "Set prices for your products to enable competitive analysis.", priority: "high" }],
          };
        }

        const prices = pricedProducts.map((p) => p.price as number);
        const avgPrice = prices.reduce((a, b) => a + b, 0) / prices.length;
        const minPrice = Math.min(...prices);
        const maxPrice = Math.max(...prices);

        const recommendations: { title: string; description: string; priority: string; expectedImpact?: string }[] = [];
        if (maxPrice / minPrice > 10) {
          recommendations.push({ title: "Wide Price Range", description: `Your prices span from $${minPrice.toFixed(2)} to $${maxPrice.toFixed(2)}. Consider creating distinct tiers or bundles.`, priority: "medium", expectedImpact: "Clearer value positioning" });
        }
        const freeItems = products.filter((p) => !p.price || (p.price as number) === 0);
        if (freeItems.length > 0) {
          recommendations.push({ title: "Free Items Detected", description: `${freeItems.length} item${freeItems.length > 1 ? "s have" : " has"} no price. Consider adding a price or marking as 'Contact for pricing'.`, priority: "medium", expectedImpact: "Potential lost revenue" });
        }
        recommendations.push({ title: "Anchor Pricing Strategy", description: "Place your premium offering first to make mid-tier options feel like great value.", priority: "low", expectedImpact: "Up to 15% higher AOV" });

        return {
          summary: `Analyzed ${pricedProducts.length} priced product${pricedProducts.length !== 1 ? "s" : ""}. Average price: $${avgPrice.toFixed(2)}.`,
          avgPrice,
          minPrice,
          maxPrice,
          totalProducts: products.length,
          pricedCount: pricedProducts.length,
          recommendations,
        };
      },
    },
    {
      id: "storefront-analyzer",
      name: "Storefront Analyzer",
      description: "Conversion optimization analysis — identify friction points and get actionable fixes.",
      icon: "default",
      category: "optimize",
      requiresSelection: false,
      creditCost: 2,
      execute: async (ctx) => {
        const d = (ctx.customData ?? {}) as StoreCustomData;

        const products = (d.products ?? []) as Record<string, unknown>[];

        const services = (d.services ?? []) as Record<string, unknown>[];
        const testimonials = (d.testimonials ?? []) as unknown[];
        const storeEnabled = d.storeEnabled ?? false;
        const hasHeroImage = d.hasHeroImage ?? false;
        const hasHeroHeadline = d.hasHeroHeadline ?? false;
        const hasHeroCta = d.hasHeroCta ?? false;
        const hoursConfigured = d.hoursConfigured ?? false;
        const hasPolicies = d.hasPolicies ?? false;

        const checks = [
          { label: "Store is live", passed: storeEnabled },
          { label: "Hero image set", passed: hasHeroImage },
          { label: "Hero copy complete", passed: hasHeroHeadline && hasHeroCta },
          { label: "Has catalog items", passed: products.length + services.length > 0 },
          { label: "Social proof (3+ testimonials)", passed: testimonials.length >= 3 },
          { label: "Business hours configured", passed: hoursConfigured },
          { label: "Store policies published", passed: hasPolicies },
          { label: "Multiple product categories", passed: new Set(products.map((p) => p.category as string).filter(Boolean)).size > 1 },
        ];

        const passedCount = checks.filter((c) => c.passed).length;
        const conversionScore = Math.round((passedCount / checks.length) * 100);

        const frictionPoints: { area: string; issue: string; suggestion: string; impact: string }[] = [];
        checks.filter((c) => !c.passed).forEach((c) => {
          frictionPoints.push({ area: c.label, issue: `Not configured: ${c.label}`, suggestion: "Complete this step to improve your conversion score.", impact: "medium" });
        });

        return {
          summary: `Conversion readiness: ${conversionScore}%. ${passedCount}/${checks.length} checks passed.`,
          conversionScore,
          checks,
          frictionPoints,
          recommendations: frictionPoints.length === 0
            ? [{ title: "Looking Great!", description: "All conversion checks passed. Keep monitoring your analytics for ongoing optimization.", priority: "low" }]
            : [{ title: "Focus on Quick Wins", description: `Complete the ${frictionPoints.length} remaining check${frictionPoints.length > 1 ? "s" : ""} to maximize conversions.`, priority: "high", expectedImpact: "Significant conversion improvement" }],
        };
      },
    },
  ];
}

