"use client";

import { useState } from "react";
import { toast } from "sonner";
import { updateBusinessBlueprint } from "@/lib/api/business-blueprint";
import { updateBusinessProfile } from "@/lib/api/business-profile";
import {
  CardFrame,
  PrimaryButton,
  SecondaryButton,
  FieldLabel,
  TextInput,
  NumberInput,
  TextArea,
  SelectInput,
  ToggleButton,
  useBusinessId,
} from "../shared";
import {
  type ComprehensiveCardProps,
  COUNTRIES,
  CURRENCIES,
  ARCHETYPES,
  REVENUE_MODELS,
  DELIVERY_MODES,
  SERVICE_AREAS,
  TEAM_SIZES,
} from "./constants";
// Profile & Identity
// ------------------------------------------------------------------
export function ProfileIdentityCard({ card, onAdvance }: ComprehensiveCardProps) {
  const businessId = useBusinessId();
  const business = (card.data?.business as Record<string, string> | undefined) ?? {};
  const blueprint = (card.data?.blueprintCtx as Record<string, Record<string, unknown>> | undefined) ?? {};
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState(business.name ?? "");
  const [email, setEmail] = useState(business.email ?? "");
  const [phone, setPhone] = useState(business.phone ?? "");
  const [country, setCountry] = useState((blueprint.identity?.country as string) ?? business.country ?? "");
  const [currency, setCurrency] = useState(business.currency ?? "TTD");
  const [industry, setIndustry] = useState((blueprint.identity?.industry as string) ?? business.industry ?? "");
  const [archetype, setArchetype] = useState((blueprint.identity?.archetype as string) ?? business.archetype ?? "");
  const [logoUrl, setLogoUrl] = useState(business.logoUrl ?? "");

  const handleSave = async () => {
    if (!businessId) return;
    setLoading(true);
    const profilePatch: Parameters<typeof updateBusinessProfile>[1] = { name };
    if (email.trim()) profilePatch.email = email.trim();
    if (phone.trim()) profilePatch.phone = phone.trim();
    if (country) profilePatch.country = country;
    if (currency) profilePatch.currency = currency;
    if (industry.trim()) profilePatch.industry = industry.trim();
    if (logoUrl.trim()) profilePatch.logoUrl = logoUrl.trim();

    const identityPatch: Record<string, string> = { name };
    if (country) identityPatch.country = country;
    if (industry.trim()) identityPatch.industry = industry.trim();
    if (archetype) identityPatch.archetype = archetype;

    const profileRes = await updateBusinessProfile(businessId, profilePatch);
    const blueprintRes = await updateBusinessBlueprint(businessId, {
      identity: identityPatch,
      ...(logoUrl.trim() ? { brand: { logoUrl: logoUrl.trim() } } : {}),
    });
    setLoading(false);
    if (profileRes.error || blueprintRes.error) {
      toast.error(profileRes.error || blueprintRes.error || "Could not save profile.");
      return;
    }
    toast.success("Profile saved");
    onAdvance?.("intake");
  };

  return (
    <CardFrame title={card.title || "Your business profile"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel>Business name</FieldLabel>
          <TextInput value={name} onChange={setName} placeholder="e.g. Island Glow Skincare" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Email</FieldLabel>
          <TextInput value={email} onChange={setEmail} type="email" placeholder="hello@business.com" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Phone</FieldLabel>
          <TextInput value={phone} onChange={setPhone} placeholder="+1 (868) 555-1234" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Country</FieldLabel>
          <SelectInput value={country} onChange={setCountry} options={COUNTRIES} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Currency</FieldLabel>
          <SelectInput value={currency} onChange={setCurrency} options={CURRENCIES} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Industry</FieldLabel>
          <TextInput value={industry} onChange={setIndustry} placeholder="e.g. Beauty & wellness" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Archetype</FieldLabel>
          <SelectInput value={archetype} onChange={setArchetype} options={ARCHETYPES} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel helper="Optional — a public URL to your logo">Logo URL</FieldLabel>
          <TextInput value={logoUrl} onChange={setLogoUrl} placeholder="https://..." />
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <PrimaryButton onClick={handleSave} loading={loading} disabled={!name.trim()}>
          Save profile
        </PrimaryButton>
        <SecondaryButton onClick={() => onAdvance?.("intake")}>Skip</SecondaryButton>
      </div>
    </CardFrame>
  );
}

// ------------------------------------------------------------------

// Operating Model
// ------------------------------------------------------------------
export function OperatingModelCard({ card, onAdvance }: ComprehensiveCardProps) {
  const businessId = useBusinessId();
  const blueprint = (card.data?.blueprintCtx as Record<string, Record<string, unknown>> | undefined) ?? {};
  const operatingModel = (blueprint.operatingModel as Record<string, unknown>) ?? {};
  const [loading, setLoading] = useState(false);
  const [revenueModel, setRevenueModel] = useState((operatingModel.revenueModel as string) ?? "");
  const [deliveryMode, setDeliveryMode] = useState((operatingModel.deliveryMode as string) ?? "");
  const [serviceArea, setServiceArea] = useState((operatingModel.serviceArea as string) ?? "");
  const [teamSize, setTeamSize] = useState((operatingModel.teamSize as string) ?? "");
  const [capacity, setCapacity] = useState((operatingModel.capacity as string) ?? "");
  const [channels, setChannels] = useState(((operatingModel.channels as string[]) ?? []).join(", "));

  const handleSave = async () => {
    if (!businessId) return;
    setLoading(true);
    const channelList = channels.split(",").map((c) => c.trim()).filter(Boolean);
    const { error } = await updateBusinessBlueprint(businessId, {
      operatingModel: {
        revenueModel,
        deliveryMode,
        serviceArea,
        teamSize,
        capacity,
        channels: channelList,
      },
    });
    setLoading(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success("Operating model saved");
    onAdvance?.("genesis");
  };

  return (
    <CardFrame title={card.title || "How you operate"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <FieldLabel>Revenue model</FieldLabel>
          <SelectInput value={revenueModel} onChange={setRevenueModel} options={REVENUE_MODELS} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Delivery mode</FieldLabel>
          <SelectInput value={deliveryMode} onChange={setDeliveryMode} options={DELIVERY_MODES} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Service area</FieldLabel>
          <SelectInput value={serviceArea} onChange={setServiceArea} options={SERVICE_AREAS} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Team size</FieldLabel>
          <SelectInput value={teamSize} onChange={setTeamSize} options={TEAM_SIZES} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="e.g. 5 clients/week, 100 units/month">Capacity</FieldLabel>
          <TextInput value={capacity} onChange={setCapacity} placeholder="Describe your capacity" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="Comma-separated channels you sell through">Channels</FieldLabel>
          <TextInput value={channels} onChange={setChannels} placeholder="Instagram, website, WhatsApp, market" />
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <PrimaryButton onClick={handleSave} loading={loading} disabled={!revenueModel || !deliveryMode}>
          Save operating model
        </PrimaryButton>
        <SecondaryButton onClick={() => onAdvance?.("genesis")}>Skip</SecondaryButton>
      </div>
    </CardFrame>
  );
}

// ------------------------------------------------------------------

// Brand & Goals
// ------------------------------------------------------------------
export function BrandGoalsCard({ card, onAdvance }: ComprehensiveCardProps) {
  const businessId = useBusinessId();
  const blueprint = (card.data?.blueprintCtx as Record<string, Record<string, unknown>> | undefined) ?? {};
  const brand = (blueprint.brand as Record<string, unknown>) ?? {};
  const goals = (blueprint.goals as Record<string, unknown>) ?? {};
  const constraints = (blueprint.constraints as Record<string, unknown>) ?? {};
  const [loading, setLoading] = useState(false);
  const [voice, setVoice] = useState((brand.voice as string) ?? "");
  const [tone, setTone] = useState((brand.tone as string) ?? "");
  const [valueProps, setValueProps] = useState(((brand.valueProps as string[]) ?? []).join("\n"));
  const [doNotSay, setDoNotSay] = useState(((brand.doNotSay as string[]) ?? []).join("\n"));
  const [northStar, setNorthStar] = useState((goals.northStar as string) ?? "");
  const [ninetyDayGoals, setNinetyDayGoals] = useState(((goals.ninetyDayGoals as string[]) ?? []).join("\n"));
  const [twelveMonthGoals, setTwelveMonthGoals] = useState(((goals.twelveMonthGoals as string[]) ?? []).join("\n"));
  const [budgetRange, setBudgetRange] = useState((constraints.budgetRange as string) ?? "");
  const [timeCommitment, setTimeCommitment] = useState((constraints.timeCommitment as string) ?? "");
  const [riskTolerance, setRiskTolerance] = useState((constraints.riskTolerance as string) ?? "");

  const handleSave = async () => {
    if (!businessId) return;
    setLoading(true);
    const { error } = await updateBusinessBlueprint(businessId, {
      brand: {
        voice,
        tone,
        valueProps: valueProps.split("\n").map((s) => s.trim()).filter(Boolean),
        doNotSay: doNotSay.split("\n").map((s) => s.trim()).filter(Boolean),
      },
      goals: {
        northStar,
        ninetyDayGoals: ninetyDayGoals.split("\n").map((s) => s.trim()).filter(Boolean),
        twelveMonthGoals: twelveMonthGoals.split("\n").map((s) => s.trim()).filter(Boolean),
      },
      constraints: { budgetRange, timeCommitment, riskTolerance },
    });
    setLoading(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success("Brand & goals saved");
    onAdvance?.("genesis");
  };

  return (
    <CardFrame title={card.title || "Brand & goals"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <FieldLabel>Brand voice</FieldLabel>
          <SelectInput
            value={voice}
            onChange={setVoice}
            options={["Friendly", "Professional", "Bold", "Playful", "Luxury", "Casual"]}
          />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Tone</FieldLabel>
          <TextInput value={tone} onChange={setTone} placeholder="e.g. Warm but direct" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel helper="One per line">Value propositions</FieldLabel>
          <TextArea value={valueProps} onChange={setValueProps} placeholder="What makes you different?" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel helper="One per line">Do-not-say list</FieldLabel>
          <TextArea value={doNotSay} onChange={setDoNotSay} placeholder="Words or phrases to avoid" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel>North-star goal</FieldLabel>
          <TextInput value={northStar} onChange={setNorthStar} placeholder="The one thing success looks like in 12 months" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="One per line">90-day goals</FieldLabel>
          <TextArea value={ninetyDayGoals} onChange={setNinetyDayGoals} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="One per line">12-month goals</FieldLabel>
          <TextArea value={twelveMonthGoals} onChange={setTwelveMonthGoals} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Budget range</FieldLabel>
          <TextInput value={budgetRange} onChange={setBudgetRange} placeholder="e.g. $5,000 – $10,000 TTD" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Time commitment</FieldLabel>
          <TextInput value={timeCommitment} onChange={setTimeCommitment} placeholder="e.g. 20 hours/week" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel>Risk tolerance</FieldLabel>
          <ToggleButton
            value={riskTolerance}
            onChange={setRiskTolerance}
            options={[
              { value: "low", label: "Low — play it safe" },
              { value: "medium", label: "Medium — balanced" },
              { value: "high", label: "High — aggressive" },
            ]}
          />
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <PrimaryButton onClick={handleSave} loading={loading} disabled={!voice || !northStar}>
          Save brand & goals
        </PrimaryButton>
        <SecondaryButton onClick={() => onAdvance?.("genesis")}>Skip</SecondaryButton>
      </div>
    </CardFrame>
  );
}

// ------------------------------------------------------------------

// Market Strategy
// ------------------------------------------------------------------
export function MarketStrategyCard({ card, onAdvance }: ComprehensiveCardProps) {
  const businessId = useBusinessId();
  const blueprint = (card.data?.blueprintCtx as Record<string, Record<string, unknown>> | undefined) ?? {};
  const customerModel = (blueprint.customerModel as Record<string, unknown>) ?? {};
  const marketProfile = (blueprint.marketProfile as Record<string, unknown>) ?? {};
  const offerArchitecture = (blueprint.offerArchitecture as Record<string, unknown>) ?? {};
  const marketingSystem = (blueprint.marketingSystem as Record<string, unknown>) ?? {};
  const [loading, setLoading] = useState(false);
  const [idealCustomer, setIdealCustomer] = useState((customerModel.idealCustomer as string) ?? "");
  const [segments, setSegments] = useState(((customerModel.segments as string[]) ?? []).join("\n"));
  const [painPoints, setPainPoints] = useState(((customerModel.painPoints as string[]) ?? []).join("\n"));
  const [targetGeography, setTargetGeography] = useState((marketProfile.targetGeography as string) ?? "");
  const [marketCategory, setMarketCategory] = useState((marketProfile.marketCategory as string) ?? "");
  const [marketStage, setMarketStage] = useState((marketProfile.marketStage as string) ?? "");
  const [trends, setTrends] = useState(((marketProfile.trends as string[]) ?? []).join("\n"));
  const [barriers, setBarriers] = useState(((marketProfile.barriersToEntry as string[]) ?? []).join("\n"));
  const [coreOfferName, setCoreOfferName] = useState(((offerArchitecture.coreOffer as Record<string, unknown>)?.name as string) ?? "");
  const [coreOfferDescription, setCoreOfferDescription] = useState(((offerArchitecture.coreOffer as Record<string, unknown>)?.description as string) ?? "");
  const [coreOfferPrice, setCoreOfferPrice] = useState<number | "">(((offerArchitecture.coreOffer as Record<string, unknown>)?.price as number) ?? "");
  const [coreOfferRecurring, setCoreOfferRecurring] = useState<boolean>(((offerArchitecture.coreOffer as Record<string, unknown>)?.recurring as boolean) ?? false);
  const [offerLadder, setOfferLadder] = useState(((offerArchitecture.offerLadder as Record<string, unknown>[]) ?? []).map((o) => `${o.name} (${o.price})`).join("\n"));
  const [channels, setChannels] = useState(((marketingSystem.channels as Record<string, unknown>[]) ?? []).map((c) => c.channel).join(", "));
  const [launchPlan, setLaunchPlan] = useState(((marketingSystem.launchPlan as string[]) ?? []).join("\n"));

  const parseOfferLadder = (): Record<string, unknown>[] => {
    return offerLadder
      .split("\n")
      .map((line) => {
        const match = line.match(/^(.+?)\s*\((\d+)\)\s*$/);
        if (!match) return { name: line.trim(), price: 0 };
        return { name: match[1].trim(), price: Number(match[2]) };
      })
      .filter((o) => o.name);
  };

  const handleSave = async () => {
    if (!businessId) return;
    setLoading(true);
    const channelList = channels.split(",").map((c) => c.trim()).filter(Boolean).map((channel) => ({ channel, purpose: "", priority: "MEDIUM" }));
    const { error } = await updateBusinessBlueprint(businessId, {
      customerModel: {
        idealCustomer,
        segments: segments.split("\n").map((s) => s.trim()).filter(Boolean),
        painPoints: painPoints.split("\n").map((s) => s.trim()).filter(Boolean),
      },
      marketProfile: {
        targetGeography,
        marketCategory,
        marketStage,
        trends: trends.split("\n").map((s) => s.trim()).filter(Boolean),
        barriersToEntry: barriers.split("\n").map((s) => s.trim()).filter(Boolean),
      },
      offerArchitecture: {
        coreOffer: {
          name: coreOfferName,
          description: coreOfferDescription,
          price: coreOfferPrice === "" ? undefined : coreOfferPrice,
          recurring: coreOfferRecurring,
        },
        offerLadder: parseOfferLadder(),
      },
      marketingSystem: { channels: channelList, launchPlan: launchPlan.split("\n").map((s) => s.trim()).filter(Boolean) },
    });
    setLoading(false);
    if (error) {
      toast.error(error);
      return;
    }
    toast.success("Market strategy saved");
    onAdvance?.("genesis");
  };

  return (
    <CardFrame title={card.title || "Market strategy"}>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel>Ideal customer</FieldLabel>
          <TextInput value={idealCustomer} onChange={setIdealCustomer} placeholder="Who do you serve? Be specific." />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="One per line">Customer segments</FieldLabel>
          <TextArea value={segments} onChange={setSegments} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="One per line">Pain points</FieldLabel>
          <TextArea value={painPoints} onChange={setPainPoints} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Target geography</FieldLabel>
          <TextInput value={targetGeography} onChange={setTargetGeography} placeholder="e.g. Trinidad & Tobago" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Market category</FieldLabel>
          <TextInput value={marketCategory} onChange={setMarketCategory} placeholder="e.g. Skincare" />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Market stage</FieldLabel>
          <SelectInput value={marketStage} onChange={setMarketStage} options={["New", "Growing", "Mature", "Declining"]} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="One per line">Trends</FieldLabel>
          <TextArea value={trends} onChange={setTrends} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel helper="One per line">Barriers to entry</FieldLabel>
          <TextArea value={barriers} onChange={setBarriers} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel>Core offer</FieldLabel>
          <div className="grid gap-2 sm:grid-cols-4">
            <TextInput value={coreOfferName} onChange={setCoreOfferName} placeholder="Offer name" />
            <TextInput value={coreOfferDescription} onChange={setCoreOfferDescription} placeholder="Description" />
            <NumberInput value={coreOfferPrice} onChange={setCoreOfferPrice} placeholder="Price" />
            <ToggleButton
              value={coreOfferRecurring}
              onChange={setCoreOfferRecurring}
              options={[
                { value: true, label: "Recurring" },
                { value: false, label: "One-time" },
              ]}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="One per line: Name (price)">Offer ladder</FieldLabel>
          <TextArea value={offerLadder} onChange={setOfferLadder} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel helper="Comma-separated">Marketing channels</FieldLabel>
          <TextInput value={channels} onChange={setChannels} placeholder="Instagram, TikTok, email, events" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <FieldLabel helper="One per line">Launch plan</FieldLabel>
          <TextArea value={launchPlan} onChange={setLaunchPlan} />
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <PrimaryButton onClick={handleSave} loading={loading} disabled={!idealCustomer || !targetGeography || !coreOfferName}>
          Save market strategy
        </PrimaryButton>
        <SecondaryButton onClick={() => onAdvance?.("genesis")}>Skip</SecondaryButton>
      </div>
    </CardFrame>
  );
}

// ------------------------------------------------------------------
