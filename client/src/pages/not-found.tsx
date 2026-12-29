import { Link } from "wouter";
import { AlertCircle, ArrowRight } from "lucide-react";
import PageHero from "../components/PageHero";

export default function NotFound() {
  return (
    <div className="pb-6 page-enter">
      <PageHero
        kicker="404 Error"
        title="Page Not Found"
        subtitle="This page is not on the MAC schedule. Head back to Today for scores, news, and your team."
        watermark="404"
      />
      <div className="p-4">
        <div className="gd-plain-card gd-empty">
          <AlertCircle
            className="mx-auto mb-2 h-8 w-8"
            style={{ color: "rgb(var(--mac-green-dark-rgb))" }}
            aria-hidden="true"
          />
          <strong>This page is not here</strong>
          <p>Check the address, or go back to the home screen.</p>
          <Link href="/" className="gd-btn gd-btn--primary">
            Back to Today
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
