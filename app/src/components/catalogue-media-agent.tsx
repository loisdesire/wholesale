import Link from "next/link";
import { ArrowRight, Images } from "lucide-react";

export function CatalogueMediaAgent() {
  return (
    <section className="agentBanner" aria-label="Photo and voice agent">
      <div>
        <h2>
          <Images size={20} />
          Photo &amp; voice agent
        </h2>
        <p>
          Turn photos and a voice note into listings.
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
