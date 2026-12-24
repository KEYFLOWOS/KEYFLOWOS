import {
  BarChart3,
  Bot,
  Calendar,
  Mail,
  ShoppingBag,
  Users,
} from "lucide-react";
import { MagneticSurface } from "@/components/ui/magnetic-surface";
import { KeyHologramEntity } from "@/components/ui/key-hologram-entity";

const MODULES = [
  {
    icon: Bot,
    title: "AI Assistant",
    desc: "Voice-powered AI assistant that manages your daily operations, creates tasks, and answers questions about how your business is doing.",
    accent: "from-[hsl(24_95%_53%/0.22)] to-[hsl(38_92%_50%/0.08)]",
    iconColor: "text-[hsl(24_95%_60%)]",
    specular: "24 95% 55%",
    mood: "amber" as const,
    featured: true,
  },
  {
    icon: Users,
    title: "Smart CRM",
    desc: "Full pipeline management with AI-powered lead scoring, engagement sequences, and automated follow-ups.",
    accent: "from-[hsl(199_94%_55%/0.2)] to-[hsl(173_58%_39%/0.08)]",
    iconColor: "text-sky-400",
    specular: "199 94% 58%",
    mood: "teal" as const,
    featured: false,
  },
  {
    icon: ShoppingBag,
    title: "Commerce Engine",
    desc: "Products, quotes, invoices, and recurring billing — all with automatic TTD formatting and Caribbean payment gateways.",
    accent: "from-[hsl(158_64%_48%/0.2)] to-[hsl(173_58%_39%/0.08)]",
    iconColor: "text-emerald-400",
    specular: "158 64% 52%",
    mood: "emerald" as const,
    featured: true,
  },
  {
    icon: Calendar,
    title: "Smart Bookings",
    desc: "Online booking pages, automated confirmations, Google Calendar sync, and staff scheduling built in.",
    accent: "from-[hsl(260_80%_62%/0.2)] to-[hsl(24_95%_53%/0.06)]",
    iconColor: "text-violet-400",
    specular: "262 83% 68%",
    mood: "violet" as const,
    featured: false,
  },
  {
    icon: BarChart3,
    title: "Reports",
    desc: "Profit and loss, revenue and collections, cash flow forecasts, expenses, and the balance sheet.",
    accent: "from-[hsl(342_82%_58%/0.2)] to-[hsl(24_95%_53%/0.06)]",
    iconColor: "text-rose-400",
    specular: "346 84% 64%",
    mood: "rose" as const,
    featured: false,
  },
  {
    icon: Mail,
    title: "Marketing Hub",
    desc: "Email campaigns, lead capture forms, WhatsApp integration, and audience segmentation.",
    accent: "from-[hsl(173_62%_45%/0.22)] to-[hsl(199_94%_55%/0.08)]",
    iconColor: "text-teal-400",
    specular: "173 62% 52%",
    mood: "teal" as const,
    featured: false,
  },
] as const;

export function EngineBento() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 sm:gap-5">
      {MODULES.map(({ icon: Icon, title, desc, accent, iconColor, specular, mood, featured }) => (
        <MagneticSurface
          key={title}
          maxTilt={3.5}
          specularHsl={specular}
          className={`kf-scroll-unfurl group relative overflow-hidden rounded-2xl border p-6 transition-all duration-300 ${
            featured
              ? "border-[hsl(24_95%_53%/0.24)] bg-gradient-to-b from-white/[0.05] to-white/[0.015] hover:border-[hsl(24_95%_53%/0.42)]"
              : "border-white/[0.07] bg-white/[0.02] hover:border-white/[0.15] hover:bg-white/[0.035]"
          }`}
        >
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-gradient-to-br ${accent} opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100`}
          />
          <div className="relative flex items-center justify-between mb-5">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${accent} border border-white/[0.06]`}
            >
              <Icon className={`h-5 w-5 ${iconColor}`} aria-hidden="true" />
            </div>
            {featured ? (
              <KeyHologramEntity size={28} state="idle" mood={mood} interactive={false} />
            ) : (
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-white/15 group-hover:bg-[hsl(173_58%_48%)] transition-colors"
              />
            )}
          </div>
          <h3 className="relative text-base font-semibold tracking-tight text-[hsl(30_20%_98%)] mb-2">
            {title}
          </h3>
          <p className="relative text-sm text-[hsl(30_10%_58%)] leading-relaxed">
            {desc}
          </p>
        </MagneticSurface>
      ))}
    </div>
  );
}
