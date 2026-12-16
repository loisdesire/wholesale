import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";

export function CatalogueMediaAgent() {
  return (
    <section className="agentBanner" aria-label="Photo and voice agent">
      <div>
        <h2>
          <Sparkles size={20} fill="currentColor" />
          Photo &amp; voice agent
        </h2>
        <p>
          Turn product photos and a voice note into a batch of editable listings.
        </p>
        <Link href="/catalogue/batch" className="btn primary">
          Start a batch <ArrowRight size={16} />
        </Link>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- static illustration */}
      <img src="/camera.webp" alt="" />
    </section>
  );
}
