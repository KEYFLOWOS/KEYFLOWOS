"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Sparkles, Wand2, MessageSquareText, TrendingUp, Lightbulb, ArrowUpRight, Send } from "lucide-react";

const AI_FEATURES = [
  {
    icon: Wand2,
    title: "AI Content Writer",
    description: "Generate engaging posts, captions, and hashtags tailored to your brand voice.",
    prompt: "Draft a promotional social post and hashtag set in my brand voice.",
    gradient: "from-violet-500/20 to-purple-600/10",
    borderColor: "hsl(270 70% 50% / 0.3)",
  },
  {
    icon: MessageSquareText,
    title: "Smart Repurposing",
    description: "Turn one post into multiple formats - threads, stories, carousels, and more.",
    prompt: "Repurpose my latest campaign offer into a 5-slide carousel, a short reel script, and a WhatsApp broadcast.",
    gradient: "from-cyan-500/20 to-blue-600/10",
    borderColor: "hsl(190 80% 50% / 0.3)",
  },
  {
    icon: TrendingUp,
    title: "Best Time to Post",
    description: "AI-recommended posting schedule based on your audience engagement patterns.",
    prompt: "Analyze my audience and suggest an optimal weekly posting schedule for maximum reach.",
    gradient: "from-emerald-500/20 to-green-600/10",
    borderColor: "hsl(150 60% 45% / 0.3)",
  },
  {
    icon: Lightbulb,
    title: "Content Ideas",
    description: "Weekly content suggestions based on your industry, trends, and business goals.",
    prompt: "Give me 5 high-converting content ideas for my business this week based on my Business Genome.",
    gradient: "from-amber-500/20 to-orange-600/10",
    borderColor: "hsl(35 90% 50% / 0.3)",
  },
];

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.08 } },
};

const item = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 300, damping: 24 } },
};

export function AIStudio() {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");

  function openInKeyChat(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    setPrompt("");
    router.push(`/app/key/chat?prompt=${encodeURIComponent(trimmed)}`);
  }

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="space-y-4">
      <motion.div variants={item} className="flex items-center gap-2 mb-1">
        <Sparkles className="w-3.5 h-3.5" style={{ color: "hsl(var(--kf-accent1))" }} />
        <span
          className="text-[10px] px-2 py-0.5 rounded-full border font-medium"
          style={{
            color: "hsl(var(--kf-accent1))",
            borderColor: "hsl(var(--kf-accent1) / 0.3)",
            background: "hsl(var(--kf-accent1) / 0.1)",
          }}
        >
          Powered by KEY
        </span>
      </motion.div>

      <motion.div
        variants={item}
        className="rounded-2xl border backdrop-blur-xl p-5 space-y-4"
        style={{
          background: "linear-gradient(135deg, hsl(var(--kf-accent1) / 0.06), hsl(var(--kf-accent2) / 0.04))",
          borderColor: "hsl(var(--kf-accent1) / 0.2)",
        }}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "hsl(var(--kf-accent1) / 0.15)" }}>
            <Sparkles className="w-5 h-5" style={{ color: "hsl(var(--kf-accent1))" }} />
          </div>
          <div>
            <h3 className="text-sm font-semibold">AI Content Studio</h3>
            <p className="text-[11px] text-muted-foreground">Launch content generation directly in KEY Chat</p>
          </div>
        </div>

        <div className="relative">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && openInKeyChat(prompt)}
            placeholder="Try: Write a promotion post for my business..."
            className="kf-input w-full pr-10"
            aria-label="Content studio prompt"
          />
          <button
            type="button"
            onClick={() => openInKeyChat(prompt)}
            disabled={!prompt.trim()}
            aria-label="Send prompt to KEY Chat"
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg transition-colors hover:bg-[hsl(var(--kf-muted))] disabled:opacity-40"
            style={{ color: "hsl(var(--kf-accent1))" }}
          >
            <Send className="w-4 h-4" />
          </button>
        </div>

        <motion.div variants={container} className="grid gap-3 md:grid-cols-2">
          {AI_FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <motion.button
                type="button"
                key={feat.title}
                variants={item}
                whileHover={{ scale: 1.02, y: -2 }}
                onClick={() => openInKeyChat(feat.prompt)}
                className={`text-left rounded-xl border backdrop-blur-xl p-3.5 space-y-1.5 bg-gradient-to-br transition-colors cursor-pointer ${feat.gradient}`}
                style={{ borderColor: feat.borderColor }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className="w-4 h-4 shrink-0" style={{ color: "hsl(var(--kf-accent1))" }} />
                    <span className="text-xs font-semibold">{feat.title}</span>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">{feat.description}</p>
              </motion.button>
            );
          })}
        </motion.div>
      </motion.div>
    </motion.div>
  );
}
