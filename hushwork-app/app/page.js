import Nav from "@/components/Nav";
import Hero from "@/components/Hero";
import HowItWorks from "@/components/HowItWorks";
import Automations from "@/components/Automations";
import Features from "@/components/Features";
import ChatbotSection from "@/components/ChatbotSection";
import SignUpCta from "@/components/SignUpCta";
import Footer from "@/components/Footer";
import { ScrollProgress, TextReveal } from "@/components/ScrollFx";
import PageScene from "@/components/PageScene";
import AgentRail from "@/components/AgentRail";
import BeforeAfter from "@/components/BeforeAfter";
import { railAgents } from "@/lib/agent-tags";
import DappledLight from "@/components/canvas/DappledLight";

export default function Home() {
  return (
    <div id="top">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-xl focus:bg-ink focus:px-4 focus:py-3 focus:text-bg">
        Skip to content
      </a>
      <ScrollProgress />
      {/* One three.js particle figure behind every section below the hero; it changes shape as you scroll. */}
      <PageScene />
      <Nav />
      <main id="main">
        <Hero />
        <section id="reveal" aria-label="What Hushwork does">
          <TextReveal backdrop={<DappledLight from="left" seed={21} strength={1.2} />} text="Most of your week is small chores. Chasing invoices, summing up calendars, nudging leads. *Hushwork does them quietly, asks before anything leaves, and shows you every step." />
        </section>
        <BeforeAfter />
        <HowItWorks />
        <ChatbotSection />
        <Automations />
        <AgentRail items={railAgents()} />
        <Features />
        <SignUpCta />
      </main>
      <Footer />
    </div>
  );
}
